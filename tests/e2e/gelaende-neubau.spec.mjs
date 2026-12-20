/**
 * E2E: Nachgeladene Stofftexturen färben die Geländeschicht neu (`Main#farbeGelaendeNach`). Der Neubau muss vom AKTUELLEN Gelände
 * ausgehen: ein Krater vor dem Neubau bleibt danach im Bild ein Loch, und ein noch verdeckter Geheimgang bleibt verdeckt.
 */
import { test, expect } from './helfer/test-basis.mjs';

test('Neubau der Geländeschicht behält Krater und verdeckte Geheimgänge', async ({ page }) => {
  test.setTimeout(120_000);
  const fehler = [];
  page.on('pageerror', e => fehler.push(String(e)));
  await page.goto('/');
  await page.fill('#cfg-seed', '1');
  await page.selectOption('#cfg-kartengroesse', 'gross', { force: true });
  await page.click('#start-button');
  await page.waitForFunction(() => window.__PA__?.game?.match?.status === 'playing', null, { timeout: 30_000 });
  const stand = await page.evaluate(() => {
    const g = window.__PA__.game; const m = g.match;
    const x = Math.round(m.width * 0.3); const y = m.surfaceYAt(x) + 10;
    m.world.services.zerstoerung.krater(x, y, 20, 100);
    return { x, y };
  });
  await page.waitForTimeout(800);
  const probe = await page.evaluate(({ x, y }) => {
    const g = window.__PA__.game;
    const alpha = () => g.renderer.terrainLayer.getContext('2d').getImageData(x, y, 1, 1).data[3];
    const vorher = alpha();
    g.farbeGelaendeNach(); // zwingt den Neubau nicht (keine neuen Texturen), frischt aber die Quelle auf
    const quelle = g.renderer.terrainSource.bitmap[y * g.renderer.terrainSource.width + x];
    const gang = g.match.geheimgaenge?.[0];
    const gangQuelle = gang ? g.renderer.terrainSource.bitmap[((gang.y0 + gang.y1) >> 1) * g.renderer.terrainSource.width + ((gang.x0 + gang.x1) >> 1)] : null;
    return { vorher, quelle, gangQuelle, motorFest: g.match.terrain.isSolid(x, y) };
  }, stand);
  expect(probe.motorFest, 'der Krater ist im Motor').toBe(false);
  expect(probe.vorher, 'und im Bild').toBe(0);
  expect(probe.quelle, 'die Quelle des Neubaus kennt den Krater').toBe(0);
  if (probe.gangQuelle !== null) expect(probe.gangQuelle, 'verdeckter Gang bleibt in der Quelle gefüllt').toBe(1);
  expect(fehler).toEqual([]);
});
