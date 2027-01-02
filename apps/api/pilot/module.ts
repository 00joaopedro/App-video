import { Module, ServiceUnavailableException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { Accounts } from './accounts';
import { Orders } from './orders';
import { PilotController } from './controller';

export function pilotModule(db: PrismaClient, engine = false) {
  @Module({
    controllers: [PilotController],
    providers: [
      { provide: Accounts, useValue: new Accounts(db) },
      { provide: Orders, useValue: new Orders(db, engine) }
    ]
  })
  class PilotModule {}
  return PilotModule;
}

export async function connectPilot() {
  if (!process.env.DATABASE_URL) throw Error('O piloto exige DATABASE_URL.');
  const db = new PrismaClient();
  try {
    await db.account.count();
    await db.imageOrder.count();
    return db;
  } catch {
    await db.$disconnect();
    throw new ServiceUnavailableException('Confira a conexão e execute npm run db:deploy.');
  }
}
