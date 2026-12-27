import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

export const attemptsLimit = 3;
type Attempt = { id: string; lease: string; exhausted: boolean };

export class Worker {
  constructor(private readonly db: PrismaClient) {}

  // Não manter a transação aberta durante o trabalho. Um novo token invalida
  // imediatamente a tentativa anterior. O relógio é o do banco.
  async claim(): Promise<Attempt | undefined> {
    const [job] = await this.db.$queryRaw<Attempt[]>`
      WITH candidate AS (
        SELECT id FROM "ImageOrder"
        WHERE status = 'queued' OR (status = 'processing' AND "leaseUntil" <= clock_timestamp())
        ORDER BY "createdAt", id LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      UPDATE "ImageOrder" j SET status = 'processing', attempts = j.attempts + 1,
        lease = ${randomUUID()}::uuid, "leaseUntil" = clock_timestamp() + interval '30 seconds'
      FROM candidate WHERE j.id = candidate.id
      RETURNING j.id, j.lease, j.attempts > ${attemptsLimit} AS exhausted`;
    return job;
  }

  async finish(job: Attempt, success: boolean) {
    return this.db.$transaction(async tx => {
      const [order] = await tx.$queryRaw<{ accountId: string; cost: number; status: string }[]>`
        UPDATE "ImageOrder" SET
          status = CASE WHEN ${success} AND attempts <= ${attemptsLimit}
            THEN 'completed'::"OrderState" ELSE 'failed'::"OrderState" END,
          "finishedAt" = clock_timestamp(), lease = NULL, "leaseUntil" = NULL
        WHERE id = ${job.id}::uuid AND status = 'processing'
          AND lease = ${job.lease}::uuid AND "leaseUntil" > clock_timestamp()
        RETURNING "accountId", cost, status::text AS status`;
      if (!order) return false;
      const done = order.status === 'completed';
      await tx.creditEntry.create({ data: {
        accountId: order.accountId, orderId: job.id, kind: done ? 'settle' : 'refund',
        available: done ? 0 : order.cost, reserved: -order.cost
      } });
      return true;
    });
  }

  // Somente o executor interno de amostras. Nenhuma rota de conclusão pública.
  start() {
    let stopped = false;
    let timer: NodeJS.Timeout;
    const tick = async () => {
      try {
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
