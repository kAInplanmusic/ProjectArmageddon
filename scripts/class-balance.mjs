#!/usr/bin/env node
/**
 * Misst die Klassen der gewählten Klassenfassung.
 *
 * ## Was die Summe IST und was sie NICHT ist
 *
 * Sie ist ein **grober Indikator**: die vier wirksamen Achsen gleich gewichtet
 * addiert. Sie beweist keine Balance — ein Charakter mit viel Leben und wenig
 * Tempo kann gleich stark sein wie der umgekehrte. Sie zeigt, ob eine Klasse auf
 * ALLEN Achsen hinterherliegt, und das ist ein Warnsignal.
 *
 * Für einen echten Nachweis braucht es Partien; siehe `npm run balance` für die
 * Waffenseite und `tests/` für die Determinismus-Prüfungen.
 *
 * ## Fassungen
 *
 *   - Fassung 3 und 4 (Standard): drei Klassen ohne Archetypen. Ausgeglichen heißt
 *     hier: die Summe der wirksamen Faktoren ist für alle drei gleich (4,00).
 *   - `--klassen=1` / `--klassen=2`: die alten neun Klasse/Archetyp-Kombinationen
 *     der Altreplays.
 *
 * ## Aufruf
 *
 *     node scripts/class-balance.mjs [--klassen=3]
 */
import {
  CLASS_IDS, LEGACY_CLASS_IDS, ARCHETYPE_IDS, combatProfile, istKlassenfassungNeu,
} from '../src/shared/config/classes.js';
import { KLASSEN_STANDARD, normalisiereKlassen } from '../src/shared/config/klassen-fassung.js';

/** Klassenfassung: Standard, oder `--klassen=1` für die Werte vor der Anhebung des Scouts. */
const KLASSEN = normalisiereKlassen(Number(process.argv.find(a => a.startsWith('--klassen='))?.slice(10)) || KLASSEN_STANDARD);

/** Die vier Achsen, die der Motor tatsächlich liest. */
const ACHSEN = [
  { id: 'leben', feld: 'healthMultiplier', label: 'Leben' },
  { id: 'wucht', feld: 'damageMultiplier', label: 'Wucht' },
  { id: 'tempo', feld: 'launchSpeedMultiplier', label: 'Tempo' },
  { id: 'beweglichkeit', feld: 'mobilityMultiplier', label: 'Bewegl.' },
];

const neu = istKlassenfassungNeu(KLASSEN);
const klassen = neu ? CLASS_IDS : LEGACY_CLASS_IDS;

const zeilen = [];
for (const klasse of klassen) {
  const archetypen = neu ? [null] : ARCHETYPE_IDS;
  for (const archetyp of archetypen) {
    const p = combatProfile(klasse, archetyp, null, KLASSEN);
    const werte = {};
    for (const achse of ACHSEN) werte[achse.id] = p[achse.feld] ?? 0;
    const summe = ACHSEN.reduce((s, a) => s + werte[a.id], 0);
    zeilen.push({ kombi: archetyp ? `${klasse}/${archetyp}` : klasse, klasse, werte, summe });
  }
}
zeilen.sort((a, b) => b.summe - a.summe);

console.log(neu ? `Klassen — Fassung ${KLASSEN} (keine Archetypen)` : `Klasse/Archetyp — Fassung ${KLASSEN}`);
console.log('');
console.log(`${'Kombination'.padEnd(24)}${ACHSEN.map(a => a.label.padStart(9)).join('')}${'Summe'.padStart(9)}`);
console.log('-'.repeat(24 + ACHSEN.length * 9 + 9));

for (const z of zeilen) {
  const werte = ACHSEN.map(a => z.werte[a.id].toFixed(2).padStart(9)).join('');
  console.log(`${z.kombi.padEnd(24)}${werte}${z.summe.toFixed(2).padStart(9)}`);
}

const summen = zeilen.map(z => z.summe);
const min = Math.min(...summen);
const max = Math.max(...summen);

console.log('');
console.log(`Spannweite: ${min.toFixed(2)} .. ${max.toFixed(2)} (Faktor ${(max / min).toFixed(2)})`);

/*
 * Der eigentliche Befund: Liegt eine KLASSE mit allen ihren Archetypen unten?
 * Das wäre ein Zeichen, dass nicht die Kombination das Problem ist, sondern die
 * Klasse selbst.
 */
console.log('');
const proKlasse = {};
for (const z of zeilen) {
  (proKlasse[z.klasse] ??= []).push(z.summe);
}
const schnitt = Object.entries(proKlasse)
  .map(([k, v]) => ({ klasse: k, mittel: v.reduce((a, b) => a + b, 0) / v.length }))
  .sort((a, b) => b.mittel - a.mittel);

console.log('Mittelwert je Klasse:');
for (const s of schnitt) {
  console.log(`  ${s.klasse.padEnd(12)} ${s.mittel.toFixed(2)}`);
}

const beste = schnitt[0];
const schlechteste = schnitt[schnitt.length - 1];
const abstand = beste.mittel / schlechteste.mittel;

console.log('');
if (abstand > 1.15) {
  console.log(`BEFUND: "${schlechteste.klasse}" liegt mit allen Archetypen durchgehend zurück`);
  console.log(`  (${schlechteste.mittel.toFixed(2)} gegen ${beste.mittel.toFixed(2)} bei "${beste.klasse}",`);
  console.log(`   Abstand ${((abstand - 1) * 100).toFixed(0)} %).`);
  console.log('  Das ist eine BALANCE-Entscheidung, keine Aufräumarbeit: Ob die Klasse');
  console.log('  angehoben oder ihre Rolle geschärft wird, hängt vom Spielgefühl ab.');
} else {
  console.log(neu && max - min < 1e-9
    ? 'Die drei Klassen sind gleichauf — gleiche Summe der wirksamen Faktoren.'
    : 'Die Klassen liegen nah beieinander — kein auffälliger Abstand.');
}

console.log('');
console.log('Hinweis: Die Summe wiegt alle Achsen gleich und ist damit ein grober');
console.log('Indikator, kein Balancenachweis. Sie zeigt Ausreißer, nicht Feinheiten.');
