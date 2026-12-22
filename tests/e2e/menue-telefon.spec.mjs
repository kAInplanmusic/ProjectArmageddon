/**
 * E2E: Startmenü am Telefon quer — „Match starten“ ist ohne Scrollen sichtbar und bleibt es beim Scrollen.
 * Vorher füllten Logo und Tastenliste den ersten Bildschirm, der Startknopf lag weit unter dem Rand.
 */
import { test, expect } from './helfer/test-basis.mjs';

for (const [breite, hoehe] of [[844, 390], [667, 375]]) {
  test.describe(`Startmenü Telefon quer ${breite}x${hoehe}`, () => {
    test.use({ viewport: { width: breite, height: hoehe }, hasTouch: true, isMobile: true });

    test('Startknopf liegt sofort und beim Scrollen im Bild und oben', async ({ page }) => {
      await page.goto('/');
      await page.waitForFunction(() => Boolean(window.__PA__));
      await page.locator('#intro-splash').waitFor({ state: 'hidden' });
      const lage = () => page.locator('#start-button').evaluate(k => {
        const r = k.getBoundingClientRect();
        const oben = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return { unten: r.bottom, hoehe: r.height, frei: oben === k || k.contains(oben) };
      });
      const start = await lage();
      expect(start.unten).toBeLessThanOrEqual(hoehe);
      expect(start.hoehe).toBeGreaterThanOrEqual(44);
      expect(start.frei).toBe(true);
      // Das Lobby-Feld darunter bleibt erreichbar und wird von der haftenden Zeile nicht verdeckt.
      await page.locator('#cfg-erweitert').evaluate(e => { e.open = true; });
      await page.locator('#menu-overlay .overlay-card').evaluate(e => { e.scrollTop = 60; });
      const gescrollt = await lage();
      expect(gescrollt.unten).toBeLessThanOrEqual(hoehe);
      expect(gescrollt.frei).toBe(true);
    });
  });
}
