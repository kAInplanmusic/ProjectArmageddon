import { test, expect } from '@playwright/test';

/* Ferngesteuerte Browser sehen das Intro nicht (intro.js); dieser Test gibt sich als normaler Browser aus. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false }));
});

test('Intro: beim ersten Besuch sichtbar, überspringbar, danach nie wieder', async ({ page }) => {
  await page.goto('/');
  const intro = page.locator('#pa-intro');
  await expect(intro).toBeVisible();
  await page.getByRole('button', { name: 'Überspringen' }).click();
  await expect(intro).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#bauinfo')).not.toBeEmpty();
  await expect(intro).toHaveCount(0);
});

test('Intro: Escape schließt es', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#pa-intro')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#pa-intro')).toHaveCount(0);
});
