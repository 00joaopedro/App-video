import { BadRequestException } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';

export const keepDays = 7;

// Triagem mínima dos testes próprios, não classificador de conteúdo nem garantia de anonimato.
export function screen(prompt: string) {
  if (/[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b|\b(?:senha|password|token|cpf|api[_ -]?key)\s*[:=]|\b(?:https?|file):\/\//i.test(prompt)) {
    throw new BadRequestException('Piloto privado: retire dados pessoais, links ou credenciais.');
  }
}

// Só após a entrega ou a falha. Nunca apagar a linha do pedido nem o extrato.
// Limitar o lote para não monopolizar o banco durante outras gerações.
export async function purge(db: PrismaClient) {
  return db.$transaction(async tx => {
    const rows = await tx.$queryRaw<{id:string}[]>`
      SELECT id FROM "ImageOrder" WHERE "purgedAt" IS NULL
      AND status IN ('completed','failed') AND "finishedAt" < now() - make_interval(days => ${keepDays}::int)
      ORDER BY "finishedAt" LIMIT 100 FOR UPDATE SKIP LOCKED`;
    if (!rows.length) return 0;
    const ids=rows.map(row => row.id);
    await tx.privateImage.deleteMany({ where:{ orderId:{ in:ids } } });
    const updated=await tx.imageOrder.updateMany({ where:{id:{in:ids}}, data:{prompt:'[expirado]',purgedAt:new Date()} });
    return updated.count;
  });
}
