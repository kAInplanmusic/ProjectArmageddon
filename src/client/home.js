/**
 * Home-Bildschirm (A6 UI-Rest).
 *
 * Die Startseite vor dem Menü. Sie wird beim ersten Laden eingeblendet und
 * beim ersten Klick auf „Spielen“ oder „Anpassen“ ausgeblendet.
 * Danach kommt das normale Menü (menu-overlay).
 *
 * @module home
 */

const HOME_KEY = 'pa.home.v1';

/** Prüft, ob der Home-Bildschirm schon einmal gesehen wurde. */
function homeGesehen() {
  try {
    return sessionStorage.getItem(HOME_KEY) === '1';
  } catch {
    return false;
  }
}

/** Markiert den Home-Bildschirm als gesehen. */
function markiereHomeGesehen() {
  try {
    sessionStorage.setItem(HOME_KEY, '1');
  } catch { /* ignorieren */ }
}

/** Blendet den Home-Bildschirm aus und zeigt das Menü. */
function verlasseHome() {
  const home = document.getElementById('home-screen');
  const menu = document.getElementById('menu-overlay');
  // Nur abbrechen, wenn es nichts zu verlassen gibt (kein Home oder schon zu).
  if (!home || home.hasAttribute('hidden')) return;
  home.setAttribute('hidden', '');
  markiereHomeGesehen();
  if (menu) menu.removeAttribute('hidden');
}

/** Initialisiert den Home-Bildschirm. */
export function starteHome({ spielen = null } = {}) {
  const home = document.getElementById('home-screen');
  const menu = document.getElementById('menu-overlay');
  if (!home) return false;

  // Schon gesehen? Dann direkt Menü zeigen.
  if (homeGesehen()) {
    home.setAttribute('hidden', '');
    if (menu) menu.removeAttribute('hidden');
    return false;
  }

  // Menü initial verstecken, Home zeigen
  if (menu) menu.setAttribute('hidden', '');
  home.removeAttribute('hidden');

  // „Spielen“ startet sofort (TODO 2.7: Ein-Klick-Start), „Anpassen“ zeigt das Menü. Ein Klick daneben tut nichts (Audit F13).
  const startBtn = document.getElementById('home-start');
  const anpassenBtn = document.getElementById('home-anpassen');

  // Knöpfe verbinden
  if (startBtn) startBtn.addEventListener('click', () => { verlasseHome(); spielen?.(); }, { once: true });
  if (anpassenBtn) anpassenBtn.addEventListener('click', verlasseHome, { once: true });

  return true;
}

/** Für Tests: Setzt den Zustand zurück. */
export function _resetHomeFuerTest() {
  try {
    sessionStorage.removeItem(HOME_KEY);
  } catch { /* ignorieren */ }
}