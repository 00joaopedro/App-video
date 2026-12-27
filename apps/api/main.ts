import 'reflect-metadata';
import { Controller, Get, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response, NextFunction } from 'express';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { PreviewController, SampleQueue } from './preview';

@Controller()
class StatusController {
  @Get('health')
  health() { return { ok: true, mode: 'sample' }; }

}

@Module({ controllers: [StatusController, PreviewController], providers: [SampleQueue] })
class AppModule {}

export async function createApp(code?: string) {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false, bodyParser: false, abortOnError: false
  });
  app.disable('x-powered-by');
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'; img-src 'self' blob:",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store'
    });
    if (req.path === '/health') return next();
    if (req.path === '/api/session' && req.method === 'GET') return res.json({ codeRequired: Boolean(code) });
    if (req.path.toLowerCase().startsWith('/api') || req.method !== 'GET') {
      const auth = req.get('x-studio-access');
      if (auth !== (code ?? 'local')) return res.status(401).json({ message: 'Acesso inválido.' });
    }
    next();
  });
  app.useBodyParser('json', { limit: '12kb' });
  app.useStaticAssets(join(__dirname, '../../client/packages/contracts'), { prefix: '/packages/contracts/' });
  app.useStaticAssets(join(__dirname, '../../client/apps/web'));
  return app;
}

async function start() {
  const lan = process.argv.includes('--lan');
  const code = lan ? randomBytes(8).toString('hex') : undefined;
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('PORT inválida');
  const app = await createApp(code);
  await app.listen(port, lan ? '0.0.0.0' : '127.0.0.1');
  console.log('Local: http://127.0.0.1:' + port);
  if (lan) {
    console.log('Somente para rede privada de testes. Código temporário:', code);
    for (const addr of Object.values(networkInterfaces()).flat()) {
      if (addr?.family === 'IPv4' && !addr.internal) console.log('http://' + addr.address + ':' + port);
    }
  }
}

if (require.main === module) void start();
