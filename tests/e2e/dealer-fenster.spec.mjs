/**
 * DEALER-FENSTER (EndSSOT 2.13m): Das Angebotsfenster im echten Browser.
 *
 * Geprüft wird das Fenster selbst — Anzeige, Text, Schalter, Schließverhalten
 * und die Annahme über „Deal!“. Der Motor-Teil (Preis, Waffe, Opfer) hat seinen
 * Unit-Test in `tests/ereignisse-dealer.test.js`.
 *
 * ## Warum Seed 32
 * Das Angebot wird aus dem Zweig `EREIGNISSE` gezogen (Gewicht `dealer: 1`,
 * Chance 0,3 je Runde ab Runde 2). Ein Scan über die Ziehungen (gleiche
 * Kartenparameter wie der Client-Start, Verifikation in echter Zugzeit):
 * Seed 32 bringt das ERSTE Angebot in Runde 2, Art `leben`, Kunde mit 70
 * Leben — bezahlbar (Preis 30). Die Zugpause und die kürzere Scan-Zugzeit
 * ändern die Ziehungen nicht, die kommen nur pro Runde.
 */
import { test, expect } from '@playwright/test';

const START = { seed: 32, teams: 2, playersPerTeam: 2, preset: 'hills' };

/** Startet die Partie still (ohne Animationsschleife), wie `dynamik.spec.mjs`. */
async function starteStill(page) {
  await page.goto('/');
  await page.waitForFunction(() => Boolean(window.__PA__), null, { timeout: 30_000 });
  await page.evaluate(async optionen => {
    await window.__PA__.startMatch(optionen);
    window.__PA__.setAutoLoop(false);
  }, START);
  await page.waitForFunction(
    () => window.__PA__?.getState?.()?.entities?.length > 0,
    null,
    { timeout: 30_000 },
  );
  // Den Kartenaufbau (Terrain-Backen) abklingen lassen.
  await page.waitForTimeout(800);
}

/** Tastet in 1500-Tick-Schritten auf das offene Angebot (Runde 2, Tick ~10 000). */
async function warteAufAngebot(page) {
  await expect.poll(
    async () => page.evaluate(() => {
      const api = window.__PA__;
      if (api.getMatch()?.ereignisSystem?.dealerAngebot) return true;
      api.advance(1500);
      return false;
    }),
    { timeout: 60_000 },
  ).toBe(true);
  return page.evaluate(() => window.__PA__.getMatch().ereignisSystem.dealerAngebot);
}

test('Das Angebotsfenster öffnet sich; Nein danke schließt nur das Fenster', async ({ page }) => {
  test.setTimeout(120_000);
  await starteStill(page);
  const angebot = await warteAufAngebot(page);
  expect(angebot.art).toBe('leben');

  const fenster = page.locator('.dealer-fenster');
  await expect(fenster).toBeVisible();
  await expect(fenster).toHaveAttribute('role', 'dialog');
  await expect(fenster).toContainText('Der Dealer:');
  await expect(fenster).toContainText('30 Leben');
  await expect(fenster.locator('.dealer-ja')).toHaveText('Deal!');
  await expect(fenster.locator('.dealer-nein')).toHaveText('Nein danke');
  await expect(page.locator('#hud-log')).toContainText('flüstert');

  await fenster.locator('.dealer-nein').click();
  await expect(fenster).toHaveCount(0);
  // Ablehnen ist nur die Anzeige: Das Angebot des Motors bleibt bestehen.
  const nochDa = await page.evaluate(() => window.__PA__.getMatch().ereignisSystem.dealerAngebot !== null);
  expect(nochDa).toBe(true);
});

test('Deal! nimmt das Geschäft an: 30 Leben weniger, Waffe dazu, Fenster zu', async ({ page }) => {
  test.setTimeout(120_000);
  await starteStill(page);
  const angebot = await warteAufAngebot(page);
  expect(angebot.art).toBe('leben');
  const kunde = angebot.kunde;
  const hpVor = await page.evaluate(
    id => Number(window.__PA__.getState().entities.find(e => e.entityId === id)?.health),
    kunde,
  );
  expect(Number.isFinite(hpVor)).toBe(true);
  expect(hpVor).toBeGreaterThan(30);

  const fenster = page.locator('.dealer-fenster');
  await fenster.locator('.dealer-ja').click();
  await expect(fenster).toHaveCount(0);
  // Die Wirkung ist sofort da; die HUD-Zeile kommt über die Ereignis-Queue und
  // braucht einen Simulationsschritt (AutoLoop ist aus).
  await page.evaluate(() => window.__PA__.advance(3));
  await expect(page.locator('#hud-log')).toContainText('macht den Deal');

  const nach = await page.evaluate(id => ({
    hp: Number(window.__PA__.getState().entities.find(e => e.entityId === id)?.health),
    angebot: window.__PA__.getMatch().ereignisSystem.dealerAngebot,
    waffen: window.__PA__.getMatch().inventory.getWeapons(id) ?? [],
  }), kunde);
  expect(nach.hp).toBe(hpVor - 30);
  expect(nach.angebot).toBeNull();
  expect(nach.waffen).toContain(angebot.waffeId);
});
