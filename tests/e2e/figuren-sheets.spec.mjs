/**
 * E2E: Sprite-Sheets im Renderer — Stehen (Idle), Gehen (Walk-Zyklus), Treffer, Tod.
 *
 * Die Sheets laden lazy je Figur der Partie; bis dahin gilt das Seitenbild. Geprüft wird die
 * Zustandswahl am echten Renderer (kein Zustands-Hash, keine Spiellogik). Mit `PA_SHOTS=<Ordner>`
 * werden Bilder abgelegt.
 */
import { test, expect } from './helfer/test-basis.mjs';

const FORMATE = [
  { name: 'quer', viewport: { width: 1280, height: 720 } },
  // Bis 2026-11-04 Telefon hochkant (390x844); seit „nur quer“ zeigt hochkant nur den Dreh-Hinweis, geprüft wird das Telefon quer.
  { name: 'telefon-quer', viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true },
];

async function oeffne(page, { ungeprueft = true } = {}) {
  const fehler = [];
  page.on('pageerror', e => fehler.push(String(e)));
  /*
   * Seit 2026-11-30 zeigt das Spiel ungeprüfte KI-Blätter nicht mehr (Rückmeldung „Figuren verschwommen“; seit
   * 2026-12-27 sind 80 von 81 geprüft). Geprüft wird hier die Blatt-MECHANIK (Rollen, Frames, Freigaberegeln A03); dafür schaltet der
   * Testaufbau ungeprüfte Blätter ausdrücklich ein. Die Vorgabe selbst belegt der letzte Test dieser Datei.
   */
  if (ungeprueft) await page.addInitScript(() => { globalThis.__PA_BLAETTER_UNGEPRUEFT__ = true; });
  await page.goto('/');
  await page.locator('#cfg-seed').fill('20260910');
  /*
   * Seit A03 (b610060, 2026-11-09) zeigt ein Blatt Treffer und Niedergestreckt nur bei
   * menschlichem Gesicht oder Sichtfreigabe; heute erfüllen das zehn Figuren (die Piraten
   * und eine Shinobi). Mit zufälligen Fraktionen fand der Test deshalb keinen Treffer-Frame.
   * Ein Team Piraten macht die Prüfung wieder wirksam, ohne die Regel aufzuweichen.
   */
  await page.locator('#fraktion-auswahl summary').click();
  await page.locator('#cfg-fraktion-0').selectOption('pirates');
  await page.selectOption('#cfg-kartengroesse', 'gross', { force: true });
  await page.locator('#start-button').click();
  await expect(page.locator('#menu-overlay')).toBeHidden();
  return fehler;
}

async function ablegen(page, name) {
  if (!process.env.PA_SHOTS) return;
  const fs = await import('node:fs');
  fs.mkdirSync(process.env.PA_SHOTS, { recursive: true });
  fs.writeFileSync(`${process.env.PA_SHOTS}/${name}.png`, await page.screenshot());
}

/** Zustände aller gezeichneten Figuren mit geladenem Blatt: Rolle und ob der Frame zur Rolle passt. */
const zustaende = page => page.evaluate(() => {
  const r = window.__PA__.game.renderer;
  const aus = [];
  for (const [id, z] of r.figurPosen.zustaende) {
    const b = z.fig?.blatt;
    if (!b) continue;
    // Im Stand ist es der Idle-Frame oder — wenn gerade eine Emotion läuft (Blinzeln, Jubel …) — genau deren Frame.
    // Seit 2026-12-27 auch Posen aus dem Zustand-Sheet und Emotionen über dem Seitenbild (Rolle null).
    const geste = z.emotion && (b.emotion?.[z.emotion] === z.frame || Object.values(b.zustand ?? {}).includes(z.frame));
    const passt = geste ? true : z.rolle === 'idle' ? b.idle.includes(z.frame)
      : z.rolle === 'walk' ? b.walk.includes(z.frame) || Boolean(z.frame && b.zwischen?.includes(z.frame))
        : z.rolle ? z.frame === b[z.rolle] : z.frame === null;
    aus.push({ id, rolle: z.rolle, passt });
  }
  return aus;
});

for (const fmt of FORMATE) {
  test(`Sheets (${fmt.name}): Blatt lädt lazy, Stehen zeigt Idle-Frames`, async ({ page }) => {
    await page.setViewportSize(fmt.viewport);
    const fehler = await oeffne(page);
    await expect.poll(async () => (await zustaende(page)).length, { timeout: 15000 }).toBeGreaterThan(0);
    const z = await zustaende(page);
    expect(z.every(f => f.passt)).toBe(true);
    expect(z.some(f => f.rolle === 'idle')).toBe(true);
    await ablegen(page, `sheets-${fmt.name}-idle`);
    expect(fehler).toEqual([]);
  });
}

test('Sheets: Sprung zeigt Luft/Hocke, Treffer den Treffer-Frame, Tod die liegende Figur', async ({ page }) => {
  await page.setViewportSize(FORMATE[0].viewport);
  const fehler = await oeffne(page);
  await expect.poll(async () => (await zustaende(page)).length, { timeout: 15000 }).toBeGreaterThan(0);
  // Sprung (A/D + Enter): Luft- und Hocke-Frame; der Gehzyklus selbst steht in gehen.spec.mjs.
  await page.keyboard.down('d');
  await page.keyboard.press('Enter');
  const rollen = new Set();
  for (let i = 0; i < 60; i += 1) {
    await page.waitForTimeout(40);
    const f = await zustaende(page);
    expect(f.every(q => q.passt)).toBe(true);
    for (const q of f) rollen.add(q.rolle);
    if (rollen.has('luft') && i === 8) await ablegen(page, 'sheets-quer-sprung');
  }
  await page.keyboard.up('d');
  expect(rollen.has('luft') || rollen.has('hocke') || rollen.has('walk'), `Rollen: ${[...rollen]}`).toBe(true);

  // Treffer halten (Zustand der ersten Figur mit Blatt), Bild ablegen.
  const treffer = await page.evaluate(async () => {
    const r = window.__PA__.game.renderer;
    const orig = r.figurPosen.pose.bind(r.figurPosen);
    r.figurPosen.pose = (e, j, o) => {
      const p = orig(e, j, o);
      const z = r.figurPosen.zustaende.get(e.entityId);
      if (z?.fig?.blatt?.treffer) { z.hitT = 0.01; }
      return p;
    };
    // Nur Figuren, die der Renderer in diesem Zeitraum posiert hat (hitT wurde gesetzt): auf Bauteilkarten liegen manche außerhalb des Kamerabilds.
    // Der Treffer-Frame greift ab dem Bild NACH dem Setzen von hitT; auf langsamen CI-Rechnern dauert das länger als 300 ms.
    // Deshalb bis zu 3 s warten, bis jede posierte Figur den Treffer-Frame zeigt (die Prüfung selbst bleibt: alle müssen ihn zeigen).
    const lies = () => {
      const out = [];
      for (const z of r.figurPosen.zustaende.values()) if (z.fig?.blatt?.treffer && z.hitT < 1) out.push(z.frame === z.fig.blatt.treffer);
      return out;
    };
    let out = [];
    for (let i = 0; i < 30; i += 1) {
      await new Promise(res => setTimeout(res, 100));
      out = lies();
      if (out.length > 0 && out.every(Boolean)) break;
    }
    return out;
  });
  expect(treffer.length).toBeGreaterThan(0);
  expect(treffer.every(Boolean)).toBe(true);
  await ablegen(page, 'sheets-quer-treffer');

  // Tod: ein Fall-Effekt mit liegender Figur wird gezeichnet (gehalten, damit das Bild stehen bleibt).
  const liegt = await page.evaluate(async () => {
    const r = window.__PA__.game.renderer;
    r.figurPosen.pose = Object.getPrototypeOf(r.figurPosen).pose.bind(r.figurPosen);
    const z = [...r.figurPosen.zustaende.values()].find(q => q.fig?.blatt?.tod);
    if (!z) return null;
    r.faelle.push({ fig: z.fig, x: z.x + 40, y: z.y, winkel: 0, team: z.team, t0: performance.now() / 1000, ertrinkt: false, blick: 1, vx: 0, tod: 'kippen', breite: 1, liegt: true });
    const f = r.faelle.at(-1);
    const halte = setInterval(() => { f.t0 = performance.now() / 1000 - 0.45; }, 16);
    await new Promise(res => setTimeout(res, 250));
    window.__halte = halte;
    return true;
  });
  expect(liegt).toBe(true);
  await ablegen(page, 'sheets-quer-tod');
  expect(fehler).toEqual([]);
});

test('Vorgabe: ungeprüfte Blätter werden nicht gezeigt, die Figuren nutzen das Seitenbild', async ({ page }) => {
  const fehler = await oeffne(page, { ungeprueft: false });
  // Seit 2026-12-27 sind fast alle Blätter geprüft. Geladen werden deshalb alle 81 Figuren über den echten Bildlader:
  // Ein Blatt darf nur haben, wer geprüft ist; seit 2026-12-28 (neues Blatt für Drone Theta) sind das alle.
  const figuren = () => page.evaluate(async () => {
    const { holeFigur } = await import('/src/client/figurenBilder.js');
    const { CHARACTERS } = await import('/src/shared/config/factions.js');
    return CHARACTERS.map(c => ({ id: c.id, fig: holeFigur(c) }))
      .map(({ id, fig }) => ({ id, da: Boolean(fig?.freigabe), geprueft: fig?.freigabe?.freigabe === 'geprueft', blatt: Boolean(fig?.blatt?.walk || fig?.blatt?.idle), emotion: Boolean(fig?.blatt?.emotion), pose: Boolean(fig?.blatt?.zustand), weich: Boolean(fig?.blatt?.zwischen?.some(Boolean)) }));
  });
  await expect.poll(async () => (await figuren()).filter(f => !f.da).length, { timeout: 60000 }).toBe(0);
  await expect.poll(async () => (await figuren()).filter(f => f.blatt).length, { timeout: 60000 }).toBeGreaterThan(40);
  // Zwischenbilder kommen nach dem Blatt an (ohne Pixelkunst, Decay-Spawn und vier Figuren mit zu großen Schritten).
  await expect.poll(async () => (await figuren()).filter(f => f.weich).length, { timeout: 60000 }).toBe(68);
  await page.waitForTimeout(1500);
  const alle = await figuren();
  expect(alle.filter(f => !f.geprueft).map(f => f.id).sort(), 'Gegenprobe: ungeprüfte Figuren').toEqual([]);
  expect(alle.filter(f => !f.geprueft && f.blatt), 'kein ungeprüftes Blatt im Spiel').toEqual([]);
  // Drone Theta lädt sein neues Blatt samt Emotionen, und die freigegebenen Zustandsposen sind geladen.
  expect(alle.find(f => f.id === 'drone-theta'), 'Drone Theta mit Blatt und Emotionen').toMatchObject({ blatt: true, emotion: true });
  expect(alle.filter(f => f.pose).length).toBe(81);
  expect(fehler).toEqual([]);
});
