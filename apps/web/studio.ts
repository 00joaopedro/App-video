import { enter, loadAccount, preview } from './pilot.js';
import { formats, maxPrompt, parseRequest, type Preview } from '../../packages/contracts/image.js';

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw Error(id);
  return node as T;
}
const form = element<HTMLFormElement>('request');
const prompt = element<HTMLTextAreaElement>('prompt');
const submit = element<HTMLButtonElement>('submit');
const access = element<HTMLInputElement>('access');
const organize = element<HTMLButtonElement>('refine');
const suggestion = element('suggestion');
const proposal = element('proposal');
const error = element('error');
const status = element('status');
const stage = element('stage');
const download = element<HTMLButtonElement>('download');
const key = 'sample-v1';
let pilot = false;
let engine = false;
function showArt(src = '/sample.svg') {
  for (const image of document.querySelectorAll<HTMLImageElement>('.art')) {
    if (src) image.src = src;
    else image.removeAttribute('src');
    image.style.visibility = src ? 'visible' : 'hidden';
    image.alt = src === '/sample.svg' ? 'Amostra' : 'Imagem do seu pedido';
  }
}

let pending = false;
let authorized = false;

prompt.maxLength = maxPrompt;
const labels = ['Quadrado', 'Paisagem', 'Retrato'];
formats.forEach((value, i) => {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.name = 'format';
  input.type = 'radio';
  input.value = value;
  input.checked = i === 0;
  const shape = document.createElement('span');
  shape.className = 'shape';
  const ratio = document.createElement('small');
  ratio.textContent = value;
  label.append(input, shape, labels[i], ratio);
  element('formats').append(label);
});

function update() {
  element('count').textContent = prompt.value.length + ' / ' + maxPrompt;
  suggestion.hidden = true;
  organize.disabled = !prompt.value.trim() || pending;
  submit.disabled = pending || !authorized;
  prompt.readOnly = pending;
  element<HTMLButtonElement>('example').disabled = pending;
  for (const radio of form.querySelectorAll<HTMLInputElement>('input[type=radio]')) radio.disabled = pending;
}
prompt.oninput = update;
element('example').onclick = () => {
  prompt.value = 'Um rio entre montanhas ao pôr do sol, em tons de laranja e verde, estilo pôster ilustrado.';
  update();
  prompt.focus();
};
organize.onclick = () => {
  const cleaned = prompt.value.trim().replace(/[ \t]+/g, ' ');
  proposal.textContent = /[.!?…]$/.test(cleaned) || cleaned.length >= maxPrompt ? cleaned : cleaned + '.';
  suggestion.hidden = false;
};
element('ignore').onclick = () => { suggestion.hidden = true; prompt.focus(); };
element('accept').onclick = () => {
  prompt.value = proposal.textContent ?? prompt.value;
  update();
  prompt.focus();
};

for (const [trigger, id] of [['about', 'help'], ['expand', 'viewer']]) {
  const dialog = element<HTMLDialogElement>(id);
  element(trigger).onclick = () => dialog.showModal();
  dialog.querySelector('button')!.onclick = () => dialog.close();
}

function crop(ratio: string) {
  for (const art of document.querySelectorAll<HTMLImageElement>('.art')) art.dataset.format = ratio;
}

download.onclick = async () => {
  try {
    const art = stage.querySelector('img')!;
    await art.decode();
    if (art.src.endsWith('/image')) {
      // Imagem privada já validada: não recortar nem reamostrar no download.
      const link = document.createElement('a');
      link.href = art.src;
      link.download = 'imagem.png';
      link.click();
      return;
    }
    const canvas = document.createElement('canvas');
    const [w, h] = art.dataset.format!.split(':').map(Number);
    canvas.width = w === 9 ? 576 : 1024;
    canvas.height = h === 9 ? 576 : 1024;
    const size = Math.min(canvas.width, canvas.height);
    canvas.getContext('2d')!.drawImage(art, (canvas.width-size)/2, (canvas.height-size)/2, size, size, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => {
      if (!blob) { error.textContent = 'Não foi possível salvar a amostra.'; return; }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'amostra.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    });
  } catch { error.textContent = 'Não foi possível carregar a imagem. Recarregue a página.'; }
};

async function api(path: string, body?: string): Promise<Preview> {
  if (pilot) return preview(path, body);
  const res = await fetch('/api/previews' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'x-studio-access': access.value.trim() || 'local' },
    body, signal: AbortSignal.timeout(8000)
  });
  if (res.status === 401) {
    sessionStorage.removeItem('access');
    throw Error('Confira o código exibido no notebook e tente de novo.');
  }
  if (res.status === 404) {
    sessionStorage.removeItem(key);
    throw Error('Este teste expirou. Inicie outro.');
  }
  if (!res.ok) throw Error('Não foi possível concluir o teste. Tente novamente mais tarde.');
  return res.json();
}

// Só consultar o pedido confirmado. A fila, não a aba, é responsável pelo trabalho.
const later = element<HTMLButtonElement>('later');
function waitVisible(delay: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    let timer = 0;
    const finish = () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('offline', wake);
      window.removeEventListener('pageshow', wake);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const wake = () => {
      clearTimeout(timer);
      if (signal.aborted) return finish();
      if (!navigator.onLine || document.hidden) {
        status.textContent = !navigator.onLine ? 'Sem rede · pedido salvo na fila' : 'Pedido salvo';
        return;
      }
      finish();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('offline', wake);
    window.addEventListener('pageshow', wake);
    signal.addEventListener('abort', finish);
    if (signal.aborted || !navigator.onLine || document.hidden || !delay) wake();
    else timer = window.setTimeout(wake, delay);
  });
}

async function checkImage(id: string, delay: number, signal: AbortSignal): Promise<Preview> {
  for (let attempt = 0; ; attempt++) {
    await waitVisible(delay,signal);
    signal.throwIfAborted();
    try {
      const result = await api('/' + encodeURIComponent(id));
      signal.throwIfAborted();
      return result;
    } catch (failure) {
      signal.throwIfAborted();
      if (!(failure instanceof TypeError || (failure instanceof Error && failure.name === 'TimeoutError'))) throw failure;
      if (attempt >= 3 && navigator.onLine && !document.hidden) throw failure;
      status.textContent = 'Reconectando · não reenvie o pedido';
      delay = Math.min(8000, 1000 * 2 ** attempt);
    }
  }
}

async function run(previous?: string) {
  if (pending) return;
  const request = parseRequest({ prompt: prompt.value, format: new FormData(form).get('format') });
  if (!previous && !request) {
    error.textContent = 'Escreva uma descrição para testar.';
    prompt.focus();
    return;
  }
  pending = true;
  update();
  error.textContent = '';
  download.hidden = true;
  showArt(engine ? '' : '/sample.svg');
  element('busy').hidden = false;
  element<HTMLButtonElement>('expand').disabled = true;
  const tracking = new AbortController();
  later.onclick = () => tracking.abort();
  status.textContent = 'Enviando…';
  try {
    let job = previous ? (engine ? await checkImage(previous,0,tracking.signal) : await api('/' + encodeURIComponent(previous))) : await api('', JSON.stringify(request));
    if (job.expired) throw Error('O arquivo expirou após sete dias.');
    if (pilot) {
      // A criação já foi confirmada. Uma falha no saldo não deve incentivar
      // outro POST; continuar a acompanhar o pedido conhecido.
      try { await loadAccount(reopen); }
      catch (e) { if (!element('gate').hidden) throw e; }
    }
    else {
      sessionStorage.setItem(key, job.id);
      sessionStorage.setItem('access', access.value.trim());
    }
    if (previous) {
      const options = form.querySelectorAll<HTMLInputElement>('input[type=radio]');
      for (const item of options) item.checked = item.value === job.format;
    }
    crop(job.format);
    if (!previous && matchMedia('(max-width: 800px)').matches) {
      stage.parentElement?.scrollIntoView({ block: 'nearest' });
    }
    for (let i = 0; job.status !== 'completed'; i++) {
      if (job.status === 'failed') throw Error('Teste interrompido. O crédito foi devolvido.');
      if (job.mode === 'sample' && i >= 20) throw Error('Tempo excedido. Recarregue para consultar o último pedido.');
      status.textContent = job.mode === 'image'
        ? (job.status === 'queued' ? 'Aguardando máquina · por ordem de chegada' : 'Gerando imagem…')
        : (job.status === 'queued' ? 'Na fila de teste…' : 'Preparando amostra…');
      if (job.mode === 'image') {
        later.hidden = false;
        job = await checkImage(job.id, i < 15 ? 2000 : i < 90 ? 5000 : 15000, tracking.signal);
      } else {
        await new Promise(resolve => setTimeout(resolve,450));
        job = await api('/' + job.id);
      }
    }
    later.hidden = true;
    if (job.mode === 'image') {
      showArt('/api/previews/' + encodeURIComponent(job.id) + '/image');
      await stage.querySelector('img')!.decode();
      status.textContent = 'Imagem pronta · ' + job.format;
    } else {
      showArt();
      status.textContent = 'Teste concluído · ' + job.format;
    }
    download.hidden = false;
  } catch (e) {
    if (tracking.signal.aborted && element('gate').hidden) {
      prompt.value = '';
      status.textContent = 'Pedido salvo · acompanhe pelo histórico';
      return;
    }
    status.textContent = engine ? 'Consulte seus pedidos' : 'Amostra';
    error.textContent = e instanceof TypeError || !(e instanceof Error) || e.name === 'TimeoutError'
      ? 'Sem resposta do servidor. Recarregue a página para retomar.' : e.message;
  } finally {
    later.hidden = true;
    later.onclick = null;
    if (error.textContent) error.scrollIntoView({ block: 'nearest' });
    if (pilot && element('gate').hidden && !tracking.signal.aborted) {
      try { await loadAccount(reopen); }
      catch { error.textContent ||= 'Não foi possível atualizar o saldo. Recarregue para conferir.'; }
    }
    pending = false;
    element('busy').hidden = true;
    element<HTMLButtonElement>('expand').disabled = download.hidden;
    update();
  }
}

form.onsubmit = event => { event.preventDefault(); void run(); };
function reopen(id: string) {
  if (!pending) {
    element('stage').parentElement?.scrollIntoView({ block: 'nearest' });
    void run(id);
  }
}

async function init() {
  try {
    const res = await fetch('/api/session', { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw Error();
    const session = await res.json();
    pilot = session.pilot === true;
    engine = pilot && session.engine === true;
    if (engine) {
      showArt('');
      element('status').textContent = 'Aguardando pedido';
      element<HTMLButtonElement>('expand').disabled = true;
      element('cost').textContent = '1 crédito de teste por imagem · sem valor em dinheiro';
      submit.lastChild!.textContent = 'Gerar imagem';
      element('modeNote').textContent = 'Após entrar na fila, o pedido continua mesmo com a tela fechada. Volte ao histórico para ver a imagem.';
      element('modeHelp').textContent = 'Uma máquina autorizada processa sua descrição. Apenas sua conta pode abrir o resultado pela plataforma. Use textos fictícios. Até três pedidos ativos por conta. Salve a imagem em até 7 dias.';
    }
    if (pilot) {
      const latest = await enter(reopen);
      document.querySelector('main')!.hidden = false;
      authorized = true;
      update();
      if (latest) await run(latest);
      return;
    }
    document.querySelector('main')!.hidden = false;
    const { codeRequired } = session;
    element('pair').hidden = !codeRequired;
    access.required = codeRequired;
    access.value = sessionStorage.getItem('access') ?? '';
    authorized = true;
    update();
    const previous = sessionStorage.getItem(key);
    if (previous && (!codeRequired || access.value)) await run(previous);
  } catch {
    if (element('gate').hidden) {
      element('gate').hidden = false;
      element('signin').hidden = true;
      element('notice').textContent = 'Não foi possível iniciar o teste. Recarregue a página.';
    }
  }
}
update();
void init();
