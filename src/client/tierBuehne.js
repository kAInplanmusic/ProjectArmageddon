/**
 * Bühne der Tiere: Sprechblasen, Miau-Wellen, Partikel und der Kameraauftritt von Günther und Cookie.
 *
 * Alles hier ist Darstellung. Die Bühne liest die Ereignisse, die ohnehin ankommen (lokal vom Motor,
 * online vom Server), und den Zustand, den der Client ohnehin zeichnet (`state.guenther`,
 * `state.cookie`). Sie sendet nichts, schreibt nichts in Motor oder Replay und braucht keine
 * zusätzliche Netzlast. Der Zufall (Streuung der Teilchen) kommt aus einem Zähler, nicht aus
 * `Math.random` — dieselben Ereignisse ergeben dasselbe Bild.
 *
 * Aufbau: `ereignis()` legt Teilchen, Blasen und einen Kameraauftritt an; `schritt(state, dt)` altert
 * sie und meldet Auftritte (Günther betritt die Karte); `zeichne(ctx)` malt in Kartenkoordinaten;
 * `kameraAuftritt()` und `versatz()` liefern die Kamerawerte. Bei Bewegungsreduktion gibt es weder
 * Beben noch Zoom, nur ruhige Blasen.
 *
 * @module tierBuehne
 */
import { FUSS_ABSTAND } from './figuren.js';
import { besucherScheitel } from './tierBilder.js';

/** Höchstzahl gleichzeitiger Teilchen (jeder Eintrag kostet im Bild einen kleinen Pfad). */
export const MAX_TEILCHEN = 90;
/** Kleinster Abstand zwischen zwei Auftritten der Kamera in Sekunden (kein Dauerzucken). */
const AUFTRITT_PAUSE = 4;
/**
 * Besucher kommen zu Rundenbeginn, also mitten in die Schusswiederholung, und manchmal zu zweit (Wirkung des alten, Ankunft
 * des neuen). Mit Kamera kommt ihr Ereignis deshalb in eine Warteschlange und wird als Ganzes gezeigt (Figur, Blase, Teilchen,
 * Kamerafahrt), sobald die Kamera frei und der vorige Besucher fertig ist. `BESUCH_ANLAUF` s Mindestwartezeit, weil die
 * Wiederholung erst im Bild nach dem Ereignis beginnt; nach `BESUCH_WARTET` s hält ihn kein Schuss mehr auf.
 */
const BESUCH_ANLAUF = 0.25;
const BESUCH_WARTET = 5;
/** So weit (Kartenpixel) wird über und unter der Figur nach Boden für den Besucher gesucht. */
const BODEN_SUCHE = 60;
/** Name des Kameraauftritts aller Besucher. */
const BESUCH = 'ereignis_blondine';

/** Text der Sprechblase je Günther-Aktion. */
const GUENTHER_BLASEN = Object.freeze({
  essen: 'Mampf!', huepfen: 'Wuff!', ziehen: 'Grrr, komm!', wuehlen: 'Buddel buddel', kuscheln: 'Kuschel mich!',
  kraulen: 'Kraul mich!', sitz: 'Sitz!', platz: 'Platz …', chaos: 'WUFF WUFF WUFF!',
});

/** Text der Miau-Blase je Stufe und wie laut sie wirkt (Pegel = Dringlichkeit). */
const MIAU_BLASEN = Object.freeze({ leise: 'miau', laut: 'MIAU!', wut: 'MIAUUUU!!' });

const SCHWACH = 0.35;

/**
 * Kameraauftritt je Ereignis: Zoomfaktor auf den Standardzoom, Dauer in Sekunden, Stärke des Bebens (0–1).
 * Nur wenige Ereignisse bekommen einen: Es soll ein Höhepunkt bleiben, kein Dauerzucken.
 */
/** Besucher, deren Wirkung den wartenden Besucher abräumt (Fassung 10 und 13). */
const BESUCHER_ARTEN = Object.freeze(['blondine', 'heiler', 'strickoma', 'yeti', 'pilzschamanin', 'schrotthaendler']);
/** Ersatz, falls das Bild eines Besuchers fehlt oder nicht lädt (seit 2026-12-01 haben alle Besucher Bilder). */
const ERSATZZEICHEN = Object.freeze({ yeti: '🦍', pilzschamanin: '🍄', schrotthaendler: '🧰', dealer: '🕴️' });

export const AUFTRITTE = Object.freeze({
  cookie_tobt: { zoom: 1.18, dauer: 1.9, beben: 0.7 },
  cookie_spielt: { zoom: 1.12, dauer: 2.6, beben: 0.15 },
  cookie_schockwelle: { zoom: 1.0, dauer: 1.8, beben: 1 },
  guenther_auftritt: { zoom: 1.1, dauer: 1.3, beben: 0 },
  chaos: { zoom: 1.0, dauer: 1.2, beben: 0.35 },
  // Ereignisse (TODO 2.13): Die Kamera schwenkt kurz zum Geschehen, sonst passiert es außerhalb des Bildes.
  ereignis_blondine: { zoom: 1.15, dauer: 2.4, beben: 0 },
  ereignis_gewitter: { zoom: 1.0, dauer: 1.6, beben: 0.35 },
});

export class TierBuehne {
  #teilchen = [];
  #blasen = [];
  /** Fläche `{x, y, breite, hoehe}` des Namensschilds der Figur am Zug: Blasen steigen darüber (setzt der Renderer). */
  freihalten = null;
  #auftritt = null;
  /** Von `main.js` je Bild gesetzt: Die Kamera zeigt gerade einen Schuss (`kameraRegie.besetzt`). `null` = keine Kamera. */
  kameraBesetzt = null;
  /** Besucherereignisse, die noch nicht gezeigt sind: `{n, alter}`. */
  #wartende = [];
  /** Von `main.js` gesetzt: `(x, y) => fester Boden?` im aktuellen Gelände, für den Stand der Besucher; `null` = unbekannt. */
  fest = null;
  #beben = { staerke: 0, rest: 0, dauer: 1 };
  #sperre = 0;
  /** Besucher der Ereignisse (TODO 2.13), die gerade auftreten: `{art, x, y, blick, alter, dauer, wirkung}`. */
  #besucher = [];
  /** Fassung 10: wartender Besucher (aus `besucher_kommt`/`besucher_treffer`, online wie lokal) oder `null`. */
  #wartend = null;
  /** Unglücke (Fassung 11): Fahrzeuge mit Ablauf `{art, alter, dauer, schritte:[{bis, pose, x, y, x2?, y2?}], spiegeln}`. */
  #fahrzeuge = [];
  /** Vom Renderer gesetzt: Kartenbreite in Pixeln; Besucher treten auf die Seite der Figur, die zur Kartenmitte zeigt. */
  karteBreite = 0;
  /** Vom Renderer gesetzt: `(art, pose) => {bild, anker, kante, spiegeln}|null` (`tierBilder.holeTierPose`) und der Figurenmaßstab. */
  besucherBild = null;
  /** Rattenschwarm (Fassung 9): `{pfad, anzahl, richtung, alter, dauer}` oder `null`. */
  #schwarm = null;
  figurSkala = 1;
  #zaehler = 0;
  #zeit = 0;
  #reduziert = false;
  #guenther = null;
  #cookie = null;
  #guentherWarAktiv = false;
  /** Götter-Launen (Cookie-Fassung 5): Cookie kommt und geht; letzte bekannte Stelle für das Verschwinden. */
  #cookieWar = null;
  #miauPegel = 0;

  /** Zähler statt Zufall: dieselbe Eingabe ergibt dieselbe Streuung. */
  #streu() {
    this.#zaehler += 1;
    const t = Math.sin(this.#zaehler * 12.9898) * 43758.5453;
    return (t - Math.floor(t)) * 2 - 1;
  }

  get teilchen() { return this.#teilchen; }

  get blasen() { return this.#blasen; }

  /** Aktueller Pegel des letzten Miauens (0–1), klingt ab — Anzeige der Dringlichkeit. */
  get miauPegel() { return this.#miauPegel; }

  reset() {
    this.#teilchen = []; this.#blasen = []; this.#auftritt = null; this.#beben = { staerke: 0, rest: 0, dauer: 1 };
    this.#miauPegel = 0; this.#guentherWarAktiv = false; this.#cookieWar = null; this.#sperre = 0; this.#besucher = []; this.#schwarm = null; this.#wartend = null; this.#fahrzeuge = []; this.#wartende = [];
  }

  #teilchenDazu(art, x, y, anzahl, opt = {}) {
    for (let i = 0; i < anzahl; i += 1) {
      if (this.#teilchen.length >= MAX_TEILCHEN) this.#teilchen.shift();
      const s = this.#streu();
      const s2 = this.#streu();
      this.#teilchen.push({
        art, x: x + s * (opt.streuX ?? 10), y: y + s2 * (opt.streuY ?? 6),
        vx: s * (opt.vx ?? 0.6), vy: (opt.vy ?? -0.9) - Math.abs(s2) * (opt.vyZusatz ?? 0.5),
        leben: 1, abnahme: opt.abnahme ?? 0.018, r: opt.r ?? 5, farbe: opt.farbe ?? null,
      });
    }
  }

  /** `kopf` = Abstand der Blase über dem Scheitel des Besuchers (Füße bei `y`; 16 lässt Platz für den Lebensbalken). Ohne: am Ort. */
  #blase(text, wer, x, y, { pegel = 0.5, rest = 2.2, farbe = null, kopf = null } = {}) {
    // Eine Blase je Sprecher: die neue ersetzt die alte.
    this.#blasen = this.#blasen.filter(b => b.wer !== wer);
    this.#blasen.push({ text, wer, x, y, kopf, pegel, rest, dauer: rest, farbe });
  }

  /**
   * Seite neben der Figur am Kartenpunkt `x`: +1 (rechts), wenn die Figur in der linken Kartenhälfte steht, sonst -1.
   * So steht der Besucher zur Kartenmitte hin und nicht am Rand oder unter der Teamtafel. Ohne Kartenbreite links (wie bisher).
   */
  #seite(x, y) {
    const mitte = this.karteBreite > 0 && x < this.karteBreite / 2 ? 1 : -1;
    // An einer Klippe steht er lieber auf der anderen Seite als in der Luft.
    return this.#bodenBei(x + mitte * 46, y) === null && this.#bodenBei(x - mitte * 46, y) !== null ? -mitte : mitte;
  }

  /** Gehört das Ereignis in die Warteschlange der Besucher? Ohne Kamera und bei Bewegungsreduktion nie. */
  #mussWarten(typ, n) {
    if (typ !== 'ereignis' || this.kameraBesetzt === null || this.#reduziert) return false;
    return BESUCHER_ARTEN.includes(n.art) || n.art === 'besucher_kommt' || (n.art === 'dealer' && n.phase === 'angebot');
  }

  /** Warteschlange altern lassen und den nächsten Besucher zeigen, wenn er an der Reihe ist. */
  #naechsterBesuch(zeit) {
    for (const w of this.#wartende) w.alter += zeit;
    const w = this.#wartende[0];
    if (!w || w.alter < BESUCH_ANLAUF || this.#auftritt?.name === BESUCH) return;
    if (this.kameraBesetzt && w.alter < BESUCH_WARTET) return;
    this.#wartende.shift();
    this.#zeige('ereignis', w.n);
  }

  /**
   * Bodenhöhe für einen Besucher bei `x` in der Nähe von `y`. Die Ereignisse melden die Körpermitte der Figur, und neben ihr
   * liegt der Hang höher oder tiefer; ohne diese Suche schwebte der Besucher. Kein Boden in Reichweite: die Füße der Figur.
   */
  #boden(x, y) { return this.#bodenBei(x, y) ?? y + FUSS_ABSTAND; }

  /** Boden bei `x` in Reichweite von `y`; `null`, wenn dort keiner ist, die Füße der Figur, wenn das Gelände unbekannt ist. */
  #bodenBei(x, y) {
    const sx = Math.round(x), fuss = Math.round(y) + FUSS_ABSTAND;
    if ((this.fest?.(sx, fuss) ?? null) === null) return y + FUSS_ABSTAND;
    if (sx < 0 || (this.karteBreite > 0 && sx >= this.karteBreite)) return null;
    const fest = sy => Boolean(this.fest(sx, sy));
    const richtung = fest(fuss) ? -1 : 1;
    for (let d = 1; d <= BODEN_SUCHE; d++) if (fest(fuss + richtung * d) === (richtung > 0)) return richtung > 0 ? fuss + d : fuss - d + 1;
    return null;
  }

  #starteAuftritt(name, x, y) {
    const a = AUFTRITTE[name];
    if (!a || this.#reduziert) return;
    if (this.#sperre > 0 && name !== 'cookie_schockwelle' && name !== 'cookie_tobt' && !name.startsWith('ereignis_')) return;
    this.#auftritt = { name, x, y, zoom: a.zoom, rest: a.dauer, dauer: a.dauer };
    this.#sperre = AUFTRITT_PAUSE;
    if (a.beben > 0) this.#beben = { staerke: a.beben, rest: a.dauer, dauer: a.dauer };
  }

  /**
   * Ein Ereignis des Motors (lokal oder vom Server). Unbekannte Arten werden ignoriert.
   * @param {string} typ
   * @param {object} n - Nutzlast
   */
  ereignis(typ, n = {}) {
    if (this.#mussWarten(typ, n)) { this.#wartende.push({ n: { ...n }, alter: 0 }); return; }
    if (typ === 'ereignis' && this.#wartende.length > 0) {
      // Die Ankunft steht noch aus: Treffer und Tod gelten schon dem neuen Besucher, der Dealer kann wieder weg sein.
      const kommt = this.#wartende.find(w => w.n.art === 'besucher_kommt');
      if (n.art === 'besucher_treffer' && kommt) { kommt.n.lebenJetzt = n.leben; return; }
      if (n.art === 'besucher_tot' && kommt) { this.#wartende = this.#wartende.filter(w => w !== kommt); return; }
      if (n.art === 'dealer') this.#wartende = this.#wartende.filter(w => w.n.art !== 'dealer');
    }
    this.#zeige(typ, n);
  }

  /** Setzt ein Ereignis sofort in Bilder um. */
  #zeige(typ, n) {
    const x = Number.isFinite(n.x) ? n.x : (this.#cookie?.x ?? 0);
    const y = Number.isFinite(n.y) ? n.y : (this.#cookie?.y ?? 0);
    switch (typ) {
      case 'cookie_miau': {
        const pegel = Number.isFinite(n.pegel) ? n.pegel : 0.3;
        this.#miauPegel = Math.max(this.#miauPegel, pegel);
        this.#blase(MIAU_BLASEN[n.stufe] ?? 'miau', 'cookie', x, y - 56, { pegel, rest: 1.1 + pegel, farbe: n.stufe === 'wut' ? '#e5484d' : null });
        this.#teilchenDazu('note', x + 10, y - 40, n.stufe === 'wut' ? 3 : n.stufe === 'laut' ? 2 : 1, { vy: -0.7, abnahme: 0.014 });
        break;
      }
      case 'cookie_kuschelt': this.#teilchenDazu('herz', x, y - 34, 6, { streuX: 16, abnahme: 0.012 }); break;
      case 'cookie_gefuettert': this.#teilchenDazu('kruemel', x, y - 18, 9, { streuX: 14, vy: -0.4, abnahme: 0.03, r: 3 }); break;
      case 'cookie_tobt':
        this.#teilchenDazu('staub', x, y - 6, 12, { streuX: 28, abnahme: 0.02, r: 9 });
        this.#blase('GRRRAAA!', 'cookie', x, y - 56, { pegel: 1, rest: 1.8, farbe: '#e5484d' });
        this.#starteAuftritt('cookie_tobt', x, y);
        break;
      case 'cookie_zerstoert': this.#teilchenDazu('staub', x, y - 8, 2, { streuX: 24, abnahme: 0.03, r: 7 }); break;
      case 'cookie_schlag':
        this.#teilchenDazu('stern', x, y - 20, 5, { streuX: 14, abnahme: 0.04, r: 6 });
        this.#beben = { staerke: Math.max(this.#beben.staerke, SCHWACH), rest: 0.35, dauer: 0.35 };
        break;
      case 'cookie_erschoepft': this.#teilchenDazu('zzz', x, y - 40, 3, { vy: -0.4, abnahme: 0.008, streuX: 8 }); break;
      case 'cookie_spielt':
        this.#blase('Spielen?!', 'cookie', x, y - 56, { pegel: 0.8, rest: 2.4 });
        this.#starteAuftritt('cookie_spielt', x, y);
        break;
      case 'cookie_schockwelle':
        this.#teilchenDazu('ring', x, y - 4, 3, { vx: 0, vy: 0, abnahme: 0.011, r: Number.isFinite(n.radius) ? n.radius : 400, streuX: 0, streuY: 0 });
        this.#teilchenDazu('staub', x, y - 6, 16, { streuX: 60, abnahme: 0.016, r: 11 });
        this.#starteAuftritt('cookie_schockwelle', x, y);
        break;
      case 'guenther_aktion': {
        const text = GUENTHER_BLASEN[n.aktion];
        if (text) this.#blase(text, 'guenther', x, y - 44, { pegel: n.aktion === 'chaos' ? 1 : 0.45, rest: n.aktion === 'chaos' ? 2.6 : 2.0 });
        if (n.aktion === 'chaos') this.#starteAuftritt('chaos', x, y);
        break;
      }
      case 'ereignis': // Ereignisse und Besucher (TODO 2.13): Blondine, Gewitter, Erdbeben
        if (n.art === 'flugzeugabsturz' || n.art === 'ufo' || n.art === 'uboot') {
          this.#fahrzeugDazu(n, x, y);
          break;
        }
        if (n.art === 'besucher_treffer') {
          if (this.#wartend) this.#wartend.leben = n.leben;
          this.#teilchenDazu('stern', x, y - 30, 3, { streuX: 10, abnahme: 0.04, r: 5 });
          break;
        }
        if (BESUCHER_ARTEN.includes(n.art)) this.#wartend = null;
        if (n.art === 'yeti' || n.art === 'pilzschamanin' || n.art === 'schrotthaendler') {
          // Fassung 13: Biom-Besucher wirken an ihrer Stelle (Auftritt wie Heiler und Strickoma).
          const seite = this.#seite(x, y), fussY = this.#boden(x + seite * 46, y);
          this.#besucher = this.#besucher.filter(b => b.art !== n.art);
          this.#besucher.push({ art: n.art, x: x + seite * 46, y: fussY, blick: -seite, alter: 0, dauer: 3.4, wirkung: 'wirkung' });
          const spruch = { yeti: 'Kuscheln oder Schneeball?', pilzschamanin: 'Ein Schlückchen gefällig?', schrotthaendler: 'Zum Mitnehmen, gratis!' }[n.art];
          const farbe = { yeti: '#9fd8ff', pilzschamanin: '#b07cc6', schrotthaendler: '#d9a441' }[n.art];
          this.#blase(spruch, n.art, x + seite * 46, fussY, { kopf: 4, pegel: 0.7, rest: 2.6, farbe });
          this.#teilchenDazu(n.art === 'yeti' ? 'stern' : n.art === 'pilzschamanin' ? 'herz' : 'kruemel', x, y - 24, 8, { streuX: 40, abnahme: 0.02, farbe });
          this.#starteAuftritt(BESUCH, x, y);
          break;
        }
        if (n.art === 'dealer') {
          // Fassung 16: Der Dealer taucht kurz neben dem Kunden auf und nuschelt (kann nicht richtig reden).
          if (n.phase === 'angebot') {
            this.#besucher = this.#besucher.filter(b => b.art !== 'dealer');
            const seite = this.#seite(x, y), fussY = this.#boden(x + seite * 40, y);
            this.#besucher.push({ art: 'dealer', x: x + seite * 40, y: fussY, blick: -seite, alter: 0, dauer: 4, wirkung: 'wirkung' });
            this.#blase('Ey … du … Deal?', 'dealer', x + seite * 40, fussY, { kopf: 4, pegel: 0.4, rest: 2.6, farbe: '#d9a441' });
            this.#starteAuftritt(BESUCH, x, y); // sonst handelt er außerhalb des Bildes
          } else if (n.phase === 'handel') this.#teilchenDazu('stern', x, y - 30, 6, { streuX: 14, abnahme: 0.03, r: 6, farbe: '#d9a441' });
          break;
        }
        if (n.art === 'meteoritenschauer' || n.art === 'kristallregen') {
          const liste = n.einschlaege ?? n.splitter ?? [];
          for (const e of liste) this.#teilchenDazu('stern', e.x, e.y - 8, 4, { streuX: 14, abnahme: 0.035, r: 6, farbe: n.art === 'kristallregen' ? '#a8f0ff' : '#ffb347' });
          this.#beben = { staerke: Math.max(this.#beben.staerke, n.art === 'meteoritenschauer' ? 1.2 : 0.4), rest: 1, dauer: 1 };
          if (liste.length) this.#starteAuftritt('ereignis_gewitter', liste[0].x, liste[0].y);
          break;
        }
        if (n.art === 'lawine') {
          this.#beben = { staerke: Math.max(this.#beben.staerke, 1.5), rest: 1.8, dauer: 1.8 };
          break;
        }
        if (n.art === 'tsunami') {
          this.#beben = { staerke: Math.max(this.#beben.staerke, 1.1), rest: 1.6, dauer: 1.6 };
          this.#teilchenDazu('ring', x, y, 3, { vx: 0, vy: 0, abnahme: 0.012, r: 140, streuX: 0, streuY: 0, farbe: '#7fc8ff' });
          this.#starteAuftritt('ereignis_gewitter', x, y);
          break;
        }
        if (n.art === 'hurrikan') {
          this.#beben = { staerke: Math.max(this.#beben.staerke, 0.6), rest: 1.4, dauer: 1.4 };
          for (const kk of n.kisten ?? []) this.#teilchenDazu('staub', kk.nach.x, kk.nach.y - 6, 5, { streuX: 16, abnahme: 0.03, r: 7 });
          break;
        }
        if (n.art === 'sandsturm') {
          this.#beben = { staerke: Math.max(this.#beben.staerke, 0.2), rest: 0.8, dauer: 0.8 };
          break;
        }
        if (n.art === 'sporenwolke') {
          this.#teilchenDazu('staub', x, y - 30, 22, { streuX: (n.radius ?? 220) * 0.7, abnahme: 0.008, r: 14, farbe: '#9fbf5a' });
          this.#teilchenDazu('staub', x, y - 50, 10, { streuX: (n.radius ?? 220) * 0.5, abnahme: 0.01, r: 10, farbe: '#b07cc6' });
          this.#starteAuftritt('ereignis_gewitter', x, y);
          break;
        }
        if (n.art === 'besucher_kommt') {
          this.#wartend = { art: n.besucher, x, y, leben: n.lebenJetzt ?? n.leben, max: n.leben };
          const gruss = { blondine: 'Huhu! 💅', heiler: 'Wer braucht Medizin?', strickoma: 'Wo bin ich hier?', yeti: 'HUUAARGH!', pilzschamanin: 'Die Sporen flüstern …', schrotthaendler: 'Alles muss raus!' }[n.besucher] ?? 'Hallo!';
          this.#blase(gruss, n.besucher, x, y, { kopf: 16, pegel: 0.6, rest: 2.4 });
          this.#teilchenDazu('staub', x, y - 6, 6, { streuX: 18, abnahme: 0.03, r: 7 });
          this.#starteAuftritt(BESUCH, x, y);
          break;
        }
        if (n.art === 'besucher_tot') {
          this.#wartend = null;
          this.#blase('Aaargh!', n.besucher, x, y, { kopf: 16, pegel: 1, rest: 1.8, farbe: '#e5484d' });
          this.#teilchenDazu('staub', x, y - 10, 14, { streuX: 22, abnahme: 0.018, r: 10 });
          this.#teilchenDazu('stern', x, y - 30, 6, { streuX: 16, abnahme: 0.03, r: 6 });
          break;
        }
        if (n.art === 'blondine' || n.art === 'heiler' || n.art === 'strickoma') {
          // Die Blondine tritt neben die Figur, Heiler und Strickoma stehen am Bodenpunkt des Ereignisses.
          const seite = this.#seite(x, y);
          const fussY = this.#boden(x + seite * 46, y);
          this.#besucher = this.#besucher.filter(b => b.art !== n.art);
          // neben die Figur (zur Kartenmitte hin), nicht auf sie; der Besucher schaut zur Figur
          this.#besucher.push({ art: n.art, x: x + seite * 46, y: fussY, blick: -seite, alter: 0, dauer: 3.4,
            wirkung: n.art === 'blondine' && n.ausgang !== 'kuss' ? 'auftritt' : 'wirkung' });
        }
        if (n.art === 'blondine' && n.ausgang === 'kuss') {
          this.#blase('Mwah! 💋', 'blondine', x + this.#seite(x, y) * 46, this.#boden(x + this.#seite(x, y) * 46, y), { kopf: 4, pegel: 0.6, rest: 2.2, farbe: '#ff5fa2' });
          this.#teilchenDazu('herz', x, y - 30, 8, { streuX: 16, abnahme: 0.011 });
          this.#starteAuftritt(BESUCH, x, y);
        } else if (n.art === 'blondine') {
          this.#blase('HAHAHA! 😂', 'blondine', x + this.#seite(x, y) * 46, this.#boden(x + this.#seite(x, y) * 46, y), { kopf: 4, pegel: 1, rest: 2.4, farbe: '#e5484d' });
          this.#teilchenDazu('stern', x, y - 24, 4, { streuX: 12, abnahme: 0.03, r: 5 });
          this.#starteAuftritt(BESUCH, x, y);
        } else if (n.art === 'strickoma') {
          const spruch = ['Gummibärchen, Schätzchen?', 'Zwei rechts, zwei links …', 'Wo ist mein Wollknäuel?', 'Früher war hier alles Wiese!'];
          this.#blase(spruch[Math.abs(Math.round(x)) % spruch.length], 'strickoma', x + this.#seite(x, y) * 46, this.#boden(x + this.#seite(x, y) * 46, y), { kopf: 4, pegel: 0.6, rest: 3, farbe: '#b07cc6' });
          this.#teilchenDazu('herz', x, y - 26, 4, { streuX: 30, abnahme: 0.015, farbe: '#ff9fd0' });
          this.#teilchenDazu('staub', x, y - 10, 6, { streuX: 36, abnahme: 0.02, r: 8, farbe: '#9aa86a' });
          this.#starteAuftritt(BESUCH, x, y);
        } else if (n.art === 'ratten' && Array.isArray(n.pfad) && n.pfad.length > 1) {
          this.#schwarm = { pfad: n.pfad, anzahl: Math.max(1, Math.min(14, n.anzahl ?? 8)), richtung: n.richtung ?? 1, alter: 0, dauer: 3.4 };
          const mitte = n.pfad[Math.floor(n.pfad.length / 2)];
          this.#blase('Quiiiek!', 'ratten', mitte[0], mitte[1] - 40 * (this.figurSkala || 1), { pegel: 0.8, rest: 2.2, farbe: '#8a8f99' });
          this.#starteAuftritt('ereignis_gewitter', mitte[0], mitte[1]);
        } else if (n.art === 'vulkanausbruch') {
          this.#beben = { staerke: Math.max(this.#beben.staerke, 1), rest: 1.2, dauer: 1.2 };
          if (n.bomben?.length) this.#starteAuftritt('ereignis_gewitter', n.bomben[0].x, n.bomben[0].y);
        } else if (n.art === 'blizzard') {
          this.#beben = { staerke: Math.max(this.#beben.staerke, 0.25), rest: 0.8, dauer: 0.8 };
        } else if (n.art === 'regen') {
          this.#beben = { staerke: Math.max(this.#beben.staerke, 0.1), rest: 0.3, dauer: 0.3 };
        } else if (n.art === 'heiler') {
          this.#blase('Rumpel-di-pumpel, heil ist der Kumpel!', 'heiler', x + this.#seite(x, y) * 46, this.#boden(x + this.#seite(x, y) * 46, y), { kopf: 4, pegel: 0.7, rest: 3, farbe: '#3fbf6a' });
          this.#teilchenDazu('herz', x, y - 30, 10, { streuX: 40, abnahme: 0.01, farbe: '#3fbf6a' });
          this.#starteAuftritt(BESUCH, x, y);
        } else if (n.art === 'erdbeben') {
          this.#beben = { staerke: Math.max(this.#beben.staerke, 1.4), rest: 1.6, dauer: 1.6 };
        } else if (n.art === 'gewitter') {
          this.#beben = { staerke: Math.max(this.#beben.staerke, SCHWACH), rest: 0.4, dauer: 0.4 };
          for (const b of n.blitze ?? []) this.#teilchenDazu('stern', b.x, b.y - 10, 5, { streuX: 18, abnahme: 0.04, r: 6, farbe: '#cfe8ff' });
          if (n.blitze?.length) this.#starteAuftritt('ereignis_gewitter', n.blitze[0].x, n.blitze[0].y);
        }
        break;
      case 'guenther_aktion_wirkung':
        if (n.aktion === 'kuscheln' || n.aktion === 'kraulen') this.#teilchenDazu('herz', x, y - 28, 5, { streuX: 14, abnahme: 0.012 });
        else if (n.aktion === 'wuehlen') this.#teilchenDazu('kruemel', x, y - 4, 8, { streuX: 10, vy: -1.4, abnahme: 0.035, r: 3, farbe: '#8a6a44' });
        else if (n.aktion === 'essen') this.#teilchenDazu('kruemel', x, y - 12, 7, { streuX: 10, vy: -0.8, abnahme: 0.03, r: 3 });
        else if (n.aktion === 'chaos') this.#beben = { staerke: Math.max(this.#beben.staerke, SCHWACH), rest: 0.3, dauer: 0.3 };
        break;
      default: break;
    }
  }

  /**
   * Altert alles um `dt` Sekunden und merkt sich die Tiere aus dem Zustand.
   * @returns {{typ:string, x:number, y:number}[]} Signale für Protokoll und Klang (Günther betritt die Karte)
   */
  schritt(state, dt = 1 / 60, reduziert = false) {
    this.#reduziert = Boolean(reduziert);
    const zeit = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
    this.#zeit += zeit;
    this.#naechsterBesuch(zeit);
    for (const b of this.#besucher) b.alter += zeit;
    for (const f of this.#fahrzeuge) f.alter += zeit;
    this.#fahrzeuge = this.#fahrzeuge.filter(f => f.alter < f.dauer);
    if (this.#schwarm && (this.#schwarm.alter += zeit) > this.#schwarm.dauer) this.#schwarm = null;
    this.#besucher = this.#besucher.filter(b => b.alter < b.dauer);
    this.#guenther = state?.guenther?.aktiv ? state.guenther : null;
    this.#cookie = state?.cookie?.aktiv ? state.cookie : null;
    const signale = [];
    const aktiv = Boolean(this.#guenther);
    if (aktiv && !this.#guentherWarAktiv) {
      signale.push({ typ: 'guenther_auftritt', x: this.#guenther.x, y: this.#guenther.y });
      this.#blase('Wuff! Ich bin da!', 'guenther', this.#guenther.x, this.#guenther.y - 44, { pegel: 0.6, rest: 2.4 });
      this.#starteAuftritt('guenther_auftritt', this.#guenther.x, this.#guenther.y);
    }
    this.#guentherWarAktiv = aktiv;
    // Götter-Launen: Cookie erscheint mit Sternen und verschwindet in einer Staubwolke.
    if (this.#cookie && !this.#cookieWar) {
      this.#blase('Miau. Die Götter sind da.', 'cookie', this.#cookie.x, this.#cookie.y - 56, { pegel: 0.5, rest: 2.2 });
      this.#teilchenDazu('stern', this.#cookie.x, this.#cookie.y - 24, 6, { streuX: 20, abnahme: 0.03, r: 6 });
    } else if (!this.#cookie && this.#cookieWar) {
      this.#blase('Tschüss, Sterbliche.', 'cookie', this.#cookieWar.x, this.#cookieWar.y - 56, { pegel: 0.4, rest: 2 });
      this.#teilchenDazu('staub', this.#cookieWar.x, this.#cookieWar.y - 10, 10, { streuX: 22, abnahme: 0.02, r: 9 });
    }
    this.#cookieWar = this.#cookie ? { x: this.#cookie.x, y: this.#cookie.y } : null;

    if (this.#sperre > 0) this.#sperre = Math.max(0, this.#sperre - zeit);
    this.#miauPegel = Math.max(0, this.#miauPegel - zeit * 0.6);
    if (this.#auftritt) {
      this.#auftritt.rest -= zeit;
      if (this.#auftritt.rest <= 0) this.#auftritt = null;
    }
    if (this.#beben.rest > 0) this.#beben.rest = Math.max(0, this.#beben.rest - zeit);
    for (const b of this.#blasen) b.rest -= zeit;
    this.#blasen = this.#blasen.filter(b => b.rest > 0);
    const schritte = zeit * 60;
    for (const t of this.#teilchen) {
      t.x += t.vx * schritte; t.y += t.vy * schritte;
      if (t.art === 'staub') t.vy *= 0.96;
      t.leben -= t.abnahme * schritte;
    }
    this.#teilchen = this.#teilchen.filter(t => t.leben > 0);
    return signale;
  }

  /** Der laufende Kameraauftritt `{x, y, zoom, rest, dauer}` oder null (nie bei Bewegungsreduktion). */
  kameraAuftritt() {
    if (!this.#auftritt || this.#reduziert) return null;
    const a = this.#auftritt;
    // Sanft hinein und heraus: der Zoomfaktor folgt einer Glocke über die Dauer.
    const p = 1 - a.rest / a.dauer;
    const glocke = Math.sin(Math.PI * Math.min(1, Math.max(0, p)));
    return { x: a.x, y: a.y, zoom: 1 + (a.zoom - 1) * Math.min(1, glocke * 2.2), rest: a.rest, dauer: a.dauer, name: a.name,
      oben: a.name === BESUCH ? besucherScheitel('yeti') * (this.figurSkala || 1) + 60 : 0 }; // Platz über den Füßen für den größten Besucher und seine Blase
  }

  /** Rattenschwarm: jede Ratte läuft versetzt den Bodenpfad entlang, wechselt die Laufschritte, beißt in der Mitte. */
  #zeichneSchwarm(ctx, sw) {
    const s = (58 / 256) * (this.figurSkala || 1);
    const n = sw.pfad.length - 1;
    for (let i = 0; i < sw.anzahl; i += 1) {
      const u = (sw.alter / sw.dauer) * 1.35 - i * 0.045;
      if (u < 0 || u > 1) continue;
      const pos = u * n;
      const k = Math.min(n - 1, Math.floor(pos));
      const t = pos - k;
      const x = sw.pfad[k][0] + (sw.pfad[k + 1][0] - sw.pfad[k][0]) * t;
      const y = sw.pfad[k][1] + (sw.pfad[k + 1][1] - sw.pfad[k][1]) * t + ((i * 7) % 5);
      const beisst = Math.abs(u - 0.5) < 0.06 && i % 3 === 0;
      const lauf = Math.floor((this.#reduziert ? 0 : sw.alter * 12) + i) % 2 === 0 ? 'stehen' : 'auftritt';
      const p = this.besucherBild?.('ratte', beisst ? 'wirkung' : lauf);
      if (!p?.bild) continue;
      ctx.save();
      ctx.globalAlpha = Math.min(1, u * 8, (1 - u) * 8);
      ctx.translate(x, y);
      if (sw.richtung < 0) ctx.scale(-1, 1);
      ctx.drawImage(p.bild, -p.anker.x * s, -p.anker.y * s, 256 * s, 256 * s);
      ctx.restore();
    }
  }

  /** Ein Besucher: Auftritt (0,5 s, einblenden), Wirkung, zum Schluss Stehen (ausblenden). */
  #zeichneBesucher(ctx, b) {
    const pose = b.alter < 0.5 ? 'auftritt' : b.alter < b.dauer - 0.7 ? b.wirkung : 'stehen';
    const p = this.besucherBild?.(b.art, pose) ?? this.besucherBild?.(b.art, 'stehen');
    if (!p?.bild) { this.#ersatzzeichen(ctx, b.art, b.x, b.y, Math.min(1, b.alter / 0.3, (b.dauer - b.alter) / 0.6)); return; }
    const ein = Math.min(1, b.alter / 0.3);
    const aus = Math.min(1, (b.dauer - b.alter) / 0.6);
    const s = (p.kante / 256) * (this.figurSkala || 1);
    const hops = this.#reduziert ? 0 : Math.max(0, 1 - b.alter / 0.5) * 10 * Math.abs(Math.sin(b.alter * 9));
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(ein, aus));
    ctx.translate(b.x, b.y - hops);
    // Die Bilder schauen nach rechts; blick -1 (Besucher rechts der Figur) dreht sie zur Figur.
    if (Boolean(p.spiegeln) !== (b.blick < 0)) ctx.scale(-1, 1);
    ctx.drawImage(p.bild, -p.anker.x * s, -p.anker.y * s, 256 * s, 256 * s);
    ctx.restore();
  }

  /** Fassung 11: Ablauf eines Unglücks anlegen (Anflug, Wirkung, Wrack). */
  #fahrzeugDazu(n, x, y) {
    const schritte = [];
    let spiegeln = false;
    if (n.art === 'flugzeugabsturz') {
      const r = n.richtung < 0 ? -1 : 1;
      spiegeln = r < 0;
      schritte.push({ bis: 0.3, pose: 'stehen', x: x - r * 700, y: y - 420, x2: x - r * 260, y2: y - 160 });
      schritte.push({ bis: 0.55, pose: 'auftritt', x: x - r * 260, y: y - 160, x2: x, y2: y });
      schritte.push({ bis: 4.2, pose: 'wirkung', x, y });
      this.#beben = { staerke: Math.max(this.#beben.staerke, 1.6), rest: 1.4, dauer: 1.4 };
      this.#blase('Mayday! Mayday!', 'flugzeug', x, y - 140, { pegel: 1, rest: 2, farbe: '#e5484d' });
    } else if (n.art === 'ufo' && n.ausgang === 'entfuehrung' && n.von && n.nach) {
      const halb = 18;
      schritte.push({ bis: 1.4, pose: 'auftritt', x: n.von.x, y: n.von.y + halb });
      schritte.push({ bis: 1.7, pose: 'stehen', x: n.von.x, y: n.von.y - 120, x2: n.nach.x, y2: n.nach.y - 120 });
      schritte.push({ bis: 3.1, pose: 'auftritt', x: n.nach.x, y: n.nach.y + halb });
      this.#blase('Wir kommen in Frieden!', 'ufo', n.von.x, n.von.y - 200, { pegel: 0.7, rest: 2.4, farbe: '#7fe07f' });
      this.#teilchenDazu('stern', n.nach.x, n.nach.y - 10, 8, { streuX: 18, abnahme: 0.03, r: 6, farbe: '#b6ffb0' });
    } else if (n.art === 'ufo') {
      schritte.push({ bis: 0.45, pose: 'stehen', x: x - 300, y: y - 500, x2: x, y2: y });
      schritte.push({ bis: 4, pose: 'wirkung', x, y });
      this.#beben = { staerke: Math.max(this.#beben.staerke, 1), rest: 0.9, dauer: 0.9 };
    } else {
      if (n.ausgang === 'torpedo') {
        schritte.push({ bis: 2.6, pose: 'auftritt', x, y: y + 30 });
        spiegeln = Number.isFinite(n.ziel?.x) && n.ziel.x < x;
      } else {
        schritte.push({ bis: 0.6, pose: 'stehen', x, y: y + 30 });
        schritte.push({ bis: 3.4, pose: 'wirkung', x, y: y + 40 });
        this.#beben = { staerke: Math.max(this.#beben.staerke, 0.8), rest: 0.8, dauer: 0.8 };
      }
      this.#teilchenDazu('ring', x, y, 2, { vx: 0, vy: 0, abnahme: 0.02, r: 60, streuX: 0, streuY: 0, farbe: '#bfe6ff' });
    }
    if (schritte.length === 0) return;
    this.#fahrzeuge.push({ art: n.art, alter: 0, dauer: schritte[schritte.length - 1].bis, schritte, spiegeln });
    this.#starteAuftritt('ereignis_gewitter', x, y);
  }

  /** Zeichnet ein Fahrzeug des Unglücks an der Stelle seines aktuellen Schritts (linear zwischen x/y und x2/y2). */
  #zeichneFahrzeug(ctx, f) {
    let von = 0;
    const s = f.schritte.find(t => f.alter < t.bis) ?? f.schritte[f.schritte.length - 1];
    for (const t of f.schritte) { if (t === s) break; von = t.bis; }
    const anteil = Math.max(0, Math.min(1, (f.alter - von) / Math.max(0.001, s.bis - von)));
    const x = s.x2 === undefined ? s.x : s.x + (s.x2 - s.x) * anteil;
    const y = s.y2 === undefined ? s.y : s.y + (s.y2 - s.y) * anteil;
    const p = this.besucherBild?.(f.art, s.pose);
    if (!p?.bild) return;
    const m = (p.kante / 256) * (this.figurSkala || 1);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, (f.dauer - f.alter) / 0.6, f.alter / 0.15));
    ctx.translate(x, y);
    if (f.spiegeln !== Boolean(p.spiegeln)) ctx.scale(-1, 1);
    ctx.drawImage(p.bild, -p.anker.x * m, -p.anker.y * m, 256 * m, 256 * m);
    ctx.restore();
  }

  /** Fassung 10: Der Besucher steht bis Rundenende als Ziel da, mit Lebensbalken über dem Kopf. */
  #zeichneWartend(ctx, b) {
    const p = this.besucherBild?.(b.art, 'stehen');
    const s = ((p?.kante ?? 72) / 256) * (this.figurSkala || 1);
    const atmen = this.#reduziert ? 0 : Math.sin(this.#zeit * 2.4) * 1.2;
    if (!p?.bild) this.#ersatzzeichen(ctx, b.art, b.x, b.y + atmen, 1);
    else {
      ctx.save();
      ctx.translate(b.x, b.y + atmen);
      if (p.spiegeln) ctx.scale(-1, 1);
      ctx.drawImage(p.bild, -p.anker.x * s, -p.anker.y * s, 256 * s, 256 * s);
      ctx.restore();
    }
    const anteil = Math.max(0, Math.min(1, b.leben / (b.max || 1)));
    const breite = 34;
    const oben = b.y - besucherScheitel(b.art) * (this.figurSkala || 1) - 10;
    ctx.save();
    ctx.fillStyle = 'rgba(18,13,26,0.8)';
    ctx.fillRect(b.x - breite / 2 - 1, oben - 1, breite + 2, 6);
    ctx.fillStyle = anteil > 0.5 ? '#3fbf6a' : anteil > 0.25 ? '#e5a13a' : '#e5484d';
    ctx.fillRect(b.x - breite / 2, oben, breite * anteil, 4);
    ctx.restore();
  }

  /** Bezugslinie einer ortsfesten Blase für `zeichneBlase` (deren Zipfel endet 31 px darüber); sie folgt der Größe des Besuchers. */
  #blasenBoden(b) {
    if (b.kopf === null) return b.y + 56;
    return b.y - besucherScheitel(b.wer) * (this.figurSkala || 1) - b.kopf + 31;
  }

  /** Solange ein Besucher kein Bild hat (Biom-Besucher der Fassung 13): ein großes Zeichen statt der Figur. */
  #ersatzzeichen(ctx, art, x, y, alpha) {
    const zeichen = ERSATZZEICHEN[art];
    if (!zeichen) return;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.font = `${Math.round(54 * (this.figurSkala || 1))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(zeichen, x, y);
    ctx.restore();
  }

  /** Bildschirmversatz des Bebens in Pixeln (klingt quadratisch ab; 0 bei Bewegungsreduktion). */
  versatz() {
    const b = this.#beben;
    if (this.#reduziert || b.rest <= 0 || b.staerke <= 0) return { x: 0, y: 0 };
    const abkling = (b.rest / b.dauer) ** 2;
    const amp = 9 * b.staerke * abkling;
    return { x: Math.sin(this.#zeit * 71) * amp, y: Math.cos(this.#zeit * 59) * amp * 0.7 };
  }

  /** Zeichnet Teilchen und Blasen in Kartenkoordinaten (nach den Tieren). */
  zeichne(ctx) {
    if (!ctx) return;
    if (this.#wartend) this.#zeichneWartend(ctx, this.#wartend);
    for (const f of this.#fahrzeuge) this.#zeichneFahrzeug(ctx, f);
    for (const b of this.#besucher) this.#zeichneBesucher(ctx, b);
    if (this.#schwarm) this.#zeichneSchwarm(ctx, this.#schwarm);
    for (const t of this.#teilchen) zeichneTeilchen(ctx, t);
    for (const b of this.#blasen) {
      const ort = b.wer === 'guenther' ? this.#guenther : b.wer === 'cookie' ? this.#cookie : null; // andere Sprecher (Ereignisse) bleiben am Ort
      // Die Blase folgt dem Tier (es läuft weiter), ohne Tier bleibt sie, wo sie entstand.
      zeichneBlase(ctx, b, ort ? ort.x : b.x, ort ? ort.y : this.#blasenBoden(b), this.freihalten);
    }
    if (this.#cookie && this.#miauPegel > 0.05) zeichneMiauWellen(ctx, this.#cookie, this.#miauPegel, this.#zeit);
  }
}

function zeichneTeilchen(ctx, t) {
  const a = Math.max(0, Math.min(1, t.leben));
  ctx.save();
  ctx.globalAlpha = a;
  switch (t.art) {
    case 'herz': {
      ctx.fillStyle = '#ff5d8f';
      ctx.translate(t.x, t.y);
      ctx.beginPath();
      ctx.moveTo(0, 3);
      ctx.bezierCurveTo(-7, -2, -4, -8, 0, -4);
      ctx.bezierCurveTo(4, -8, 7, -2, 0, 3);
      ctx.fill();
      break;
    }
    case 'kruemel':
      ctx.fillStyle = t.farbe ?? '#d9a35b';
      ctx.fillRect(t.x - t.r / 2, t.y - t.r / 2, t.r, t.r);
      break;
    case 'staub':
      ctx.fillStyle = 'rgba(150,130,105,0.55)';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r * (1.4 - a * 0.4), 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'stern': {
      ctx.fillStyle = t.farbe ?? '#ffe066';
      ctx.translate(t.x, t.y);
      ctx.rotate(t.leben * 4);
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const r = i % 2 === 0 ? t.r : t.r * 0.4;
        const w = (i / 8) * Math.PI * 2;
        ctx.lineTo(Math.cos(w) * r, Math.sin(w) * r);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'zzz':
      ctx.fillStyle = '#cfe3ff';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Z', t.x, t.y);
      break;
    case 'note':
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath();
      ctx.ellipse(t.x, t.y, 3.2, 2.4, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f2c14e';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(t.x + 2.6, t.y - 0.5);
      ctx.lineTo(t.x + 2.6, t.y - 10);
      ctx.stroke();
      break;
    case 'ring': {
      const wachs = 1 - a;
      ctx.strokeStyle = `rgba(255,236,170,${0.8 * a})`;
      ctx.lineWidth = 4 + 6 * a;
      ctx.beginPath();
      ctx.ellipse(t.x, t.y, t.r * wachs, t.r * wachs * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    default: break;
  }
  ctx.restore();
}

/** Unterkante einer Blase, die `frei` nicht überdeckt: bei Überschneidung steigt sie über die Fläche (mit Zipfel). */
export function blaseAusweichen({ x, y, breite, hoehe }, frei) {
  if (!frei) return y;
  const quer = x - breite / 2 < frei.x + frei.breite && frei.x < x + breite / 2;
  const hoch = y - hoehe < frei.y + frei.hoehe && frei.y < y + 7;
  return quer && hoch ? frei.y - 9 : y;
}

function zeichneBlase(ctx, b, x, bodenY, frei = null) {
  const alpha = Math.max(0, Math.min(1, Math.min(b.rest, 0.4) / 0.4));
  const gross = 10 + b.pegel * 7;
  // Über dem Namensbalken von Cookie (−92) bzw. über Günthers Rücken; lautere Blasen steigen höher.
  const wunschY = bodenY - (b.wer === 'cookie' ? 104 : 38) - b.pegel * 6 - (1 - alpha) * 6;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `bold ${gross}px sans-serif`;
  ctx.textAlign = 'center';
  const breite = ctx.measureText(b.text).width + 14;
  const hoehe = gross + 9;
  const y = blaseAusweichen({ x, y: wunschY, breite, hoehe }, frei);
  ctx.fillStyle = 'rgba(255,255,255,0.94)';
  ctx.strokeStyle = b.farbe ?? '#222';
  ctx.lineWidth = 1.5 + b.pegel;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x - breite / 2, y - hoehe, breite, hoehe, 7);
  else ctx.rect(x - breite / 2, y - hoehe, breite, hoehe);
  ctx.fill();
  ctx.stroke();
  // Zipfel zum Tier.
  ctx.beginPath();
  ctx.moveTo(x - 4, y - 0.5);
  ctx.lineTo(x + 2, y + 7);
  ctx.lineTo(x + 6, y - 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = b.farbe ?? '#222';
  ctx.fillText(b.text, x, y - 5);
  ctx.restore();
}

/** Schallwellen neben Cookie: 1 bis 3 Bögen, je lauter, desto mehr und größer. */
function zeichneMiauWellen(ctx, c, pegel, zeit) {
  const bogen = pegel > 0.8 ? 3 : pegel > 0.5 ? 2 : 1;
  ctx.save();
  ctx.strokeStyle = pegel > 0.8 ? '#e5484d' : '#f0c040';
  ctx.lineWidth = 2;
  const richtung = c.richtung >= 0 ? 1 : -1;
  for (let i = 0; i < bogen; i += 1) {
    const r = 14 + i * 9 + Math.sin(zeit * 14 + i) * 1.5;
    ctx.globalAlpha = Math.min(1, pegel) * (1 - i * 0.25);
    ctx.beginPath();
    ctx.arc(c.x + richtung * 18, c.y - 30, r, richtung > 0 ? -0.9 : Math.PI - 0.9 + 0.0, richtung > 0 ? 0.9 : Math.PI + 0.9, false);
    ctx.stroke();
  }
  ctx.restore();
}

export default TierBuehne;
