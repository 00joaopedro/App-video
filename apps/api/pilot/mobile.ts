import { readFileSync } from 'node:fs';
import { X509Certificate } from 'node:crypto';

// Modo B com o mesmo transporte seguro do modo de imagens, sem abrir o canal WSS.
export function mobileTLS(env: NodeJS.ProcessEnv) {
  if (!env.AGENT_CERT || !env.AGENT_KEY) throw Error('Configure AGENT_CERT e AGENT_KEY para o piloto HTTPS.');
  const cert = readFileSync(env.AGENT_CERT);
  const key = readFileSync(env.AGENT_KEY);
  if (new X509Certificate(cert).ca) throw Error('Use um certificado de servidor, não o da autoridade.');
  return { cert, key };
}
