import 'reflect-metadata';
import { mobileTLS } from './pilot/mobile';
import { Controller, Get, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response, NextFunction } from 'express';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { PreviewController, SampleQueue } from './preview';

import type { PrismaClient } from '@prisma/client';
import { connectPilot, pilotModule } from './pilot/module';
import { dispatch, loadDispatch } from './pilot/dispatch';
import { Worker } from './pilot/worker';

@Controller()
class StatusController {
  @Get('health')
  health() { return { ok: true, mode: 'sample' }; }

}

@Module({ controllers: [StatusController, PreviewController], providers: [SampleQueue] })
class AppModule {}

export async function createApp(code?: string, db?: PrismaClient, engine = false, httpsOptions?: { cert: Buffer; key: Buffer }) {
  const app = await NestFactory.create<NestExpressApplication>(db ? pilotModule(db, engine) : AppModule, {
    httpsOptions, logger: false, bodyParser: false, abortOnError: false
  });
  app.disable('x-powered-by');
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'; img-src 'self' blob:",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store'
    });
    if (db) {
      if (req.method === 'GET' && req.path === '/health') return res.json({ ok: true, mode: 'pilot' });
      if (req.method === 'GET' && req.path === '/api/session') return res.json({ pilot: true, engine });
      if (req.method !== 'GET' && (req.get('x-pilot') !== '1' || !req.is('application/json'))) {
        return res.status(403).json({ message: 'Use a interface do piloto.' });
      }
      return next();
    }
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
  const code = lan && !process.argv.includes('--pilot') ? randomBytes(8).toString('hex') : undefined;
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('PORT inválida');
  const pilot = process.argv.includes('--pilot');
  const engine = process.argv.includes('--images');
  if (engine && !pilot) throw Error('O motor exige o piloto privado.');
  const config = engine ? loadDispatch() : undefined;
  const mobile = process.argv.includes('--mobile');
  if (mobile && (!pilot || engine)) throw Error('Use --mobile somente no piloto de amostras.');
  const tls = config ? { cert: config.cert, key: config.key } : mobile ? mobileTLS(process.env) : undefined;
  const db = pilot ? await connectPilot() : undefined;
  const app = await createApp(code, db, engine, tls);
  if (db) {
    const gateway = config ? await dispatch(db, config) : undefined;
    // Mesmo no modo C, terminar as amostras pendentes de B, nunca pedidos de IA.
    const stop = new Worker(db).start();
    app.enableShutdownHooks();
    app.getHttpServer().once('close', () => { stop(); gateway?.close(); void db.$disconnect(); });
    console.log('Piloto privado: apenas convites individuais e créditos de teste.');
  }
  await app.listen(port, lan ? '0.0.0.0' : '127.0.0.1');
  console.log('Local: ' + (tls ? 'https' : 'http') + '://127.0.0.1:' + port);
  if (lan) {
    if (code) console.log('Somente para rede privada de testes. Código temporário:', code);
    for (const addr of Object.values(networkInterfaces()).flat()) {
      if (addr?.family === 'IPv4' && !addr.internal) console.log((tls ? 'https://' : 'http://') + addr.address + ':' + port);
    }
  }
}

if (require.main === module) void start();
