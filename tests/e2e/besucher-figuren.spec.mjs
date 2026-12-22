/**
 * E2E: Besucherfiguren der Ereignisse (TODO 2.13) sind vorgeladen und erscheinen im Bild.
 *
 * Geprüft: Nach dem Spielstart liegen alle Posen der Besucher (Blondine, Heiler, Strickoma, Biom-Besucher, Dealer,
 * Ratte, Unglücke) bereit, ohne dass ein Ereignis sie angefordert hat (Vorladen in `tierBilder.besucherBildquelle`).
 * Ein Auftritt von Blondine, Heiler und Strickoma sowie ein wartender Besucher verändern das Bild an der
 * Ereignisstelle. Mit `PA_SHOTS=<Ordner>` werden Ausschnitte für die Sichtabnahme abgelegt; ob die Figuren gut
 * aussehen, prüft dieser Test nicht.
 */
import { test, expect } from './helfer/test-basis.mjs';

const POSEN = ['stehen', 'auftritt', 'wirkung'];

async function starte(page, groesse = null) {
  const fehler = [];
  page.on('pageerror', e => fehler.push(String(e)));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await page.locator('#cfg-seed').fill('20260910');
  if (groesse) await page.selectOption('#cfg-kartengroesse', groesse, { force: true });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-overlay')).toBeHidden();
  return fehler;
}

/** Bodenpunkt der Figur am Zug (Kartenpixel). */
async function figurAmZug(page) {
  return page.evaluate(() => {
    const s = window.__PA__.getState();
    const e = s.entities.find(f => f.id === s.activePlayerId) ?? s.entities.find(f => f.alive !== false);
    const breite = window.__PA__.game.renderer.width;
    return { x: e.x, y: e.y, seite: e.x < breite / 2 ? 1 : -1 }; // Besucher steht zur Kartenmitte hin
  });
}

/** Ausschnitt (CSS-Pixel) um einen Kartenpunkt; `null`, wenn er nicht im Bild liegt. */
async function ausschnitt(page, x, y, breite = 260, hoehe = 260) {
  const p = await page.evaluate(([px, py]) => {
    const c = document.querySelector('canvas');
    const r = c.getBoundingClientRect();
    const s = window.__PA__.kartePunktImSchirm(px, py);
    return { x: r.left + s.x * (r.width / c.width), y: r.top + s.y * (r.height / c.height), w: r.width, h: r.height };
  }, [x, y]);
  const clip = { x: Math.max(0, p.x - breite / 2), y: Math.max(0, p.y - hoehe * 0.8), width: breite, height: hoehe };
  if (clip.x + clip.width > p.w || clip.y + clip.height > p.h) return null;
  return clip;
}

/** Anteil der Pixel, die sich zwischen zwei PNG-Ausschnitten deutlich unterscheiden. */
async function unterschied(page, a, b) {
  return page.evaluate(async ([pa, pb]) => {
    const lade = async (b64) => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); return i; };
    const [ia, ib] = await Promise.all([lade(pa), lade(pb)]);
    const c = new OffscreenCanvas(ia.width, ia.height);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(ia, 0, 0); const da = ctx.getImageData(0, 0, ia.width, ia.height).data;
    ctx.clearRect(0, 0, ia.width, ia.height); ctx.drawImage(ib, 0, 0); const db = ctx.getImageData(0, 0, ia.width, ia.height).data;
    let n = 0;
    for (let i = 0; i < da.length; i += 4) {
      if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 90) n += 1;
    }
    return n / (da.length / 4);
  }, [a.toString('base64'), b.toString('base64')]);
}

async function ablegen(name, png) {
  if (!process.env.PA_SHOTS) return;
  const fs = await import('node:fs');
  fs.mkdirSync(process.env.PA_SHOTS, { recursive: true });
  fs.writeFileSync(`${process.env.PA_SHOTS}/${name}.png`, png);
}

test('Alle Besucherposen sind nach dem Start vorgeladen', async ({ page }) => {
  const fehler = await starte(page);
  const arten = await page.evaluate(async () => (await import('/src/client/tierBilder.js')).BESUCHER_BILDER);
  expect(arten).toEqual(expect.arrayContaining(['blondine', 'heiler', 'strickoma', 'yeti', 'pilzschamanin', 'schrotthaendler', 'dealer']));
  await expect.poll(() => page.evaluate(([liste, posen]) => liste.flatMap(art => posen.map(p => [art, p]))
    .filter(([art, p]) => !window.__PA__.tierPoseGeladen(art, p)).map(z => z.join('/')), [arten, POSEN]),
  { timeout: 15000 }).toEqual([]);
  expect(fehler).toEqual([]);
});

for (const [art, nutzlast] of [
  ['blondine', { art: 'blondine', ausgang: 'kuss' }],
  ['heiler', { art: 'heiler' }],
  ['strickoma', { art: 'strickoma' }],
  ['wartend-yeti', { art: 'besucher_kommt', besucher: 'yeti', leben: 40 }],
]) {
  test(`Besucher ${art} erscheint an der Ereignisstelle`, async ({ page }) => {
    const fehler = await starte(page);
    await page.waitForTimeout(2500); // Kameraflug zum Start abwarten
    const f = await figurAmZug(page);
    const besucherX = nutzlast.art === 'besucher_kommt' ? f.x + 90 : f.x + f.seite * 46;
    // Ausschnitt um den Besucher; die Kamera bleibt dabei an der Figur (Auftrittszoom ändert sie kurz).
    await page.evaluate(() => window.__PA__.tierEreignis('ereignis', { art: '__keins__' }));
    const clipVor = await ausschnitt(page, besucherX, f.y);
    test.skip(!clipVor, 'Ereignisstelle liegt nicht im Bild');
    const vorher = await page.screenshot({ clip: clipVor });
    await page.evaluate(([x, y, n]) => window.__PA__.tierEreignis('ereignis', { ...n, x, y }),
      [nutzlast.art === 'besucher_kommt' ? f.x + 90 : f.x, f.y, nutzlast]);
    await page.waitForTimeout(1400); // Auftritt (0,5 s) vorbei, Wirkungspose steht
    const clipNach = await ausschnitt(page, besucherX, f.y);
    expect(clipNach).not.toBeNull();
    const nachher = await page.screenshot({ clip: clipNach });
    await ablegen(`besucher-${art}`, nachher);
    // Ein Besucher (rund figurengroß) verändert spürbar viele Pixel; Sprechblase und Teilchen allein bleiben kleiner,
    // weil sie nicht durchgehend im Ausschnitt liegen. Die Schwelle ist bewusst niedrig: sie prüft "etwas gezeichnet",
    // nicht die Optik.
    expect(await unterschied(page, vorher, nachher)).toBeGreaterThan(0.04);
    expect(fehler).toEqual([]);
  });
}

for (const groesse of ['klein', 'gross']) test(`Besucher am oberen Kartenrand (${groesse}): Figur und Sprechblase liegen unter der Kopfleiste, das Bild folgt der Kamera`, async ({ page }) => {
  const fehler = await starte(page, groesse);
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    const g = window.__PA__.game;
    // Was wirklich gezeichnet wird: größter senkrechter Versatz der Kartenebene. Der Renderer klemmte ihn früher zusätzlich
    // auf die Kartenoberkante, obwohl die Kamera schon höher stand.
    const ctx = g.renderer.ctx, alt = ctx.setTransform.bind(ctx);
    window.__f = 0;
    ctx.setTransform = (...a) => { if (a.length === 6 && Math.abs(a[0] - g.kamera.zoom) < 1e-6) window.__f = Math.max(window.__f, a[5]); return alt(...a); };
    window.__PA__.tierEreignis('ereignis', { art: 'dealer', phase: 'angebot', x: g.renderer.width * 0.6, y: 100 });
  });
  await page.waitForFunction(() => window.__PA__.game.renderer.tierBuehne.kameraAuftritt()?.rest < 0.7, null, { polling: 'raf', timeout: 15000 });
  const lage = await page.evaluate(() => {
    const g = window.__PA__.game, a = g.renderer.tierBuehne.kameraAuftritt();
    const oben = window.__PA__.kartePunktImSchirm(a.x, a.y - a.oben).y;
    return { oben, leiste: g.kamera.rand.oben, versatz: g.kamera.transformation({ ohneStoss: true }).versatzY, gezeichnet: window.__f };
  });
  await ablegen(`besucher-oberer-rand-${groesse}`, await page.screenshot());
  expect(lage.oben, 'Oberkante der Sprechblase').toBeGreaterThan(lage.leiste - 25);
  expect(lage.versatz, 'die Kamera ragt in den Himmel').toBeGreaterThan(50);
  expect(lage.gezeichnet, 'der Renderer zeichnet dort auch').toBeGreaterThan(lage.versatz - 20);
  expect(fehler).toEqual([]);
});

test('Der Besucher steht im echten Spiel auf dem Boden neben der Figur (auch in einem frischen Krater)', async ({ page }) => {
  await starte(page);
  await page.waitForTimeout(1500);
  const lage = await page.evaluate(() => {
    const g = window.__PA__.game, b = g.renderer.tierBuehne;
    const krater = window.__PA__.getState().entities.filter(e => e.alive)[0]; // ein Krater neben der ersten Figur, wie nach einem Einschlag
    const vorher = g.match.terrain.isSolid(Math.round(krater.x + 46), Math.round(krater.y + 45));
    g.match.terrain.punchCrater(krater.x + 46, krater.y + 30, 24);
    const weg = vorher && !g.match.terrain.isSolid(Math.round(krater.x + 46), Math.round(krater.y + 45));
    return window.__PA__.getState().entities.filter(e => e.alive).map(e => {
      b.reset(); b.kameraBesetzt = null; // sofort zeigen
      b.ereignis('ereignis', { art: 'heiler', x: e.x, y: e.y });
      const { x, y } = b.blasen[0];
      const fest = sy => g.match.terrain.isSolid(Math.round(x), Math.round(sy));
      return { weg, id: e.id, seite: Math.round(x - e.x), aufBoden: fest(y) && !fest(y - 1), y: Math.round(y - e.y) };
    });
  });
  expect(lage[0].weg, 'Testaufbau: Krater gesprengt').toBe(true);
  expect(lage.length).toBeGreaterThan(3);
  expect(lage.filter(l => !l.aufBoden)).toEqual([]);
});
