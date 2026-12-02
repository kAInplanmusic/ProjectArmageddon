/**
 * Geländefassung 25 (TODO 2.2 „mehr Wasserfälle“): Wasserfälle auch aus Höhlenwänden in Höhlenseen und von Klippen ins Meer, immer
 * mit Fels neben der Quelle; höchstens `WASSERFALL_MEHR.anzahl` je Karte, mit Mindestabstand. Fassung 24 bleibt bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { fuelleHoehlenSeen, planeMehrWasserfaelle, wasserfallSchritt, wasserfaelleVon } from '../src/engine/hoehlenSeen.js';
import { GELAENDE_FALLWAND, GELAENDE_FAELLE, GELAENDE_STANDARD, WASSERFALL, WASSERFALL_MEHR, normalisiereGelaende } from '../src/shared/config/gelaende.js';
import { MENUE_FASSUNGEN, MENUE_KARTENTYP } from '../src/shared/config/menueStart.js';

/** Raster W × H (Zelle 4 px) aus einer Luftmaske; `meer` ab Zeile `spiegel` geflutet (wie der Partieaufbau). */
function raster(W, H, istLuft, spiegel = H) {
  const level = new Float32Array(W * H);
  const fest = (x, y) => !istLuft(x, y);
  const feld = { width: W, height: H, worldScale: 4, setLevel: (x, y, v) => { level[y * W + x] = v; }, getLevel: (x, y) => level[y * W + x], wecke() {} };
  for (let y = spiegel; y < H; y += 1) for (let x = 0; x < W; x += 1) if (!fest(x, y)) level[y * W + x] = 1;
  return { W, H, level, feld, fest, summe: () => level.reduce((a, b) => a + b, 0) };
}

test('Fassung 25 bleibt gültig (Standard ist mindestens 25); 24 bleibt gültig', () => {
  assert.ok(GELAENDE_STANDARD >= GELAENDE_FAELLE);
  assert.equal(normalisiereGelaende(GELAENDE_FAELLE), GELAENDE_FAELLE);
  assert.equal(normalisiereGelaende(GELAENDE_FALLWAND), GELAENDE_FALLWAND);
});

test('Höhlensee: Quelle in der Ecke unter der Decke, an der Wand; die Pumpe hält die Menge', () => {
  // Fels überall, eine geschlossene Höhle x 10..29, y 10..29 (Himmel oben, Zeilen 0..2)
  const r = raster(40, 40, (x, y) => y < 3 || (x >= 10 && x < 30 && y >= 10 && y < 30));
  const { becken } = fuelleHoehlenSeen(r.feld, r.fest, r.H);
  assert.equal(becken.length, 1);
  const faelle = planeMehrWasserfaelle(r.feld, r.fest, [], becken, r.H);
  assert.equal(faelle.length, 1, 'zweite Seite liegt näher als der Mindestabstand');
  const [f] = faelle;
  assert.equal(f.art, 'hoehle');
  assert.equal(f.qy, 10, 'knapp unter der Decke');
  assert.ok(r.fest(f.qx === 10 ? 9 : f.qx + 2, f.qy), 'Fels neben der Quelle');
  const vorher = r.summe();
  for (let t = 0; t < 60; t += 1) wasserfallSchritt(r.feld, t * WASSERFALL.alle);
  assert.ok(Math.abs(r.summe() - vorher) < 1e-6, 'Kreislauf');
  assert.ok(r.level[f.qy * r.W + f.qx] > 0, 'Quelle führt Wasser');
});

test('Klippe ins Meer: Quelle knapp unter der Kante, die Pumpe nimmt aus dem Meer am Fuß', () => {
  // Land links (x < 20) bis Zeile 12, rechts offenes Meer ab Zeile 30
  const r = raster(60, 40, (x, y) => (x < 20 ? y < 12 : y < 36), 30);
  const faelle = planeMehrWasserfaelle(r.feld, r.fest, [], [], 30);
  assert.equal(faelle.length, 1);
  const [f] = faelle;
  assert.deepEqual([f.art, f.qx, f.qy], ['klippe', 20, 13]);
  assert.ok(r.fest(19, 13), 'Fels neben der Quelle');
  assert.ok(f.x0 >= 20 && f.x1 - f.x0 === WASSERFALL_MEHR.meerBreite && f.pegel === 30, 'Pumpe aus dem Meer neben dem Fuß');
  const vorher = r.summe();
  for (let t = 0; t < 60; t += 1) wasserfallSchritt(r.feld, t * WASSERFALL.alle);
  assert.ok(Math.abs(r.summe() - vorher) < 1e-6, 'Kreislauf');
});

test('Ohne Fels neben der Quelle kein Fall; Mindestabstand und Höchstzahl gelten', () => {
  // flacher Strand: Land fällt sanft ins Meer — keine Klippe
  const strand = raster(60, 40, (x, y) => y < 30 - Math.max(0, 20 - x), 30);
  assert.deepEqual(planeMehrWasserfaelle(strand.feld, strand.fest, [], [], 30), []);
  // viele Höhlen nebeneinander: höchstens `anzahl`, je mindestens `abstand` Spalten auseinander
  const viele = raster(400, 40, (x, y) => y < 3 || (x % 20 >= 4 && x % 20 < 14 && y >= 10 && y < 30));
  const { becken } = fuelleHoehlenSeen(viele.feld, viele.fest, viele.H);
  const faelle = planeMehrWasserfaelle(viele.feld, viele.fest, [], becken, viele.H);
  assert.equal(faelle.length, WASSERFALL_MEHR.anzahl);
  for (const a of faelle) for (const b of faelle) if (a !== b) assert.ok(Math.abs(a.qx - b.qx) >= WASSERFALL_MEHR.abstand);
});

test('Menükarten: Fassung 25 hat deutlich mehr Wasserfälle als 24, alle mit Fels neben der Quelle', () => {
  const zaehle = gelaende => {
    let n = 0;
    for (const seed of [1, 4, 9]) {
      const m = new MatchController({ seed, teams: 2, playersPerTeam: 2, ...MENUE_FASSUNGEN, gelaende, kartentyp: MENUE_KARTENTYP });
      m.start();
      for (const f of wasserfaelleVon(m.water)) {
        n += 1;
        const fels = [f.qx - 1, f.qx + 2].some(x => m.terrain.isSolid(x * 4, f.qy * 4));
        assert.ok(fels, `Seed ${seed}: Fels neben der Quelle ${f.qx}/${f.qy}`);
      }
    }
    return n;
  };
  const alt = zaehle(GELAENDE_FALLWAND);
  const neu = zaehle(GELAENDE_FAELLE);
  assert.ok(neu >= alt + 5, `Fassung 24: ${alt}, Fassung 25: ${neu}`);
});
