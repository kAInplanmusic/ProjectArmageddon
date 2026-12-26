/**
 * Klassenfassung (`config.klassen` im Replay-Kopf).
 *
 * Vier Fassungen, alle lesbar:
 *
 *   - `KLASSEN_ALT` (1): die alten Klassen `scout`/`heavy`/`artillery` mit den
 *     Archetypen `brawler`/`artillerist`/`occultist` — Werte aus
 *     `LEGACY_CLASS_DEFINITIONS` in `classes.js`. Eine Aufzeichnung OHNE
 *     `klassen` im Kopf ist `KLASSEN_ALT`; ebenso ein `MatchController` ohne
 *     Option (Altreplays bleiben so bitgleich).
 *   - `KLASSEN_SCOUT` (2): Fassung 1, aber der Scout mit `power` 0,85 und
 *     `health` 0,95 (Anhebung vom 2026-10-28). Nur für Altreplays.
 *   - `KLASSEN_NEU` (3): DREI Klassen ohne Unterklassen
 *     — `nahkampf`, `fernkampf`, `okkultist`. Keine Archetypen mehr; der
 *     Archetyp-Faktor ist neutral 1,0. Siehe `classes.js`.
 *   - `KLASSEN_WURF` (4, Standard neuer Partien): Fassung 3, der Nahkämpfer wirft weiter.
 *
 * `KLASSEN_F2_WERTE` hält nur die Felder, die Fassung 2 gegenüber Fassung 1
 * ändert. Fassung 3 liest die neue Tabelle in `classes.js` und ignoriert diese
 * Änderungen, weil dort keine `scout`-Kennung mehr vorkommt.
 *
 * @module config/klassen-fassung
 */
export const KLASSEN_ALT = 1;
export const KLASSEN_SCOUT = 2;
/** Fassung 3: drei Klassen, keine Archetypen (`docs/anforderungen-2026-11-05.md` §6). */
export const KLASSEN_NEU = 3;
/**
 * Fassung 4 (2026-12-26, EndSSOT 3.3): Der Nahkämpfer wirft weiter. Seine Abschussgeschwindigkeit hing am Schaden (`power` 0,75);
 * keine der 100 Projektilwaffen erreichte damit den Startabstand. Jetzt hat er einen eigenen Wert (`launch`); Leben, Schaden und
 * Beweglichkeit bleiben. Fassung 3 bitgleich. Messung: `docs/balance-nahkampf-2026-12-26.md`.
 */
export const KLASSEN_WURF = 4;
export const KLASSEN_STANDARD = KLASSEN_WURF;

/** Unbekannte Werte fallen auf den Standard (wie `normalisiereWaffen`); das Fehlen im Replay-Kopf löst `fromJSON` auf ALT auf. */
export function normalisiereKlassen(fassung) {
  return fassung === KLASSEN_ALT || fassung === KLASSEN_SCOUT || fassung === KLASSEN_NEU || fassung === KLASSEN_WURF
    ? fassung
    : KLASSEN_STANDARD;
}

/** Ist das eine Fassung mit den drei neuen Klassen (≥ 3)? */
export function istKlassenfassungNeu(fassung = KLASSEN_STANDARD) {
  return normalisiereKlassen(fassung) >= KLASSEN_NEU;
}

/** Felder, die Fassung 2 je Klasse über die Tabelle von Fassung 1 legt. */
export const KLASSEN_F2_WERTE = Object.freeze({
  scout: Object.freeze({ power: 0.85, health: 0.95 }),
});

/** Felder, die Fassung 4 über die Tabelle der drei Klassen legt (`launch` = Abschussgeschwindigkeit statt `power`). */
export const KLASSEN_F4_WERTE = Object.freeze({
  nahkampf: Object.freeze({ launch: 1 }),
});

/** Klassenrohdaten unter einer Fassung: Tabelle + (ab Fassung 2) die Änderungen. */
export function klassenWerte(tabelle, classId, fassung = KLASSEN_ALT) {
  const basis = tabelle[classId];
  if (!basis || normalisiereKlassen(fassung) < KLASSEN_SCOUT) return basis;
  const zusatz = normalisiereKlassen(fassung) >= KLASSEN_WURF ? KLASSEN_F4_WERTE[classId] : KLASSEN_F2_WERTE[classId];
  return zusatz ? Object.freeze({ ...basis, ...zusatz }) : basis;
}
