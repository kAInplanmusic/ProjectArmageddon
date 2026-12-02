/**
 * Geländefassung 26 (TODO 2.3 „runde Höhle und schwebende Insel beleben“): Die runde Höhle bekommt Seitengrotten und Felsvorsprünge,
 * die schwebende Insel einen Seitentunnel in eine Kammer und eine Grotte, die von unten offen ist. Der Stand bleibt; Fassung 25
 * bleibt bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { GELAENDE_FAELLE, GELAENDE_RUND_LEBEN, GELAENDE_STANDARD, RUND_LEBEN, normalisiereGelaende } from '../src/shared/config/gelaende.js';
import { baueRundeKarte, pruefeRundeKarte } from '../src/shared/terrainRund.js';

function rng(seed) {
  let s = seed >>> 0;
  return { next: () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; } };
}
const luft = k => k.bitmap.reduce((n, v) => n + (v ? 0 : 1), 0);

/** Flutfüllung über freie Pixel (Raster 2) vom Punkt `start`; liefert die Menge erreichter Rasterzellen. */
function erreichbar(k, w, h, [sx, sy]) {
  const s = 2; const W = Math.floor(w / s); const H = Math.floor(h / s);
  const frei = (x, y) => !k.bitmap[(y * s) * w + x * s];
  const besucht = new Uint8Array(W * H);
  const start = Math.floor(sy / s) * W + Math.floor(sx / s);
  const stapel = [start];
  besucht[start] = 1;
  while (stapel.length) {
    const i = stapel.pop();
    const x = i % W; const y = (i - x) / W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx; const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (besucht[j] || !frei(nx, ny)) continue;
      besucht[j] = 1;
      stapel.push(j);
    }
  }
  return (x, y) => besucht[Math.floor(y / s) * W + Math.floor(x / s)] === 1;
}

test('Fassung 26 ist der Standard; 25 bleibt gültig', () => {
  assert.equal(GELAENDE_STANDARD, GELAENDE_RUND_LEBEN);
  assert.equal(normalisiereGelaende(GELAENDE_FAELLE), GELAENDE_FAELLE);
});

test('Fassung 25: runde Höhle und Insel unverändert gegenüber dem Bau ohne Fassungsangabe', () => {
  for (const art of ['rundeHoehle', 'schwebendeInsel']) {
    const alt = baueRundeKarte({ rng: rng(4), width: 960, height: 960, art, fassung: GELAENDE_FAELLE });
    const ohne = baueRundeKarte({ rng: rng(4), width: 960, height: 960, art });
    assert.equal(alt.rund.leben, undefined);
    assert.deepEqual(alt.bitmap, ohne.bitmap);
  }
});

test('Runde Höhle: Grotten und Vorsprünge, mehr Hohlraum, Grotten vom Raum aus erreichbar, Stand bleibt', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    for (const seite of [960, 1920]) {
      const alt = baueRundeKarte({ rng: rng(seed), width: seite, height: seite, art: 'rundeHoehle', fassung: GELAENDE_FAELLE });
      const k = baueRundeKarte({ rng: rng(seed), width: seite, height: seite, art: 'rundeHoehle', fassung: GELAENDE_RUND_LEBEN });
      const { grotten, vorspruenge } = k.rund.leben;
      assert.ok(grotten >= RUND_LEBEN.grotten[0] && grotten <= RUND_LEBEN.grotten[1], `Seed ${seed}: ${grotten} Grotten`);
      assert.ok(vorspruenge <= RUND_LEBEN.vorspruenge[1]);
      assert.ok(luft(k) > luft(alt), 'Grotten graben Hohlraum');
      assert.equal(pruefeRundeKarte(k, seite, seite).ok, true, `Seed ${seed}/${seite}: Stand`);
      assert.deepEqual(k.rund.stand, alt.rund.stand, 'Stand unverändert');
      // Jede Grotte hängt am großen Raum: Alles, was neu frei ist, erreicht man vom Raum aus.
      const [cx] = k.rund.mitte;
      const raum = k.rund.raeume[0];
      const im = erreichbar(k, seite, seite, [cx, raum.y]);
      let neu = 0; let dran = 0;
      for (let y = 0; y < seite; y += 4) for (let x = 0; x < seite; x += 4) {
        const i = y * seite + x;
        if (alt.bitmap[i] && !k.bitmap[i]) { neu += 1; if (im(x, y)) dran += 1; }
      }
      assert.ok(neu > 0 && dran / neu > 0.95, `Seed ${seed}/${seite}: ${dran}/${neu} der Grottenluft erreichbar`);
    }
  }
});

test('Schwebende Insel: Seitentunnel und Grotte von außen erreichbar, Stand bleibt', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    for (const seite of [960, 1920]) {
      const alt = baueRundeKarte({ rng: rng(seed), width: seite, height: seite, art: 'schwebendeInsel', fassung: GELAENDE_FAELLE });
      const k = baueRundeKarte({ rng: rng(seed), width: seite, height: seite, art: 'schwebendeInsel', fassung: GELAENDE_RUND_LEBEN });
      assert.deepEqual(k.rund.leben, { tunnel: 1, grotte: 1 });
      assert.equal(pruefeRundeKarte(k, seite, seite).ok, true, `Seed ${seed}/${seite}: Stand`);
      assert.deepEqual(k.rund.stand, alt.rund.stand, 'Stand unverändert');
      const aussen = erreichbar(k, seite, seite, [4, 4]);
      let neu = 0; let dran = 0;
      for (let y = 0; y < seite; y += 4) for (let x = 0; x < seite; x += 4) {
        const i = y * seite + x;
        if (alt.bitmap[i] && !k.bitmap[i]) { neu += 1; if (aussen(x, y)) dran += 1; }
      }
      assert.ok(neu > 0 && dran / neu > 0.95, `Seed ${seed}/${seite}: ${dran}/${neu} der neuen Luft von außen erreichbar`);
    }
  }
});

test('Ganze Partie auf runder Höhle und Insel startet und läuft deterministisch', () => {
  for (const kartenart of ['rundeHoehle', 'schwebendeInsel']) {
    const lauf = () => {
      const m = new MatchController({ seed: 3, teams: 2, playersPerTeam: 2, kartentyp: 'autonom', biom: 'klassisch', format: '1:1', kartenart, gelaende: GELAENDE_RUND_LEBEN, turnDurationMs: 400, maxRounds: 3 });
      m.start();
      for (let i = 0; i < 2000 && m.status === 'playing'; i += 1) { m.step(); m.consumeEvents(); }
      return m.stateHash();
    };
    assert.equal(lauf(), lauf(), kartenart);
  }
});
