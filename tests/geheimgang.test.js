/**
 * Geländefassung 23 (TODO 2.12f): Geheimgänge durch breite Hügel, an den Enden dünn verschlossen; im Bild verdeckt bis zum ersten
 * Krater. Fassung 22 bitgleich.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { grabeGeheimgaenge } from '../src/shared/geheimgang.js';
import { GELAENDE_SEEN, GELAENDE_GEHEIM, GELAENDE_STANDARD, GEHEIMGANG, normalisiereGelaende } from '../src/shared/config/gelaende.js';
import { GeheimGaenge } from '../src/client/geheimgang.js';
import { PLAYER_HALF_HEIGHT } from '../src/shared/config/player.js';

/** 600 × 300: Boden ab y = 250, ein Hügel 150..450 bis y = 150. */
function huegel() {
  const B = 600; const H = 300;
  const bm = new Uint8Array(B * H);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < B; x += 1) if (y >= 250 || (x >= 150 && x <= 450 && y >= 150)) bm[y * B + x] = 1;
  return { B, H, bm };
}

test('Fassung 23 bleibt gültig (Standard ist mindestens 23); 22 bleibt gültig', () => {
  assert.ok(GELAENDE_STANDARD >= GELAENDE_GEHEIM);
  assert.equal(normalisiereGelaende(GELAENDE_GEHEIM), GELAENDE_GEHEIM);
  assert.equal(normalisiereGelaende(GELAENDE_SEEN), GELAENDE_SEEN);
});

test('Gang durch den Hügel: frei, hoch genug für eine Figur, an beiden Enden dünn verschlossen', () => {
  const { B, H, bm } = huegel();
  const [g] = grabeGeheimgaenge(bm, B, H, 290);
  assert.ok(g, 'ein Gang');
  assert.ok(g.y1 - g.y0 + 1 >= 2 * PLAYER_HALF_HEIGHT + 2, 'Figur passt hinein');
  for (let x = g.x0; x <= g.x1; x += 7) for (let y = g.y0; y <= g.y1; y += 3) assert.equal(bm[y * B + x], 0);
  const mitte = (g.y0 + g.y1) >> 1;
  assert.equal(bm[mitte * B + g.x0 - 1], 1, 'Wand links');
  assert.equal(bm[mitte * B + g.x1 + 1], 1, 'Wand rechts');
  let links = 0; while (bm[mitte * B + g.x0 - 1 - links] === 1) links += 1;
  let rechts = 0; while (bm[mitte * B + g.x1 + 1 + rechts] === 1) rechts += 1;
  assert.ok(links >= GEHEIMGANG.wand && links <= GEHEIMGANG.maxWand, `Wand links ${links}`);
  assert.ok(rechts >= GEHEIMGANG.wand && rechts <= GEHEIMGANG.maxWand, `Wand rechts ${rechts}`);
  assert.equal(bm[(g.y0 - 1) * B + ((g.x0 + g.x1) >> 1)], 1, 'Decke');
  assert.equal(bm[(g.y1 + 1) * B + ((g.x0 + g.x1) >> 1)], 1, 'Sohle');
});

test('Client: Anzeige-Bitmap mit gefülltem Gang; ein Krater daneben lässt ihn zu, ein Krater an der Wand öffnet ihn (einmal)', async () => {
  const { fuelleFuerAnzeige } = await import('../src/client/geheimgang.js');
  const bm = new Uint8Array(600 * 300);
  const anzeige = fuelleFuerAnzeige(bm, 600, [{ x0: 160, y0: 200, x1: 440, y1: 223 }]);
  assert.equal(anzeige[210 * 600 + 300], 1, 'im Bild gefüllt');
  assert.equal(bm[210 * 600 + 300], 0, 'die echte Bitmap bleibt Luft');
  assert.equal(fuelleFuerAnzeige(bm, 600, []), bm, 'ohne Gänge dieselbe Bitmap');
  const aufrufe = [];
  const ctx = { clearRect: (...a) => aufrufe.push(['clear', ...a]) };
  const layer = { height: 300, getContext: () => ctx };
  const g = new GeheimGaenge();
  g.setze([{ x0: 160, y0: 200, x1: 440, y1: 223 }], anzeige, 600);
  assert.equal(g.pruefe(300, 100, 20, layer), 0, 'weit weg');
  assert.equal(g.pruefe(150, 210, 12, layer), 1, 'an der Wand: offen');
  assert.equal(g.pruefe(150, 210, 12, layer), 0, 'nur einmal');
  assert.deepEqual(aufrufe.at(-1), ['clear', 160, 200, 281, 24]);
  assert.equal(anzeige[210 * 600 + 300], 0, 'auch in der Anzeige-Bitmap offen (Neubau der Ebene behält ihn)');
});

function karte(gelaende, seed) {
  const m = new MatchController({ seed, teams: 2, playersPerTeam: 2, kartentyp: 'autonom', biom: 'klassisch', gelaende, turnDurationMs: 1e9 });
  m.start();
  return m;
}

test('Ganze Karten: Gänge auf vielen Karten; Fassung 23 weicht von 22 nur innerhalb der Gänge ab; deterministisch', () => {
  let mitGang = 0;
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const neu = karte(GELAENDE_GEHEIM, seed);
    const alt = karte(GELAENDE_SEEN, seed);
    assert.equal(alt.geheimgaenge, null);
    const gaenge = neu.geheimgaenge ?? [];
    if (gaenge.length) mitGang += 1;
    const drin = (x, y) => gaenge.some(g => x >= g.x0 && x <= g.x1 && y >= g.y0 && y <= g.y1);
    for (let y = 0; y < neu.height; y += 5) {
      for (let x = 0; x < neu.width; x += 5) {
        if (drin(x, y)) assert.equal(neu.terrain.isSolid(x, y), false);
        else assert.equal(neu.terrain.isSolid(x, y), alt.terrain.isSolid(x, y), `Seed ${seed}: ${x},${y}`);
      }
    }
  }
  assert.ok(mitGang >= 3, `Gänge auf ${mitGang} von 8 Karten`);
  assert.equal(karte(GELAENDE_GEHEIM, 1).stateHash(), karte(GELAENDE_GEHEIM, 1).stateHash());
});
