/**
 * Götter-Launen: Günther und Cookie kommen und gehen nach eigenem Ratschluss (Entscheidung des Auftraggebers 2026-12-01:
 * „Günther und Cookie sind Götter und unsterblich, sie können kommen und gehen wie sie wollen, manchmal kommt niemand,
 * manchmal einer von beiden 3 mal für 2 min, oder auch ganz anders“; TODO 2.13o).
 *
 * Gilt ab Günther-Fassung 5 (`GUENTHER_GOETTER`, `config/guenther.js`) und Cookie-Fassung 5 (`COOKIE_GOETTER`,
 * `config/cookie.js`). Je Partie zieht der Motor aus dem eigenen Zweig `GOETTER` (`shared/seed.js`) EINE Laune und daraus
 * die Besuche beider Götter (`engine/goetterLaune.js`). Ein Besuch dauert ganze Runden; eine Runde mit zwei Spielern
 * dauert etwa zwei Minuten, „3 × 2 min“ heißt hier also drei Besuche zu je einer Runde.
 *
 * Reine Daten, kein Zufall, keine Uhr.
 *
 * @module config/goetter
 */

/** Ende eines Dauerbesuchs (bleibt die ganze Partie). */
export const GOETTER_DAUER = 9999;

/**
 * Die Launen mit Gewicht und Besuchsregel je Gott: `[anzahlMin, anzahlMax, dauerMin, dauerMax]` in Runden,
 * `'dauer'` = die ganze Partie, `null` = kommt nicht.
 */
export const GOETTER_LAUNEN = Object.freeze({
  /** Keiner hat Lust. */
  ruhe: Object.freeze({ gewicht: 0.12, guenther: null, cookie: null }),
  /** Nur Günther, dreimal kurz. */
  guenther_flackert: Object.freeze({ gewicht: 0.12, guenther: Object.freeze([3, 3, 1, 1]), cookie: null }),
  /** Nur Cookie, dreimal kurz. */
  cookie_flackert: Object.freeze({ gewicht: 0.12, guenther: null, cookie: Object.freeze([3, 3, 1, 1]) }),
  /** Wie früher: Günther ein- bis dreimal für drei Runden, Cookie die ganze Partie. */
  gewohnt: Object.freeze({ gewicht: 0.26, guenther: Object.freeze([1, 3, 3, 3]), cookie: 'dauer' }),
  /** Cookie bleibt die ganze Partie, Günther kommt nicht. */
  cookie_dauergast: Object.freeze({ gewicht: 0.1, guenther: null, cookie: 'dauer' }),
  /** Günther bleibt die ganze Partie, Cookie kommt nicht. */
  guenther_dauergast: Object.freeze({ gewicht: 0.08, guenther: 'dauer', cookie: null }),
  /** Beide kommen und gehen ständig. */
  chaos: Object.freeze({ gewicht: 0.2, guenther: Object.freeze([3, 5, 1, 2]), cookie: Object.freeze([3, 5, 1, 2]) }),
});

/** Runden, über die die Besuche verteilt werden (übliche Partiedauer). */
export const GOETTER_HORIZONT = 12;
/** Cookie erscheint an diesem Anteil der Kartenbreite (gezogen je Besuch). */
export const GOETTER_COOKIE_X = Object.freeze([0.15, 0.85]);
