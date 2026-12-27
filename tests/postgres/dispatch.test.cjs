const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const { mkdtempSync, rmSync, readFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { once } = require('node:events');
const { execFileSync, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const sharp = require('sharp');
const WebSocket = require('ws');
const { PrismaClient } = require('@prisma/client');
const { createApp } = require('../../dist/apps/api/main');
const { Orders } = require('../../dist/apps/api/pilot/orders');
const { Worker, attemptsLimit } = require('../../dist/apps/api/pilot/worker');
const { Accounts } = require('../../dist/apps/api/pilot/accounts');
const { dispatch, loadDispatch } = require('../../dist/apps/api/pilot/dispatch');
const { maxUpload } = require('../../dist/apps/api/pilot/image');

const url = new URL(process.env.DATABASE_URL || 'invalid:');
if (process.env.PILOT_DB_CHECK !== '1' || !/^test_[0-9a-f]{32}$/.test(url.searchParams.get('schema') ?? '')) {
  throw Error('Use npm run test:db.');
}
const db = new PrismaClient();
const accounts = new Accounts(db);
const orders = new Orders(db,true);
const worker = new Worker(db);
const dir = mkdtempSync(join(tmpdir(),'pilot-tls-'));
const ca = join(dir,'ca.pem'), key = join(dir,'key.pem'), cert = join(dir,'cert.pem');
const token = randomBytes(32).toString('hex');
const input = { prompt:'ponte sobre o rio', format:'1:1' };
const create = (owner,prompt=input.prompt) => orders.submit(owner,{...input,prompt},randomUUID());
const expire = id => db.imageOrder.update({ where:{id},data:{leaseUntil:new Date(0)} });
const image = (width=768,height=768) => sharp({create:{width,height,channels:3,background:'#315433'}}).png().toBuffer();
let a,b,wsURL,server,app,png,session,other;
const connect = (suffix='',bearer=token) => new WebSocket(wsURL+suffix,{
  ca:readFileSync(ca), headers:{authorization:'Bearer '+bearer}, handshakeTimeout:4000
});

before(async () => {
  const ssl = (...args) => execFileSync('openssl',args,{cwd:dir,stdio:'ignore'});
  ssl('req','-x509','-newkey','rsa:2048','-nodes','-days','1','-keyout','ca.key','-out',ca,'-subj','/CN=Test CA');
  ssl('req','-newkey','rsa:2048','-nodes','-keyout',key,'-out','leaf.csr','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1');
  ssl('x509','-req','-in','leaf.csr','-CA',ca,'-CAkey','ca.key','-CAcreateserial','-days','1',
    '-copy_extensions','copy','-out',cert);
  server=await dispatch(db,{cert:readFileSync(cert),key:readFileSync(key),agents:[createHash('sha256').update(token).digest('hex')],port:0,host:'127.0.0.1'});
  wsURL='wss://127.0.0.1:'+server.port+'/v1/image';
  session=await accounts.login(await accounts.invite('fila01'));
  other=await accounts.login(await accounts.invite('fila02'));
  a=await accounts.require(session);
  b=await accounts.require(other);
  png=await image();
  app=await createApp(undefined,db,true);
  await app.listen(0,'127.0.0.1');
});
after(async () => {
  server?.close();
  await app?.close();
  await db.$disconnect();
  rmSync(dir,{force:true,recursive:true});
});

test('FIFO global entre contas e formatos, independente do horário, sem furar fila por reenvio',async()=>{
  const key=randomUUID();
  const first=await orders.submit(a,input,key);
  const second=await orders.submit(b,{...input,format:'9:16'},randomUUID());
  const third=await create(a);
  await db.imageOrder.updateMany({where:{engine:true},data:{createdAt:new Date(0)}});
  assert.equal((await orders.submit(a,input,key)).id,first.id);
  assert.equal(await worker.claim(),undefined);
  for (const job of [first,second,third]) {
    const task=await worker.claim('maquina01');
    assert.equal(task.id,job.id);
    assert.ok(await worker.finish(task,false));
  }
});

test('a máquina aguarda o primeiro bloqueado em vez de pular para o segundo',async()=>{
  const first=await create(a);
  const second=await create(b);
  let pending;
  await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT 1 FROM "ImageOrder" WHERE id=${first.id}::uuid FOR UPDATE`;
    pending=worker.claim('m1');
    const state=await Promise.race([pending.then(()=> 'pulou'),new Promise(r=>setTimeout(()=>r('esperou'),160))]);
    assert.equal(state,'esperou');
  });
  const one=await pending;
  assert.equal(one.id,first.id);
  assert.equal(await worker.claim('m1'),undefined);
  const two=await worker.claim('m2');
  assert.equal(two.id,second.id);
  await worker.finish(two,false);
  await worker.finish(one,false);
});

test('duas máquinas recebem só os dois mais antigos; queda mantém prioridade e invalida a entrega antiga',async()=>{
  const first=await create(b), second=await create(a), third=await create(b);
  const jobs=await Promise.all([worker.claim('m1'),worker.claim('m2')]);
  assert.deepEqual(new Set(jobs.map(x=>x.id)),new Set([first.id,second.id]));
  const old=jobs.find(x=>x.id===first.id);
  await expire(first.id);
  const retry=await worker.claim('m3');
  assert.equal(retry.id,first.id);
  assert.notEqual(old.lease,retry.lease);
  assert.equal(await worker.finish(old,true,png),false);
  assert.equal(await worker.finish({...retry,executor:'m4'},true,png),false);
  assert.equal((await worker.claim('m4')).id,third.id);
  for (const job of [first,second,third]) await expire(job.id);
  for (const job of [first,second,third]) {
    const lease=await worker.claim('cleanup');
    assert.equal(lease.id,job.id);
    await worker.finish(lease,false);
  }
});

test('limite de quedas devolve uma vez e não publica PNG',async()=>{
  const job=await create(a);
  for(let i=0;i<attemptsLimit;i++){
    const current=await worker.claim('m1');
    assert.equal(current.id,job.id);
    await expire(job.id);
  }
  const end=await worker.claim('m2');
  assert.equal(end.exhausted,true);
  assert.ok(await worker.finish(end,false));
  assert.equal(await worker.finish(end,false),false);
  assert.equal((await orders.summary(a)).available,10);
  assert.equal(await db.privateImage.count(),0);
});

test('sem credencial válida, consulta por cliente ou seleção por URL não recebem pedido',async()=>{
  assert.throws(()=>loadDispatch());
  for(const [suffix,bearer] of [['?user=alvo',token],['/lista',token],['','0'.repeat(64)]]){
    await assert.rejects(once(connect(suffix,bearer),'open'));
  }
});

test('WSS envia só o trabalho atribuído, não permite segunda conexão nem autoriza pular por comando',async()=>{
  const first=await create(a,'mais antigo'),next=await create(b,'mais novo');
  const ws=connect();
  await once(ws,'open');
  ws.send('ready:d1');
  const [data]=await once(ws,'message');
  assert.deepEqual(JSON.parse(data.toString()),{prompt:'mais antigo',width:768,height:768});
  await assert.rejects(once(connect(),'open'));
  ws.send(JSON.stringify({next:next.id}));
  await once(ws,'close');
  const row=await db.imageOrder.findUniqueOrThrow({where:{id:first.id}});
  assert.equal(await worker.claim(row.executor),undefined);
  assert.equal((await orders.read(b,next.id)).status,'queued');
  await expire(first.id);
  const retry=await worker.claim('outro');
  assert.equal(retry.id,first.id);
  await worker.finish(retry,false);
  await worker.finish(await worker.claim('outro'),false);
});

test('PNG inválido, truncado, excessivo ou de proporção errada não dá baixa; entrega válida é única',async()=>{
  const job=await create(a);
  const task=await worker.claim('privado');
  assert.equal(await worker.finish(task,true),false);
  for(const data of [Buffer.from('<svg/>'),png.subarray(0,55),await image(1024,576),Buffer.alloc(maxUpload+1)]){
    await assert.rejects(worker.finish(task,true,data));
  }
  assert.equal((await orders.summary(a)).reserved,1);
  const tagged=await sharp(png).withMetadata().png().toBuffer();
  const done=await Promise.all([worker.finish(task,true,tagged),worker.finish(task,true,tagged)]);
  assert.equal(done.filter(Boolean).length,1);
  const result=await orders.image(a,job.id);
  assert.equal((await sharp(result).metadata()).exif,undefined);
  await assert.rejects(orders.image(b,job.id),e=>e.status===404);
  assert.equal((await orders.summary(a)).available,9);
});

test('WSS → agente Rust real → motor de teste → PNG privado apenas para a sessão dona', {timeout:30000},async()=>{
  const base=(await app.getUrl())+'/api/previews';
  const response=await fetch(base,{method:'POST',headers:{cookie:'pilot_session='+session,
    'x-pilot':'1','content-type':'application/json','idempotency-key':randomUUID()},
    body:JSON.stringify({...input,format:'16:9'})});
  assert.equal(response.status,201);
  const job=await response.json();
  assert.equal(job.mode,'image');
  await promisify(execFile)(resolve('agent/target/debug/image-agent'+(process.platform==='win32'?'.exe':'')),['--once'],{
    timeout:18000,env:{...process.env,AGENT_CA:ca,AGENT_TOKEN:token,AGENT_URL:wsURL,
      ENGINE_PYTHON:process.env.TEST_PYTHON || 'python3', ENGINE_SCRIPT:resolve('tests/postgres/engine-stub.py')}
  });
  const path=base+'/'+job.id+'/image';
  for(const [auth,status] of [['',401],[other,404],[session,200]]){
    const result=await fetch(path,{headers:{cookie:'pilot_session='+auth}});
    assert.equal(result.status,status);
    if(status===200){
      assert.match(result.headers.get('cache-control'),/no-store/);
      const data=Buffer.from(await result.arrayBuffer());
      const meta=await sharp(data).metadata();
      assert.deepEqual([meta.width,meta.height,meta.format],[1024,576,'png']);
      assert.deepEqual([...(await sharp(data).raw().toBuffer()).subarray(0,3)],[20,40,175]);
    }
  }
});

test('HTTPS no navegador móvel: criar, atribuir, ver, baixar o PNG sem recorte e sair', {timeout:35000},async()=>{
  const {chromium}=require('@playwright/test');
  const api=await createApp(undefined,db,true,{cert:readFileSync(cert),key:readFileSync(key)});
  await api.listen(0,'127.0.0.1');
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
  try {
    // Certificado efêmero do servidor de testes. O agente sempre valida a CA, inclusive aqui.
    const page=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:360,height:800},isMobile:true,hasTouch:true});
    page.setDefaultTimeout(9500);
    const origin=await api.getUrl();
    await page.goto(origin);
    await page.locator('#invitation').fill(await accounts.invite('web_c'));
    await page.locator('#enter').click();
    await page.locator('#prompt').fill('floresta tropical');
    await page.getByRole('radio',{name:/9:16/}).check();
    await page.locator('#submit').click();
    await page.locator('#balance').filter({hasText:'1 em reserva'}).waitFor();
    await page.reload();
    await page.locator('#status').filter({hasText:'ordem de chegada'}).waitFor();
    await promisify(execFile)(resolve('agent/target/debug/image-agent'+(process.platform==='win32'?'.exe':'')),['--once'],{
      timeout:16000,env:{...process.env,AGENT_CA:ca,AGENT_TOKEN:token,AGENT_URL:wsURL,
        ENGINE_PYTHON:process.env.TEST_PYTHON || 'python3',ENGINE_SCRIPT:resolve('tests/postgres/engine-stub.py')}
    });
    await page.locator('#download').waitFor();
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
    const meta=await sharp(await download.path()).metadata();
    assert.deepEqual([meta.width,meta.height,meta.format],[576,1024,'png']);
    assert.equal(download.suggestedFilename(),'imagem.png');
    const imageURL=await page.locator('#stage img').getAttribute('src');
    await page.locator('#logout').click();
    await page.locator('#gate').waitFor();
    const denied=await page.request.get(new URL(imageURL,origin).href);
    assert.equal(denied.status(),401);
  } finally {await browser.close(); await api.close();}
});

test('estorno automático mesmo se a última máquina sumir e nenhuma outra conectar',async()=>{
  const user=await accounts.require(await accounts.login(await accounts.invite('desligado')));
  const job=await create(user);
  for(let i=0;i<attemptsLimit;i++){
    const current=await worker.claim('ultima');
    assert.equal(current.id,job.id);
    await expire(job.id);
  }
  const sweeps=await Promise.all([worker.refundAbandoned(),worker.refundAbandoned()]);
  assert.equal(sweeps.reduce((a,b)=>a+b),1);
  assert.equal((await orders.read(user,job.id)).status,'failed');
  assert.equal((await orders.summary(user)).available,10);
});

test('dois agentes em paralelo não recebem a mesma atribuição nem misturam amostras',async()=>{
  const sample=await new Orders(db).submit(b,input,randomUUID());
  const job=await create(b);
  const jobs=(await Promise.all([worker.claim('x'),worker.claim('y')])).filter(Boolean);
  assert.equal(jobs.length,1);
  assert.equal(jobs[0].id,job.id);
  const demo=await worker.claim();
  assert.equal(demo.id,sample.id);
  await worker.finish(demo,true);
  await worker.finish(jobs[0],false);
  await assert.rejects(orders.image(b,sample.id),e=>e.status===404);
});

test('D: conectar sem disponibilidade não reserva, não consome tentativa nem entrega prompt',async()=>{
  const id=await accounts.require(await accounts.login(await accounts.invite('carga_d')));
  const job=await create(id);
  for(const signal of [null, JSON.stringify({ready:true,format:'1:1'}),'ready:d1?next']){
    const ws=connect();
    await once(ws,'open');
    const closed=once(ws,'close');
    if(signal) ws.send(signal);
    else { await new Promise(done=>setTimeout(done,120)); ws.close(); }
    await closed;
    const row=await db.imageOrder.findUniqueOrThrow({where:{id:job.id}});
    assert.deepEqual([row.status,row.attempts,row.executor],['queued',0,null]);
  }
  const ws=connect();
  await once(ws,'open');
  ws.send('ready:d1');
  await once(ws,'message');
  ws.send(png);
  await once(ws,'close');
  assert.equal((await orders.read(id,job.id)).status,'completed');
});

test('D: triagem e limite antes da reserva; reenvio legítimo mesmo com três pendentes',async()=>{
  const user=await accounts.require(await accounts.login(await accounts.invite('limite_d')));
  for(const request of ['abc@example.org','cpf: 123.456.789-01','https://example.org','token: segredo']){
    await assert.rejects(create(user,request),e=>e.status===400);
  }
  assert.equal((await orders.summary(user)).available,10);
  const key=randomUUID();
  const first=await orders.submit(user,input,key);
  await Promise.all([create(user),create(user)]);
  await assert.rejects(create(user),e=>e.status===409);
  assert.equal((await orders.submit(user,input,key)).id,first.id);
  assert.equal((await orders.summary(user)).reserved,3);
  for(let i=0;i<3;i++) await worker.finish(await worker.claim('d1'),false);
});

test('D: expurgo remove texto e arquivo, não apaga saldo, não mexe na fila nem duplica cobrança',async()=>{
  const {purge}=require('../../dist/apps/api/pilot/care');
  const user=await accounts.require(await accounts.login(await accounts.invite('prazo_d')));
  const key=randomUUID();
  const first=await orders.submit(user,input,key);
  await worker.finish(await worker.claim('d1'),true,png);
  const next=await create(user);
  assert.equal(await purge(db),0);
  await db.imageOrder.update({where:{id:first.id},data:{createdAt:new Date(0),finishedAt:new Date(1000)}});
  assert.equal(await purge(db),1);
  assert.equal(await purge(db),0);
  assert.equal((await orders.read(user,first.id)).expired,true);
  assert.equal((await db.imageOrder.findUniqueOrThrow({where:{id:first.id}})).prompt,'[expirado]');
  await assert.rejects(orders.image(user,first.id),e=>e.status===404);
  await assert.rejects(orders.submit(user,input,key),e=>e.status===409);
  assert.equal((await orders.summary(user)).available,8);
  assert.equal((await orders.read(user,next.id)).status,'queued');
  await worker.finish(await worker.claim('d1'),false);
});

test('D: relatório agregado do motor sem dados individuais e sem presumir custo zero',async()=>{
  const {stats,estimate}=require('../../dist/apps/api/pilot/metrics');
  const user=await accounts.require(await accounts.login(await accounts.invite('metrica_d')));
  const summary=await stats(db,{});
  assert.equal(summary.estimatedBRL,null);
  const job=await create(user);
  const attempt=await worker.claim('medicao');
  await worker.finish(attempt,true,png);
  const report=await stats(db,{PILOT_BRL_PER_ATTEMPT:'0.03',PILOT_ALERT_BRL:'0.03'});
  assert.equal(report.attempts,summary.attempts+1);
  assert.equal(report.completed,summary.completed+1);
  assert.equal(report.alert,true);
  for(const data of [job.id,user,input.prompt,'medicao']) assert.ok(!JSON.stringify(report).includes(data));
  assert.deepEqual(estimate(3,{PILOT_BRL_PER_ATTEMPT:'0.03',PILOT_ALERT_BRL:'0.10'}),{estimatedBRL:0.09,alert:false});
  assert.throws(()=>estimate(3,{PILOT_ALERT_BRL:'10'}));
});

test('E: 100 pedidos no motor via API e WSS, três formatos, reconfirmação, isolamento e relatório', {timeout:120000}, async()=>{
  const {review,cohort}=require('../../dist/apps/api/pilot/review');
  const {dimensions}=require('../../dist/apps/api/pilot/image');
  await assert.rejects(review(db,'fila01'));
  const run='e_volume01';
  const cookies=await Promise.all(cohort(run).map(async name=>'pilot_session='+await accounts.login(await accounts.invite(name))));
  assert.equal((await review(db,run)).technicalCheck,'pendente');
  const url=(await app.getUrl())+'/api/previews';
  const formats=Object.keys(dimensions);
  const agents=Array.from({length:4},()=>randomBytes(32).toString('hex'));
  const channel=await dispatch(db,{cert:readFileSync(cert),key:readFileSync(key),
    agents:agents.map(k=>createHash('sha256').update(k).digest('hex')),port:0,host:'127.0.0.1'});
  const seen=new Set();
  async function render(secret) {
    const ws=new WebSocket(wsURL.replace(new URL(wsURL).port,String(channel.port)),{
      ca:readFileSync(ca),headers:{authorization:'Bearer '+secret},handshakeTimeout:5000});
    try {
      await once(ws,'open');
      ws.send('ready:d1');
      const [raw]=await once(ws,'message');
      const job=JSON.parse(raw.toString());
      const n=Number(job.prompt.split(' ').pop());
      assert.ok(Number.isInteger(n)&&n>=0&&n<100&&!seen.has(n));
      seen.add(n);
      assert.deepEqual([job.width,job.height],dimensions[formats[n%3]]);
      const png=await sharp({create:{width:job.width,height:job.height,channels:3,background:{r:n,g:40,b:75}}}).png().toBuffer();
      const closed=once(ws,'close');
      ws.send(png);
      assert.equal((await closed)[0],1000);
    } finally { ws.terminate(); }
  }
  try {
    for(let batch=0;batch<10;batch++){
      const jobs=await Promise.all(cookies.map(async(cookie,j)=>{
        const index=batch*10+j;
        const payload={method:'POST',headers:{cookie,'x-pilot':'1','content-type':'application/json',
          'idempotency-key':randomUUID()},body:JSON.stringify({prompt:'cubo de teste '+index,format:formats[index%3]})};
        const [first,retry]=await Promise.all([fetch(url,payload),fetch(url,payload)]);
        assert.deepEqual([first.status,retry.status],[201,201]);
        const job=await first.json();
        assert.equal(job.id,(await retry.json()).id);
        return {job,cookie,index};
      }));
      for(let i=0;i<10;i+=4) await Promise.all(agents.slice(0,Math.min(4,10-i)).map(render));
      await Promise.all(jobs.map(async({job,cookie,index})=>{
        const path=url+'/'+job.id+'/image';
        assert.equal((await fetch(path,{headers:{cookie:cookies[(index+1)%10]}})).status,404);
        const response=await fetch(path,{headers:{cookie}});
        assert.equal(response.status,200);
        const {data,info}=await sharp(Buffer.from(await response.arrayBuffer())).raw().toBuffer({resolveWithObject:true});
        assert.deepEqual([info.width,info.height],dimensions[formats[index%3]]);
        assert.equal(data[0],index);
      }));
    }
    assert.equal(seen.size,100);
    const report=await review(db,run);
    assert.deepEqual(report.blockers,[]);
    assert.deepEqual([report.orders,report.files,report.retries,report.ledgerErrors],[100,100,0,0]);
    assert.equal(report.technicalCheck,'consistente');
    assert.ok(report.elapsedIncludingQueue.p95_s>=report.elapsedIncludingQueue.p50_s);
    assert.doesNotMatch(JSON.stringify(report),/cubo|volume01|prompt|token|digest|session/);
    for(const c of cookies){
      const user=await accounts.require(c.split('=')[1]);
      const totals=await orders.summary(user);
      assert.deepEqual([totals.available,totals.reserved],[0,0]);
    }
    // Arquivo indisponível e extrato incoerente nunca geram parecer positivo.
    const user=await accounts.require(cookies[0].split('=')[1]);
    const id=(await orders.summary(user)).recent[0].id;
    await db.privateImage.delete({where:{orderId:id}});
    await assert.rejects(db.creditEntry.updateMany({where:{orderId:id,kind:'settle'},data:{reserved:0}}));
    const bad=await review(db,run);
    assert.equal(bad.technicalCheck,'pendente');
    assert.deepEqual([bad.files,bad.ledgerErrors],[99,0]);
  } finally {channel.close();}
});

test('E: cliente móvel perde a rede, retoma sem POST e recebe a imagem gerada com a aba fechada', {timeout:48000},async()=>{
  const {chromium}=require('@playwright/test');
  const api=await createApp(undefined,db,true,{cert:readFileSync(cert),key:readFileSync(key)});
  await api.listen(0,'127.0.0.1');
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
  const ctx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:360,height:780},isMobile:true,hasTouch:true});
  try {
    const page=await ctx.newPage();
    const origin=await api.getUrl();
    let posts=0;
    ctx.on('request',req=>{if(req.method()==='POST' && req.url().endsWith('/api/previews')) posts++;});
    await page.goto(origin);
    const manifest=await page.request.get(new URL('/app.webmanifest',origin).href);
    assert.equal((await manifest.json()).display,'standalone');
    for(const n of [192,512]){
      const icon=await page.request.get(new URL('/icon-'+n+'.png',origin).href);
      assert.equal((await sharp(await icon.body()).metadata()).width,n);
    }
    await page.locator('#invitation').fill(await accounts.invite('cliente_e'));
    await page.locator('#enter').click();
    await page.locator('#prompt').fill('uma caixa azul');
    await page.locator('#submit').click();
    await page.locator('#balance').filter({hasText:'1 em reserva'}).waitFor({timeout:7000});
    await ctx.setOffline(true);
    await page.locator('#status').filter({hasText:'Sem rede'}).waitFor({timeout:8500});
    await ctx.setOffline(false);
    await page.locator('#status').filter({hasText:'Aguardando máquina'}).waitFor({timeout:8500});
    await page.locator('#later').click();
    await page.locator('#status').filter({hasText:'acompanhe pelo histórico'}).waitFor();
    await page.locator('#submit:enabled').waitFor();
    assert.equal(await page.locator('#prompt').inputValue(),'');
    await page.close();
    // Não há aba aberta nem JS do cliente. A API e o agente continuam.
    await promisify(execFile)(resolve('agent/target/debug/image-agent'+(process.platform==='win32'?'.exe':'')),['--once'],{
      timeout:16000,env:{...process.env,AGENT_CA:ca,AGENT_TOKEN:token,AGENT_URL:wsURL,
        ENGINE_PYTHON:process.env.TEST_PYTHON || 'python3',ENGINE_SCRIPT:resolve('tests/postgres/engine-stub.py')}
    });
    const resumed=await ctx.newPage();
    await resumed.goto(origin);
    await resumed.locator('#download').waitFor({timeout:8000});
    assert.equal(await resumed.locator('#recent button').count(),1);
    assert.match(await resumed.locator('#balance').textContent(),/9 disponíveis.+0 em reserva/);
    assert.equal(posts,1);
    assert.equal(await resumed.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('caixa azul')),false);
    await resumed.locator('#logout').click();
    await resumed.locator('#gate').waitFor();
  } finally {await browser.close();await api.close();}
});
