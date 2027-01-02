import { isIPv4 } from 'node:net';
import { X509Certificate } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

export function pairing(ip, port, pem, now = Date.now()) {
  const cert = new X509Certificate(pem);
  if (!isIPv4(ip) || (ip !== '127.0.0.1' && !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip))
      || !/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535
      || cert.ca || !cert.checkIP(ip) || now < Date.parse(cert.validFrom) || now >= Date.parse(cert.validTo)) {
    throw Error('Confira o IPv4 privado, porta, validade e SAN do certificado de servidor.');
  }
  return { origin: 'https://' + ip + ':' + Number(port), certificate: cert.raw.toString('base64') };
}

if (import.meta.main) {
  const pair = pairing(process.argv[2], process.env.PORT ?? '3000', readFileSync(process.env.AGENT_CERT));
  writeFileSync('piloto.json', JSON.stringify(pair), { flag: 'wx', mode: 0o600 });
  console.log('piloto.json ·', pair.origin, '· SHA-256:', new X509Certificate(Buffer.from(pair.certificate, 'base64')).fingerprint256);
}
