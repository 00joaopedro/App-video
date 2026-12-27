// Conferência local, somente leitura, sobre um lote identificado ANTES dos testes.
// Não inferir o modelo, aparelho ou qualidade a partir de um arquivo PNG.
import { PrismaClient } from '@prisma/client';
import { formats } from '../../../packages/contracts/image';

export function cohort(code: string) {
  if (!/^e_[a-z0-9]{3,16}$/.test(code)) throw Error('Código de bancada inválido.');
  return Array.from({length:10}, (_,i) => code + '_' + String(i+1).padStart(2,'0'));
}

function percentile(values: number[], p: number) {
  if (!values.length) return null;
  const seconds = [...values].sort((a,b)=>a-b);
  return Math.round(seconds[Math.ceil(p*seconds.length)-1]*100)/100;
}

export async function review(db: PrismaClient, code: string) {
  const aliases = cohort(code);
  // Nunca limitar aos 100 últimos sucessos: incluir erros, reservas presas e amostras.
  const users = await db.account.findMany({
    where:{alias:{in:aliases}},
    select:{orders:{select:{
      engine:true, cost:true, status:true, attempts:true, format:true,
      createdAt:true, finishedAt:true, purgedAt:true, result:{select:{digest:true}},
      entries:{select:{kind:true, available:true, reserved:true}}
    }}}
  });
  const jobs = users.flatMap(user=>user.orders);
  const completed = jobs.filter(j=>j.status==='completed');
  const processing = jobs.filter(j=>j.status==='processing'||j.status==='queued');
  const failed = jobs.filter(j=>j.status==='failed');
  const invalid = jobs.filter(j=>{
    const has = (kind:string, a:number, r:number) => j.entries.some(e=>
        e.kind===kind && e.available===a && e.reserved===r);
    if (j.cost!==1 || !has('reserve',-1,1)) return true;
    if (j.status==='completed') return j.entries.length!==2 || !has('settle',0,-1);
    if (j.status==='failed') return j.entries.length!==2 || !has('refund',1,-1);
    return j.entries.length!==1;
  });
  const files = completed.filter(j=>j.result && !j.purgedAt);
  const durations = completed.flatMap(j=>j.finishedAt && j.finishedAt>=j.createdAt ?
    [(j.finishedAt.getTime()-j.createdAt.getTime())/1000] : []);
  const byFormat = formats.map(format=>{
    const rows=completed.filter(j=>j.format===format);
    return { format, count:rows.length };
  });
  const blockers: string[] = [];
  if (users.length!==10 || users.some(u=>u.orders.length!==10)) blockers.push('São necessárias dez contas de bancada com dez pedidos cada.');
  if (jobs.some(j=>!j.engine)) blockers.push('O lote mistura o modo de amostra.');
  if (processing.length || failed.length) blockers.push('Há pendências ou falhas. Revise antes de repetir o lote.');
  if (invalid.length) blockers.push('Há divergências na reserva, conclusão ou devolução.');
  if (files.length!==completed.length || new Set(files.map(j=>j.result!.digest)).size!==files.length)
    blockers.push('Faltam arquivos privados ou existem resultados idênticos. Confira antes de aprovar.');
  if (durations.length!==completed.length || completed.some(j=>j.attempts<1 || j.attempts>3))
    blockers.push('Tempo ou tentativas inconsistentes.');
  if (byFormat.some(f=>f.count<30)) blockers.push('Concluir pelo menos 30 imagens de cada formato.');
  return {
    scope:'Somente consistência técnica. Não comprova IA, GPU, qualidade ou autorização para vídeo.',
    orders:jobs.length, pending:processing.length, completed:completed.length, failed:failed.length,
    retries:jobs.reduce((n,j)=>n+Math.max(0,Math.min(j.attempts,3)-1),0),
    ledgerErrors:invalid.length, files:files.length, byFormat,
    elapsedIncludingQueue:{p50_s:percentile(durations,.50),p95_s:percentile(durations,.95)},
    blockers, technicalCheck: blockers.length ? 'pendente' : 'consistente'
  };
}

if (require.main === module) {
  const db=new PrismaClient();
  review(db, process.argv[2] ?? '').then(result=>{
    console.log(JSON.stringify(result,null,2));
    if (result.blockers.length) process.exitCode=2;
  }).catch(()=>{
    console.error('Confira o banco privado e o código do lote (ex.: e_bancada01).');
    process.exitCode=1;
  }).finally(()=>db.$disconnect());
}
