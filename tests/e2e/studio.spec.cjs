const { test, expect } = require('@playwright/test');
const { readFile } = require('node:fs/promises');

test.beforeEach(async ({page}) => {
  await page.goto('/');
  await expect(page.locator('#submit')).toBeEnabled();
});

test('organização local: não substitui sem aprovação nem executa marcação', async ({page}) => {
  const text = '  Café   <b>verde</b> por R$ 12,00  ';
  const prompt = page.locator('textarea');
  await prompt.fill(text);
  await page.locator('#refine').click();
  await expect(prompt).toHaveValue(text);
  await expect(page.locator('#proposal b')).toHaveCount(0);
  await page.locator('#ignore').click();
  await expect(prompt).toHaveValue(text);
  await page.locator('#refine').click();
  await page.locator('#accept').click();
  await expect(prompt).toHaveValue('Café <b>verde</b> por R$ 12,00.');
  await expect(page.locator('#suggestion')).toBeHidden();
});

test('recarregar retoma o teste, não duplica e baixa o PNG no formato escolhido', async ({page, isMobile}) => {
  let sent = 0;
  page.on('request', r => { if (r.method() === 'POST') sent++; });
  const ratio = isMobile ? '9:16' : '16:9';
  await page.locator('#example').click();
  await page.getByRole('radio',{name: new RegExp(ratio)}).check();
  await page.locator('#submit').click();
  await expect(page.locator('#submit')).toBeDisabled();
  await expect(page.locator('#status')).toContainText(/fila|Preparando/);
  await page.reload();
  await expect(page.locator('#download')).toBeVisible({timeout: 10000});
  await expect(page.locator('#status')).toContainText(ratio);
  await expect(page.getByRole('radio',{name:new RegExp(ratio)})).toBeChecked();
  expect(sent).toBe(1);
  await page.locator('#expand').click();
  await expect(page.locator('#viewer')).toBeVisible();
  await page.locator('#viewer button').click();
  const saved = page.waitForEvent('download');
  await page.locator('#download').click();
  const bytes = await readFile(await (await saved).path());
  expect(bytes.subarray(0,8).toString('hex')).toBe('89504e470d0a1a0a');
  expect([bytes.readUInt32BE(16),bytes.readUInt32BE(20)]).toEqual(isMobile ? [576,1024] : [1024,576]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('uma falha de conexão libera o botão para nova tentativa', async ({page}) => {
  await page.route('**/api/previews', r => r.abort());
  await page.locator('#example').click();
  await page.locator('#submit').click();
  await expect(page.getByRole('alert')).not.toBeEmpty();
  await expect(page.locator('#submit')).toBeEnabled();
  await expect(page.locator('#download')).toBeHidden();
});
