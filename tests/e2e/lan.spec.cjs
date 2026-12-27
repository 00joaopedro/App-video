const { test, expect } = require('@playwright/test');
const { createApp } = require('../../dist/apps/api/main');

test('modo de rede: rejeita código errado e aceita o código da sessão', async ({page}) => {
  const server = await createApp('0000111122223333');
  try {
    await server.listen(0,'127.0.0.1');
    await page.goto(await server.getUrl());
    await expect(page.locator('#access')).toBeVisible();
    await page.locator('#example').click();
    await page.locator('#access').fill('incorreto');
    await page.locator('#submit').click();
    await expect(page.getByRole('alert')).toContainText('código');
    await page.locator('#access').fill('0000111122223333');
    await page.locator('#submit').click();
    await expect(page.locator('#download')).toBeVisible({timeout: 10000});
    expect(page.url()).not.toContain('0000111122223333');
  } finally { await server.close(); }
});
