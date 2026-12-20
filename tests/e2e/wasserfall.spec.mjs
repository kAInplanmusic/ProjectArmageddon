/**
 * E2E: Wasserfall im Bild (TODO 2.2, Geländefassung 24). Menü-Seed 32 hat einen Wasserfall am Fels; der Renderer erkennt die
 * immer wieder fallenden Pakete, zeichnet ein Band von der Quelle bis zum Wasser und Gischt am Fuß (`wasserFuesse`). Das Band
 * verändert das Bild an der Fallstelle.
 */
import { test, expect } from './helfer/test-basis.mjs';

test.use({ viewport: { width: 1280, height: 720 } });

test('Wasserfall: Band und Gischt an der Fallstelle, nur am Fels', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.__PA__));
  if (await page.locator('#home-anpassen').isVisible()) await page.locator('#home-anpassen').click();
  await page.locator('#cfg-seed').fill('32');
  await page.selectOption('#cfg-kartengroesse', 'gross', { force: true });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-overlay')).toBeHidden();
  await page.waitForFunction(() => (window.__PA__.game.renderer.wasserFuesse ?? []).length >= 3, null, { timeout: 30_000 });

  const befund = await page.evaluate(() => {
    const r = window.__PA__.game.renderer;
    const [x, y] = r.wasserFuesse;
    const fall = r.wasserFaelle.get(x);
    // Band an/aus: dieselbe Szene einmal ohne Fall-Gedächtnis zeichnen und die Pixel an der Fallstelle vergleichen.
    const kam = window.__PA__.game.kamera;
    kam.setzeAnsicht(x * 4, (fall.oben + y) * 2, 2);
    const zeichne = () => { r.render(window.__PA__.getState(), { water: window.__PA__.getMatch()?.water ?? null, wasserNeu: false }); return r.ctx.getImageData(0, 0, r.ctx.canvas.width, r.ctx.canvas.height).data.slice(); };
    const mit = zeichne();
    const gemerkt = r.wasserFaelle;
    r.wasserFaelle = new Map();
    const ohne = zeichne();
    r.wasserFaelle = gemerkt;
    let n = 0;
    for (let i = 0; i < mit.length; i += 4) if (Math.abs(mit[i] - ohne[i]) + Math.abs(mit[i + 1] - ohne[i + 1]) + Math.abs(mit[i + 2] - ohne[i + 2]) > 30) n += 1;
    const m = window.__PA__.getMatch();
    let fels = false;
    for (const dx of [-2, -1, 1, 2, 3]) for (const dy of [-1, 0]) if (m.terrain.isSolid((x + dx) * 4, (fall.oben + dy) * 4)) fels = true;
    return { pakete: fall.n, hoehe: y - fall.oben, unterschied: n, fels };
  });
  expect(befund.pakete).toBeGreaterThanOrEqual(3);
  expect(befund.hoehe, 'Band reicht von der Quelle bis zum Wasser').toBeGreaterThanOrEqual(6);
  expect(befund.fels, 'Quelle am Fels').toBe(true);
  expect(befund.unterschied, 'Band und Gischt verändern das Bild').toBeGreaterThan(200);
});
