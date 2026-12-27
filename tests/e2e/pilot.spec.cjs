const { test, expect } = require('@playwright/test');
const { PrismaClient } = require('@prisma/client');
const { Accounts } = require('../../dist/apps/api/pilot/accounts');
const { randomUUID } = require('node:crypto');

async function invite() {
  const db = new PrismaClient();
  try { return await new Accounts(db).invite('mobile_' + randomUUID().slice(0,8)); }
  finally { await db.$disconnect(); }
}

test('convite, saldo, retomada, histórico, amostra e saída', async ({ page }) => {
  const code = await invite();
  await page.goto('/');
  await expect(page.locator('#gate')).toBeVisible();
  await expect(page.locator('main')).toBeHidden();
  await page.locator('#invitation').fill('invalido');
  await page.locator('#enter').click();
  await expect(page.locator('#notice')).not.toBeEmpty();
  await page.locator('#invitation').fill(code);
  await page.locator('#enter').click();
  await expect(page.locator('#balance')).toContainText('10 disponíveis');
  await page.locator('#wallet summary').click();
  await expect(page.locator('#empty')).toBeVisible();
  await page.locator('#example').click();
  await page.getByRole('radio',{name:/9:16/}).check();
  await page.locator('#submit').click();
  await expect(page.locator('#balance')).toContainText('1 em reserva');
  await page.reload();
  await expect(page.locator('#download')).toBeVisible({ timeout:10000 });
  await expect(page.locator('#balance')).toHaveText('9 disponíveis · 0 em reserva');
  await page.locator('#wallet details').evaluate(d => d.open = true);
  await expect(page.locator('#recent button')).toHaveCount(1);
  await expect(page.locator('#recent')).toContainText('9:16 · Concluído');
  await page.locator('#recent button').click();
  await expect(page.locator('#download')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.locator('#logout').click();
  await expect(page.locator('#gate')).toBeVisible();
  await page.locator('#invitation').fill(code);
  await page.locator('#enter').click();
  await expect(page.locator('#notice')).not.toBeEmpty();
  await expect(page.locator('#wallet')).toBeHidden();
});

test('reenvio após resposta perdida recupera o pedido sem duplicar a reserva', async ({ page }) => {
  const code = await invite();
  await page.goto('/');
  await page.locator('#invitation').fill(code);
  await page.locator('#enter').click();
  await expect(page.locator('#balance')).toContainText('10 disponíveis');
  await page.route('**/api/previews', async route => {
    const res = await route.fetch();
    expect(res.status()).toBe(201);
    await route.abort();
  }, { times: 1 });
  await page.locator('#example').click();
  await page.locator('#submit').click();
  await expect(page.locator('#error')).not.toBeEmpty();
  await expect(page.locator('#submit')).toBeEnabled();
  await page.locator('#submit').click();
  await expect(page.locator('#download')).toBeVisible({timeout:10000});
  await expect(page.locator('#balance')).toContainText('9 disponíveis');
  await expect(page.locator('#recent button')).toHaveCount(1);
});
