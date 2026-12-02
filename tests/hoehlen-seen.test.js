/**
 * Geländefassung 22 (TODO 2.2): Geschlossene Hohlräume über dem Meer bekommen einen flachen See am Grund. Fassung 21 bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { fuelleHoehlenSeen } from '../src/engine/hoehlenSeen.js';
import { GELAENDE_TUNNEL, GELAENDE_SEEN, GELAENDE_STANDARD, HOEHLEN_SEEN, normalisiereGelaende } from '../src/shared/config/gelaende.js';
import { DROWN_LEVEL } from '../src/shared/config/water.js';
import { PLAYER_HALF_HEIGHT } from '../src/shared/config/player.js';

/** Raster 60 × 40 (Zelle 4 px): Fels überall, zwei Kammern 20 × 12; die rechte hat einen Schacht nach oben. */
function raster() {
  const W = 60; const H = 40;
  const luft = new Uint8Array(W * H);
  const raum = (x0, y0, w, h) => { for (let y = y0; y < y0 + h; y += 1) for (let x = x0; x < x0 + w; x += 1) luft[y * W + x] = 1; };
  for (let y = 0; y < 6; y += 1) for (let x = 0; x < W; x += 1) luft[y * W + x] = 1; // Himmel
  raum(5, 15, 20, 12);
  raum(35, 15, 20, 12);
  raum(44, 5, 2, 10); // Schacht der rechten Kammer
  const level = new Float32Array(W * H);
  const feld = { width: W, height: H, worldScale: 4, setLevel: (x, y, v) => { level[y * W + x] = v; }, getLevel: (x, y) => level[y * W + x] };
  return { W, H, feld, level, fest: (x, y) => !luft[y * W + x] };
}

test('Fassung 22 bleibt gültig (Standard ist neuer); 21 ebenso', () => {
  assert.ok(GELAENDE_STANDARD >= GELAENDE_SEEN);
  assert.equal(normalisiereGelaende(GELAENDE_TUNNEL), GELAENDE_TUNNEL);
});

test('Geschlossene Kammer bekommt einen flachen See am Grund, die offene nicht; Tiefe begrenzt', () => {
  const r = raster();
  const e = fuelleHoehlenSeen(r.feld, r.fest, r.H);
  assert.equal(e.seen, 1);
  const tiefe = Math.min(Math.floor(HOEHLEN_SEEN.maxTiefe / 4), Math.floor(12 * HOEHLEN_SEEN.anteil));
  for (let x = 5; x < 25; x += 1) {
    assert.equal(r.level[26 * r.W + x], 1, 'Grund der linken Kammer');
    assert.equal(r.level[(26 - tiefe) * r.W + x], 0, 'darüber Luft');
  }
  for (let x = 35; x < 55; x += 1) assert.equal(r.level[26 * r.W + x], 0, 'offene Kammer bleibt trocken');
  assert.equal(e.zellen, 20 * tiefe);
});

function partie(gelaende, seed) {
  const m = new MatchController({ seed, teams: 2, playersPerTeam: 2, kartentyp: 'autonom', biom: 'klassisch', gelaende, turnDurationMs: 1e9 });
  m.start();
  return m;
}

test('Ganze Karten: Fassung 22 hat mindestens so viel Wasser wie 21 und auf einigen Karten mehr; keine Figur ertrinkt zu Beginn', () => {
  let mehr = 0;
  for (const seed of [1, 2, 3, 4, 5]) {
    const alt = partie(GELAENDE_TUNNEL, seed);
    const neu = partie(GELAENDE_SEEN, seed);
    assert.ok(neu.water.totalVolume() >= alt.water.totalVolume());
    if (neu.water.totalVolume() > alt.water.totalVolume()) mehr += 1;
    for (const p of neu.players) {
      const x = neu.world.getComponent(p.entityId, 'Position', 'x');
      const y = neu.world.getComponent(p.entityId, 'Position', 'y');
      assert.ok(neu.waterLevelAt(x, y - 6) < DROWN_LEVEL, `Seed ${seed}: Figur nicht unter Wasser`);
    }
  }
  assert.ok(mehr >= 2, `mehr Wasser auf ${mehr} von 5 Karten`);
});

test('Deterministisch: gleiche Karte, gleiches Wasser', () => {
  assert.equal(partie(GELAENDE_SEEN, 4).stateHash(), partie(GELAENDE_SEEN, 4).stateHash());
});

test('Die Seetiefe bleibt unter der halben Figurenhöhe: eine stehende Figur hat die Mitte über Wasser', () => {
  assert.ok(HOEHLEN_SEEN.maxTiefe < PLAYER_HALF_HEIGHT, `${HOEHLEN_SEEN.maxTiefe} px < ${PLAYER_HALF_HEIGHT} px`);
});

/** Profil-Raster: Boden ab `ob(x)` bis unten, darüber Luft; optional ein Loch (Luftschacht) unter der Mulde. */
function profil(ob, { loch = null } = {}) {
  const W = ob.length; const H = 60;
  const level = new Float32Array(W * H);
  const fest = (x, y) => y >= ob[x] && !(loch && x === loch.x && y >= ob[x] && y < loch.bis) && !(loch && y >= loch.bis - 2 && y < loch.bis && x >= loch.x - 6 && x <= loch.x + 6);
  const feld = { width: W, height: H, worldScale: 4, setLevel: (x, y, v) => { level[y * W + x] = v; }, getLevel: (x, y) => level[y * W + x], wecke() {} };
  return { W, H, level, feld, fest };
}

test('Mulden: eine Senke wird ein flacher, ebener Teich (höchstens maxTiefe); eine Senke mit Loch nach unten bleibt trocken', async () => {
  const { fuelleMulden } = await import('../src/engine/hoehlenSeen.js');
  const ob = Array.from({ length: 40 }, (_, x) => (x < 10 || x >= 30 ? 20 : 30));
  const p = profil(ob);
  const teiche = fuelleMulden(p.feld, p.fest, 55);
  assert.equal(teiche.length, 1);
  const tiefe = Math.floor(HOEHLEN_SEEN.maxTiefe / 4);
  for (let x = 10; x < 30; x += 1) {
    assert.equal(p.level[29 * p.W + x], 1, 'Grund nass');
    assert.equal(p.level[(30 - tiefe - 1) * p.W + x], 0, 'darüber trocken: eben und flach');
  }
  const leck = profil(ob, { loch: { x: 20, bis: 50 } });
  assert.equal(fuelleMulden(leck.feld, leck.fest, 55).length, 0, 'undichte Mulde bleibt trocken');
});

test('Wasserfall: über einem Teich an einer Felswand geplant; die Pumpe hält die Gesamtmenge', async () => {
  const { fuelleMulden, planeWasserfaelle, wasserfallSchritt } = await import('../src/engine/hoehlenSeen.js');
  const { WASSERFALL } = await import('../src/shared/config/gelaende.js');
  // links eine hohe Wand (Krone Zeile 15), Teich bei 40..41, rechts flacher Rand
  const ob = Array.from({ length: 60 }, (_, x) => (x < 10 ? 15 : x < 40 ? 42 : 36));
  const p = profil(ob);
  const teiche = fuelleMulden(p.feld, p.fest, 58);
  const faelle = planeWasserfaelle(p.feld, p.fest, teiche);
  assert.equal(faelle.length, 1);
  assert.equal(faelle[0].qy, 16, 'Quelle knapp unter der Krone');
  const summe = () => p.level.reduce((s, v) => s + v, 0);
  const vorher = summe();
  for (let t = 0; t < 30; t += 1) wasserfallSchritt(p.feld, t * WASSERFALL.alle);
  assert.ok(Math.abs(summe() - vorher) < 1e-6, 'Kreislauf: nichts kommt hinzu, nichts geht verloren');
  assert.ok(p.level[16 * p.W + faelle[0].qx] > 0, 'Quelle führt Wasser');
});
