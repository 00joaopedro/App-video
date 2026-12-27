import { createServer } from 'node:https';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { PrismaClient } from '@prisma/client';
import { dimensions, maxUpload } from './image';
import { Worker } from './worker';

export type DispatchConfig = {
  cert: Buffer; key: Buffer; agents: string[]; port: number; host: string
};

export function loadDispatch(): DispatchConfig {
  const { AGENT_CERT, AGENT_KEY, AGENT_DIGESTS, AGENT_PORT, AGENT_BIND } = process.env;
  const port = Number(AGENT_PORT ?? 3443);
  const agents = AGENT_DIGESTS?.split(',') ?? [];
  if (!AGENT_CERT || !AGENT_KEY || !agents.length || !agents.every(x => /^[a-f0-9]{64}$/.test(x))
    || new Set(agents).size !== agents.length || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw Error('Configure certificado, chave, porta e identificadores exclusivos dos agentes.');
  }
  return { cert: readFileSync(AGENT_CERT), key: readFileSync(AGENT_KEY), agents,
    port, host: AGENT_BIND ?? '127.0.0.1' };
}

// Canal separado do navegador. A máquina só informa disponibilidade conectando.
// Uma conexão = no máximo uma atribuição. Sem lista, filtros, URLs ou seleção por ID.
export async function dispatch(db: PrismaClient, config: DispatchConfig) {
  const server = createServer({ key: config.key, cert: config.cert, minVersion: 'TLSv1.2' },
    (_,res) => { res.writeHead(404).end(); });
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: maxUpload });
  const peers = new Map<string, WebSocket>();
  const worker = new Worker(db);
  server.on('upgrade', (req, socket, head) => {
    const token = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization ?? '')?.[1];
    const executor = createHash('sha256').update(token ?? '').digest('hex');
    if (!token || !config.agents.includes(executor) || req.url !== '/v1/image' ||
        req.headers.origin || req.headers.cookie || head.length || peers.has(executor)) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, ws => {
      peers.set(executor, ws);
      let timer: NodeJS.Timeout;
      let stop = false;
      ws.on('error', () => ws.terminate());
      ws.on('close', () => {
        stop = true;
        clearTimeout(timer);
        peers.delete(executor);
      });
      // Um agente desconectado não recebe outro pedido até vencer o prazo.
      // Nem mesmo uma reconexão com sua credencial altera a posição do pedido.
      // O protocolo C reservava ao conectar. D aguarda uma verificação local
      // nova e aceita um único sinal constante, sem contas, filtros ou telemetria.
      timer = setTimeout(() => ws.terminate(), 8000);
      function invalid() { ws.terminate(); }
      ws.once('message', (data,binary) => {
        clearTimeout(timer);
        ws.on('message',invalid);
        if (binary || data.toString() !== 'ready:d1') return ws.terminate();
        void assign();
      });
      async function assign() {
        if (stop) return;
        try {
          const job = await worker.claim(executor);
          if (!job) {
            if (!stop) ws.close(1000, 'idle');
            return;
          }
          if (job.exhausted) {
            await worker.finish(job, false);
            if (!stop) timer = setTimeout(assign, 0);
            return;
          }
          if (ws.readyState !== WebSocket.OPEN) return;
          timer = setTimeout(() => ws.terminate(), 300_000);
          ws.off('message', invalid);
          ws.once('message', async (data,binary) => {
            ws.on('message', invalid);
            try {
              // Somente o socket reservado para esta tentativa pode entregar.
              // Falha, arquivo inválido ou queda não liberam o agente para pular a fila.
              if (!binary || !Buffer.isBuffer(data) || !await worker.finish(job,true,data)) {
                return ws.terminate();
              }
              ws.close(1000);
            } catch { ws.terminate(); }
          });
          const [width,height] = dimensions[job.format];
          ws.send(JSON.stringify({ prompt: job.prompt, width, height }));
        } catch {
          ws.terminate();
          console.error('Atribuição indisponível. Confira o banco do piloto.');
        }
      }
    });
  });
  await new Promise<void>((resolve,reject) => {
    server.once('error', reject);
    server.listen(config.port, config.host, () => { server.off('error',reject); resolve(); });
  });
  return {
    port: (server.address() as import('node:net').AddressInfo).port,
    close() {
      for (const ws of peers.values()) ws.terminate();
      wss.close();
      server.close();
    }
  };
}
