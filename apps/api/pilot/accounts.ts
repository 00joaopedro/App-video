import { UnauthorizedException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';

export const sessionSeconds = 12 * 3600;
const token = () => randomBytes(24).toString('hex');
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const denied = () => new UnauthorizedException('Convite ou sessão inválida. Solicite outro código.');

export class Accounts {
  constructor(private readonly db: PrismaClient) {}

  // Exclusivo do operador, sem rota HTTP. Um novo código revoga o anterior.
  async invite(alias: string) {
    if (!/^[a-z][a-z0-9_-]{2,31}$/.test(alias)) throw Error('Apelido inválido.');
    const code = token();
    const invitation = { inviteHash: digest(code), inviteUntil: new Date(Date.now() + 86400_000) };
    await this.db.$transaction(async tx => {
      const account = await tx.account.upsert({
        where: { alias }, update: invitation, create: { alias, ...invitation }
      });
      await tx.session.deleteMany({ where: { accountId: account.id } });
      // A emissão repetida nunca repõe saldo.
      if (!await tx.creditEntry.findFirst({ where: { accountId: account.id, kind: 'grant' } })) {
        await tx.creditEntry.create({
          data: { accountId: account.id, available: 10, reserved: 0, kind: 'grant' }
        });
      }
    });
    return code;
  }

  async login(code: unknown) {
    if (typeof code !== 'string' || !/^[0-9a-f]{48}$/.test(code)) throw denied();
    const secret = token();
    return this.db.$transaction(async tx => {
      const [user] = await tx.account.updateManyAndReturn({
        where: { inviteHash: digest(code), inviteUntil: { gt: new Date() } },
        data: { inviteHash: null, inviteUntil: null }, select: { id: true }
      });
      if (!user) throw denied();
      await tx.session.create({ data: {
        digest: digest(secret), accountId: user.id,
        expiresAt: new Date(Date.now() + sessionSeconds * 1000)
      } });
      return secret;
    });
  }

  async require(secret?: string) {
    if (!secret || !/^[0-9a-f]{48}$/.test(secret)) throw denied();
    const session = await this.db.session.findUnique({ where: { digest: digest(secret) } });
    if (!session || session.expiresAt.getTime() <= Date.now()) throw denied();
    return session.accountId;
  }

  async logout(secret?: string) {
    if (secret) await this.db.session.deleteMany({ where: { digest: digest(secret) } });
  }
}
