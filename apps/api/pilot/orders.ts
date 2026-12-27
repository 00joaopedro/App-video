import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaClient, type ImageOrder, type Prisma } from '@prisma/client';
import { parseRequest, type Format, type Preview, type AccountSummary } from '../../../packages/contracts/image';

const price = 1; // Unidade fictícia, sem conversão nem saque.
const notFound = () => new NotFoundException('Pedido não encontrado.');
const view = (job: ImageOrder): Preview => ({
  id: job.id, mode: 'sample', format: job.format as Format, status: job.status
});

async function wallet(db: Prisma.TransactionClient, accountId: string) {
  const { _sum } = await db.creditEntry.aggregate({
    where: { accountId }, _sum: { available: true, reserved: true }
  });
  return { available: _sum.available ?? 0, reserved: _sum.reserved ?? 0 };
}

export class Orders {
  constructor(private readonly db: PrismaClient) {}

  async submit(accountId: string, input: unknown, key?: string) {
    const request = parseRequest(input);
    if (!request || !key || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
      throw new BadRequestException('Confira a descrição, o formato e a chave do pedido.');
    }
    return this.db.$transaction(async tx => {
      // Serializa apenas débitos desta conta. Consultar a chave antes do saldo,
      // inclusive quando o pedido anterior reservou o último crédito.
      await tx.$queryRaw`SELECT id FROM "Account" WHERE id = ${accountId}::uuid FOR UPDATE`;
      const where = { accountId_requestKey: { accountId, requestKey: key } };
      const existing = await tx.imageOrder.findUnique({ where });
      if (existing) {
        if (existing.prompt !== request.prompt || existing.format !== request.format) {
          throw new ConflictException('Esta chave já identifica outro pedido.');
        }
        return view(existing);
      }
      if ((await wallet(tx, accountId)).available < price) {
        throw new ConflictException('Sem créditos de teste disponíveis.');
      }
      const order = await tx.imageOrder.create({
        data: { ...request, accountId, requestKey: key, cost: price }
      });
      await tx.creditEntry.create({ data: {
        accountId, orderId: order.id, kind: 'reserve', available: -price, reserved: price
      } });
      return view(order);
    });
  }

  async read(accountId: string, id: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw notFound();
    const job = await this.db.imageOrder.findUnique({ where: { accountId_id: { accountId, id } } });
    if (!job) throw notFound();
    return view(job);
  }

  async summary(accountId: string): Promise<AccountSummary> {
    return this.db.$transaction(async tx => {
      const { alias } = await tx.account.findUniqueOrThrow({ where: { id: accountId }, select: { alias: true } });
      const balance = await wallet(tx, accountId);
      const recent = await tx.imageOrder.findMany({
        where: { accountId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 10
      });
      return { alias, ...balance, recent: recent.map(job => ({
        ...view(job), createdAt: job.createdAt.toISOString(), cost: job.cost
      })) };
    }, { isolationLevel: 'RepeatableRead' });
  }
}
