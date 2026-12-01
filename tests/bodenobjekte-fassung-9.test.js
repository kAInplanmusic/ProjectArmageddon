/**
 * Bodenobjektfassung 9 (TODO 2.12d): Biomobjekte für alle übrigen Sonderbiome. Fassung 8 bleibt unverändert.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { waehleSonderbiom } from '../src/shared/config/gelaende.js';
import { damageTypeId } from '../src/engine/damageTypes.js';
import { zeichneBiomobjekt } from '../src/client/biomobjektBild.js';
import {
  BODENOBJEKTE_PORTAL, BODENOBJEKTE_BIOM_3, BODENOBJEKTE_STANDARD, ALLE_BIOMOBJEKTE, BIOMOBJEKTE_3, biomobjekteFuer, normalisiereBodenobjekte,
} from '../src/shared/config/bodenobjekte.js';

test('Fassung 9 bleibt gültig (Standard ist neuer); 8 bleibt gültig und kennt die neuen Objekte nicht', () => {
  assert.ok(BODENOBJEKTE_STANDARD >= BODENOBJEKTE_BIOM_3);
  assert.equal(normalisiereBodenobjekte(BODENOBJEKTE_PORTAL), BODENOBJEKTE_PORTAL);
  for (const b of Object.keys(BIOMOBJEKTE_3)) {
    assert.ok(!(b in biomobjekteFuer(BODENOBJEKTE_PORTAL)), `${b} nicht in Fassung 8`);
    assert.ok(b in biomobjekteFuer(BODENOBJEKTE_BIOM_3));
  }
});

test('Jedes Sonderbiom hat jetzt ein Biomobjekt mit gültiger Schadensart und eigener Form', () => {
  const biome = new Set();
  for (let i = 0; i < 3000; i += 1) { const b = waehleSonderbiom(i); if (b) biome.add(b); }
  const ohne = [...biome].filter(b => !ALLE_BIOMOBJEKTE[b]);
  assert.deepEqual(ohne, [], `ohne Objekt: ${ohne}`);
  const aufrufe = [];
  const ctx = new Proxy({}, { get: (_, n) => () => aufrufe.push(n), set: () => true });
  for (const [b, p] of Object.entries(BIOMOBJEKTE_3)) {
    assert.ok(damageTypeId(p.schadensart) > 0 || p.schadensart === 'physical', `${b}: ${p.schadensart}`);
    assert.ok(p.schaden > 0 && p.radius > 0 && p.label);
    aufrufe.length = 0;
    assert.equal(zeichneBiomobjekt(ctx, b), true);
    assert.ok(!aufrufe.includes('rect') || ['duenen', 'schwebinseln', 'schlackeschmiede', 'burg', 'kosmos', 'tiefsee'].includes(b), `${b}: eigene Form`);
  }
});

test('Im Match: Das Biomobjekt ersetzt das Fass (Fassung 9), Fassung 8 legt dort ein Fass', () => {
  const zaehle = (bodenobjekte) => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const m = new MatchController({ seed, teams: 2, playersPerTeam: 1, kartentyp: 'autonom', biom: 'tiefsee', bodenobjekte, gelaende: undefined });
      m.start();
      const faesser = (m.getState().bodenobjekte?.liste ?? m.getState().bodenobjekte ?? []);
      const liste = Array.isArray(faesser) ? faesser : Object.values(faesser).flat();
      const fass = liste.find(o => o && typeof o === 'object' && (o.typ === 'fass' || o.biomobjekt !== undefined));
      if (fass) return fass.biomobjekt ?? 'fass';
    }
    return null;
  };
  assert.equal(zaehle(BODENOBJEKTE_BIOM_3), 'tiefsee');
  assert.equal(zaehle(BODENOBJEKTE_PORTAL), 'fass');
});
