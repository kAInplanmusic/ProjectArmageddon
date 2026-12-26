/**
 * Biomregel-Fassung 23 (EndSSOT 2.5): Kristalladern unter Moos, Schnee oder Fels splittern mit — nur in den Kristallbiomen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BIOMREGELN_ADERN, BIOMREGELN_STANDARD, BIOMREGELN_STRAMPELN, SPLITTER_REGEL, SPLITTER_REGEL_ADERN, normalisiereBiomregeln, splitterRegelFuer,
} from '../../src/shared/config/biomregeln.js';
import { spiele } from '../../scripts/bot-partien.mjs';

test('Marke: 23 ist Standard, 22 bleibt gültig; die Regel gilt nur in Kristallbiomen', () => {
  assert.equal(BIOMREGELN_ADERN, 23);
  assert.equal(BIOMREGELN_STANDARD, BIOMREGELN_ADERN);
  assert.equal(normalisiereBiomregeln(22), BIOMREGELN_STRAMPELN);
  assert.equal(splitterRegelFuer(23, 'kristallwald'), SPLITTER_REGEL_ADERN);
  assert.equal(splitterRegelFuer(23, 'burg'), SPLITTER_REGEL);
  assert.equal(splitterRegelFuer(22, 'kristallwald'), SPLITTER_REGEL);
});

/** Splitterkrater einer Bot-Partie samt Folge. */
function splitter(biom, biomregeln) {
  const folge = [];
  spiele(3, 4, { extra: { biom, biomregeln }, ereignis: liste => {
    for (const e of liste) if (e.type === 'terrain_destroyed' && e.payload.art === 'splitter') folge.push(`${e.payload.x},${e.payload.y}`);
  } });
  return folge;
}

test('Kristallarchipel: ab Fassung 23 deutlich mehr Splitter, deterministisch', () => {
  const alt = splitter('kristallarchipel', BIOMREGELN_STRAMPELN);
  const neu = splitter('kristallarchipel', BIOMREGELN_ADERN);
  assert.ok(neu.length >= alt.length + 5, `${neu.length} gegen ${alt.length}`);
  assert.deepEqual(splitter('kristallarchipel', BIOMREGELN_ADERN), neu);
});
