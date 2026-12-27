const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { createApp } = require('../../dist/apps/api/main');
const { Accounts } = require('../../dist/apps/api/pilot/accounts');
const { Orders } = require('../../dist/apps/api/pilot/orders');
const { Worker, attemptsLimit } = require('../../dist/apps/api/pilot/worker');

// Impedir que o arquivo seja disparado contra o banco do piloto por engano.
const target = new URL(process.env.DATABASE_URL || 'invalid:');
if (process.env.PILOT_DB_CHECK !== '1' || !/^test_[0-9a-f]{32}$/.test(target.searchParams.get('schema') || '')) {
  throw Error('Use npm run test:db para criar o schema descartável.');
}
const db = new PrismaClient();
const accounts = new Accounts(db);
const orders = new Orders(db);
const worker = new Worker(db);
const body = { prompt: 'rio azul', format:'9:16' };
let server, url;
const account = async alias => accounts.require(await accounts.login(await accounts.invite(alias)));
const call = (path, cookie = '', input, key = randomUUID()) => fetch(url + '/api/' + path, {
  method: input ? 'POST' : 'GET',
  headers: { cookie, 'x-pilot': '1', 'content-type':'application/json', 'idempotency-key':key },
  body: input && JSON.stringify(input)
});
const login = async alias => {
  const result = await call('login', '', { code: await accounts.invite(alias) });
  assert.equal(result.status,201);
  const header = result.headers.get('set-cookie');
  assert.match(header,/HttpOnly/i);
  assert.match(header,/SameSite=Strict/i);
  return header.split(';')[0];
};

async function open() {
  server = await createApp(undefined, db);
  await server.listen(0,'127.0.0.1');
  url = await server.getUrl();
}
before(open);
after(async () => { await server?.close(); await db.$disconnect(); });

test('convite único mesmo em corrida, vencimento, reemissão e revogação', async () => {
  const code = await accounts.invite('teste01');
  const result = await Promise.allSettled([accounts.login(code), accounts.login(code)]);
  assert.equal(result.filter(r => r.status==='fulfilled').length, 1);
  const token = result.find(r=>r.status==='fulfilled').value;
  const id = await accounts.require(token);
  const fresh = await accounts.invite('teste01');
  await assert.rejects(accounts.require(token),{status:401});
  await db.account.update({where:{id},data:{inviteUntil:new Date(0)}});
  await assert.rejects(accounts.login(fresh),{status:401});
  const next = await accounts.login(await accounts.invite('teste01'));
  assert.equal(await accounts.require(next),id);
  assert.equal((await orders.summary(id)).available,10);
  await db.session.updateMany({where:{accountId:id},data:{expiresAt:new Date(0)}});
  await assert.rejects(accounts.require(next),{status:401});
});

test('sem cadastro público, sem atalho local, rejeita alteração sem cabeçalho e logout invalida sessão', async () => {
  assert.equal((await call('account','',undefined)).status,401);
  assert.equal((await call('previews','',body)).status,401);
  assert.equal((await call('register','',{alias:'foo'})).status,404);
  const alice = await login('teste02');
  assert.equal((await fetch(url+'/api/logout',{method:'POST',headers:{cookie:alice}})).status,403);
  assert.equal((await call('previews',alice,{...body,price:0})).status,400);
  assert.equal((await call('previews',alice,body,'abc')).status,400);
  assert.equal((await call('logout',alice,{})).status,201);
  assert.equal((await call('account',alice)).status,401);
});

test('HTTP: isola donos, não expõe texto ou token interno e retoma após reinício', async () => {
  const a = await login('alice'), b = await login('bruno');
  const key = randomUUID();
  const job = await (await call('previews',a,body,key)).json();
  assert.ok(job.id);
  assert.equal((await call('previews/'+job.id,b)).status,404);
  assert.equal((await call('previews/xxx',a)).status,404);
  assert.equal((await call('previews/'+job.id+'/finish',a,{})).status,404);
  assert.deepEqual((await (await call('account',b)).json()).recent,[]);
  await server.close();
  await db.$disconnect();
  await open();
  const repeated = await (await call('previews',a,body,key)).json();
  assert.equal(repeated.id,job.id);
  assert.equal((await call('previews/'+job.id,a)).status,200);
  const summary = await (await call('account',a)).json();
  assert.equal(summary.reserved,1);
  assert.equal(summary.available,9);
  assert.equal(summary.recent.length,1);
  assert.doesNotMatch(JSON.stringify(summary),/rio azul|requestKey|inviteHash|lease/);
  const attempt = await worker.claim();
  assert.equal(attempt.id,job.id);
  await worker.finish(attempt,true);
  assert.equal((await (await call('previews/'+job.id,a)).json()).status,'completed');
});

test('mesma chave em paralelo reserva uma vez; conteúdo divergente conflita; escopo é por conta', async () => {
  const id = await account('simultaneo');
  const key = randomUUID();
  const jobs = await Promise.all(Array.from({length:5},()=>orders.submit(id,body,key)));
  assert.equal(new Set(jobs.map(j=>j.id)).size,1);
  await assert.rejects(orders.submit(id,{...body,prompt:'outro'},key),{status:409});
  const other = await account('outra');
  assert.notEqual((await orders.submit(other,body,key)).id,jobs[0].id);
  assert.equal((await orders.summary(id)).available,9);
  const [one,two,none] = await Promise.all([worker.claim(), worker.claim(), worker.claim()]);
  const active = [one,two,none].filter(Boolean);
  assert.equal(new Set(active.map(a=>a.id)).size,2);
  assert.equal(active.length,2);
  await Promise.all(active.map(a=>worker.finish(a,true)));
});

test('concorrência pelo último crédito não permite saldo negativo; confirmação repetida não cobra duas vezes', async () => {
  const id = await account('saldo');
  for (let i=0;i<9;i++) await orders.submit(id,body,randomUUID());
  const key = randomUUID();
  const race = await Promise.allSettled([orders.submit(id,body,key), orders.submit(id,body,randomUUID())]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(race.find(r=>r.status==='rejected').reason.status,409);
  const balance = await orders.summary(id);
  assert.deepEqual([balance.available,balance.reserved,balance.recent.length],[0,10,10]);
  const job = await db.imageOrder.findFirstOrThrow({where:{accountId:id}});
  assert.equal((await orders.submit(id,body,job.requestKey)).id,job.id);
  for (let i=0;i<10;i++) {
    const attempt = await worker.claim();
    const result = await Promise.all([worker.finish(attempt,true), worker.finish(attempt,true)]);
    assert.equal(result.filter(Boolean).length,1);
  }
  assert.equal((await orders.summary(id)).reserved,0);
  assert.equal(await db.creditEntry.count({where:{accountId:id}}),21);
});

test('prazo vencido impede resultado tardio, troca de executor e estorno único no limite', async () => {
  const id = await account('retomada');
  const job = await orders.submit(id,body,randomUUID());
  for(let i=0;i<attemptsLimit;i++) {
    const attempt = await new Worker(db).claim();
    assert.equal(attempt.exhausted,false);
    assert.equal(await worker.claim(),undefined);
    await db.imageOrder.update({where:{id:job.id},data:{leaseUntil:new Date(0)}});
    assert.equal(await worker.finish(attempt,true),false);
  }
  const last = await worker.claim();
  assert.equal(last.exhausted,true);
  assert.equal(await worker.finish(last,true),true);
  assert.equal(await worker.finish(last,false),false);
  assert.equal((await orders.read(id,job.id)).status,'failed');
  const summary = await orders.summary(id);
  assert.deepEqual([summary.available,summary.reserved],[10,0]);
  assert.equal(await db.creditEntry.count({where:{accountId:id,kind:'refund'}}),1);
});

test('conclusão e estorno concorrentes são mutuamente exclusivos; extrato não pode ser alterado', async () => {
  const id = await account('estorno');
  const order = await orders.submit(id,body,randomUUID());
  const attempt = await worker.claim();
  const results = await Promise.all([worker.finish(attempt,false), worker.finish(attempt,true)]);
  assert.equal(results.filter(Boolean).length,1);
  const {available,reserved} = await orders.summary(id);
  const result = await orders.read(id,order.id);
  assert.deepEqual([available,reserved],[result.status==='failed'?10:9,0]);
  const row = await db.creditEntry.findFirstOrThrow({where:{accountId:id}});
  await assert.rejects(db.creditEntry.update({where:{id:row.id},data:{available:99}}));
  await assert.rejects(db.creditEntry.delete({where:{id:row.id}}));
  assert.equal(await db.creditEntry.count({where:{accountId:id}}),3);
});

test('falha simulada na gravação da reserva reverte o pedido inteiro', async () => {
  const id = await account('reversao');
  const key = randomUUID();
  await db.$executeRawUnsafe('ALTER TABLE "CreditEntry" ADD CONSTRAINT test_no_new_reserve CHECK (kind <> \'reserve\') NOT VALID');
  try {
    await assert.rejects(orders.submit(id,body,key), /test_no_new_reserve/);
    assert.equal(await db.imageOrder.count({where:{accountId:id}}),0);
    assert.equal((await orders.summary(id)).available,10);
  } finally {
    await db.$executeRawUnsafe('ALTER TABLE "CreditEntry" DROP CONSTRAINT test_no_new_reserve');
  }
  await orders.submit(id,body,key);
  const attempt = await worker.claim();
  assert.equal(await worker.finish(attempt,true),true);
});

test('falha no extrato não conclui o pedido sem lançar a baixa', async () => {
  const id = await account('reversao2');
  const job = await orders.submit(id,body,randomUUID());
  const attempt = await worker.claim();
  await db.$executeRawUnsafe('ALTER TABLE "CreditEntry" ADD CONSTRAINT test_no_settle CHECK (kind <> \'settle\') NOT VALID');
  try {
    await assert.rejects(worker.finish(attempt,true), /test_no_settle/);
    assert.equal((await orders.read(id,job.id)).status,'processing');
    assert.equal((await orders.summary(id)).reserved,1);
  } finally {
    await db.$executeRawUnsafe('ALTER TABLE "CreditEntry" DROP CONSTRAINT test_no_settle');
  }
  assert.equal(await worker.finish(attempt,true),true);
  assert.equal((await orders.summary(id)).reserved,0);
});

test('sem banco configurado não há substituição silenciosa por fila local', async () => {
  const {connectPilot} = require('../../dist/apps/api/pilot/module');
  const prev = process.env.DATABASE_URL;
  try {
    delete process.env.DATABASE_URL;
    await assert.rejects(connectPilot(), /DATABASE_URL/);
    process.env.DATABASE_URL = 'postgresql://127.0.0.1:1/absent?connect_timeout=1';
    await assert.rejects(connectPilot(), {status:503});
  } finally { process.env.DATABASE_URL = prev; }
});

test('pedido malformado ou com saldo e status forjados não reserva crédito', async () => {
  const cookie = await login('invalido');
  for (const patch of [{ prompt: 'x\u0000y' },{ prompt:'\ud800' },{ cost:-1 },{ status:'completed' },{ accountId: randomUUID() }]) {
    assert.equal((await call('previews',cookie,{ ...body, ...patch })).status,400);
  }
  const summary = await (await call('account',cookie)).json();
  assert.deepEqual([summary.available,summary.reserved,summary.recent.length],[10,0,0]);
});

test('resultado da primeira tentativa continua inválido mesmo após uma nova reserva de execução', async () => {
  const id = await account('atrasado');
  const job = await orders.submit(id,body,randomUUID());
  const old = await worker.claim();
  await db.imageOrder.update({where:{id:job.id},data:{leaseUntil:new Date(0)}});
  const current = await worker.claim();
  assert.notEqual(old.lease,current.lease);
  assert.equal(await worker.finish(old,true),false);
  assert.equal((await orders.summary(id)).reserved,1);
  assert.equal(await worker.finish(current,true),true);
  assert.equal((await orders.summary(id)).reserved,0);
});

test('D: 100 pedidos em 10 contas e 4 consumidores concorrentes, sem entrega ou crédito duplo', {timeout:60000}, async()=>{
  const users=await Promise.all(Array.from({length:10},(_,i)=>account('volume_d_'+i)));
  const pending=[];
  for(let batch=0;batch<10;batch++){
    const slice=await Promise.all(users.map(id=>orders.submit(id,body,randomUUID())));
    pending.push(...slice.map(item=>item.id));
  }
  const ledger=await db.imageOrder.findMany({
    where:{id:{in:pending}}, select:{id:true},orderBy:{ticket:'asc'}
  });
  assert.equal(ledger.length,100);
  for(let pos=0;pos<100;pos+=4) {
    const jobs=await Promise.all(Array.from({length:4},()=>worker.claim()));
    assert.deepEqual(new Set(jobs.map(j=>j.id)),new Set(ledger.slice(pos,pos+4).map(j=>j.id)));
    const done=await Promise.all(jobs.flatMap(job=>[worker.finish(job,true),worker.finish(job,true)]));
    assert.equal(done.filter(Boolean).length,4);
  }
  assert.equal(await db.creditEntry.count({where:{orderId:{in:pending},kind:'settle'}}),100);
  for(const id of users){
    const summary=await orders.summary(id);
    assert.deepEqual([summary.available,summary.reserved,summary.recent.length],[0,0,10]);
  }
});
