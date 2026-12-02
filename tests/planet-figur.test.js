/**
 * Biomregel-Fassung 13 (TODO 2.12a, Schritt C1): Figuren fallen, landen und stehen auf Planeten zur Mitte. Fassung 12 bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { BIOMREGELN_MITTE, BIOMREGELN_FIGUR, BIOMREGELN_STANDARD } from '../src/shared/config/biomregeln.js';
import { untenAn, sprungRadial, figurSchrittRadial } from '../src/engine/planetFigur.js';
import { BEWEGUNG_STANDARD } from '../src/shared/config/bewegung.js';
import { GELAENDE_HOEHE } from '../src/shared/config/gelaende.js'; // Planet ohne Tunnel (Geländefassung 20): Gehen und Liegen auf der Außenfläche

const planet = (biomregeln, seed = 5) => {
  const m = new MatchController({ seed, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'klassisch', biomregeln, turnDurationMs: 1e9, format: '1:1', kartenart: 'rundPlanet', gelaende: GELAENDE_HOEHE, bewegung: BEWEGUNG_STANDARD });
  m.start();
  return m;
};
const abstand = (m, id, z) => Math.hypot((m.world.getComponent(id, 'Position', 'x') ?? 0) - z.x, (m.world.getComponent(id, 'Position', 'y') ?? 0) - z.y);

test('Fassung 13 bleibt gültig (Standard ist neuer)', () => {
  assert.ok(BIOMREGELN_STANDARD >= BIOMREGELN_FIGUR);
});

test('Hilfsrechnung: unten zeigt zur Mitte, Sprung nach außen, Tangente oben = rechts', () => {
  const z = { x: 100, y: 100, kern: 10 };
  assert.deepEqual(untenAn(100, 0, z), { ux: 0, uy: 1 });
  const links = untenAn(0, 100, z);
  assert.ok(links.ux === 1 && Math.abs(links.uy) < 1e-12);
  const v = sprungRadial(100, 0, 5, 2, z);
  assert.ok(v.vy < 0 && v.vx > 0, 'oben: nach oben und nach rechts');
  const seite = sprungRadial(0, 100, 5, 0, z);
  assert.ok(seite.vx < 0 && Math.abs(seite.vy) < 1e-12, 'links am Planeten: nach links (außen)');
});

test('Auf dem Planeten fällt eine Figur seitlich zur Mitte, landet und steht', () => {
  const m = planet(BIOMREGELN_FIGUR);
  const z = m.schwerkraftZentrum;
  assert.ok(z, 'Zentrum');
  const id = m.activePlayerId;
  // links neben den Planeten, auf Höhe der Mitte, 80 px vor seiner Oberfläche
  let rand = 0;
  while (rand < z.x && !m.terrain.isSolid(rand, z.y)) rand += 1;
  assert.ok(rand > 100, `Platz links vom Planeten (${rand})`);
  let x = rand - 80;
  m.world.setComponent(id, 'Position', 'x', x);
  m.world.setComponent(id, 'Position', 'y', z.y);
  m.world.setComponent(id, 'Velocity', 'x', 0);
  m.world.setComponent(id, 'Velocity', 'y', 0);
  const vorher = abstand(m, id, z);
  for (let i = 0; i < 400 && !m.isGrounded(id); i += 1) m.step();
  assert.ok(m.isGrounded(id), 'steht');
  assert.ok(abstand(m, id, z) < vorher - 50, 'zur Mitte gefallen');
  assert.ok(Math.abs(m.world.getComponent(id, 'Position', 'x') - (rand - 10)) < 6, 'steht seitlich auf der Oberfläche');
  assert.ok(Math.abs((m.world.getComponent(id, 'Position', 'y') ?? 0) - z.y) < 60, 'nicht nach unten weggefallen');
  x = m.world.getComponent(id, 'Position', 'x');
  for (let i = 0; i < 60; i += 1) m.step();
  assert.ok(Math.abs(m.world.getComponent(id, 'Position', 'x') - x) < 3, 'bleibt stehen');
  const r = abstand(m, id, z);
  assert.equal(m.jump(id, 0).ok, true);
  for (let i = 0; i < 8; i += 1) m.step();
  assert.ok(abstand(m, id, z) > r + 3, 'der Sprung geht nach außen');
});

test('Fassung 12: Figuren fallen weiter nach unten', () => {
  const m = planet(BIOMREGELN_MITTE);
  const id = m.activePlayerId;
  const z = m.schwerkraftZentrum;
  m.world.setComponent(id, 'Position', 'x', 40);
  m.world.setComponent(id, 'Position', 'y', z.y);
  m.world.setComponent(id, 'Velocity', 'x', 0);
  m.world.setComponent(id, 'Velocity', 'y', 0);
  for (let i = 0; i < 30; i += 1) m.step();
  assert.ok(m.world.getComponent(id, 'Position', 'y') > z.y + 30, 'fällt nach unten');
  assert.ok(Math.abs(m.world.getComponent(id, 'Position', 'x') - 40) < 5, 'nicht zur Mitte');
});

test('Schritt ohne Gelände fällt frei zur Mitte', () => {
  const s = figurSchrittRadial({ terrain: null, x: 0, y: 100, vx: 0, vy: 0, g: 0.4, zentrum: { x: 100, y: 100, kern: 10 } });
  assert.ok(s.vx > 0 && Math.abs(s.vy) < 1e-12 && !s.gelandet);
});

test('C2: Gehen folgt der Planetenoberfläche über die Flanke', () => {
  const m = planet(BIOMREGELN_FIGUR);
  const z = m.schwerkraftZentrum;
  const id = m.activePlayerId;
  // auf den Planeten oben in der Mitte setzen und landen lassen
  let oben = 0;
  while (oben < z.y && !m.terrain.isSolid(z.x, oben)) oben += 1;
  m.world.setComponent(id, 'Position', 'x', z.x);
  m.world.setComponent(id, 'Position', 'y', oben - 40);
  m.world.setComponent(id, 'Velocity', 'x', 0);
  m.world.setComponent(id, 'Velocity', 'y', 0);
  for (let i = 0; i < 200 && !m.isGrounded(id); i += 1) m.step();
  assert.ok(m.isGrounded(id), 'steht oben');
  const r0 = abstand(m, id, z);
  const y0 = m.world.getComponent(id, 'Position', 'y');
  const radien = [];
  for (let i = 0; i < 1500; i += 1) {
    if (i % 20 === 0) assert.equal(m.gehen.setzeRichtung(id, 1).ok, true);
    m.step();
    radien.push(abstand(m, id, z));
  }
  const x1 = m.world.getComponent(id, 'Position', 'x');
  const y1 = m.world.getComponent(id, 'Position', 'y');
  assert.ok(x1 > z.x + 100, `nach rechts gegangen (${x1.toFixed(0)})`);
  assert.ok(y1 > y0 + 60, `über die Flanke abwärts gelaufen (${y0.toFixed(0)} → ${y1.toFixed(0)})`);
  assert.ok(Math.max(...radien) < r0 + 40, 'nie vom Planeten abgehoben');
  assert.ok(m.isGrounded(id), 'steht am Ende auf dem Planeten');
});

test('C4: Drehwinkel im Bild — Füße zur Mitte, Kopf nach außen (nur Anzeige)', async () => {
  const { planetDrehung } = await import('../src/client/rendererOverlays.js');
  const z = { x: 100, y: 100 };
  // Canvas-Drehung um w: lokales „oben“ (0, −1) wird zu (sin w, −cos w).
  const oben = (x, y) => { const w = planetDrehung(x, y, z); return [Math.sin(w), -Math.cos(w)]; };
  const nah = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
  assert.ok(nah(oben(100, 0), [0, -1]), 'oben auf dem Planeten: aufrecht');
  assert.ok(nah(oben(200, 100), [1, 0]), 'rechts: Kopf zeigt nach rechts');
  assert.ok(nah(oben(100, 200), [0, 1]), 'unten: Kopf zeigt nach unten');
  assert.ok(nah(oben(0, 100), [-1, 0]), 'links: Kopf zeigt nach links');
});

test('C4: Im gedrehten Bild zeigt das Rohr (lokal = Winkel + Drehung) weiter in den Weltwinkel des Schusses', async () => {
  const { planetDrehung } = await import('../src/client/rendererOverlays.js');
  const z = { x: 100, y: 100 };
  for (const [x, y] of [[200, 100], [30, 160], [120, 10]]) {
    const w = planetDrehung(x, y, z);
    for (const winkel of [0, Math.PI / 4, 2.5]) {
      const lokal = winkel + w;
      // Canvas rotate(w): (lx, ly) → (lx·cos w − ly·sin w, lx·sin w + ly·cos w)
      const [lx, ly] = [Math.cos(lokal), -Math.sin(lokal)];
      const welt = [lx * Math.cos(w) - ly * Math.sin(w), lx * Math.sin(w) + ly * Math.cos(w)];
      assert.ok(Math.abs(welt[0] - Math.cos(winkel)) < 1e-9 && Math.abs(welt[1] + Math.sin(winkel)) < 1e-9);
    }
  }
  const quelle = (await import('node:fs')).readFileSync(new URL('../src/client/renderer.js', import.meta.url), 'utf8');
  assert.match(quelle, /const lokal = angle \+ drehung;/, 'Renderer gleicht die Drehung am Rohr aus');
});
