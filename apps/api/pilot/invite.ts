import { PrismaClient } from '@prisma/client';
import { Accounts } from './accounts';

async function invite() {
  const alias = process.argv[2]?.trim().toLowerCase();
  if (!alias || !/^[a-z][a-z0-9_-]{2,31}$/.test(alias) || !process.env.DATABASE_URL) {
    throw Error('Configure DATABASE_URL e informe um apelido de 3–32 caracteres (a-z, 0-9, _ ou -, começando com letra).');
  }
  const db = new PrismaClient();
  try {
    const code = await new Accounts(db).invite(alias);
    console.log('Convite individual (uso único, 24 h). Não publique:', code);
  } finally { await db.$disconnect(); }
}
void invite().catch(() => {
  console.error('Confira a conexão, as migrações e o apelido. Ex.: npm run invite -- convidado01');
  process.exitCode = 1;
});
