import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { fehlendePruefungen, liesFreigaben, PFLICHT } from '../scripts/release/freigaben.mjs';

const lies = pfad => readFileSync(new URL(`../${pfad}`, import.meta.url), 'utf8');

test('Freigabeliste: gültige Zeilen, jeder Tag nur einmal', () => {
  const liste = liesFreigaben(lies('.github/releases.txt'));
  assert.ok(liste.some(f => f.tag === 'v0.100.1'));
  assert.equal(new Set(liste.map(f => f.tag)).size, liste.length);
  assert.throws(() => liesFreigaben('v1.0.0 abc123'), /Ungültige Freigabe/);
  assert.throws(() => liesFreigaben('v1.0.0; rm -rf / '), /Ungültige Freigabe/);
});

test('Ohne grüne Pflichtprüfungen kein Release; die Namen stehen so in der CI', () => {
  const gruen = PFLICHT.map(name => ({ name, conclusion: 'success' }));
  assert.deepEqual(fehlendePruefungen(gruen), []);
  assert.deepEqual(fehlendePruefungen([gruen[0], { name: PFLICHT[1], conclusion: 'failure' }]), [PFLICHT[1]]);
  for (const name of PFLICHT) assert.ok(lies('.github/workflows/ci.yml').includes(`name: ${name}`), name);
});

test('Release-Workflow: nur die Freigabeliste löst ihn aus, kein Ausrollen, keine Registry', () => {
  const w = lies('.github/workflows/release-setzen.yml');
  assert.match(w, /branches: \[main\]\n\s+paths: \['\.github\/releases\.txt'\]/);
  assert.doesNotMatch(w, /pull_request|workflow_dispatch/);
  assert.doesNotMatch(w, /\b(ssh|scp|rsync|deploy\.sh|hcloud|docker push)\b/);
});
