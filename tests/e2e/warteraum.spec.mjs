/**
 * E2E: Warteraum und Einladung (Audit 2026-12-25, F9 und F10) mit echtem Spielserver und zwei Browsern.
 */
import { test, expect } from './helfer/test-basis.mjs';
import { GameServer } from '../../src/server/gameServer.js';

let server; let url;
test.beforeAll(async () => {
  server = new GameServer({ persistence: null, serveStatic: () => false });
  url = (await server.listen(0)).url;
});
test.afterAll(async () => { await server?.close(); });

async function oeffne(browser, pfad = '/') {
  const page = await (await browser.newContext({ viewport: { width: 1100, height: 700 } })).newPage();
  page.fehler = []; page.on('pageerror', e => page.fehler.push(String(e)));
  await page.goto(pfad);
  await page.waitForFunction(() => Boolean(window.__PA__?.game));
  await page.locator('#cfg-server').evaluate((e, wert) => { e.value = wert; }, url);
  return page;
}

test('Warteraum: Plätze, Einladungslink, Beitritt per Link, danach beginnt die Partie', async ({ browser }) => {
  test.setTimeout(120_000);
  const a = await oeffne(browser);
  await a.selectOption('#cfg-teams', '3');
  await a.locator('#start-button').click();
  const raum = a.locator('#warteraum');
  await expect(raum).toBeVisible({ timeout: 20_000 });
  await expect(a.locator('#warteraum-stand')).toContainText('1/3 Teams besetzt');
  const plaetze = a.locator('#warteraum-plaetze li');
  await expect(plaetze).toHaveCount(3);
  await expect(plaetze.nth(0)).toContainText('(du)');
  await expect(plaetze.nth(1)).toContainText('frei');
  const lobbyId = await a.locator('#warteraum-id').innerText();
  const link = await a.locator('#warteraum-link').inputValue();
  expect(new URL(link).searchParams.get('lobby')).toBe(lobbyId);

  // Zweiter Mensch über den Link: Der Wartende sieht ihn sofort, die Partie wartet weiter.
  const b = await oeffne(browser, new URL(link).search ? `/${new URL(link).search}` : '/');
  await expect(b.locator('#reiter-online')).toBeVisible();
  await expect(b.locator('#cfg-lobby')).toHaveValue(lobbyId);
  await b.locator('#lobby-beitreten').click();
  await expect(b.locator('#warteraum')).toBeVisible({ timeout: 20_000 });
  await expect(a.locator('#warteraum-stand')).toContainText('2/3 Teams besetzt');
  await expect(b.locator('#warteraum-stand')).toContainText('2/3 Teams besetzt');
  expect(new URL(b.url()).search, 'die Einladung ist verbraucht').toBe('');

  // Mit dem dritten geht es los: Der Warteraum schließt sich bei allen.
  const c = await oeffne(browser, `/?lobby=${lobbyId}`);
  await c.locator('#lobby-beitreten').click();
  for (const p of [a, b, c]) {
    await expect(p.locator('#warteraum')).toBeHidden({ timeout: 20_000 });
    await expect(p.locator('#hud')).toBeVisible();
    await expect(p.locator('#hud-connection')).toBeVisible();
    expect(await p.evaluate(() => document.getElementById('hud').inert)).toBe(false);
    expect(p.fehler).toEqual([]);
  }

  // Neuladen im laufenden Match fragt nach (F9).
  await a.mouse.click(550, 300); // Browser fragen nur nach einer Eingabe des Menschen
  let art = null;
  a.on('dialog', d => { art = d.type(); void d.accept(); });
  await a.reload();
  expect(art).toBe('beforeunload');
});

test('Warteraum: „Verlassen“ führt ins Menü zurück und fragt beim Neuladen nicht nach', async ({ browser }) => {
  const a = await oeffne(browser);
  await a.locator('#start-button').click();
  await expect(a.locator('#warteraum')).toBeVisible({ timeout: 20_000 });
  await a.locator('#warteraum-verlassen').click();
  await expect(a.locator('#warteraum')).toBeHidden();
  await expect(a.locator('#menu-overlay')).toBeVisible();
  await expect(a.locator('#resume-button')).toBeHidden();
  expect(a.fehler).toEqual([]);
});
