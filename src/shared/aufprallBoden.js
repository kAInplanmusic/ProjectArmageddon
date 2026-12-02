/**
 * Fallschaden je Boden (Biomregel-Fassung 17, Wunsch des Auftraggebers 2026-12-02: „Beton, Granitstein machen mehr
 * Fallschaden; Sand, Erde, Waldboden machen weniger“). Der Faktor kommt aus der Härte des Stoffs, auf dem die Figur landet
 * (`haerte` in `config/stoffe.js`), mit Ausnahmen für Erden, die als `normal` geführt sind, aber weich fallen.
 *
 * Reine Funktion über die Stoffkarte (deterministisch, gleich für Server und Client).
 *
 * @module aufprallBoden
 */
import { BIOMREGELN_AUFPRALL, AUFPRALL_BODEN } from './config/biomregeln.js';
import { stoffAm } from './stoffkarte.js';
import { stoffById } from './config/stoffe.js';

/** Faktor für einen Stoff (Eintrag aus `config/stoffe.js`); 1 ohne Stoff. */
export function aufprallFaktor(stoff) {
  if (!stoff) return 1;
  return AUFPRALL_BODEN.stoffe[stoff.key] ?? AUFPRALL_BODEN.haerte[stoff.haerte] ?? 1;
}

/** Faktor am Landepunkt (Weltkoordinaten unter den Füßen); 1 vor Fassung 17 oder ohne Stoffkarte. */
export function aufprallFaktorAm(fassung, stoffkarte, x, y) {
  if (!(fassung >= BIOMREGELN_AUFPRALL) || !stoffkarte) return 1;
  return aufprallFaktor(stoffById(stoffAm(stoffkarte, x, y)));
}
