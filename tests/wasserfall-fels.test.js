/**
 * Geländefassung 24 (TODO 2.2 „Wasserfall im Bild“): Die Quelle eines Wasserfalls liegt am Fels (die Wand wird direkt neben der
 * ersten nassen Spalte gemessen), und in Geheimgängen entsteht kein See mehr. Bis Fassung 23 schwebten die meisten Quellen in der
 * Luft und fast jeder Geheimgang war geflutet (sichtbar durch den Fels). Fassung 23 bleibt bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { fuelleMulden, planeWasserfaelle } from '../src/engine/hoehlenSeen.js';
import { imGeheimgang } from '../src/shared/geheimgang.js';
import { GELAENDE_GEHEIM, GELAENDE_FALLWAND, GELAENDE_STANDARD, normalisiereGelaende } from '../src/shared/config/gelaende.js';
import { MENUE_FASSUNGEN, MENUE_KARTENTYP } from '../src/shared/config/menueStart.js';

/** Oberflächenprofil `ob[x]` (erste feste Zeile je Spalte), Raster 60 Zeilen, Zelle 4 px. */
function profil(ob) {
  const W = ob.length; const H = 60;
  const level = new Float32Array(W * H);
  const fest = (x, y) => y >= ob[x];
  const feld = { width: W, height: H, worldScale: 4, setLevel: (x, y, v) => { level[y * W + x] = v; }, getLevel: (x, y) => level[y * W + x], wecke() {} };
  return { W, level, feld, fest };
}

test('Fassung 24 bleibt gültig (Standard ist mindestens 24); 23 bleibt gültig', () => {
  assert.ok(GELAENDE_STANDARD >= GELAENDE_FALLWAND);
  assert.equal(normalisiereGelaende(GELAENDE_GEHEIM), GELAENDE_GEHEIM);
  assert.equal(normalisiereGelaende(GELAENDE_FALLWAND), GELAENDE_FALLWAND);
});

test('Wand direkt am Teich: beide Fassungen planen denselben Fall knapp unter der Krone', () => {
  const ob = Array.from({ length: 60 }, (_, x) => (x < 10 ? 15 : x < 40 ? 42 : 36));
  for (const amFels of [false, true]) {
    const p = profil(ob);
    const faelle = planeWasserfaelle(p.feld, p.fest, fuelleMulden(p.feld, p.fest, 58), amFels);
    assert.equal(faelle.length, 1, `amFels=${amFels}`);
    assert.deepEqual([faelle[0].qx, faelle[0].qy], [10, 16]);
    assert.ok(p.fest(faelle[0].qx - 1, faelle[0].qy), 'Fels neben der Quelle');
  }
});

test('Teich in breiter Mulde: Fassung 23 setzt die Quelle in die Luft, Fassung 24 plant keinen Fall', () => {
  // Teich bei 30..39 (Grund Zeile 42) zwischen zwei langen, flachen Hängen; die Mulde reicht bis Zeile 31 (Rand rechts außen)
  const ob = Array.from({ length: 60 }, (_, x) => (x < 10 ? 15 : x < 30 ? 30 + Math.floor((x - 10) / 2) : x < 40 ? 42 : 40 - Math.floor((x - 40) / 2)));
  const alt = profil(ob);
  const [schwebt] = planeWasserfaelle(alt.feld, alt.fest, fuelleMulden(alt.feld, alt.fest, 58), false);
  assert.ok(schwebt, 'Fassung 23 plant einen Fall');
  assert.equal(alt.fest(schwebt.qx - 1, schwebt.qy), false, 'und dessen Quelle schwebt');
  const neu = profil(ob);
  assert.deepEqual(planeWasserfaelle(neu.feld, neu.fest, fuelleMulden(neu.feld, neu.fest, 58), true), []);
});

test('Menükarten: Fassung 23 flutet Geheimgänge, Fassung 24 lässt sie trocken; Höhlenseen bleiben', () => {
  const nassImGang = gelaende => {
    let gang = 0; let sonst = 0;
    for (const seed of [1, 2]) {
      const m = new MatchController({ seed, teams: 2, playersPerTeam: 2, ...MENUE_FASSUNGEN, gelaende, kartentyp: MENUE_KARTENTYP });
      m.start();
      const w = m.water;
      for (let y = 0; y < w.height; y += 1) {
        for (let x = 0; x < w.width; x += 1) {
          if (w.getLevel(x, y) <= 0.02 || y * 4 >= m.height * 0.6) continue; // nur über dem Meer
          if (imGeheimgang(m.geheimgaenge, x * 4, y * 4)) gang += 1; else sonst += 1;
        }
      }
    }
    return { gang, sonst };
  };
  const alt = nassImGang(GELAENDE_GEHEIM);
  const neu = nassImGang(GELAENDE_FALLWAND);
  assert.ok(alt.gang > 100, `Fassung 23: ${alt.gang} nasse Zellen im Gang`);
  assert.equal(neu.gang, 0, 'Fassung 24: kein Wasser im Geheimgang');
  assert.ok(neu.sonst > 0, 'übrige Seen und Teiche bleiben');
});
