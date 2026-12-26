/**
 * Reiter und Fokusfalle des Hauptmenüs (Audit 2026-12-25, F14).
 *
 * Das Menü war eine lange Seite (79 Bedienelemente, am Telefon 1688 px Inhalt in 328 px Sicht). Jetzt zeigt es einen
 * von vier Bereichen: Spiel, Online, Hilfe, Profil. Tastatur nach dem Reiter-Muster der ARIA-Vorlagen: Pfeile, Pos1, Ende.
 *
 * @module menueReiter
 */
export const REITER = Object.freeze(['spiel', 'online', 'hilfe', 'profil']);

/** Zeigt einen Reiter. Beim Wechsel auf „online“ mit bekanntem Server klappt die Lobbyliste auf und lädt. */
export function oeffneReiter(name, doc = document) {
  if (!REITER.includes(name)) return false;
  for (const id of REITER) {
    const an = id === name;
    const feld = doc.getElementById(`reiter-${id}`);
    const knopf = doc.getElementById(`reiter-knopf-${id}`);
    if (feld) feld.hidden = !an;
    knopf?.setAttribute('aria-selected', String(an));
    if (knopf) knopf.tabIndex = an ? 0 : -1;
  }
  const liste = doc.getElementById('lobby-browser');
  if (name === 'online' && liste && doc.getElementById('cfg-server')?.value?.trim()) liste.open = true;
  return true;
}

export function verdrahteReiter(doc = document) {
  REITER.forEach((name, i) => {
    const knopf = doc.getElementById(`reiter-knopf-${name}`);
    knopf?.addEventListener('click', () => oeffneReiter(name, doc));
    knopf?.addEventListener('keydown', e => {
      const ziel = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: REITER.length - 1 }[e.key];
      if (ziel === undefined) return;
      e.preventDefault();
      const neu = REITER[(ziel + REITER.length) % REITER.length];
      oeffneReiter(neu, doc);
      doc.getElementById(`reiter-knopf-${neu}`)?.focus();
    });
  });
}

/**
 * Tab und Umschalt+Tab bleiben im offenen Fenster und laufen am Ende um. Die Liste entsteht bei jedem Tastendruck neu:
 * Reiter und aufgeklappte Bereiche ändern, was erreichbar ist. Von außen greift die Falle nicht ein.
 */
export function fokusfalle(overlay, doc = document) {
  doc.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || overlay.hidden || !overlay.contains(doc.activeElement)) return;
    const alle = [...overlay.querySelectorAll('button, a[href], select, input, textarea, details > summary, [tabindex="0"]')]
      .filter(el => el.offsetParent !== null && !el.disabled && el.tabIndex >= 0);
    if (alle.length === 0) return;
    const i = alle.indexOf(doc.activeElement);
    e.preventDefault();
    e.stopPropagation();
    alle[i < 0 ? 0 : (i + (e.shiftKey ? -1 : 1) + alle.length) % alle.length].focus();
  });
}
