const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { createApp } = require('../../dist/apps/api/main');
const { Accounts } = require('../../dist/apps/api/pilot/accounts');
const { Worker } = require('../../dist/apps/api/pilot/worker');
const { mobileTLS } = require('../../dist/apps/api/pilot/mobile');

const url = new URL(process.env.DATABASE_URL || 'invalid:');
if (process.env.PILOT_DB_CHECK !== '1' || !/^test_[0-9a-f]{32}$/.test(url.searchParams.get('schema') || '')) {
  throw Error('Use npm run test:db');
}
test('E.1 · cliente Java contra API HTTPS, PostgreSQL e processamento de amostra', { timeout: 60000 }, async () => {
  const { pairing } = await import('../../scripts/mobile-pair.mjs');
  const temp = mkdtempSync(join(tmpdir(),'android-tls-'));
  const db = new PrismaClient();
  let app, stop, images, child;
  try {
    const cert = (tag) => {
      const env = { AGENT_CERT: join(temp, tag + '.crt'), AGENT_KEY: join(temp, tag + '.key') };
      execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-keyout',env.AGENT_KEY,
        '-out',env.AGENT_CERT,'-subj','/CN=Piloto','-addext','basicConstraints=critical,CA:FALSE',
        '-addext','subjectAltName=IP:127.0.0.1,IP:192.168.0.25'],{stdio:'ignore'});
      return env;
    };
    assert.throws(() => mobileTLS({}));
    const tls = mobileTLS(cert('a'));
    const other = readFileSync(cert('b').AGENT_CERT);
    for (const ip of ['192.168.0.26','8.8.8.8','::1','10.1.2.3/path','127.0.0.2'])
      assert.throws(() => pairing(ip,'3000',tls.cert));
    for (const port of ['0','65536','-1','3000/path']) assert.throws(() => pairing('192.168.0.25',port,tls.cert));
    assert.throws(() => pairing('192.168.0.25','3000',tls.cert,Date.now()+2*86400000));
    const file = pairing('192.168.0.25','3000',tls.cert);
    assert.deepEqual(Object.keys(file),['origin','certificate']);
    assert.equal(file.origin,'https://192.168.0.25:3000');
    assert.equal(new (require('node:crypto').X509Certificate)(Buffer.from(file.certificate,'base64')).ca,false);
    app = await createApp(undefined,db,false,tls);
    await app.listen(0,'127.0.0.1');
    const port = String(app.getHttpServer().address().port);
    stop = new Worker(db).start();
    const code = await new Accounts(db).invite('android_e1');
    const input = [JSON.stringify(pairing('127.0.0.1',port,tls.cert)),code,JSON.stringify(pairing('127.0.0.1',port,other))];
    const worker = new Worker(db);
    images = await createApp(undefined,db,true,tls);
    await images.listen(0,'127.0.0.1');
    const imgPort = String(images.getHttpServer().address().port);
    const imgCode = await new Accounts(db).invite('android_img');
    const fixture = await require('sharp')({create:{width:768,height:768,channels:3,background:'#257454'}}).png().toBuffer();
    child = spawn('bash',['android/tests/test.sh','online'],{timeout:40000});
    const exit = new Promise((resolve,reject) => {
      child.on('error',reject);
      child.on('close',resolve);
    });
    child.stderr.pipe(process.stderr);
    const lines = require('node:readline').createInterface({input:child.stdout});
    child.stdin.write(input.join('\n')+'\n');
    let result = false;
    for await (const line of lines) {
      if (line === 'Amostra finalizada') {
        child.stdin.write(['ok',JSON.stringify(pairing('127.0.0.1',imgPort,tls.cert)),imgCode,''].join('\n'));
      } else if (line === 'Imagem na fila') {
        const task = await worker.claim('teste-e1');
        assert.ok(task);
        assert.equal(await worker.finish(task,true,fixture),true);
        child.stdin.end('ok\n');
      } else if (line.startsWith('HTTPS')) result = true;
    }
    assert.equal(await exit,0);
    assert.ok(result);
  } finally {
    child?.kill();
    stop?.();
    await images?.close();
    await app?.close();
    await db.$disconnect();
    rmSync(temp,{recursive:true,force:true});
  }
});
