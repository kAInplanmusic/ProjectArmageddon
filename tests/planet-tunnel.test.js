/**
 * Geländefassung 21 (TODO 2.3): Der runde Planet hat einen hohlen Kern (Ringhöhle um einen festen Innenkern) und verzweigte Tunnel
 * von den Flanken in die Höhle; der Stand auf der Kappe bleibt unberührt. Fassung 20 bleibt bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { GELAENDE_HOEHE, GELAENDE_TUNNEL, GELAENDE_STANDARD, PLANET_TUNNEL, normalisiereGelaende } from '../src/shared/config/gelaende.js';
import { baueRundeKarte, pruefeRundeKarte } from '../src/shared/terrainRund.js';
import { BIOMREGELN_STANDARD } from '../src/shared/config/biomregeln.js';

function rng(seed) {
  let s = seed >>> 0;
  return { next: () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; } };
}
const fest = (k, w, x, y) => k.bitmap[Math.round(y) * w + Math.round(x)] === 1;

/** Erreicht die Luft vom Kartenrand die Höhle (Flutfüllung über freie Pixel, Raster 2)? */
function hoehleOffen(k, w, h) {
  const [cx, cy] = k.rund.mitte;
  const ziel = Math.round(cy - (k.rund.hohl.kern + k.rund.hohl.hoehle) / 2);
  const s = 2;
  const W = Math.floor(w / s); const H = Math.floor(h / s);
  const besucht = new Uint8Array(W * H);
  const stapel = [0];
  besucht[0] = 1;
  while (stapel.length) {
    const i = stapel.pop();
    const x = i % W; const y = (i - x) / W;
    if (Math.abs(x * s - cx) < 4 && Math.abs(y * s - ziel) < 4) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx; const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (besucht[j] || fest(k, w, nx * s, ny * s)) continue;
      besucht[j] = 1;
      stapel.push(j);
    }
  }
  return false;
}

test('Fassung 21 bleibt gültig (Standard ist neuer); 20 ebenso', () => {
  assert.ok(GELAENDE_STANDARD >= GELAENDE_TUNNEL);
  assert.equal(normalisiereGelaende(GELAENDE_HOEHE), GELAENDE_HOEHE);
});

test('Hohler Kern: Ringhöhle frei, Innenkern fest, Tunnel verbinden die Höhle mit außen; Stand bleibt breit genug', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    for (const seite of [960, 1920]) {
      const k = baueRundeKarte({ rng: rng(seed), width: seite, height: seite, art: 'rundPlanet', fassung: GELAENDE_TUNNEL });
      const [cx, cy] = k.rund.mitte;
      const { kern, hoehle, tunnel } = k.rund.hohl;
      assert.ok(tunnel >= PLANET_TUNNEL.tunnel[0] && tunnel <= PLANET_TUNNEL.tunnel[1]);
      assert.equal(fest(k, seite, cx, cy), true, 'Innenkern fest');
      assert.equal(fest(k, seite, cx, cy - (kern + hoehle) / 2), false, 'Ringhöhle frei');
      assert.ok(hoehle - kern >= 40, `lichte Höhe ${hoehle - kern}`);
      assert.ok(hoehleOffen(k, seite, seite), `Seed ${seed}/${seite}: Höhle von außen erreichbar`);
      assert.equal(pruefeRundeKarte(k, seite, seite).ok, true, `Seed ${seed}/${seite}: Stand`);
    }
  }
});

test('Fassung 20: kein hohler Kern, Karte unverändert gegenüber dem Bau ohne Fassungsangabe', () => {
  const alt = baueRundeKarte({ rng: rng(4), width: 960, height: 960, art: 'rundPlanet', fassung: GELAENDE_HOEHE });
  const ohne = baueRundeKarte({ rng: rng(4), width: 960, height: 960, art: 'rundPlanet' });
  assert.equal(alt.rund.hohl, undefined);
  assert.deepEqual(alt.bitmap, ohne.bitmap);
  const [cx, cy] = alt.rund.mitte;
  assert.equal(fest(alt, 960, cx, cy - 0.36 * alt.rund.halbachsen[0]), true, 'kein Ring');
});

test('Ganze Partie auf dem hohlen Planeten startet, die Figuren stehen auf der Kappe, der Lauf ist deterministisch', () => {
  const lauf = () => {
    const m = new MatchController({ seed: 3, teams: 2, playersPerTeam: 2, kartentyp: 'autonom', biom: 'klassisch', format: '1:1', kartenart: 'rundPlanet', biomregeln: BIOMREGELN_STANDARD, turnDurationMs: 400, maxRounds: 3 });
    m.start();
    const z = m.schwerkraftZentrum;
    for (const p of m.players) assert.ok(m.world.getComponent(p.entityId, 'Position', 'y') < z.y, 'Start oben auf der Kappe');
    for (let i = 0; i < 3000 && m.status === 'playing'; i += 1) { m.step(); m.consumeEvents(); }
    return m.stateHash();
  };
  assert.equal(lauf(), lauf());
});
