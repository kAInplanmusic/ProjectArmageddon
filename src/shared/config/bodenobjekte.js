/**
 * Bodenobjektfassung: Minen auf der Karte (`config.bodenobjekte` im Replay-Kopf).
 *
 * ## Warum es eine Versionsmarke gibt (AGENTS.md §2)
 *
 * Minen verändern Gesundheit, Gelände und den Zustandshash jeder Partie, in der es sie gibt. Eine alte
 * Aufzeichnung muss dieselbe Partie ergeben wie damals:
 *
 *   - `BODENOBJEKTE_ALT` (1): keine Minen. Das Feld FEHLT in jeder Datei aus der Zeit davor; der Zustand
 *     trägt dann keinen Schlüssel `bodenobjekte` (Hashes bleiben bitgleich).
 *   - `BODENOBJEKTE_MINEN` (2): `BodenobjektSystem` (`engine/systems/bodenobjektSystem.js`) mit eigenem
 *     Seed-Zweig `BODENOBJEKTE`.
 *   - `BODENOBJEKTE_ABWURF` (4): wie 3, dazu fallen Fässer wie Kisten vom Himmel (je Runde mit `FAESSER.abwurfChance`, Flugzeit `FAESSER.flugTicks`).
 *   - `BODENOBJEKTE_BREIT` (6): wie 5, dazu wachsen Zahl liegender Minen und Fässer und die Fass-Obergrenze auf Karten über 2560 px Breite (Faktor Breite/2560, höchstens 2,5); bis 2560 px bitgleich zu 5.
 *   - `BODENOBJEKTE_PORTAL` (8, PORTAL-1, `docs/auftraege/portal.md`): wie 7, dazu in `PORTAL_REGEL.anteil` der Partien ein
 *     Kartenportal (eigener Seed-Zweig `PORTAL`); die Portal- und Beamwaffen (`PORTAL_REGEL.waffen`) beamen die eigene Figur dorthin, solange es
 *     eines gibt. Ohne Gegenstück (zu Fuß) wirkt es nicht. Fassung 7 und älter bitgleich.
 *   - `BODENOBJEKTE_BIOM_2` (7, TODO 2.5 QV-6-F): wie 6, dazu Biomobjekte für Fabrik (Druckkessel), Dschungel (Giftblüte), Pilzwald
 *     (Sporenbovist) und Tempelstadt (Runenstein), `BIOMOBJEKTE_2`. Die Fassungen 5 und 6 kennen nur `BIOMOBJEKTE` und bleiben bitgleich.
 *   - `BODENOBJEKTE_FAESSER` (3): wie 2, dazu Fässer (siehe `FAESSER`): liegen von Anfang an auf der Karte, explodieren bei einer
 *     Explosion in der Nähe (auch einer anderen Mine oder eines Fasses, Kettenreaktion) und lösen dabei Minen mit aus.
 *
 * ## Regeln (Entscheidung des Auftraggebers, 2026-10-29)
 *
 *   - Eine Mine ist IMMER sofort scharf — abgeworfen, abgelegt oder liegend vom Kartenaufbau.
 *   - Sie löst aus, sobald eine Figur in `ausloeseRadius` kommt. Friendly Fire gilt: auch die eigenen
 *     Figuren und der Werfer.
 *   - Je Auslösung: 80 % normale Explosion, 5 % Superexplosion (doppelter Schaden, gleicher Radius und
 *     Krater), 15 % Blindgänger (keine Explosion; die Mine bleibt wirkungslos liegen und löst nie wieder aus).
 *   - Der Ausgang wird je Auslösung aus dem Seed-Zweig `BODENOBJEKTE` gezogen, in fester Reihenfolge
 *     (Mine nach Kennung, Figur nach Entity-ID). Ein Replay ergibt so dieselbe Partie.
 *
 * Reine Daten und Rechenvorschriften, kein Zufall, keine Uhr. Einheiten: Pixel und Takte (60 Hz).
 *
 * Die Schadenswerte sind ein ERSTER ANSATZ in der Größenordnung der Wurfbomben des Katalogs
 * (Kaktusbombe 48 / Radius 48, Impulsbombe 42 / 52) und NICHT balanciert; eine Balance-Messung steht aus.
 *
 * @module config/bodenobjekte
 */

export const BODENOBJEKTE_ALT = 1;
export const BODENOBJEKTE_MINEN = 2;
export const BODENOBJEKTE_FAESSER = 3;
export const BODENOBJEKTE_ABWURF = 4;
export const BODENOBJEKTE_BIOM = 5;
export const BODENOBJEKTE_BREIT = 6;
export const BODENOBJEKTE_BIOM_2 = 7;
export const BODENOBJEKTE_PORTAL = 8;
/**
 * Fassung 9 (2026-12-01, TODO 2.12d): Biomobjekte für alle übrigen Sonderbiome (`BIOMOBJEKTE_3`), je mit eigenem Charakter. Wie in
 * Fassung 5/7 ersetzen sie dort das Fass. Fassung 8 und älter kennen sie nicht und bleiben bitgleich.
 */
export const BODENOBJEKTE_BIOM_3 = 9;
/**
 * Fassung 10 (2026-12-01, TODO 2.12f „Auslöser“): Druckplatten (`PLATTEN`). Der Kartenaufbau legt `liegendMin`–`liegendMax`
 * Platten; tritt eine Figur darauf, löst sie einmal aus, Wirkung aus dem Seed: Steinschlag (kleine Einschläge links, mitte,
 * rechts), Falle (Explosion unter der Platte) oder Kistenfund (Kisten neben der Platte). Fassung 9 bleibt bitgleich.
 */
export const BODENOBJEKTE_AUSLOESER = 10;
/**
 * Fassung 11 (2026-12-02, Wunsch des Auftraggebers zu nachgebendem Boden): **Bodenobjekte sacken nach.** Fehlt unter einer Mine,
 * einem Fass, einem Biomobjekt oder einer Druckplatte der Boden (Krater, Flugsand, geschmolzenes Metall), fällt das Objekt mit
 * `SACKEN.tempo` px je Takt, bis es wieder aufliegt; fällt es aus der Karte, ist es weg. Nicht auf Planeten (dort liegt der
 * Boden zur Mitte hin). Fassung 10 bleibt bitgleich.
 */
export const BODENOBJEKTE_SACKEN = 11;
/**
 * Fassung 12 (2026-12-02, TODO 2.12f „Platten, die Portal oder Ereignis starten“): Druckplatten haben zwei weitere Wirkungen
 * (`PLATTEN.wirkungen12`): `ereignis` startet sofort ein Zufallsereignis (dieselbe Ziehung wie zu Rundenbeginn), `portal` beamt die
 * Figur zum Kartenportal (ohne Portal: Kistenfund). Fassung 11 bleibt bitgleich.
 */
export const BODENOBJEKTE_PLATTEN_2 = 12;
/**
 * Fassung 13 (2026-12-02, TODO 2.12f „echte Boote“, Variante 1, Wunsch des Auftraggebers): **Boote schwimmen.** Auf autonomen Karten
 * mit offenem Meer liegen beim Partiebeginn `BOOTE.anzahl` Boote auf dem Wasser (`engine/boote.js`). Ein Boot schwimmt mit dem
 * Deck `BOOTE.freibord` px über der Wasseroberfläche, treibt mit dem Wind (und der Strömung, wo Biomregel 6 gilt), hält am Ufer an
 * und läuft auf, wenn das Wasser darunter verschwindet. Figuren stehen und gehen auf dem Deck und fahren mit. Eine Explosion, die
 * das Boot erreicht, zerstört es (`boot_zerstoert`). Fassung 12 bleibt bitgleich.
 */
export const BODENOBJEKTE_BOOTE = 13;
// Fassung 13 ist noch nicht Standard: der Client zeichnet Boote noch nicht (TODO 2.12f, offen).
export const BODENOBJEKTE_STANDARD = BODENOBJEKTE_PLATTEN_2;
/**
 * Fassung 13: halbe Deckbreite, Deck- und Rumpfdicke, Freibord (px); Treiben je Takt aus Wind (`wind` × Windwert) und höchstens
 * `maxTempo`; Anzahl je Karte, Abstand zum Ufer, freier Luftraum über dem Wasser und Abstand untereinander (px).
 */
export const BOOTE = Object.freeze({
  halb: 30, deck: 4, rumpf: 8, freibord: 3, wind: 0.15, maxTempo: 0.6, steigen: 1,
  anzahl: Object.freeze([1, 2]), ufer: 8, luftraum: 120, abstand: 300, sucheTiefe: 40,
});
/** Fassung 11: Fallgeschwindigkeit (px je Takt) und Tiefe der Auflageprüfung unter dem Objekt (px). */
export const SACKEN = Object.freeze({ tempo: 4, stuetze: 8 });

/** Druckplatten (Fassung 10). Erste Ansätze, nicht balanciert. */
export const PLATTEN = Object.freeze({
  liegendMin: 1,
  liegendMax: 2,
  /** Auslöseabstand: waagrecht und senkrecht zur Plattenmitte (Figur steht darauf). */
  ausloeseX: 18,
  ausloeseY: 26,
  /** Wirkungen mit Gewicht. */
  wirkungen: Object.freeze({ steinschlag: 1, falle: 1, kisten: 1 }),
  /** Fassung 12: dazu Ereignis und Portal. */
  wirkungen12: Object.freeze({ steinschlag: 1, falle: 1, kisten: 1, ereignis: 1, portal: 1 }),
  stein: Object.freeze({ schaden: 18, radius: 32, rueckstoss: 40, gelaendeSchaden: 14, abstand: 70 }),
  falle: Object.freeze({ schaden: 35, radius: 46, rueckstoss: 60, gelaendeSchaden: 24 }),
  kisten: 2,
});

/**
 * Kartenportal (Fassung 8, `docs/auftraege/portal.md`): Anteil der Partien mit Portal, Mindestabstand zu jedem Startplatz (px),
 * Waffen, die als Gegenstück zum Portal beamen.
 */
// Gegenstück: die Beam- und Portalwaffen der Waffenfassung 22 (Portal pa_076, Hologrammportal pa_128, Dimensionssprung pa_087,
// Dimensionsriss pa_088). Die Teleportplattform (pa_127) ist seit einer früheren Waffenfassung ein Direkttreffer (`direct_hit`).
export const PORTAL_REGEL = Object.freeze({ anteil: 0.2, minAbstand: 300, waffen: Object.freeze(['portal', 'hologram_portal', 'teleport']) });
/** Fassung 6: Faktor = Breite / Basis, höchstens `MAX` (wie die Kisten der Geländefassung 10). Bis zur Basis 1, also bitgleich zu Fassung 5. */
export const BODENOBJEKTE_BREIT_BASIS = 2560;
export const BODENOBJEKTE_BREIT_MAX = 2.5;
export const BIOMOBJEKTE = Object.freeze({
  vulkan: { label: 'Dampfventil', farbe: '#ac5a34', licht: '#fff1a2', schaden: 12, radius: 100, rueckstoss: 260, gelaendeSchaden: 8, schadensart: 'fire' },
  eiswueste: { label: 'Eislinse', farbe: '#70cce6', licht: '#e4fbff', schaden: 22, radius: 78, rueckstoss: 25, gelaendeSchaden: 66, schadensart: 'ice' },
  schrott: { label: 'Kondensatorbank', farbe: '#62747c', licht: '#ffe64c', schaden: 72, radius: 54, rueckstoss: 35, gelaendeSchaden: 16, schadensart: 'electric' },
});

/**
 * Fassung 7: vier weitere Biomobjekte, je mit eigenem Charakter (erste Ansätze, nicht balanciert; Maßstab wie oben):
 * Druckkessel stößt weit weg, Giftblüte vergiftet breit ohne Krater, Sporenbovist schiebt breit und schwach, Runenstein reißt viel Gelände.
 */
export const BIOMOBJEKTE_2 = Object.freeze({
  fabrik: { label: 'Druckkessel', farbe: '#8a8f96', licht: '#ffd27a', schaden: 30, radius: 72, rueckstoss: 320, gelaendeSchaden: 28, schadensart: 'explosive' },
  dschungel: { label: 'Giftblüte', farbe: '#7c3fa6', licht: '#b6ff5c', schaden: 26, radius: 92, rueckstoss: 30, gelaendeSchaden: 4, schadensart: 'poison' },
  pilzwald: { label: 'Sporenbovist', farbe: '#c9a36b', licht: '#f4ffd0', schaden: 14, radius: 120, rueckstoss: 180, gelaendeSchaden: 2, schadensart: 'nature' },
  tempelstadt: { label: 'Runenstein', farbe: '#6d6a8f', licht: '#9ef0ff', schaden: 40, radius: 64, rueckstoss: 80, gelaendeSchaden: 72, schadensart: 'arcane' },
});

/**
 * Fassung 9: Biomobjekte der übrigen Sonderbiome (erste Ansätze, nicht balanciert; Maßstab wie oben). Die sechs Planeten teilen sich den
 * Meteoritenbrocken, die drei Kristallbiome den Resonanzkristall, Surreal und Dimensionsriss den Rissplitter.
 */
const METEOR = Object.freeze({ label: 'Meteoritenbrocken', farbe: '#6b5a52', licht: '#ffb347', schaden: 38, radius: 60, rueckstoss: 90, gelaendeSchaden: 50, schadensart: 'explosive' });
const KRISTALL = Object.freeze({ label: 'Resonanzkristall', farbe: '#8fd8ff', licht: '#f0fbff', schaden: 34, radius: 70, rueckstoss: 60, gelaendeSchaden: 40, schadensart: 'electric' });
const RISS = Object.freeze({ label: 'Rissplitter', farbe: '#5b3b8c', licht: '#ff7bff', schaden: 30, radius: 80, rueckstoss: 220, gelaendeSchaden: 20, schadensart: 'spatial' });
export const BIOMOBJEKTE_3 = Object.freeze({
  duenen: { label: 'Kaktusbündel', farbe: '#4f8a3a', licht: '#f6e27a', schaden: 22, radius: 56, rueckstoss: 70, gelaendeSchaden: 10, schadensart: 'physical' },
  riff: { label: 'Seeigel', farbe: '#3b2a4a', licht: '#ff6fae', schaden: 20, radius: 64, rueckstoss: 30, gelaendeSchaden: 6, schadensart: 'poison' },
  tiefsee: { label: 'Treibmine', farbe: '#3d4a52', licht: '#ff5a4a', schaden: 55, radius: 58, rueckstoss: 70, gelaendeSchaden: 44, schadensart: 'explosive' },
  kosmos: { label: 'Antimateriekapsel', farbe: '#1f2438', licht: '#7affff', schaden: 60, radius: 60, rueckstoss: 120, gelaendeSchaden: 70, schadensart: 'void' },
  schwebinseln: { label: 'Windsteinsäule', farbe: '#9fb7c4', licht: '#e6ffff', schaden: 8, radius: 110, rueckstoss: 380, gelaendeSchaden: 4, schadensart: 'wind' },
  burg: { label: 'Pulverfass', farbe: '#6a4a2a', licht: '#ffcc55', schaden: 45, radius: 70, rueckstoss: 90, gelaendeSchaden: 42, schadensart: 'explosive' },
  schlackeschmiede: { label: 'Schlackekübel', farbe: '#4a3a34', licht: '#ff8a2a', schaden: 35, radius: 64, rueckstoss: 60, gelaendeSchaden: 30, schadensart: 'fire' },
  kristallhoehle: KRISTALL, kristallwald: KRISTALL, kristallarchipel: KRISTALL,
  surreal: RISS, dimensionsriss: RISS,
  planet_dschungel: METEOR, planet_eis: METEOR, planet_lava: METEOR, planet_rost: METEOR, planet_sand: METEOR, planet_stein: METEOR,
});

/** Alle Biomobjekte (Anzeige: Bild und Meldung). Welche eine Partie legt, entscheidet `biomobjekteFuer`. */
export const ALLE_BIOMOBJEKTE = Object.freeze({ ...BIOMOBJEKTE, ...BIOMOBJEKTE_2, ...BIOMOBJEKTE_3 });
const BIS_FASSUNG_8 = Object.freeze({ ...BIOMOBJEKTE, ...BIOMOBJEKTE_2 });

/** Die Biomobjekte einer Fassung: keine vor 5, die drei alten in 5 und 6, sieben ab 7, alle ab 9. */
export function biomobjekteFuer(fassung) {
  if (fassung >= BODENOBJEKTE_BIOM_3) return ALLE_BIOMOBJEKTE;
  if (fassung >= BODENOBJEKTE_BIOM_2) return BIS_FASSUNG_8;
  return fassung >= BODENOBJEKTE_BIOM ? BIOMOBJEKTE : Object.freeze({});
}

/** Unbekannte Werte fallen auf den Standard (wie `normalisiereBewegung`); das Fehlen im Replay-Kopf löst `fromJSON` auf ALT auf. */
export function normalisiereBodenobjekte(fassung) {
  return fassung === BODENOBJEKTE_ALT || fassung === BODENOBJEKTE_MINEN || fassung === BODENOBJEKTE_FAESSER || fassung === BODENOBJEKTE_ABWURF || fassung === BODENOBJEKTE_BIOM || fassung === BODENOBJEKTE_BREIT || fassung === BODENOBJEKTE_BIOM_2 || fassung === BODENOBJEKTE_PORTAL || fassung === BODENOBJEKTE_BIOM_3 || fassung === BODENOBJEKTE_AUSLOESER || fassung === BODENOBJEKTE_SACKEN || fassung === BODENOBJEKTE_PLATTEN_2 || fassung === BODENOBJEKTE_BOOTE ? fassung : BODENOBJEKTE_STANDARD;
}

/** Ausgang einer Auslösung. */
export const MINEN_AUSGANG = Object.freeze({
  NORMAL: 'normal',
  SUPER: 'super',
  BLINDGAENGER: 'blindgaenger',
});

export const MINEN = Object.freeze({
  /** Auslöseabstand in Pixeln (Betrag in x und y zur Figurenmitte, wie die Trefferbox der Figuren plus Rand). */
  ausloeseRadius: 24,
  /** Schaden in der Mitte der Explosion (fällt nach außen bis auf 25 % ab, wie jede Flächenwaffe). */
  schaden: 50,
  /** Radius der Wirkung in Pixeln. */
  radius: 48,
  /** Rückstoß wie bei Wurfbomben (`knockback` des Katalogs). */
  rueckstoss: 35,
  /** Geländeschaden (Kraterradius in Pixeln). */
  gelaendeSchaden: 28,
  /** Schadensart (Kennung aus `engine/damageTypes.js`). */
  schadensart: 'explosive',
  /** Wahrscheinlichkeit der Superexplosion je Auslösung. */
  superChance: 0.05,
  /** Wahrscheinlichkeit des Blindgängers je Auslösung. */
  blindgaengerChance: 0.15,
  /** Faktor des Schadens bei der Superexplosion. */
  superFaktor: 2,
  /** Obergrenze der Minen auf der Karte (Anzeige, Netz und Rechenzeit). */
  maximum: 64,
  /** Kettenreaktion: Explosionen lösen Minen im Radius aus. Obergrenze der Auslösungen je Takt (Endlosschleife). */
  kettenProTakt: 16,
  /** Minen, die der Kartenaufbau liegen lässt (Anzahl aus dem Seed, einschließlich Grenzen). */
  liegendMin: 0,
  liegendMax: 4,
  /** Mindestabstand liegender Minen zu Startplätzen der Figuren (Pixel). */
  liegendAbstandStart: 140,
  /** Mindestabstand liegender Minen untereinander (Pixel). */
  liegendAbstandUntereinander: 90,
  /** Mindestabstand beim Ablegen vor die Figur (größer als der Auslöseradius). */
  ablegeAbstand: 40,
  /** Wurfweite in Pixeln je Kraftpunkt (Kraft 0 bis 100) und Obergrenze der Entfernung. */
  wurfWeite: 2.4,
  wurfMax: 240,
});

/**
 * Fässer (Bodenobjektfassung 3). Sie explodieren, sobald in ihrer Nähe etwas explodiert (Geschoss, Mine, anderes Fass); es gibt keinen
 * Zufall je Explosion (kein Blindgänger, keine Superexplosion) — das Fass ist berechenbar. Werte: erster Ansatz, NICHT balanciert.
 */
export const FAESSER = Object.freeze({
  /** Schaden in der Mitte der Explosion (fällt nach außen bis auf 25 % ab). */
  schaden: 60,
  /** Radius der Wirkung in Pixeln (größer als bei der Mine). */
  radius: 64,
  rueckstoss: 45,
  gelaendeSchaden: 36,
  schadensart: 'explosive',
  /** Halbe Breite des Fasses: Eine Explosion trifft es, wenn ihr Radius diesen Abstand zur Fassmitte erreicht. */
  halbeBreite: 10,
  /** Fässer, die der Kartenaufbau liegen lässt (Anzahl aus dem Seed, einschließlich Grenzen). */
  liegendMin: 0,
  liegendMax: 4,
  /** Bodenobjektfassung 4: Wahrscheinlichkeit, dass in einer Runde ein Fass wie eine Kiste vom Himmel fällt. */
  abwurfChance: 0.4,
  /** Flugzeit eines abgeworfenen Fasses in Takten (2,5 s); in dieser Zeit ist es noch nicht sprengbar. */
  flugTicks: 150,
  /** Abstand zum Kartenrand beim Abwurf (Pixel). */
  abwurfRand: 120,
  /** Höchstzahl Fässer auf der Karte (liegend, fallend und abgeworfen zusammen). */
  maximum: 6,
});

/**
 * Ausgang einer Auslösung aus EINER Zufallszahl `r` in [0, 1).
 *
 * Reihenfolge der Bereiche (fest): [0, blindgaengerChance) Blindgänger, danach `superChance` Super, der
 * Rest normal. Reine Funktion, damit Tests die Grenzen ohne Zufall prüfen.
 *
 * @param {number} r
 * @returns {'normal'|'super'|'blindgaenger'}
 */
export function minenAusgang(r) {
  if (r < MINEN.blindgaengerChance) return MINEN_AUSGANG.BLINDGAENGER;
  if (r < MINEN.blindgaengerChance + MINEN.superChance) return MINEN_AUSGANG.SUPER;
  return MINEN_AUSGANG.NORMAL;
}
