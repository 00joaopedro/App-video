import { BadRequestException, Body, Controller, Get, Injectable, NotFoundException,
  Param, Post, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Format, parseRequest, Preview } from '../../packages/contracts/image';

export const ttl = 30 * 60_000;
export const capacity = 256;

@Injectable()
export class SampleQueue {
  private readonly jobs = new Map<string, { start: number; format: Format }>();

  create(input: unknown, now = Date.now()): Preview {
    const request = parseRequest(input);
    if (!request) throw new BadRequestException('Confira a descrição e o formato.');
    for (const [id, job] of this.jobs) {
      if (now - job.start >= ttl) this.jobs.delete(id);
    }
    if (this.jobs.size >= capacity) {
      throw new ServiceUnavailableException('Limite de testes atingido. Tente mais tarde.');
    }
    const id = randomUUID();
    // A amostra não precisa armazenar o texto do usuário.
    this.jobs.set(id, { start: now, format: request.format });
    return this.read(id, now);
  }

  read(id: string, now = Date.now()): Preview {
    const job = this.jobs.get(id);
    if (!job || now - job.start >= ttl) {
      this.jobs.delete(id);
      throw new NotFoundException('Teste expirado. Envie outro pedido.');
    }
    const elapsed = now - job.start;
    return { id, mode: 'sample', format: job.format,
      status: elapsed < 900 ? 'queued' : elapsed < 2300 ? 'processing' : 'completed' };
  }
}

@Controller('api/previews')
export class PreviewController {
  constructor(private readonly queue: SampleQueue) {}

  @Post()
  create(@Body() input: unknown) {
    return this.queue.create(input);
  }

  @Get(':id')
  read(@Param('id') id: string) {
    return this.queue.read(id);
  }
}
