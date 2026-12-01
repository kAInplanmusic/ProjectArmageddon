/**
 * Wasserfeld über die Leitung (TODO 2.13b): Online war das Wasser unsichtbar (`water: null` im Client), also auch Regenwasser,
 * Tsunami und der Wasserlauf der Biomregeln. Der Server schickt das Feld als Steuernachricht `wasser`: Füllstände auf 16 Stufen
 * gerundet und lauflängenkodiert (`[stufe, anzahl, stufe, anzahl, …]`, zeilenweise am Stück). Nur Anzeige: Was eine Figur nass
 * macht, entscheidet weiter der Server (`waterLevel` je Figur im Snapshot).
 *
 * @module wasserNetz
 */

/** Stufen je Zelle (0 = trocken, 15 = voll). */
export const WASSER_STUFEN = 15;
/** Obergrenze der Zellen, die ein Client annimmt (größte Karte 16,8 Mio. px / 4² ≈ 1,05 Mio., mit Luft). */
export const WASSER_MAX_ZELLEN = 2_000_000;

/** Kodiert `levels` (Float32Array, w·h) zu `{w, h, rle}`. */
export function kodiereWasser(levels, w, h) {
  const rle = [];
  let stufe = -1;
  let anzahl = 0;
  const n = Math.min(levels.length, w * h);
  for (let i = 0; i < n; i += 1) {
    const q = Math.max(0, Math.min(WASSER_STUFEN, Math.round(levels[i] * WASSER_STUFEN)));
    if (q === stufe) { anzahl += 1; continue; }
    if (anzahl > 0) rle.push(stufe, anzahl);
    stufe = q;
    anzahl = 1;
  }
  if (anzahl > 0) rle.push(stufe, anzahl);
  return { w, h, rle };
}

/**
 * Dekodiert eine `wasser`-Nachricht zu `{levels, width, height}` oder `null`, wenn sie nicht stimmt (der Client traut der Leitung
 * nicht blind: Maße, Summe der Läufe und Stufen werden geprüft).
 */
export function dekodiereWasser(nachricht) {
  const w = nachricht?.w;
  const h = nachricht?.h;
  const rle = nachricht?.rle;
  if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0 || w * h > WASSER_MAX_ZELLEN || !Array.isArray(rle) || rle.length % 2) return null;
  const levels = new Float32Array(w * h);
  let i = 0;
  for (let k = 0; k < rle.length; k += 2) {
    const stufe = rle[k];
    const anzahl = rle[k + 1];
    if (!Number.isInteger(stufe) || stufe < 0 || stufe > WASSER_STUFEN || !Number.isInteger(anzahl) || anzahl <= 0 || i + anzahl > levels.length) return null;
    if (stufe > 0) levels.fill(stufe / WASSER_STUFEN, i, i + anzahl);
    i += anzahl;
  }
  if (i !== levels.length) return null;
  return { levels, width: w, height: h };
}
