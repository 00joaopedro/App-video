import type { AccountSummary, Preview } from '../../packages/contracts/image.js';

const labels = { queued: 'Na fila', processing: 'Em preparo', completed: 'Concluído', failed: 'Estornado' };
const byId = (id: string) => document.getElementById(id)!;
const button = (id: string) => byId(id) as HTMLButtonElement;
const invitation = byId('invitation') as HTMLInputElement;
const gate = byId('gate');
const wallet = byId('wallet');
const main = document.querySelector('main')!;
const notice = byId('notice');

function lock() {
  for (const image of document.querySelectorAll<HTMLImageElement>('.art')) image.removeAttribute('src');
  document.querySelectorAll('dialog[open]').forEach(dialog => (dialog as HTMLDialogElement).close());
  gate.hidden = false;
  wallet.hidden = main.hidden = true;
  byId('recent').replaceChildren();
  byId('balance').textContent = '';
  byId('alias').textContent = '';
  (byId('prompt') as HTMLTextAreaElement).value = '';
  byId('suggestion').hidden = true;
  byId('download').hidden = true;
}

export async function pilotRequest<T>(path: string, body?: string, requestKey?: string): Promise<T> {
  const res = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Pilot': '1',
      ...(requestKey && { 'Idempotency-Key': requestKey }) },
    body, signal: AbortSignal.timeout(8000)
  });
  if (res.status === 401) {
    lock();
    notice.textContent = 'Código ou sessão inválida. Peça um novo convite.';
    throw Error('Acesso expirado.');
  }
  if (res.status === 400) throw Error('Confira o formato e retire links, dados pessoais ou credenciais do texto.');
  if (res.status === 409) throw Error('Confira seu saldo e o histórico. A geração aceita até três pedidos ativos por conta.');
  if (res.status === 404) throw Error('Pedido não encontrado nesta conta.');
  if (!res.ok) throw Error('Servidor indisponível. Consulte o histórico antes de repetir o pedido.');
  return res.json();
}

// O mesmo envio pode ser repetido se a resposta do servidor não chegar.
// Não persistir o prompt no armazenamento do navegador.
let attempt: { body: string; key: string } | undefined;
function uuid() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(bytes, (n, i) => ([4,6,8,10].includes(i) ? '-' : '') + n.toString(16).padStart(2,'0')).join('');
}

export async function preview(path: string, body?: string) {
  if (body && attempt?.body !== body) attempt = { body, key: uuid() };
  const job = await pilotRequest<Preview>('previews' + path, body, attempt?.key);
  if (body) attempt = undefined;
  return job;
}

export async function loadAccount(open: (id: string) => void) {
  const account = await pilotRequest<AccountSummary>('account');
  byId('alias').textContent = '@' + account.alias;
  byId('balance').textContent = account.available + ' disponíveis · ' + account.reserved + ' em reserva';
  const rows = account.recent.map(job => {
    const item = document.createElement('button');
    item.type = 'button';
    const time = document.createElement('span');
    time.textContent = new Date(job.createdAt).toLocaleString('pt-BR', { day: '2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' });
    item.append(time, job.format + ' · ' + (job.expired ? 'Arquivo expirado' : labels[job.status]) + ' · ' + job.cost + ' cr.');
    item.disabled = Boolean(job.expired);
    item.onclick = () => open(job.id);
    return item;
  });
  byId('recent').replaceChildren(...rows);
  byId('empty').hidden = rows.length !== 0;
  return account;
}

export async function enter(open: (id: string) => void) {
  byId('sampleNote').hidden = true;
  byId('pilotNote').hidden = false;
  byId('cost').hidden = false;
  const signIn = byId('signin') as HTMLFormElement;
  signIn.onsubmit = async event => {
    event.preventDefault();
    button('enter').disabled = true;
    try {
      await pilotRequest('login', JSON.stringify({ code: invitation.value.trim() }));
      invitation.value = '';
      location.reload();
    } catch {
      notice.textContent ||= 'Não foi possível entrar. Recarregue e confira sua sessão.';
      button('enter').disabled = false;
    }
  };
  button('logout').onclick = async () => {
    try {
      await pilotRequest('logout', '{}');

      location.reload();
    } catch { byId('error').textContent = 'Não foi possível confirmar a saída. Tente novamente.'; }
  };
  const initial = await loadAccount(open);
  wallet.hidden = false;
  return initial.recent.find(job => !job.expired)?.id;
}
