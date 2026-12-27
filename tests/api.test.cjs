const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../dist/apps/api/main');
const { SampleQueue, ttl, capacity } = require('../dist/apps/api/preview');
const { formats, maxPrompt, parseRequest } = require('../dist/packages/contracts/image');

const request = { prompt: 'luz suave', format: '1:1' };
const headers = { 'content-type': 'application/json', 'x-studio-access': 'teste-interno' };
let app, url;
before(async () => {
  app = await createApp('teste-interno');
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl();
});
after(async () => { await app?.close(); });
const send = (input, h = headers) => fetch(url + '/api/previews', { method: 'POST', headers: h, body: JSON.stringify(input) });

test('contrato preserva instruções, limites e três formatos', () => {
  for (const format of formats) {
    const input = { prompt: 'A'.repeat(maxPrompt), format };
    assert.deepEqual(parseRequest(input), input);
  }
  assert.equal(parseRequest({ ...request, prompt: '  R$ 10,00\nNão cortar.  ' }).prompt, 'R$ 10,00\nNão cortar.');
});

test('fila de amostra avança sem mudar o id, expira e recupera capacidade', () => {
  const queue = new SampleQueue();
  const job = queue.create(request, 0);
  assert.equal(job.status, 'queued');
  assert.equal(queue.read(job.id, 1500).status, 'processing');
  assert.deepEqual(queue.read(job.id, 3000), { ...job, status: 'completed' });
  for (let i = 1; i < capacity; i++) queue.create(request, 0);
  assert.throws(() => queue.create(request, 0), { status: 503 });
  assert.throws(() => queue.read(job.id, ttl), { status: 404 });
  assert.equal(queue.create(request, ttl).status, 'queued');
});

test('saúde e configuração não expõem o código', async () => {
  assert.deepEqual(await (await fetch(url + '/health')).json(), { ok: true, mode: 'sample' });
  assert.deepEqual(await (await fetch(url + '/api/session')).json(), { codeRequired: true });
  const html = await fetch(url);
  assert.match(html.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.doesNotMatch(await html.text(), /teste-interno/);
});

test('rede privada exige o código para enviar e para consultar', async () => {
  for (const value of ['', 'local', 'errado']) {
    assert.equal((await send(request, { ...headers, 'x-studio-access': value })).status, 401);
  }
  const res = await send(request);
  assert.equal(res.status, 201);
  const job = await res.json();
  assert.equal(job.mode, 'sample');
  assert.equal('prompt' in job, false);
  const endpoint = url + '/api/previews/' + job.id;
  assert.equal((await fetch(endpoint)).status, 401);
  assert.equal((await fetch(endpoint, { headers })).status, 200);
  assert.equal((await fetch(endpoint+'x', { headers })).status, 404);
});

test('rejeita entrada inválida, formato desconhecido, custos enviados pelo cliente e corpo excessivo', async () => {
  for (const patch of [{prompt:'  '}, {prompt:2}, {format:'4:3'}, {prompt:'a'.repeat(maxPrompt+1)}, {price:0}]) {
    assert.equal((await send({...request,...patch})).status, 400);
  }
  assert.equal((await send({...request,prompt:'a'.repeat(16000)})).status, 413);
});

test('pedidos concorrentes independentes não trocam formato ou id', async () => {
  const results = await Promise.all(formats.map(async format => (await send({...request, format})).json()));
  assert.equal(new Set(results.map(j => j.id)).size, formats.length);
  assert.deepEqual(results.map(j => j.format), formats);
});
