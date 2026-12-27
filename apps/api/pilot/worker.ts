import { createHash, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

import { purge } from './care';
import { normalize } from './image';
import type { Format } from '../../../packages/contracts/image';

export const attemptsLimit = 3;
type Attempt = {
  id: string; lease: string; exhausted: boolean; engine: boolean;
  prompt: string; format: Format; executor: string | null;
};

export class Worker {
  constructor(private readonly db: PrismaClient) {}

  // Não manter a transação aberta durante o trabalho. Um novo token invalida
  // imediatamente a tentativa anterior. O relógio é o do banco.
  async claim(executor: string | null = null): Promise<Attempt | undefined> {
    const engine = executor !== null;
    return this.db.$transaction(async tx => {
      // Uma seção curta por fila. Não pular um pedido mais antigo bloqueado.
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(${engine ? 94113 : 94114}::bigint)`;
      if (executor) {
        const busy = await tx.$queryRaw<unknown[]>`SELECT 1 FROM "ImageOrder"
          WHERE executor = ${executor} AND "leaseUntil" > clock_timestamp() LIMIT 1`;
        if (busy.length) return;
      }
      const [job] = await tx.$queryRaw<Attempt[]>`
        WITH candidate AS (
          SELECT id FROM "ImageOrder"
          WHERE engine = ${engine} AND
            (status = 'queued' OR (status = 'processing' AND "leaseUntil" <= clock_timestamp()))
          ORDER BY ticket LIMIT 1 FOR UPDATE
        )
        UPDATE "ImageOrder" j SET status='processing', attempts=j.attempts+1,
          executor=${executor}, lease=${randomUUID()}::uuid,
          "leaseUntil"=clock_timestamp() + make_interval(secs => ${engine ? 300 : 30}::int)
        FROM candidate WHERE j.id=candidate.id
        RETURNING j.id,j.lease,j.engine,j.prompt,j.format,j.executor,j.attempts > ${attemptsLimit} AS exhausted`;
      return job;
    });
  }

  async finish(job: Attempt, success: boolean, upload?: Buffer) {
    if (success && job.engine && !upload) return false;
    const png = job.engine && success && upload ? await normalize(upload, job.format) : undefined;
    return this.db.$transaction(async tx => {
      const [order] = await tx.$queryRaw<{ accountId: string; cost: number; status: string }[]>`
        UPDATE "ImageOrder" SET
          status = CASE WHEN ${success} AND attempts <= ${attemptsLimit}
            THEN 'completed'::"OrderState" ELSE 'failed'::"OrderState" END,
          "finishedAt" = clock_timestamp(), lease = NULL, "leaseUntil" = NULL, executor = NULL
        WHERE id = ${job.id}::uuid AND status = 'processing'
          AND engine = ${job.engine} AND executor IS NOT DISTINCT FROM ${job.executor}::text
          AND format = ${job.format} AND lease = ${job.lease}::uuid AND "leaseUntil" > clock_timestamp()
        RETURNING "accountId", cost, status::text AS status`;
      if (!order) return false;
      const done = order.status === 'completed';
      if (done && png) await tx.privateImage.create({ data: {
        orderId: job.id, png: new Uint8Array(png), digest: createHash('sha256').update(png).digest('hex')
      } });
      await tx.creditEntry.create({ data: {
        accountId: order.accountId, orderId: job.id, kind: done ? 'settle' : 'refund',
        available: done ? 0 : order.cost, reserved: -order.cost
      } });
      return true;
    });
  }

  // Expirar a reserva final mesmo sem uma quarta conexão ou nova máquina.
  // Não iniciar uma quarta execução. A fila usa o mesmo lock do distribuidor.
  async refundAbandoned() {
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(94113)`;
      const failed = await tx.$queryRaw<{ id: string; accountId: string; cost: number }[]>`
        UPDATE "ImageOrder" SET status='failed', "finishedAt"=clock_timestamp(),
          lease=NULL, "leaseUntil"=NULL, executor=NULL
        WHERE engine AND status='processing' AND attempts >= ${attemptsLimit}
          AND "leaseUntil" <= clock_timestamp()
        RETURNING id,"accountId",cost`;
      for (const row of failed) {
        await tx.creditEntry.create({ data: {
          accountId: row.accountId, orderId: row.id, kind: 'refund',
          available: row.cost, reserved: -row.cost
        } });
      }
      return failed.length;
    });
  }

  // Somente o executor interno de amostras. Nenhuma rota de conclusão pública.
  start() {
    let nextPurge = 0;
    let nextSweep = 0;
    let stopped = false;
    let timer: NodeJS.Timeout;
    const tick = async () => {
      try {
        if (Date.now() >= nextPurge) {
          nextPurge = Date.now() + 60_000;
          await purge(this.db);
        }
        if (Date.now() >= nextSweep) {
          await this.refundAbandoned();
          nextSweep = Date.now() + 5000;
        }
        const job = await this.claim();
        if (job) {
          if (!job.exhausted) await new Promise(resolve => setTimeout(resolve, 1400));
          if (!stopped) await this.finish(job, !job.exhausted);
        }
      } catch {
        console.error('Fila indisponível. Nova tentativa automática.');
      } finally {
        if (!stopped) timer = setTimeout(tick, 450);
      }
    };
    void tick();
    return () => { stopped = true; clearTimeout(timer); };
  }
}
