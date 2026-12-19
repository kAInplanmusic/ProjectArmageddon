/**
 * P2-1 (Rev.-2-Plan): Direkte Tests für `src/client/mathe.js`.
 *
 * Schritt-0-Befund (2026-12-19): kein bestehender Test importiert das Modul
 * (Treffer wie „glatt" in stoff-varianten/terrain-komposition sind lokale
 * Variablen, `begrenzeAnsicht` gehört zu camera.js) — die Lücke stand so in
 * der Planung.
 *
 * Was hier drin ist: `begrenze`/`begrenze01` mit NaN, ±Infinity und min>max;
 * `glatt`/`glatt01` an den Rändern und in der Mitte; eine Property-Schleife
 * über 1000 deterministisch erzeugte Zufallswerte (LCG mit festem Seed —
 * `Math.random` wäre bei jedem Lauf anders).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { TWO_PI, begrenze, begrenze01, glatt, glatt01 } from '../src/client/mathe.js';

test('begrenze: begrenzt auf [min, max] und fängt nicht-endliche Werte ab', () => {
  assert.equal(begrenze(5, 0, 10), 5);
  assert.equal(begrenze(-3, 0, 10), 0, 'unten begrenzt');
  assert.equal(begrenze(42, 0, 10), 10, 'oben begrenzt');
  assert.equal(begrenze(Number.NaN, 0, 10), 0, 'NaN → min');
  assert.equal(begrenze(Infinity, 0, 10), 0, '+Infinity → min');
  assert.equal(begrenze(-Infinity, 0, 10), 0, '-Infinity → min');
  assert.equal(begrenze('7', 0, 10), 7, 'numerischer String wird gedeutet');
  assert.equal(begrenze(null, 0, 10), 0, 'null → min');
});

test('begrenze: bei min > max gewinnt min (Doku des Randfalls)', () => {
  // Math.max(min, Math.min(max, n)) ergibt für JEDES n das min, wenn min > max.
  for (const n of [-100, 0, 5, 50, Number.NaN]) {
    assert.equal(begrenze(n, 10, 0), 10, `n=${n}`);
  }
});

test('begrenze01: feste [0,1]-Grenzen, NaN → 0', () => {
  assert.equal(begrenze01(0.5), 0.5);
  assert.equal(begrenze01(-1), 0);
  assert.equal(begrenze01(2), 1);
  assert.equal(begrenze01(Number.NaN), 0);
});

test('glatt: Smoothstep an den Rändern, in der Mitte und außerhalb', () => {
  assert.equal(glatt(0, 10, 0), 0, 'am Anfang 0');
  assert.equal(glatt(0, 10, 10), 1, 'am Ende 1');
  assert.equal(glatt(0, 10, -5), 0, 'vor dem Intervall 0');
  assert.equal(glatt(0, 10, 15), 1, 'nach dem Intervall 1');
  assert.equal(glatt(0, 10, 5), 0.5, 'Mitte des Intervalls 0.5');
  // Monotonie: weiter rechts nie kleiner.
  let vorgaenger = -1;
  for (let x = 0; x <= 10; x += 0.5) {
    const wert = glatt(0, 10, x);
    assert.ok(wert >= vorgaenger, `monoton bei x=${x}`);
    vorgaenger = wert;
  }
});

test('glatt: leeres Intervall (a === b) liefert einen endlichen Wert', () => {
  // (x-a)/0 → ±Infinity oder NaN; begrenze01 fängt beides ab.
  for (const x of [5, 6, Number.NaN]) {
    const wert = glatt(5, 5, x);
    assert.ok(Number.isFinite(wert), `x=${x} → ${wert}`);
    assert.ok(wert >= 0 && wert <= 1);
  }
});

test('glatt01 und TWO_PI: Werte wie dokumentiert', () => {
  assert.equal(glatt01(-1), 0);
  assert.equal(glatt01(0), 0);
  assert.equal(glatt01(0.5), 0.5);
  assert.equal(glatt01(1), 1);
  assert.equal(glatt01(2), 1);
  assert.equal(TWO_PI, Math.PI * 2);
});

test('Property-Schleife: 1000 deterministische Zufallswerte bleiben in ihren Grenzen', () => {
  // Kleiner LCG (Numerical-Recipes-Formel) — fester Seed, jeder Lauf identisch.
  let samen = 123456789;
  const ziehe = () => {
    samen = (1664525 * samen + 1013904223) >>> 0;
    return samen / 2 ** 32;
  };
  for (let i = 0; i < 1000; i += 1) {
    const wert = (ziehe() - 0.5) * 2e6 - 1e6; // grosse und kleine Werte
    const min = ziehe() * 20 - 10;
    const max = min + ziehe() * 20;
    const begrenzt = begrenze(wert, min, max);
    assert.ok(Number.isFinite(begrenzt), `begrenze endlich bei i=${i}`);
    assert.ok(begrenzt >= min && begrenzt <= max, `begrenze in [${min}, ${max}] bei i=${i}: ${begrenzt}`);

    const u = ziehe() * 2 - 0.5;
    const weich = glatt01(u);
    assert.ok(Number.isFinite(weich) && weich >= 0 && weich <= 1, `glatt01 in [0,1] bei i=${i}: ${weich}`);
  }
});
