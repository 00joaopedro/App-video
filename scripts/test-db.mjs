// Only run against a disposable local server. Never migrate/reset the operator's URL.
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { PrismaClient } from '@prisma/client';

const url = new URL(process.env.TEST_DATABASE_URL || 'invalid:');
if (!['postgresql:', 'postgres:'].includes(url.protocol) || !['localhost','127.0.0.1'].includes(url.hostname)
    || url.search || url.hash) throw Error('Defina TEST_DATABASE_URL para um PostgreSQL local descartável, sem parâmetros.');
const require = createRequire(import.meta.url);
const schema = 'test_' + randomUUID().replaceAll('-', '');
url.searchParams.set('schema', schema);
const env = { ...process.env, PILOT_DB_CHECK: '1', DATABASE_URL: url.href };
const db = new PrismaClient({ datasourceUrl: url.href });
const run = (...args) => execFileSync(process.execPath, args, { stdio: 'inherit', env });
try {
  execFileSync('cargo', ['build','--locked','--manifest-path','agent/Cargo.toml'], { stdio:'inherit', env });
  const cli = require.resolve('prisma/build/index.js');
  run(cli, 'migrate', 'deploy');
  run(cli, 'migrate', 'deploy');
  run('--test', 'tests/postgres/pilot.test.cjs');
  run('--test', 'tests/postgres/dispatch.test.cjs');
  if (process.env.REQUIRE_ANDROID_TEST === '1') run('--test', 'tests/postgres/android.test.cjs');
  run(require.resolve('@playwright/test/cli'), 'test', 'tests/e2e/pilot.spec.cjs');
} finally {
  // Nome gerado localmente, não fornecido pelo operador.
  try { await db.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE'); }
  finally { await db.$disconnect(); }
}
