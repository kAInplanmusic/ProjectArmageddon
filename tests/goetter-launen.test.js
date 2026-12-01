/**
 * Götter-Launen (TODO 2.13o, Entscheidung des Auftraggebers 2026-12-01): Günther und Cookie kommen und gehen nach der
 * Laune der Partie (Günther-/Cookie-Fassung 5). Ältere Fassungen bleiben unverändert.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { MatchController } from '../src/engine/match.js';
import { createRng } from '../src/shared/prng.js';
import { planeGoetter, besuchIn } from '../src/engine/goetterLaune.js';
import { GOETTER_LAUNEN, GOETTER_DAUER } from '../src/shared/config/goetter.js';
import { GUENTHER_FASSUNG_STANDARD, GUENTHER_GOETTER, GUENTHER_PERKS_FASSUNG } from '../src/shared/config/guenther.js';
import { COOKIE_STANDARD, COOKIE_GOETTER, COOKIE_MALI_FASSUNG } from '../src/shared/config/cookie.js';

test('Fassung 5 ist für Günther und Cookie der Standard', () => {
  assert.equal(GUENTHER_FASSUNG_STANDARD, GUENTHER_GOETTER);
  assert.equal(COOKIE_STANDARD, COOKIE_GOETTER);
});

test('Plan: jede Laune kommt vor, Besuche überschneiden sich nicht, gleicher Seed gleicher Plan', () => {
  const launen = new Set();
  for (let seed = 1; seed <= 400; seed += 1) {
    const plan = planeGoetter(createRng(seed));
    assert.deepEqual(plan, planeGoetter(createRng(seed)));
    launen.add(plan.laune);
    const regel = GOETTER_LAUNEN[plan.laune];
    for (const gott of ['guenther', 'cookie']) {
      const liste = plan[gott];
      if (regel[gott] === null) assert.equal(liste.length, 0, `${plan.laune}: ${gott} kommt nicht`);
      if (regel[gott] === 'dauer') assert.deepEqual([liste[0].start, liste[0].ende], [1, GOETTER_DAUER]);
      for (let i = 0; i < liste.length; i += 1) {
        assert.ok(liste[i].ende >= liste[i].start);
        if (i > 0) assert.ok(liste[i].start > liste[i - 1].ende, 'keine Überschneidung');
        if (gott === 'cookie') assert.ok(liste[i].x >= 0.15 && liste[i].x <= 0.85);
      }
    }
    if (plan.laune === 'guenther_flackert') assert.deepEqual(plan.guenther.map(b => b.ende - b.start), [0, 0, 0], 'dreimal je eine Runde');
  }
  assert.deepEqual([...launen].sort(), Object.keys(GOETTER_LAUNEN).sort());
});

function partie(seed, fassung) {
  const m = new MatchController({ seed, teams: 2, playersPerTeam: 2, preset: 'hills', guenther: fassung, cookie: fassung === GUENTHER_GOETTER ? COOKIE_GOETTER : COOKIE_MALI_FASSUNG, maxRounds: 8, turnDurationMs: 300 });
  m.start();
  const runden = new Map();
  for (let n = 0; m.status === 'playing' && n < 40_000; n += 1) {
    m.step();
    const z = m.getState();
    runden.set(m.round, { guenther: Boolean(z.guenther?.aktiv), cookie: Boolean(z.cookie?.aktiv) });
  }
  return { m, runden };
}

test('Partie: Günther und Cookie sind genau in den Runden ihres Plans da; Fassung 4 behält den Dauer-Cookie', () => {
  for (const seed of [2, 7, 13]) {
    const { m, runden } = partie(seed, GUENTHER_GOETTER);
    const plan = m.guentherSystem?.goetterPlan ?? null;
    assert.ok(plan, 'Götterplan liegt vor');
    for (const [runde, da] of runden) {
      assert.equal(da.cookie, Boolean(besuchIn(plan.cookie, runde)), `Cookie Runde ${runde} (${plan.laune})`);
      if (da.guenther) assert.ok(besuchIn(plan.guenther, runde), `Günther nur nach Plan, Runde ${runde} (${plan.laune})`);
    }
    const nochmal = partie(seed, GUENTHER_GOETTER).m;
    assert.equal(nochmal.stateHash(), m.stateHash(), 'deterministisch');
  }
  const alt = partie(2, GUENTHER_PERKS_FASSUNG);
  assert.equal(alt.m.guentherSystem?.goetterPlan ?? null, null);
  for (const da of alt.runden.values()) assert.equal(da.cookie, true, 'Fassung 4: Cookie immer da');
});

test('Abwesender Cookie wirkt nicht: kein Hunger, Zustand aktiv: false', async () => {
  const { CookieSystem } = await import('../src/engine/systems/cookieSystem.js');
  const plan = { laune: 'test', guenther: [], cookie: [{ start: 3, ende: 3, x: 0.5 }] };
  const c = new CookieSystem({ rng: createRng(4), width: 1000, height: 600, fassung: COOKIE_GOETTER, goetterPlan: plan });
  const kontext = { spielerIds: [], surfaceYAt: () => 400, melde: () => {} };
  const welt = { isActive: () => false, getComponent: () => 0 };
  c.setRunde(1);
  const hunger = c.hunger;
  for (let i = 0; i < 600; i += 1) c.update(welt, kontext);
  assert.equal(c.hunger, hunger);
  assert.equal(c.snapshot().aktiv, false);
  c.setRunde(3);
  assert.equal(c.snapshot().aktiv, true);
  assert.equal(c.position.x, 500, 'erscheint an der geplanten Stelle');
  for (let i = 0; i < 600; i += 1) c.update(welt, kontext);
  assert.ok(c.hunger > hunger, 'anwesend wird er hungrig');
  c.setRunde(4);
  assert.equal(c.snapshot().aktiv, false);
});
