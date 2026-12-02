/**
 * Sichtbarkeit der Biomregeln (QV-6): eine Hinweiszeile beim Start der Partie.
 *
 * Die Regel selbst rechnet die Engine; der Client zeigt sie nur an. Die Windanzeige im HUD (`windSegmente`) folgt der
 * Strömung von allein, weil sie den wirksamen Wind (`state.wind`) liest. Die Zeile sagt dazu, WARUM der Wind in diesem
 * Biom einseitig weht, und nennt die Richtung — ohne sie wirkt ein dauernder Wind in eine Richtung wie ein Fehler.
 *
 * Lokal und online dieselbe Berechnung: `stroemungFuer` aus der gemeinsamen Konfiguration (Biom, Fassung, Basis-Seed).
 *
 * @module biomregelAnzeige
 */
import { stroemungFuer, schwerkraftFuer, wasserWirkungFuer, WASSERLAUF, wasserlaufAktiv, TREIBEN, treibenAktiv, BODENWIRKUNG, BIOMREGELN_BODEN, GLAETTE, BIOMREGELN_GLAETTE, SANDWEHE, BIOMREGELN_WEHE } from '../shared/config/biomregeln.js';
import { stoffAm } from '../shared/stoffkarte.js';
import { stoffById } from '../shared/config/stoffe.js';
import { MAX_WIND } from '../shared/config/wind.js';

/** Die Partie, deren Hinweis zuletzt gemeldet wurde (eine Partie je Seite): Quelle für die Vorhersage. */
let aktuellePartie = null;

/**
 * Text der Hinweiszeile oder `null`, wenn das Biom keine Regel hat.
 * @param {{biom:string|null, biomregeln:number|undefined, seed:number|null|undefined}} partie
 * @returns {string|null}
 */
export function biomregelText({ biom, biomregeln, seed } = {}) {
  const teile = [];
  const s = stroemungFuer(biom ?? null, biomregeln ?? 1, seed ?? 0, MAX_WIND);
  if (s) teile.push(`${s.name}: ${s.text} Wind meist nach ${s.richtung > 0 ? 'rechts →' : '← links'}.`);
  const g = schwerkraftFuer(biom ?? null, biomregeln ?? 1, seed ?? 0, 1);
  if (g) {
    teile.push(g.jeRunde ? `${g.name}: ${g.text}` : `${g.name}: ${g.text} (Faktor ${String(g.faktor).replace('.', ',')})`);
  }
  return teile.length ? teile.join(' ') : null;
}

/**
 * Schwerkraftfaktor der Runde für die Flugbahn-Vorhersage; 1 ohne Regel. Rechnet mit derselben Funktion wie der Motor.
 * @param {number} runde
 */
export function schwerkraftFaktor(runde) {
  if (!aktuellePartie) return 1;
  const { biom, biomregeln, seed } = aktuellePartie;
  return schwerkraftFuer(biom ?? null, biomregeln ?? 1, seed ?? 0, runde ?? 1)?.faktor ?? 1;
}

/** Schreibt die Zeile ins Protokoll des HUD (`hud.log(text, art)`) und merkt sich die Partie für die Vorhersage. */
export function meldeBiomregel(hud, partie) {
  aktuellePartie = partie;
  const text = biomregelText(partie);
  if (text) hud.log(text, 'accent');
}

/** Ab diesem Anteil bremsender Oberfläche wird die Bodenwirkung gemeldet (sonst ist sie für die Partie kaum merklich). */
export const BODEN_MELDEN_AB = 0.25;

/**
 * Hinweiszeile zur Bodenwirkung (Biomregel 9) oder `null`: nur, wenn die Oberfläche merklich bremst (`partie.bodenBremstAnteil`,
 * siehe `bremsAnteilDerKarte`). Ohne Angabe (Onlinepartie) keine Zeile; jede Partie mit einer Zeile mehr wäre Rauschen.
 */
export function bodenwirkungText(partie) {
  if (!((partie?.biomregeln ?? 1) >= BIOMREGELN_BODEN) || !(partie?.bodenBremstAnteil >= BODEN_MELDEN_AB)) return null;
  return `${BODENWIRKUNG.name}: ${BODENWIRKUNG.text}`;
}

/** Hinweiszeile zum Flugsand (Biomregel 18) oder `null`: nur, wenn mindestens ein Viertel der Oberfläche verwehbar ist (`partie.sandAnteil`). */
export function flugsandText(partie) {
  if (!((partie?.biomregeln ?? 1) >= BIOMREGELN_WEHE) || !(partie?.sandAnteil >= 0.25)) return null;
  return `${SANDWEHE.name}: ${SANDWEHE.text}`;
}

/** Anteil der Oberflächenspalten (jede 8.) mit verwehbarem Stoff (`SANDWEHE.stoffe`); 0 ohne Stoffkarte. */
export function sandAnteilDerKarte(match) {
  if (!match?.stoffkarte || !(match.width > 0)) return 0;
  let n = 0; let sand = 0;
  for (let x = 0; x < match.width; x += 8) {
    const y = match.surfaceYAt(x);
    if (!(y > 0)) continue;
    n += 1;
    if (SANDWEHE.stoffe.includes(stoffById(stoffAm(match.stoffkarte, x, y + 1))?.key)) sand += 1;
  }
  return n ? sand / n : 0;
}

/** Ab diesem Anteil glatter Oberfläche wird die Glätte (Biomregel 16) gemeldet. */
export const GLATT_MELDEN_AB = 0.1;

/** Hinweiszeile zur Glätte (Biomregel 16) oder `null`: nur, wenn ein merklicher Teil der Oberfläche Eis ist (`partie.glattAnteil`). */
export function glaetteText(partie) {
  if (!((partie?.biomregeln ?? 1) >= BIOMREGELN_GLAETTE) || !(partie?.glattAnteil >= GLATT_MELDEN_AB)) return null;
  return `${GLAETTE.name}: ${GLAETTE.text}`;
}

/** Anteil der Oberflächenspalten (jede 8.) mit glattem Stoff (`reibung` unter `GLAETTE.schwelle`) bis 24 px unter der Oberfläche (Eis unter Schnee); 0 ohne Stoffkarte. */
export function glattAnteilDerKarte(match) {
  if (!match?.stoffkarte || !(match.width > 0)) return 0;
  let n = 0; let glatt = 0;
  for (let x = 0; x < match.width; x += 8) {
    const y = match.surfaceYAt(x);
    if (!(y > 0)) continue;
    n += 1;
    for (let t = 1; t <= 24; t += 4) if ((stoffById(stoffAm(match.stoffkarte, x, y + t))?.reibung ?? 1) < GLAETTE.schwelle) { glatt += 1; break; }
  }
  return n ? glatt / n : 0;
}

/** Anteil der Oberflächenspalten (jede 8.), deren Stoff bremst; 0 ohne Stoffkarte. */
export function bremsAnteilDerKarte(match) {
  if (!match?.stoffkarte || !(match.width > 0)) return 0;
  let n = 0; let bremst = 0;
  for (let x = 0; x < match.width; x += 8) {
    const y = match.surfaceYAt(x);
    if (!(y > 0)) continue;
    n += 1;
    if ((stoffById(stoffAm(match.stoffkarte, x, y + 1))?.bremst ?? 0) > 0) bremst += 1;
  }
  return n ? bremst / n : 0;
}

/**
 * Hinweiszeile zum Gefahrenwasser der Szene oder `null` (normales Wasser, Fassung unter 4).
 * @param {string|null|undefined} wasserId - `scenery.waterId`
 * @param {number|undefined} biomregeln
 */
export function wasserregelText(wasserId, biomregeln) {
  const w = wasserWirkungFuer(wasserId ?? null, biomregeln ?? 1);
  if (!w) return null;
  return w.schaden > 0 ? `${w.name}: ${w.text} (${w.schaden} Leben je Sekunde)` : `${w.name}: ${w.text}`; // Treibsand: kein Schaden
}

/** Meldet das Gefahrenwasser der Szene; nimmt die Fassung der zuletzt gemeldeten Partie. */
export function meldeWasserregel(hud, wasserId) {
  const text = wasserregelText(wasserId, aktuellePartie?.biomregeln);
  if (text) hud.log(text, 'accent');
  if (wasserlaufAktiv(aktuellePartie?.biomregeln ?? 1)) hud.log(`${WASSERLAUF.name}: ${WASSERLAUF.text}`, 'accent');
  if (treibenAktiv(aktuellePartie?.biomregeln ?? 1)) hud.log(`${TREIBEN.name}: ${TREIBEN.text}`, 'accent');
  const boden = bodenwirkungText(aktuellePartie); // nur bei merklich bremsender Oberfläche (Anteil aus `meldeBiomregel`)
  if (boden) hud.log(boden, 'accent');
  const glatt = glaetteText(aktuellePartie);
  if (glatt) hud.log(glatt, 'accent');
  const sand = flugsandText(aktuellePartie);
  if (sand) hud.log(sand, 'accent');
}
