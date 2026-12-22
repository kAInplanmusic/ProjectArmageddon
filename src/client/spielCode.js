/**
 * Spielcode nachladen (LADEZEIT): Das Menü kommt ohne Motor aus; `engine/match.js` und `engine/replay.js`
 * sind eigene Bausteine. Hier liegen ihr Vorladen im Leerlauf und der Fehlerfall.
 *
 * Gemessen (Produktionsbau, 1,6 Mbit/s, 150 ms): Ohne Vorladen kam der Match-Baustein erst beim Klick und
 * teilte sich die Leitung mit den Effekt-Sheets (2,4 s allein für 72 KB).
 *
 * Scheitert das Nachladen (Netz weg, oder ein neuer Deploy hat den alten Dateinamen entfernt), bleibt das
 * Menü stehen und eine Meldung bietet „Erneut versuchen“ und „Seite neu laden“ an. Manche Browser merken
 * sich ein gescheitertes `import()` bis zum Neuladen — deshalb beide Knöpfe.
 *
 * @module spielCode
 */

const LADER = {
  match: () => import('../engine/match.js'),
  replay: () => import('../engine/replay.js'),
};

const laufend = new Map();

/** Lädt einen Baustein genau einmal; ein Fehlschlag wird nicht gemerkt, der nächste Aufruf versucht es neu. */
export function ladeSpielCode(art = 'match', lader = LADER) {
  let lauf = laufend.get(art);
  if (!lauf) {
    lauf = lader[art]().catch((fehler) => { laufend.delete(art); throw fehler; });
    laufend.set(art, lauf);
  }
  return lauf;
}

/** Zeigt die Meldung zum gescheiterten Nachladen (höchstens eine). */
export function meldeLadefehler(doc, { nochmal, neuLaden = () => globalThis.location?.reload() } = {}) {
  doc.getElementById('ladefehler')?.remove();
  const feld = doc.createElement('div');
  feld.id = 'ladefehler';
  feld.className = 'overlay';
  feld.setAttribute('role', 'alertdialog');
  feld.setAttribute('aria-modal', 'true');
  feld.setAttribute('aria-label', 'Spiel konnte nicht geladen werden');
  const karte = doc.createElement('div');
  karte.className = 'overlay-card panel';
  const text = doc.createElement('p');
  text.textContent = 'Das Spiel konnte nicht geladen werden. Prüfe die Verbindung und versuche es erneut. '
    + 'Gibt es inzwischen eine neue Fassung, hilft „Seite neu laden“.';
  const erneut = doc.createElement('button');
  erneut.type = 'button';
  erneut.className = 'pa-btn pa-btn--primaer';
  erneut.textContent = 'Erneut versuchen';
  erneut.addEventListener('click', () => { feld.remove(); nochmal?.(); });
  const neu = doc.createElement('button');
  neu.type = 'button';
  neu.className = 'secondary';
  neu.textContent = 'Seite neu laden';
  neu.addEventListener('click', () => neuLaden());
  karte.append(text, erneut, neu);
  feld.append(karte);
  doc.body.append(feld);
  erneut.focus?.();
  return feld;
}

/** Wie `ladeSpielCode`, liefert aber bei einem Fehlschlag `null` und zeigt die Meldung. */
export async function spielCodeOderMeldung(art, nochmal, { lader = LADER, doc = globalThis.document } = {}) {
  try {
    return await ladeSpielCode(art, lader);
  } catch (fehler) {
    console.warn('Spielcode nicht geladen', fehler);
    meldeLadefehler(doc, { nochmal });
    return null;
  }
}

/**
 * Holt den Match-Baustein, sobald die Seite fertig geladen und der Browser frei ist. Nicht im
 * Datensparmodus. Ein Fehlschlag bleibt still; der Matchstart versucht es neu und meldet sich dann.
 */
export function spielCodeVorladen(fenster = globalThis.window, lader = LADER) {
  if (!fenster || fenster.navigator?.connection?.saveData) return;
  const hole = () => { ladeSpielCode('match', lader).catch(() => {}); };
  const wennFrei = () => (fenster.requestIdleCallback ? fenster.requestIdleCallback(hole, { timeout: 2000 }) : fenster.setTimeout(hole, 300));
  if (fenster.document?.readyState === 'complete') wennFrei();
  else fenster.addEventListener('load', wennFrei, { once: true });
}
