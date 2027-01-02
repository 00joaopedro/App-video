// Relatório local do operador. Sem rota pública, identificador, texto ou imagem.
import { PrismaClient } from '@prisma/client';

export function estimate(attempts: number, env: NodeJS.ProcessEnv) {
  const cost = env.PILOT_BRL_PER_ATTEMPT;
  const budget = env.PILOT_ALERT_BRL;
  if (!cost && !budget) return { estimatedBRL: null, alert: 'sem estimativa configurada' };
  const parse = (s: string | undefined) => {
    if (!s || !/^\d{1,8}(\.\d{1,6})?$/.test(s) || Number(s) <= 0) throw Error('Configuração de custo inválida');
    return Math.round(Number(s) * 1e6);
  };
  const value = parse(cost) * attempts;
  if (!Number.isSafeInteger(value)) throw Error('Estimativa fora da faixa do piloto');
  return { estimatedBRL: value / 1e6, alert: value >= parse(budget) };
}

export async function stats(db: PrismaClient, env: NodeJS.ProcessEnv) {
  const [result] = await db.$queryRaw<{ orders: number; attempts: number; pending: number; completed: number; failed: number; p95_s: number | null }[]>`
    SELECT count(*)::int AS orders, coalesce(sum(least(attempts,3)),0)::int AS attempts,
      count(*) FILTER (WHERE status IN ('queued','processing'))::int AS pending,
      count(*) FILTER (WHERE status='completed')::int AS completed,
      count(*) FILTER (WHERE status='failed')::int AS failed,
      percentile_disc(0.95) WITHIN GROUP (ORDER BY extract(epoch from ("finishedAt"-"createdAt"))::float8)
        FILTER (WHERE status='completed') AS p95_s
    FROM "ImageOrder" WHERE engine AND "createdAt" >= now() - interval '24 hours'`;
  return { ...result, ...estimate(result.attempts, env) };
}

if (require.main === module) {
  const db = new PrismaClient();
  stats(db, process.env).then(value => {
    console.log(JSON.stringify(value));
    if (value.alert === true) process.exitCode = 2;
  }).catch(() => {
    console.error('Confira banco e parâmetros locais de custo.');
    process.exitCode = 1;
  }).finally(() => db.$disconnect());
}
