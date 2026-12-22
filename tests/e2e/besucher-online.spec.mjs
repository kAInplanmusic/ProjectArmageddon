/**
 * E2E: Besucher im Online-Spiel mit ZWEI echten Browsern an einem echten Server (TODO 2.13).
 *
 * Der Server läuft im Testprozess, damit der Test die Besucherereignisse im Motor der Partie auslösen kann; sie gehen dann den
 * echten Weg (Ereigniskanal → WebSocket → beide Clients). Geprüft: beide Browser melden und zeigen denselben Besucher, er steht auf
 * dem Boden (auch in einem Krater, den der Server gemeldet hat), und zwei Besucher zum selben Zeitpunkt kommen nacheinander.
 */
import { test, expect } from './helfer/test-basis.mjs';
import { freierPort } from './helfer/freier-port.mjs';
import { hakeHudLog, hudMeldungen } from './helfer/online-match.mjs';
import { startServer } from '../../src/server/gameServer.js';

test.setTimeout(180_000);

let server = null;
let port = 0;

test.beforeAll(async () => {
  port = await freierPort();
  ({ server } = await startServer({ port, persistence: null }));
});
test.afterAll(async () => { await server?.close(); });

async function zweiBrowser(browser, seed) {
  const seiten = [];
  let lobbyId = null;
  for (const name of ['Erster', 'Zweiter']) {
    const page = await (await browser.newContext({ viewport: { width: 1000, height: 600 } })).newPage();
    page.fehler = [];
    page.on('pageerror', e => page.fehler.push(String(e)));
    await page.goto('/');
    await page.waitForFunction(() => Boolean(window.__PA__));
    await hakeHudLog(page);
    await page.evaluate(o => window.__PA__.startOnline(o), { serverUrl: `http://127.0.0.1:${port}`, teams: 2, playersPerTeam: 1, preset: 'hills', seed, name, ...(lobbyId ? { lobbyId } : {}) });
    await page.waitForFunction(() => window.__PA__.getNetwork()?.state === 'connected', null, { timeout: 20_000 });
    lobbyId ??= await page.evaluate(() => window.__PA__.game.lobbyId);
    seiten.push(page);
  }
  for (const page of seiten) await page.waitForFunction(() => (window.__PA__.getNetwork()?.stats?.snapshotsReceived ?? 0) > 3, null, { timeout: 30_000 });
  expect(await seiten[1].evaluate(() => window.__PA__.game.lobbyId), 'beide in derselben Lobby').toBe(lobbyId);
  return { seiten, match: server.getSession(lobbyId).match };
}

/** Schreibt je Bild mit, welcher Besucher zu sehen ist. */
const schreibeMit = page => page.evaluate(() => {
  window.__besuch = [];
  const lauf = () => {
    const b = window.__PA__.game.renderer.tierBuehne;
    for (const q of b.blasen) if (!window.__besuch.some(e => e.wer === q.wer)) {
      const fest = b.fest;
      window.__besuch.push({ wer: q.wer, x: Math.round(q.x), y: Math.round(q.y), zeit: performance.now(), aufBoden: Boolean(fest(Math.round(q.x), Math.round(q.y))) && !fest(Math.round(q.x), Math.round(q.y) - 1) });
    }
    requestAnimationFrame(lauf);
  };
  lauf();
});

test('Zwei Browser sehen dieselben Besucher nacheinander, auf dem Boden, auch im frischen Krater', async ({ browser }) => {
  const { seiten, match } = await zweiBrowser(browser, 20260910);
  for (const page of seiten) await schreibeMit(page);

  const f = match.getState().entities.find(e => e.alive !== false);
  // Krater neben der Figur über den Motor: Er kommt als Kraterereignis bei beiden Clients an.
  const seite = f.x < match.width / 2 ? 46 : -46;
  const bx = Math.round(f.x + seite), oben = match.surfaceYAt(bx);
  match.world.services.zerstoerung.krater(bx, oben, 26, 100);
  await seiten[0].waitForTimeout(2500);
  expect(match.surfaceYAt(bx), 'Testaufbau: Krater gesprengt').toBeGreaterThan(oben + 8);

  match.events.emit('ereignis', { art: 'strickoma', x: f.x, y: f.y, wirkung: [] });
  match.events.emit('ereignis', { art: 'besucher_kommt', besucher: 'heiler', x: f.x + 2 * seite, y: match.surfaceYAt(f.x + 2 * seite), leben: 40 });

  for (const page of seiten) {
    await page.waitForFunction(() => window.__besuch.length >= 2, null, { timeout: 30_000 });
    const gesehen = await page.evaluate(() => window.__besuch);
    expect(gesehen.map(e => e.wer).slice(0, 2)).toEqual(['strickoma', 'heiler']);
    expect(gesehen[1].zeit - gesehen[0].zeit, 'nacheinander, nicht zugleich').toBeGreaterThan(1500);
    expect(gesehen[0].aufBoden, JSON.stringify(gesehen)).toBe(true);
    expect(Math.abs(gesehen[0].y - match.surfaceYAt(bx)), 'Kraterboden wie auf dem Server').toBeLessThanOrEqual(3);
    expect((await hudMeldungen(page)).some(m => /Dr\. Stilzchen-Rumpel ist aufgetaucht/.test(m.text)), 'Meldung im Protokoll').toBe(true);
  }
  const [a, b] = await Promise.all(seiten.map(p => p.evaluate(() => window.__besuch.map(({ wer, x, y }) => ({ wer, x, y })))));
  expect(a, 'beide Browser zeigen denselben Ort').toEqual(b);

  match.events.emit('ereignis', { art: 'besucher_tot', besucher: 'heiler', x: f.x + 2 * seite, y: f.y, kiste: false });
  for (const page of seiten) {
    await expect.poll(async () => (await hudMeldungen(page)).some(m => /in die Tiefe gestürzt/.test(m.text)), { timeout: 15_000 }).toBe(true);
    expect(page.fehler).toEqual([]);
  }
  if (process.env.PA_SHOTS) await seiten[1].screenshot({ path: `${process.env.PA_SHOTS}/online.png` });
});
