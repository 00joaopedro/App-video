import { BadRequestException, Body, Controller, Get, Headers, Inject, Param, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Accounts, sessionSeconds } from './accounts';
import { Orders } from './orders';

const cookie = 'pilot_session';
function session(req: Request) {
  return req.headers.cookie?.split(';').map(part => part.trim())
    .find(part => part.startsWith(cookie + '='))?.slice(cookie.length + 1);
}

@Controller('api')
export class PilotController {
  constructor(@Inject(Accounts) private readonly accounts: Accounts,
              @Inject(Orders) private readonly orders: Orders) {}

  @Post('login')
  async login(@Req() req: Request, @Body() input: unknown, @Res({ passthrough: true }) res: Response) {
    if (!input || typeof input !== 'object' || Object.keys(input).length !== 1 || !('code' in input)) {
      throw new BadRequestException('Informe apenas o convite.');
    }
    const secret = await this.accounts.login(input.code);
    res.cookie(cookie, secret, {
      httpOnly: true, secure: req.secure, sameSite: 'strict', path: '/api', maxAge: sessionSeconds * 1000
    });
    return { ok: true };
  }

  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.accounts.logout(session(req));
    res.clearCookie(cookie, { path: '/api', httpOnly: true, sameSite: 'strict' });
    return { ok: true };
  }

  @Get('account')
  async summary(@Req() req: Request) {
    return this.orders.summary(await this.accounts.require(session(req)));
  }

  @Post('previews')
  async create(@Req() req: Request, @Body() body: unknown, @Headers('idempotency-key') key?: string) {
    return this.orders.submit(await this.accounts.require(session(req)), body, key);
  }

  @Get('previews/:id/image')
  async image(@Req() req: Request, @Param('id') id: string, @Res() res: Response) {
    const png = await this.orders.image(await this.accounts.require(session(req)), id);
    res.set('Cache-Control', 'private, no-store').type('image/png').send(png);
  }

  @Get('previews/:id')
  async read(@Req() req: Request, @Param('id') id: string) {
    return this.orders.read(await this.accounts.require(session(req)), id);
  }
}
