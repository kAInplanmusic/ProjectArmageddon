/**
 * Der Wasserschritt prüft das Gelände erst NACH den Zahlen (trockene Zellen und volle Nachbarn fragen nicht).
 * Diese Referenz ist der Ablauf davor (Gelände zuerst); beide müssen Bit für Bit gleich rechnen (Replays).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { WaterField } from '../src/engine/waterField.js';
import { SeededRandom } from '../src/shared/prng.js';

function referenzSchritt(levels, w, h, fest) {
  const next = new Float32Array(w * h);
  for (let y = h - 1; y >= 0; y--) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (fest(x, y)) continue;
      let rest = levels[i];
      if (rest <= 0.001 && next[i] <= 0.001) continue;
      if (y + 1 < h && !fest(x, y + 1)) {
        const platz = Math.max(0, 1 - next[i + w]);
        if (platz > 0) { const f = Math.min(rest, platz); next[i + w] += f; rest -= f; }
      }
      for (const dx of [-1, 1]) {
        if (rest <= 0.001) break;
        const nx = x + dx;
        if (nx < 0 || nx >= w || fest(nx, y)) continue;
        const n = y * w + nx;
        const stand = levels[n] + next[n];
        const platz = Math.max(0, 1 - stand);
        if (platz <= 0.001 || stand >= rest) continue;
        const t = Math.min(rest, platz, (rest - stand) * 0.5 * 0.85);
        if (t <= 0) continue;
        next[n] += t;
        rest -= t;
      }
      next[i] = Math.min(1, next[i] + rest);
    }
  }
  levels.set(next);
}

test('WaterField.step: bitgleich zur Referenz auf Zufallsfeldern (auch Wasser in festen Zellen)', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const rng = new SeededRandom(seed);
    const w = 3 + Math.floor(rng.next() * 30);
    const h = 3 + Math.floor(rng.next() * 30);
    const boden = new Uint8Array(w * h);
    for (let i = 0; i < boden.length; i++) boden[i] = rng.next() < 0.25 ? 1 : 0;
    const fest = (x, y) => boden[y * w + x] === 1;
    const feld = new WaterField({ width: w, height: h, isSolid: fest });
    const ref = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const stand = rng.next() < 0.4 ? rng.next() : 0;
        feld.setLevel(x, y, stand);
        ref[y * w + x] = stand;
      }
    }
    for (let schritt = 0; schritt < 12; schritt++) {
      feld.step();
      referenzSchritt(ref, w, h, fest);
      assert.deepEqual(feld.levels, ref, `Seed ${seed}, Schritt ${schritt}`);
    }
  }
});
