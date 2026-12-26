import { biomobjektProfil } from '../shared/config/bodenobjekte.js';
import { WEAPONS_BY_ID } from '../shared/config/weapons.js';
import { trefferstopp } from './trefferstopp.js';
import { kameraEffekte } from './kameraEffekte.js';
/**
 * Wirkungen der Ereignisse — EINE Zuordnungstabelle für beide Betriebsarten.
 *
 * ## Warum diese Datei existiert
 *
 * In `main.js` standen ZWEI Schalter über dieselben Ereignisarten: einer für
 * das lokale Match (`#handleEvents`), einer für den Online-Betrieb
 * (`#handleRemoteEvent`). Sie umfassten 229 bzw. 142 Zeilen — und sie sind
 * bereits einmal auseinandergelaufen: `projectile_impact` war nur im
 * Online-Zweig behandelt, im lokalen Match blieb der Einschlag ohne Blitz
 * (FUND, belegt; `tests/event-coverage.test.js` hält ihn fest).
 *
 * Hier steht deshalb EINE Tabelle: Ereignisart → Wirkung. Beide Einstiege
 * (`verarbeiteLokal`, `verarbeiteOnline`) lesen daraus. Ob eine Wirkung in
 * beiden Betriebsarten gilt, ist am Eintrag ABLESBAR und nicht daran zu
 * erraten, dass zwei Blöcke zufällig gleich aussehen:
 *
 *   `beide(fn)` — dieselbe Wirkung in beiden Betriebsarten
 *   `lokal:`    — nur im lokalen Match
 *   `online:`   — nur im Online-Betrieb
 *
 * Eine fehlende Angabe heißt „in dieser Betriebsart gibt es nichts zu tun" —
 * das ist eine Entscheidung, keine Lücke.
 *
 * ## Ohne Selbstbezug
 *
 * Das Modul hat keinen Besitzer und kennt die Klasse nicht, aus der es gerufen
 * wird: `main.js` übergibt ein `kontext`-Objekt (`Main#ereignisKontext`).
 * Dadurch ist jede Kopplung an die Klasse eine sichtbare Zeile in `main.js`
 * statt eines Zugriffs quer durch die Klasse — und dieses Modul ist ohne
 * Browser ladbar.
 *
 * @module client/ereignisse
 */
import { MALUS } from '../shared/config/schaden.js';
import { getWaffe, WAFFEN_STANDARD } from '../shared/config/waffen-fassung.js';
import { materialAusEreignis, stoffSchluesselAmEinschlag, klassifiziereSchadensklang } from '../shared/einschlag.js';
import { damageTypeName } from '../engine/damageTypes.js';
import { familieVonArt, FAMILIEN_FARBEN } from './waffenOptik.js';
import { meldeGefahr } from './figurReaktion.js';
import { starteEpilog, weltZuFenster } from './todEpilog.js';
import { zeigeToast } from './toasts.js';

/** Farben des Explosionsblitzes nach der Schadensart (N-08); `null` heißt: der bisherige orange Ton. */
function blitzFarben(art) {
  const familie = familieVonArt(art);
  return familie === 'explosiv' ? null : FAMILIEN_FARBEN[familie];
}

/**
 * Anzeigename einer Waffe in der Fassung der Partie (W03). Im Log darf
 * `pa_127` ab Fassung 12 nicht weiter „Teleportplattform“ heißen; online fehlt
 * der lokale Match, dort gilt der Standard.
 */
function waffenName(kontext, weaponId) {
  return getWaffe(weaponId, kontext?.match?.waffen ?? WAFFEN_STANDARD)?.displayName ?? weaponId;
}

/**
 * Der Schussklang trägt die Waffe der Partie (W19): `pa_041` klingt in einer
 * Aufzeichnung der Fassung 4 körperlich, ab Fassung 5 als Rakete. Der Mischer
 * liest `waffe`; ohne dieses Feld fiele er auf den Grundkatalog zurück.
 */
function schussKlang(k, n) {
  const fassung = k?.match?.waffen ?? WAFFEN_STANDARD;
  k.sound?.verarbeite({
    type: 'shot',
    weaponId: n?.weaponId,
    waffe: getWaffe(n?.weaponId, fassung),
    fassung,
    playerId: n?.playerId,
    ...ortVon(k, n?.playerId),
  });
}

/**
 * Eine Wirkung: bekommt den Kontext und die Nutzlast, gibt nichts zurück.
 * @callback Wirkung
 * @param {object} kontext Zugänge zu Renderer, HUD, Match und Zustand
 * @param {object} nutzlast Der Rumpf der Ereignis-/Servermeldung
 * @returns {void}
 */

/**
 * Ein Eintrag der Tabelle.
 * @typedef {object} WirkungsEintrag
 * @property {Wirkung} [lokal] Wirkung im lokalen Match
 * @property {Wirkung} [online] Wirkung im Online-Betrieb
 */

/**
 * Dieselbe Wirkung in beiden Betriebsarten.
 *
 * Der Helfer macht aus „das gilt überall" einen Aufruf statt einer zweiten
 * Kopie des Rumpfs — eine Wirkung, die nur scheinbar geteilt ist, kann nicht
 * mehr auseinanderlaufen.
 * @param {Wirkung} fn Die gemeinsame Wirkung
 * @returns {WirkungsEintrag} Eintrag mit `lokal` UND `online`
 */
function beide(fn) {
  return { lokal: fn, online: fn };
}

/**
 * Wie `beide`, dazu geht das Ereignis an die Tier-Bühne (`k.tierBuehne`) (Sprechblasen, Teilchen, Kameraauftritt;
 * nur Darstellung, `client/tierBuehne.js`). Fehlt die Bühne (Tests ohne Renderer), geschieht nur die Wirkung.
 * @param {string} typ Ereignisart
 * @param {Wirkung} fn Die gemeinsame Wirkung
 */
function mitBuehne(typ, fn) {
  return beide((k, n) => {
    k.tierBuehne?.ereignis?.(typ, n ?? {});
    fn(k, n);
  });
}

/* ======================================================================
 * Der Kontext — unvollständig geliefert heißt: nichts werfen
 * ======================================================================
 *
 * FUND (belegt, 2026-09-27): Ein Aufruf mit unvollständigem Kontext riss den
 * GESAMTEN Ereignis-Durchlauf ab —
 *
 *   TypeError: Cannot read properties of undefined (reading 'status')
 *     at Object.lokal (src/client/ereignisse.js:615:25)
 *
 * `k.fernzustand` war dort nicht gesetzt, und der Wurf brach die Schleife über
 * alle Ereignisse ab: EIN fehlendes Feld nahm ALLE folgenden Meldungen mit,
 * nicht nur die eigene. Im echten Client ist das Feld gesetzt
 * (`main.js#ereignisKontext`) — es war kein Live-Fehler, sondern ein Aufrufer,
 * der einen Teil des Vertrags wegließ. Ein solcher Aufruf darf trotzdem nicht
 * mehr kosten als seine eigene Wirkung.
 *
 * ## Was hier entschieden wird
 *
 *  - JEDE Kontextlesung ist gegen ein fehlendes Feld unempfindlich
 *    (`k.hud?.log(...)`, `k.fernzustand?.status()` …). Vorbild im Haus ist
 *    `k.sound?.verarbeite(...)`; `sound` DARF fehlen (kein Ausgabegerät), und
 *    dieselbe Schreibweise trägt jetzt jedes Feld. Fehlt ein Feld, entfällt
 *    genau seine Wirkung — nichts wirft.
 *  - EIN GANZ fehlender Kontext wird an den Einstiegen abgefangen, statt `k?.`
 *    an jede Lesung zu schreiben: `k` selbst ist kein Feld der Tabelle.
 *  - Fehlende Pflichtfelder werden EINMAL laut gemeldet (siehe
 *    `kontextBrauchbar`) statt bei jedem Ereignis zu werfen. Im Normalbetrieb
 *    kostet die Prüfung EINEN Wahrheitswert je Ereignis und erzeugt keine
 *    einzige Meldung.
 *
 * ## Pflichtfelder je Betriebsart — und warum `match`/`sound` fehlen
 *
 * `sound` darf fehlen (siehe oben). `match` ist ONLINE planmäßig `null`
 * (`main.js` erzeugt im Online-Betrieb kein lokales Match) — stünde es in der
 * Online-Liste, meldete jeder Online-Lauf einen Mangel, den es nicht gibt.
 * Deshalb zwei Listen statt einer.
 */
const KONTEXT_PFLICHTFELDER = Object.freeze({
  lokal: Object.freeze([
    'renderer', 'hud', 'nameOf', 'match', 'shotPredictor',
    'findEntity', 'drawHitscanBeam', 'logSpecialEffect', 'showGuentherWheel',
    'fernzustand', 'showEndScreen',
  ]),
  online: Object.freeze([
    'renderer', 'hud', 'nameOf', 'shotPredictor',
    'findEntity', 'drawHitscanBeam', 'logSpecialEffect', 'showGuentherWheel',
    'fernzustand', 'showEndScreen',
  ]),
});

/**
 * Merker der schon gemeldeten Lücken und der zuletzt geprüften Kontexte.
 *
 * Gemeldet wird je LÜCKE einmal (nicht je Ereignis): Ein Durchlauf über hundert
 * Ereignisse erzeugt so höchstens EINE Zeile. Die Identität des zuletzt
 * geprüften Kontexts spart die Prüfung ganz — `main.js` baut den Kontext EINMAL
 * je Ereignisfolge (`#handleEvents`), nicht je Ereignis.
 */
const gemeldeteLuecken = new Set();
const zuletztGeprueft = { lokal: null, online: null };

/**
 * Ist der Kontext benutzbar?
 *
 * Meldet eine Lücke EINMAL (`console.warn`) und läuft danach ohne weitere
 * Prüfung: Der Normalfall soll nichts kosten und nichts sagen. Gemeldet wird nur,
 * WAS fehlt — die betroffenen Wirkungen entfallen still, weil die Alternative
 * (werfen) genau der Fehler wäre, der hier behoben wird.
 *
 * @param {'lokal'|'online'} einstieg Die Betriebsart (eigene Pflichtfelder)
 * @param {object} kontext Der übergebene Kontext
 * @returns {boolean} `false` NUR, wenn gar kein Kontext übergeben wurde
 */
function kontextBrauchbar(einstieg, kontext) {
  if (typeof kontext !== 'object' || kontext === null) {
    meldeLuecke(`${einstieg}:kein-kontext`,
      `[ereignisse] ${einstieg}: kein Kontext übergeben — ohne ihn tut keine Wirkung `
      + 'etwas. Aufrufer: `Main#ereignisKontext()` (src/client/main.js).');
    return false;
  }
  // Normalfall: derselbe Kontext wie eben — EIN Vergleich, keine Feldprüfung.
  if (zuletztGeprueft[einstieg] === kontext) return true;
  zuletztGeprueft[einstieg] = kontext;

  const fehlend = (KONTEXT_PFLICHTFELDER[einstieg] ?? []).filter(feld => kontext[feld] == null);
  if (fehlend.length > 0) {
    meldeLuecke(`${einstieg}:${fehlend.join(',')}`,
      `[ereignisse] ${einstieg}: Kontextfeld(er) fehlen: ${fehlend.join(', ')} — die Wirkungen, `
      + 'die sie lesen, entfallen still. Aufrufer: `Main#ereignisKontext()` (src/client/main.js).');
  }
  return true;
}

/** Meldet eine Lücke genau EINMAL — der Schlüssel ist die Lücke selbst. */
function meldeLuecke(schluessel, text) {
  if (gemeldeteLuecken.has(schluessel)) return;
  gemeldeteLuecken.add(schluessel);
  console.warn(text);
}

/**
 * Meldung, die niemand übersehen darf: Protokollzeile UND Kurzmeldung (Audit F19). Nur für seltene Wendepunkte
 * (Ausschalten, Aufgabe, Aussetzen, Mahlstrom, voller Vorrat) — Treffer und Schaden stehen am Spielfeld selbst.
 */
const meldeWichtig = (k, text, ton = 'danger') => {
  k.hud?.log(text, ton);
  zeigeToast(text, 'notice');
};

/** „Schild fängt … Schaden ab" — der Text ist in beiden Betriebsarten derselbe. */
const schildMeldung = (k, n) => k.hud?.log(`Schild fängt ${Math.round(n.absorbed)} Schaden ab`, 'good');

/** Der Mahlstrom zieht sich zusammen — Kontraktion und Meldung. */
const mahlstromZiehtSich = (k, n) => {
  k.renderer?.applyContraction(n.inset);
  meldeWichtig(k, 'Mahlstrom zieht sich zusammen');
};

/**
 * Vorzeichen von Valhalla: zwei Raben erscheinen im Blitz am Himmel und schauen auf das
 * Schlachtfeld (1–60 s vor Beginn des Mahlstroms, zufällig; der Server/Motor meldet es).
 */
const valhallaVorzeichen = (k, n) => {
  k.renderer?.startValhallaOmen(n.bildSeed);
  k.sound?.verarbeite({ type: 'valhalla_omen' });
  meldeWichtig(k, 'Zwei Raben erscheinen im Blitz am Himmel … Valhalla naht');
};

/** Weltposition einer Figur für den Klang (leer, wenn unbekannt). */
const ortVon = (k, id) => {
  const e = k.findEntity?.(id);
  return e && Number.isFinite(e.x) ? { x: e.x, y: e.y } : {};
};

/** Tod-Epilog (FIGUREN-B, B4): Spruch der Fraktion über dem Todesort; reine Darstellung, hält das Spiel nicht an. */
const todEpilog = (k, id) => {
  const r = k.renderer;
  const e = k.findEntity?.(id);
  if (!r || !e || !Number.isFinite(e.x)) return;
  const x = e.x; const y = e.y;
  starteEpilog({
    fraktionId: r.fraktionVon?.(e) ?? null, reduziert: r.reducedMotion === true,
    ort: () => weltZuFenster(r.kamera, r.canvas, x, y, r.cssFaktor ?? 1),
  });
};

/** Mitte einer fallenden Geländeinsel aus ihren Spaltenläufen [x, y0, y1, …]. */
const inselMitte = (runs, dy = 0) => {
  if (!Array.isArray(runs) || runs.length < 3) return {};
  let sx = 0; let sy = 0; let n = 0;
  for (let i = 0; i + 2 < runs.length; i += 3) {
    sx += runs[i]; sy += (runs[i + 1] + runs[i + 2]) / 2 + dy; n += 1;
  }
  return n ? { x: sx / n, y: sy / n } : {};
};

/**
 * Der Klang zum Einschlag: Größe nach Radius, Material (`k.material`) und Ort. Ein Geschoss
 * ohne Sprengradius, das eine Figur trifft, bekommt hier keinen Einschlag — den Treffer
 * spielt der Zustandsweg (`Main#spieleTrefferklang`).
 */
const einschlagKlang = (k, n) => {
  const sprengradius = n.radius ?? 0;
  if (!(sprengradius > 0) && k.figurNah?.(n.x, n.y)) return;
  k.sound?.verarbeite({
    type: 'explosion', radius: n.radius || 12, sprengradius, x: n.x, y: n.y,
    // Das Feld `material` kommt aus der Engine (lokal und vom Server, shared/einschlag.js);
    // fehlt es (älterer Server), wird aus dem bekannten Zustand abgeleitet.
    material: materialAusEreignis(n) ?? k.material?.(n.x, n.y) ?? 'erde',
    // Stoff der Karte (nur Metall ändert den Klang): aus dem Ereignis, sonst aus der eigenen Stoffkarte.
    stoff: n.stoff ?? stoffSchluesselAmEinschlag(k.renderer?.stoffkarte ?? null, n.x, n.y),
    // Klangfarbe der Schadensart: das Ereignis trägt die Kennung ohnehin (kein Mehr an Netzdaten).
    art: klassifiziereSchadensklang(n.damageTypeName ?? (Number.isInteger(n.damageType) ? damageTypeName(n.damageType) : n.damageType)),
  });
};

/** Ereignisarten mit Anzeige und Klang, für die der Server den Takt `tk` mitschickt. */
const DEDUP_ARTEN = new Set(['explosion', 'terrain_detached', 'terrain_settled']);

/**
 * Dedup der Online-Ereignisse: Schlüssel = Takt + Art + Ort (+ Geschoss bzw. Inselnummer).
 *
 * Ein Ereignis ohne Takt (älterer Server) oder einer anderen Art wird nie unterdrückt:
 * Ein verlorener Klang ist schlimmer als ein doppelter. Das Gedächtnis ist begrenzt
 * (die letzten `grenze` Schlüssel); `zuruecksetzen()` bei neuem Match/neuer Karte,
 * weil ein neuer Server die Takte von vorn zählt.
 */
/** Anzeigename einer Waffe (Dealer, Ereignisfassung 16). */
const WAFFEN_NAME = id => WEAPONS_BY_ID[id]?.displayName ?? id ?? 'eine Waffe';

export class EreignisDedup {
  #gesehen = new Set();
  #reihe = [];
  #grenze;

  constructor(grenze = 512) { this.#grenze = grenze; }

  zuruecksetzen() { this.#gesehen.clear(); this.#reihe.length = 0; }

  /** @returns {boolean} true = erstmals gesehen (oder nicht prüfbar) */
  neu(art, nutzlast) {
    if (!DEDUP_ARTEN.has(art) || !Number.isFinite(nutzlast?.tk)) return true;
    const ort = nutzlast.id !== undefined
      ? `i${nutzlast.id}`
      : `${Math.round(nutzlast.x)},${Math.round(nutzlast.y)},${nutzlast.projectile ?? ''}`;
    const schluessel = `${nutzlast.tk}|${art}|${ort}`;
    if (this.#gesehen.has(schluessel)) return false;
    this.#gesehen.add(schluessel);
    this.#reihe.push(schluessel);
    if (this.#reihe.length > this.#grenze) this.#gesehen.delete(this.#reihe.shift());
    return true;
  }
}

/**
 * Ereignisart → Wirkung.
 *
 * Die Schlüssel sind die Ereignisarten, die die Engine (`match.consumeEvents()`)
 * bzw. der Server senden. Es gibt keinen zweiten Ort, der Ereignisarten auf
 * Wirkungen abbildet: Beide Betriebsarten schlagen hier nach.
 * @type {Record<string, WirkungsEintrag>}
 */
export const EREIGNIS_WIRKUNGEN = {
  /*
   * Zerstörtes Terrain (nur online).
   *
   * Lokal entsteht der Krater aus `explosion`; der Server schickt beides
   * getrennt — eine Stelle, an der nur das Gelände abgetragen wurde, kennt
   * ausschließlich diesen Fall.
   */
  terrain_destroyed: beide((k, n) => {
    // `tiefe` fehlt bei Altfassung (runder Krater), sonst Teil der Kraterform.
    const tiefe = n.tiefe ?? null;
    k.renderer?.applyCrater(n.x, n.y, n.radius || 12, tiefe, n.art ?? null);
    // Auch die Karte, gegen die die Zielvorschau rechnet — nur online vorhanden (lokal ist es die Match-Maske).
    k.karte?.krater(n.x, n.y, n.radius || 12, tiefe);
    // Geländefassung 23: ein Krater an einem verdeckten Gang macht ihn sichtbar.
    if (k.geheim?.pruefe(n.x, n.y, n.radius || 12, k.renderer?.terrainLayer)) k.hud?.log('🕳️ Ein Geheimgang tut sich auf!', 'good');
  }),

  /*
   * Eine Geländeinsel (Überhang, gekappte Brücke) löst sich und fällt — nur Anzeige;
   * die Simulation hat sie schon aus der Maske genommen. Die Landung kommt als
   * `terrain_settled` und trägt den Zustand (Bitmap und Maske der Zielvorschau).
   */
  terrain_detached: beide((k, n) => {
    k.renderer?.starteInsel(n.id, n.runs, n.uy === undefined ? null : { ux: n.ux, uy: n.uy });
    k.sound?.verarbeite({ type: 'truemmer', ...inselMitte(n.runs) });
  }),
  terrain_settled: beide((k, n) => {
    k.karte?.insel(n.dy, n.runs, n.dx);
    k.renderer?.landeInsel(n.id, n.runs, n.dy, { dx: n.dx ?? 0 });
    k.sound?.verarbeite({ type: 'insel_gelandet', ...inselMitte(n.runs, n.dy) });
  }),

  /*
   * Zerstörung Fassung 4. Zustand (Karte UND Bild): Zellen weg (`terrain_removed`), Schutt
   * abgesetzt (`terrain_added`), Setzrutsch (`terrain_slumped`). Nur Anzeige: Brocken fliegen
   * (`terrain_crumble`), Erdbeben (`terrain_quake`). Alle nur online — die Engine läuft auf dem Server.
   */
  terrain_removed: beide((k, n) => {
    k.karte?.entfernt(n.runs);
    k.renderer?.entferneZellen(n.runs, n.art);
  }),
  terrain_added: beide((k, n) => {
    k.karte?.hinzu(n.zellen);
    k.renderer?.setzeSchutt(n.zellen);
  }),
  terrain_slumped: beide((k, n) => {
    k.karte?.rutsch(n.zuege);
    k.renderer?.setzeRutsch(n.zuege, n.art ?? null);
  }),
  terrain_crumble: beide((k, n) => { k.renderer?.bruchOptik(n); }),
  /*
   * Feuerfassung 2 (`engine/systems/feuerSystem.js`): Die Optik (Flammen, Rauch, Funken, Lavaglühen) baut der Client aus
   * den Zellenlisten selbst (`client/feuerOptik.js`). Zustand sind die Listen, Anzeige die Marken.
   */
  feuer_schritt: beide((k, n) => { k.renderer?.feuerSchritt(n); }),
  feuer_lava: beide((k, n) => { k.renderer?.feuerLava(n); }),
  lava_erstarrt: beide((k, n) => {
    k.renderer?.lavaErstarrt(n);
    const sp = k.renderer?.stoffkarte?.spalten || 1;
    k.sound?.verarbeite({ type: 'zischen', x: (n.zellen[0] % sp) * 8, y: Math.floor(n.zellen[0] / sp) * 8 });
  }),
  // Feuerfassung 3 (TODO 2.12e): Wasser gefriert zu Eis — dieselbe Überlagerung wie erstarrte Lava (Stoff je Zelle in `zellen`).
  wasser_gefriert: beide((k, n) => {
    k.renderer?.lavaErstarrt(n);
    const sp = k.renderer?.stoffkarte?.spalten || 1;
    k.sound?.verarbeite({ type: 'zischen', x: (n.zellen[0] % sp) * 8, y: Math.floor(n.zellen[0] / sp) * 8 });
  }),
  // Ereignisfassung 18 (TODO 2.13j/r): Öl auf dem Wasser und Schnee nach der Lawine —
  // dieselbe Zellenpaar-Kodierung wie `wasser_gefriert`.
  oelteppich: beide((k, n) => { k.renderer?.lavaErstarrt(n); }),
  schnee_auf_boden: beide((k, n) => { k.renderer?.lavaErstarrt(n); }),
  lava_ausbruch: beide((k, n) => {
    k.renderer?.feuerAusbruch(n, false);
    k.renderer?.addFlash?.(n.x, n.y, 40);
    k.renderer?.sheetGlut?.(n.x, n.y, 90);
    k.sound?.verarbeite({ type: 'lava_grollen', x: n.x, y: n.y });
  }),
  flammenwand: beide((k, n) => {
    k.renderer?.feuerAusbruch(n, true);
    k.sound?.verarbeite({ type: 'flammen', x: n.x, y: n.y });
  }),
  ragnarok_beginnt: beide((k) => { k.renderer?.startRagnarok(); }),
  feuer_verbrennt: beide((k, n) => { k.sound?.verarbeite({ type: 'flammen', x: n.x, y: n.y }); }),
  metall_glueht: beide((k, n) => { k.renderer?.metallGlueht(n.zellen); }),
  metall_kalt: beide((k, n) => { k.renderer?.metallKalt(n.zellen); }),
  feuer_schmilzt: beide((k, n) => { k.renderer?.spawnExplosionParticles?.(n.x, n.y, 6); k.sound?.verarbeite({ type: 'zischen', x: n.x, y: n.y }); }),
  terrain_quake: beide((k, n) => { k.renderer?.bebenOptik(n); }),
  /* Fassung 5: der Einschlag traf unzerstörbaren Stoff (Metall, Grundgestein) und ließ ihn stehen — nur Funken. */
  terrain_resisted: beide((k, n) => { k.renderer?.spawnExplosionParticles?.(n.x, n.y, Math.min(n.radius || 8, 10)); }),
  portal_sprung: beide((k, n) => { // Bodenobjektfassung 8 (PORTAL-1)
    k.renderer?.addFlash(n.von?.x ?? 0, n.von?.y ?? 0, 22, { color: '#b06cff' });
    k.renderer?.addFlash(n.nach?.x ?? 0, n.nach?.y ?? 0, 30, { color: '#d9b8ff' });
    k.hud?.log('Durchs Portal gebeamt', 'accent');
  }),
  splitter_treffer: beide((k, n) => { k.renderer?.addFlash(n.x, n.y, 6, { color: '#d8f4ff' }); }), // Biomregel 10: heller Splitterblitz

  /*
   * Explosion.
   *
   * Lokal: Krater, Blitz, Klang.
   * Online: Partikel, Blitz, Krater, Klang.
   *
   * FUND (belegt, 2026-09-27): Der Online-Zweig hatte KEINEN Klang, während
   * der lokale ihn hatte. Im Code stand das als Entscheidung („und KEIN Klang.
   * Das ist der Unterschied, den die beiden Einträge benennen") — eine
   * Entscheidung war es aber nie: Die vier Klangaufrufe des Clients lagen alle
   * in den NUR-LOKALEN Zweigen, und beim Bau des Online-Zweigs wurden sie
   * vergessen. Der Mischer wird online übergeben (`Main#ereignisKontext`,
   * `sound: this.sound`) und war dort die ganze Zeit ungenutzt. Folge: Wer
   * online spielte, hörte Schüsse und Einschläge überhaupt nicht.
   *
   * Geprüft ist die Zuordnung je Wirkung einzeln (siehe `tests/event-coverage.test.js`,
   * „Die Klangebene gilt ONLINE …"): Schuss, Explosion und Treffer werden
   * online gehört. Zur Klangflut kann das nicht führen — `explosion` entsteht
   * EINMAL je detonierendem Geschoss (`projectileSystem.js:447`), nicht je Takt.
   */
  explosion: beide((k, n) => {
    /*
     * Eine Wirkung für beide Betriebsarten. Der Krater trägt die Splitter selbst
     * (`applyCrater` → `spawnExplosionParticles`); der online zusätzliche eigene Aufruf
     * verdoppelte sie gegenüber dem lokalen Match.
     */
    k.renderer?.applyCrater(n.x, n.y, n.radius || 12);
    k.renderer?.addFlash(n.x, n.y, (n.radius || 12) * 1.4, { farben: blitzFarben(n.damageType) });
    k.renderer?.sheetEinschlag?.(n.x, n.y, n.radius || 12, n.damageType);
    k.renderer?.merkeEinschlag?.(n.x, n.y);
    meldeGefahr(n.x, n.y); // FIGUREN-B (B3): Figuren im Umkreis von 150 px ducken sich
    /*
     * Der Klang zum Einschlag. Der Mischer entscheidet selbst, ob er etwas tut — ist der
     * Klang abgeschaltet oder gibt es kein Ausgabegerät, ist der Aufruf ein No-Op. Das
     * Material trägt das Ereignis (Engine/Server), sonst wird es abgeleitet.
     */
    einschlagKlang(k, n);
  }),

  /*
   * Soforttreffer.
   *
   * Lokal zeichnet der Client den Strahl und quittiert den Schuss mit Klang;
   * online bestätigt der Server den Schuss — hier wird die VORHERSAGE
   * aufgelöst, der Strahl kommt aus den Serverdaten, und der Klang wird
   * gespielt. Ein Treffer klingt in beiden Betriebsarten anders als ein
   * Fehlschuss (`hit` + `target`).
   */
  hitscan: {
    lokal: (k, n) => {
      // Soforttreffer sichtbar machen: Strahl vom Schützen zum Einschlag.
      k.drawHitscanBeam?.(n);
      schussKlang(k, n);
      /*
       * Ein Treffer klingt anders als ein Fehlschuss.
       *
       * Das Ereignis trägt `hit` (ob getroffen wurde) und `target`. Nur
       * wenn wirklich jemand getroffen wurde, gibt es den kurzen
       * Bestätigungsklang — sonst würde jeder Schuss ins Leere quittiert.
       */
      if (n.hit && n.target) {
        k.sound?.verarbeite({ type: 'damage', x: n.hitX, y: n.hitY, verzoegerung: 0.05 });
      }
    },
    online: (k, n) => {
      /*
       * ROLLBACK: Der Server bestätigt den Schuss. Ab hier zeichnet der echte
       * Strahl — die Vorhersage wird aufgelöst und verschwindet. Ohne diesen
       * Schritt stünde die geschätzte Bahn neben der echten, und der Spieler
       * sähe zwei Kurven für einen Schuss.
       *
       * Der Einschlagpunkt des Servers ist zugleich die Messlatte: Weicht er
       * vom vorhergesagten ab, war das Terrain inzwischen anders (der Client
       * hat denselben Krater noch nicht verarbeitet).
       */
      k.shotPredictor?.resolve({
        impact: Number.isFinite(n.hitX) && Number.isFinite(n.hitY)
          ? { x: n.hitX, y: n.hitY }
          : null,
      });
      k.drawHitscanBeam?.(n);
      /*
       * Der Klang — DERSELBE wie lokal, inklusive der Bedingung.
       *
       * Das `damage`-Klangsignal hängt am TREFFER dieses Schusses, nicht am
       * `damage`-Ereignis des Motors. Das ist der Unterschied, der eine
       * Klangflut ausschließt: `damage` meldet im großen Match jeden Takt
       * (gemessen 15092 Ereignisse in 30 s bei 40 Figuren) und ist deshalb
       * gedrosselt (`GEDROSSELTE_EREIGNISARTEN`) — ein Klang daran wäre ein
       * Dauerläuten. `hitscan` dagegen entsteht einmal je Schuss.
       */
      schussKlang(k, n);
      if (n.hit && n.target) {
        k.sound?.verarbeite({ type: 'damage', x: n.hitX, y: n.hitY, verzoegerung: 0.05 });
      }
    },
  },

  /*
   * Der Abschuss.
   *
   * Lokal: Mündungsfeuer und Klang.
   * Online: Vorhersage auflösen — und der Klang. Gezeichnet wird die echte
   * Bahn (sie kommt als `projectile_spawn` und aus dem Snapshot), aber GEHÖRT
   * wird der Schuss sofort; online kommt der Server bestätigt, nicht später.
   * Hier wird der Schaden gezählt für die Zeitlupe (C3).
   */
  shot: {
    lokal: (k, n) => {
      /*
       * Der Abschuss hat einen Klang — und seit 2026-09-25 ein
       * Mündungsfeuer.
       *
       * Vorher stand hier NUR der Klang: Der Schuss war zu hören, aber an
       * der Figur geschah nichts. Bei einem Spiel, dessen ganze Handlung
       * aus Schüssen besteht, ist das die auffälligste Lücke der
       * Darstellung — man sieht nicht, WER geschossen hat.
       *
       * Das Ereignis trägt `playerId` und `angle`; mehr braucht der
       * Renderer nicht, weil er das Feuer an der AKTUELLEN Position der
       * Figur zeichnet (siehe `addMuzzleFlash`). Der Klang bleibt an
       * derselben Stelle — die Regel „wer spielt, entscheidet der Mischer"
       * gilt unverändert.
       */
      k.renderer?.addMuzzleFlash(n.playerId, n.angle ?? 0); k.renderer?.merkeSchuss?.(n.playerId, n.weaponId, n.angle);
      schussKlang(k, n);
      // Kettenzähler (KAMERA C5): Ein neuer Schuss beginnt eine neue Zählung.
      kameraEffekte.schuss();
      // Zeitlupe Zähler: Schaden dieses Schusses sammeln
      kameraEffekte.zeitlupeSchaden(n.amount ?? 0);
    },
    /*
     * Bestätigung eines Schusses — der Server schickt `playerId` und `angle`
     * mit. Neben dem Klang gehört das MÜNDUNGSFEUER dazu: Ohne diesen Aufruf
     * stand der Schütze online optisch still, obwohl der Schuss zu hören war
     * (Befundregister A-3). Lokal und online zeichnen deshalb dieselbe Wirkung.
     */
    online: (k, n) => {
      k.shotPredictor?.resolve();
      k.renderer?.addMuzzleFlash(n?.playerId, n?.angle ?? 0); k.renderer?.merkeSchuss?.(n?.playerId, n?.weaponId, n?.angle);
      schussKlang(k, n);
      kameraEffekte.schuss();
      // Zeitlupe Zähler: Schaden dieses Schusses sammeln
      kameraEffekte.zeitlupeSchaden(n.amount ?? 0);
    },
  },

  /* Der Server hat das Geschoss erzeugt (nur online). */
  projectile_spawn: {
    // Waffe und Richtung für die Sprite-Darstellung des Flugobjekts (nur Anzeige).
    lokal: (k, n) => {
      k.renderer?.merkeGeschoss(n.projectileId, n.weaponId, n.vx, n.vy);
    },
    // Die Vorhersage hat ihre Aufgabe erfüllt und wird von der echten
    // Flugbahn abgelöst.
    online: (k, n) => {
      k.renderer?.merkeGeschoss(n.projectileId, n.weaponId, n.vx, n.vy);
      k.shotPredictor?.resolve();
    },
  },

  /*
   * Einschlag eines Projektils.
   *
   * FUND (belegt, Black-Box-Audit): Dieser Fall FEHLTE im lokalen Zweig. Er
   * war nur im ONLINE-Zweig ergänzt — im lokalen Match blieb der Einschlag
   * damit ohne Blitz, und im Protokoll stand nur „ist gelandet". Wer lokal
   * spielt (der Standardfall), sah also nicht, WO sein Schuss eingeschlagen
   * ist.
   *
   * Er steht deshalb hier EINMAL für beide Betriebsarten. Der Krater kommt
   * aus `explosion`; der Blitz hier markiert den Moment des Aufpralls. Beides
   * gehört zusammen: der Krater ist das Ergebnis, der Blitz der Einschlag.
   *
   * Gemessen: Die Engine sendet das Ereignis (`projectileSystem.js:119`).
   */
  projectile_impact: beide((k, n) => {
    k.renderer?.addFlash(n.x, n.y, 14);
  }),

  /*
   * Durchschlag: Der Einschlag blitzt, aber das Geschoss FLIEGT WEITER.
   *
   * Die Rückmeldung ist wichtig, weil die Wirkung sonst unsichtbar bliebe:
   * Ein Durchschuss sieht aus wie ein Schuss, der sein Ziel verfehlt hat —
   * erst der Blitz am Opfer zeigt, dass er getroffen hat und weiterlief.
   */
  projectile_pierced: beide((k, n) => {
    k.renderer?.addFlash(n.x, n.y, 10, { color: '#ffd166' });
  }),

  /*
   * Beute-Fehler.
   *
   * FUND (belegt, Ereignis-Abdeckungstest): `loot_error` wurde von der
   * Engine gesendet, aber von KEINEM Client-Zweig behandelt — der Fehler
   * verschwand spurlos. Wer nichts davon erfährt, sucht den Fehler bei
   * sich: „Warum kommt keine Kiste?"
   *
   * Der Zustand ist selten (er tritt nur auf, wenn die Beuteverteilung
   * scheitert), aber genau deshalb ist eine Meldung wichtig: Ein Fehler,
   * der nie passiert, braucht keine; einer, der selten passiert, braucht
   * eine, sonst ist er beim ersten Mal ein Rätsel.
   */
  loot_error: beide((k, n) => {
    k.hud?.log(`Beute konnte nicht verteilt werden: ${n.message}`, 'danger');
  }),

  /*
   * Eine liegende Granate ist gezündet.
   *
   * FUND (belegt): Ebenfalls stumm. Der Krater erschien zwar über
   * `explosion`, aber der Spieler erfuhr nicht, DASS eine zuvor geworfene
   * Granate gezündet hat. Das ist gerade bei den Zünder-Waffen wichtig
   * (siehe MASTERDOTO, „Bekannte Grenzen": dort ist der Zünder länger als
   * die Flugzeit — die Ladung zündet also mit Verzögerung am Boden).
   *
   * Die VORSTUFE dazu ist `fuse_armed`: Der Spieler soll wissen, dass dort
   * etwas liegt — sonst überrascht ihn die Explosion zwei Sekunden später an
   * einer Stelle, an der er nichts erwartet.
   */
  fuse_armed: beide((k, n) => {
    k.hud?.log('Eine Granate liegt und tickt …', 'neutral');
    k.renderer?.addFlash(n.x, n.y, 10, { color: '#ffd166' });
    k.sound?.verarbeite({ type: 'ticken', x: n.x, y: n.y });
  }),

  fuse_expired: beide((k, n) => {
    k.hud?.log('Eine Granate ist liegen geblieben und gezündet', 'accent');
    k.renderer?.addFlash(n.x, n.y, 22, { color: '#f4a261' });
  }),

  /*
   * Geschütze: Aufstellen, Feuern, Ablaufen.
   *
   * FUND (belegt): Diese Fälle fehlten im lokalen Zweig. Sie waren nur im
   * ONLINE-Zweig ergänzt worden, und im lokalen Match blieb das Aufstellen
   * damit stumm — gemessen stand im Protokoll nur „Schuss abgegeben (60
   * Kraft)". Ein Geschütz, dessen Aufstellen niemand gemeldet bekommt, ist
   * für den Spieler nicht vorhanden.
   */
  turret_deployed: {
    lokal: (k, n) => {
      k.hud?.log(
        `Geschütz aufgestellt — ${n.rounds} Runden, ${n.damage} Schaden`,
        'accent',
      );
      k.renderer?.addFlash(n.x, n.y, 18, { color: '#d9b44a' });
    },
    // Online ohne Blitz: der Markierungsblitz am Aufstellort ist lokal. Das
    // Protokoll ist in beiden Betriebsarten dasselbe.
    online: (k, n) => {
      k.hud?.log(
        `Geschütz aufgestellt — ${n.rounds} Runden, ${n.damage} Schaden`,
        'accent',
      );
    },
  },

  /*
   * Das Geschütz feuert — die Rückmeldungen sind UNTERSCHIEDLICH: lokal ein
   * Blitz am Geschütz, online eine Protokollzeile. Beide sind hier benannt,
   * nicht stillschweigend zusammengelegt: Wer eines der beiden Verhalten
   * ändert, sieht die andere Betriebsart direkt daneben.
   */
  turret_fired: {
    lokal: (k, n) => {
      k.renderer?.addFlash(n.x, n.y, 12, { color: '#d9b44a' });
      k.sound?.verarbeite({ type: 'geschuetz', x: n.x, y: n.y });
    },
    online: (k, n) => {
      k.hud?.log('Das Geschütz feuert', 'neutral');
      k.sound?.verarbeite({ type: 'geschuetz', x: n.x, y: n.y });
    },
  },

  turret_expired: beide((k) => {
    k.hud?.log('Geschütz abgelaufen', 'neutral');
  }),

  /*
   * Minen (Bodenobjektfassung 2). Der Zustand lebt im Match (lokal: `getState().bodenobjekte`) bzw. in der
   * Minenliste des Online-Clients (`k.fernzustand.minen()`), die diese Ereignisse fortschreiben; die Explosion
   * selbst kommt als `explosion` (Krater, Blitz, Klang) wie bei jedem Einschlag.
   */
  mine_placed: beide((k, n) => {
    k.fernzustand?.minen?.()?.set(n.mineId, { id: n.mineId, typ: 'mine', x: n.x, y: n.y, ownerId: n.ownerId ?? null, teamId: n.teamId ?? null, art: n.art, blindgaenger: false, ausgeloest: false });
    // Liegende Minen des Kartenaufbaus melden sich nicht im Protokoll (sie liegen von Anfang an).
    if (n.art !== 'liegend') {
      k.hud?.log(n.art === 'abgeworfen' ? 'Mine abgeworfen' : 'Mine abgelegt', 'accent');
      k.renderer?.addFlash(n.x, n.y, 10, { color: '#c9503f' });
      // Aufsetzen und Scharfschalten fallen zusammen: jede Mine ist beim Liegenbleiben sofort scharf.
      k.sound?.verarbeite({ type: 'mine_aufgesetzt', x: n.x, y: n.y });
    }
  }),

  // Seil (Seilfassung 2): online ist das die Quelle der Seillinie; lokal liest der Renderer den Zustand des Motors.
  seil_angeheftet: beide((k, n) => {
    k.fernzustand?.setzeSeil?.({ playerId: n.playerId, haengt: true, punkte: n.punkte ?? [] });
    k.hud?.log(`${k.nameOf?.(n.playerId) ?? 'Figur'} hängt am Seil (${Math.round(n.laenge ?? 0)} px)`, 'accent');
  }),
  seil_knick: beide((k, n) => {
    k.fernzustand?.setzeSeil?.({ playerId: n.playerId, haengt: true, punkte: n.punkte ?? [] });
  }),
  seil_geloest: beide((k, n) => {
    k.fernzustand?.setzeSeil?.(null);
    if (n.grund === 'anker') k.hud?.log('Der Seilanker ist weggesprengt', 'notice');
    else if (n.grund === 'wasser') k.hud?.log('Das Seil reißt im Wasser', 'notice');
  }),

  /*
   * Feuerwesen (Waffenfassung 20): lokal liest der Renderer den Zustand des Motors (`getState().feuerwesen`), online
   * führen diese Ereignisse die Liste des Clients fort (`k.fernzustand.feuerwesen()`, nicht im binären Snapshot).
   * Die Kugeln selbst sind gewöhnliche Geschosse (`projectile_spawn`, `explosion`).
   */
  feuerwesen_gesetzt: beide((k, n) => {
    k.fernzustand?.feuerwesen?.()?.set(n.id, {
      id: n.id, ownerId: n.ownerId ?? null, x: n.x, y: n.y, richtung: n.richtung, luft: false, alter: 0, laufzeitTakte: n.laufzeitTakte,
    });
    k.hud?.log('Ein Feuerwesen läuft los', 'accent');
    k.renderer?.addFlash(n.x, n.y - 6, 12, { color: '#ff8a2a' });
  }),
  feuerwesen_lauf: beide((k, n) => {
    const g = k.fernzustand?.feuerwesen?.()?.get(n.id);
    if (g) Object.assign(g, { x: n.x, y: n.y, richtung: n.richtung, luft: n.luft, alter: n.alter });
  }),
  feuerwesen_sprung: beide((k, n) => {
    const g = k.fernzustand?.feuerwesen?.()?.get(n.id);
    if (g) Object.assign(g, { x: n.x, y: n.y, luft: true });
  }),
  feuerwesen_zerbirst: beide((k, n) => {
    const vorher = k.fernzustand?.feuerwesen?.()?.get(n.id);
    // `n.y` ist die Körpermitte (Körperhöhe 12 px); das Bild steht wie der Gnom auf den Füßen.
    k.renderer?.feuerwesenZerbirst?.(n.x, vorher?.y ?? n.y + 6, vorher?.richtung ?? 1);
    k.fernzustand?.feuerwesen?.()?.delete(n.id);
    k.hud?.log(n.grund === 'beruehrung' ? 'Das Feuerwesen zerbirst in fünf Feuerkugeln!' : 'Das Feuerwesen verglüht und zerbirst', 'danger');
    k.renderer?.addFlash(n.x, n.y, 26, { color: '#ffb347' });
  }),
  feuerwesen_erloschen: beide((k, n) => {
    k.fernzustand?.feuerwesen?.()?.delete(n.id);
    k.hud?.log(n.grund === 'wasser' ? 'Das Feuerwesen erlischt im Wasser' : 'Das Feuerwesen läuft aus der Karte', 'neutral');
  }),

  /*
   * Hagel (Hagelfassung 2, HAGEL-1): die Engine meldet Lage, Körner und Treffer; `k.hagel` (`hagelAnzeige.js`) hält die
   * Anzeige-Liste, der Renderer zeichnet sie (Schatten, fallendes Korn, Aufschlag). Der Schaden selbst kommt als gewöhnliches
   * `damage`-Ereignis (Lebensbalken, Schadenszahl); `hail_hit` nennt nur die Ursache. Zeit = Anzeigezeit des Renderers.
   */
  hail_start: beide((k, n) => {
    k.hagel?.start(k.renderer?.time ?? 0, n.dauer);
    k.hud?.log('Hagel zieht auf: auf die Schatten am Boden achten, Deckung hilft', 'notice');
  }),
  hail_korn: beide((k, n) => { k.hagel?.korn(k.renderer?.time ?? 0, n); }),
  hail_aufprall: beide((k, n) => { k.hagel?.aufprall(k.renderer?.time ?? 0, n); }),
  hail_hit: beide((k, n) => {
    const name = k.nameOf?.(n.entityId) ?? 'Figur';
    k.hud?.log(n.damage > 0 ? `${name} wird von einem Hagelkorn getroffen (${Math.round(n.damage)} Schaden)` : `${name} wird von einem Hagelkorn getroffen, bleibt aber auf 1 LP`, 'danger');
    k.sound?.verarbeite({ type: 'aufprall', staerke: 0.25, ...ortVon(k, n.entityId) });
    k.renderer?.addFlash(n.x, n.y, 10, { color: '#dff1ff' });
  }),
  hail_ende: beide((k) => {
    k.hagel?.ende(k.renderer?.time ?? 0);
    k.hud?.log('Der Hagel lässt nach', 'neutral');
  }),

  mine_exploded: beide((k, n) => {
    kameraEffekte.ketteGlied('Mine');
    k.fernzustand?.minen?.()?.delete(n.mineId);
    k.hud?.log(n.ausgang === 'super' ? 'Superexplosion! Eine Mine macht doppelten Schaden' : 'Eine Mine explodiert', n.ausgang === 'super' ? 'danger' : 'accent');
    if (n.ausgang === 'super') k.renderer?.addFlash(n.x, n.y, 70, { color: '#ffd24a' });
  }),

  // Fässer (Bodenobjektfassung 3): liegen von Anfang an; die Explosion kommt als `explosion` (Krater, Blitz, Klang).
  fass_placed: beide((k, n) => {
    k.fernzustand?.minen?.()?.set(n.fassId, { id: n.fassId, ...(n.biomobjekt ? { biomobjekt: n.biomobjekt } : {}), ...(n.variante !== undefined ? { variante: n.variante } : {}), typ: 'fass', x: n.x, y: n.y, ownerId: null, teamId: null, art: 'liegend', blindgaenger: false, ausgeloest: false });
  }),

  // Abwurf (Bodenobjektfassung 4): das Fass fällt wie eine Kiste; die Landung steht sofort fest, gezeichnet wird der Fall.
  fass_abgeworfen: beide((k, n) => {
    k.fernzustand?.minen?.()?.set(n.fassId, {
      id: n.fassId, ...(n.biomobjekt ? { biomobjekt: n.biomobjekt } : {}), ...(n.variante !== undefined ? { variante: n.variante } : {}), typ: 'fass', x: n.x, y: n.y, ownerId: null, teamId: null, art: 'liegend', blindgaenger: false,
      ausgeloest: false, fallend: true, abwurfBeginn: Date.now(), flugMs: Math.round(n.flugTicks * 1000 / 60),
    });
    k.hud?.log('Ein Fass wird abgeworfen', 'neutral');
  }),

  fass_gelandet: beide((k, n) => {
    const fass = k.fernzustand?.minen?.()?.get(n.fassId);
    if (fass) fass.fallend = false;
    k.renderer?.addFlash(n.x, n.y, 10, { color: '#c9b79c' });
  }),

  fass_exploded: beide((k, n) => {
    kameraEffekte.ketteGlied('Fass');
    k.fernzustand?.minen?.()?.delete(n.fassId);
    const profil = biomobjektProfil(n.biomobjekt);
    k.hud?.log(profil?.label ? profil.label + ' ausgelöst' : 'Ein Fass explodiert', 'accent');
    k.renderer?.addFlash(n.x, n.y, 30, { color: '#ff9a3d' });
  }),

  // Bodenobjektfassung 14 (TODO 2.12d): zerstörbare, brennbare und bewegliche Biomobjekte.
  objekt_zerstoert: beide((k, n) => {
    k.fernzustand?.minen?.()?.delete(n.id);
    const profil = biomobjektProfil(n.objekt);
    k.hud?.log(n.baum ? `🌳 ${profil?.label ?? 'Ein Baum'} fällt um!` : `${profil?.label ?? 'Ein Objekt'} wird zerstört`, n.baum ? 'bad' : 'neutral');
    k.renderer?.addFlash(n.x, n.y, 22, { color: n.baum ? '#9ab060' : '#c9b79c' });
  }),
  objekt_brennt: beide((k, n) => {
    const o = k.fernzustand?.minen?.()?.get(n.id);
    if (o) o.brennt = n.brennt;
  }),
  objekt_bewegt: beide((k, n) => {
    const o = k.fernzustand?.minen?.()?.get(n.id);
    if (o) { o.x = n.x; o.y = n.y; }
  }),

  // Druckplatten (Bodenobjektfassung 10, TODO 2.12f): liegen von Anfang an; Steinschlag und Falle kommen als `explosion`.
  platte_placed: beide((k, n) => {
    k.fernzustand?.minen?.()?.set(n.platteId, { id: n.platteId, typ: 'platte', x: n.x, y: n.y, ownerId: null, teamId: null, art: 'liegend', blindgaenger: false, ausgeloest: false });
  }),
  // Bodenobjektfassung 11: ein Objekt ist nachgesackt (neue Lage) oder aus der Karte gefallen (`weg`).
  bodenobjekt_sackt: beide((k, n) => {
    const liste = k.fernzustand?.minen?.();
    if (n.weg) { liste?.delete(n.id); return; }
    const o = liste?.get(n.id);
    if (o) { o.x = n.x ?? o.x; o.y = n.y; }
  }),
  // Waffenfassung 24: das Schlauchboot setzt über das Wasser zum anderen Ufer.
  boot_fahrt: beide((k, n) => {
    k.hud?.log(`🛶 ${k.nameOf?.(n.playerId) ?? 'Jemand'} setzt mit dem Schlauchboot über (${n.strecke} px)`, 'accent');
    k.renderer?.addFlash(n.nach.x, n.nach.y, 10, { color: '#7fc8ff' });
  }),
  // Biomregel 19: dünner Boden gibt unter einer Figur nach (der Krater kommt als `terrain_destroyed`).
  last_bricht: beide((k, n) => {
    k.hud?.log(`🪵 Der Boden unter ${k.nameOf?.(n.playerId) ?? 'einer Figur'} gibt nach!`, 'bad');
    k.renderer?.addFlash(n.x, n.y, 10, { color: '#b08a5a' });
  }),
  platte_ausgeloest: beide((k, n) => {
    k.fernzustand?.minen?.()?.delete(n.platteId);
    const text = { steinschlag: 'Steinschlag!', falle: 'Eine Falle schnappt zu!', kisten: `Ein Versteck mit ${n.kisten ?? 0} Kiste(n)!`, ereignis: 'Die Welt gerät in Bewegung!', portal: 'Der Boden leuchtet, das Portal zieht!' }[n.wirkung] ?? 'Etwas passiert'; // Bodenobjektfassung 12: Ereignis, Portal
    k.hud?.log(`⚙️ ${k.nameOf?.(n.playerId) ?? 'Jemand'} tritt auf eine Druckplatte: ${text}`, n.wirkung === 'kisten' ? 'good' : 'bad');
    k.renderer?.addFlash(n.x, n.y, 14, { color: '#d9b45a' });
    k.sound?.verarbeite({ type: 'mine_aufgesetzt', x: n.x, y: n.y });
  }),

  mine_dud: beide((k, n) => {
    const mine = k.fernzustand?.minen?.()?.get(n.mineId);
    if (mine) mine.blindgaenger = true;
    k.hud?.log('Blindgänger! Die Mine explodiert nicht', 'neutral');
    k.renderer?.addFlash(n.x, n.y, 8, { color: '#8a8f98' });
  }),

  /*
   * Wirkungen und Zustände kommen im Online-Modus als Serverereignisse.
   * Sie werden über dieselben Helfer gemeldet wie lokal, damit die
   * Meldungen in beiden Betriebsarten gleich lauten.
   */
  special_effect: beide((k, n) => {
    // Wirkungen auf den Schützen: Heilung, Schild, Sprung, Munition.
    k.logSpecialEffect?.(n);
    /*
     * Lücke je Waffe (Messung 2026-10-20): Schild-, Rüstungs- und Nachschubwaffen blieben stumm
     * und ohne Bild. Heilung klingt über `heal`; hier nur, was kein eigenes Ereignis hat.
     * Klänge und Blitz stehen im Ereigniskatalog (`special_effect`).
     */
    const klang = { shield: 'schild', armor: 'schild', ammo: 'bereit' }[n.kind];
    if (klang) k.sound?.verarbeite({ type: klang, ...ortVon(k, n.playerId) });
    const farbe = { shield: '#7cc4ff', armor: '#7cc4ff', damage_boost: '#ff9f43', ammo: '#ffd166' }[n.kind];
    const ort = ortVon(k, n.playerId);
    if (farbe && ort.x !== undefined) k.renderer?.addFlash(ort.x, ort.y, 18, { color: farbe });
  }),

  frozen: beide((k, n) => {
    const was = n.grund ? 'betäubt' : 'eingefroren';
    k.hud?.log(`${k.nameOf?.(n.playerId)} ist ${was} (${n.turns} Zug/Züge)`, 'accent');
    if (!n.grund) k.sound?.verarbeite({ type: 'einfrieren', ...ortVon(k, n.playerId) });
  }),

  damage: beide((k, n) => {
    k.renderer?.merkeSchadensart?.(n.entityId, n.damageTypeName, n.isCritical === true);
    trefferstopp.ausloesen(n.amount, performance.now(), { reduziert: k.renderer?.reducedMotion === true }); // TODO 2.9: Bild kurz anhalten
    // Krit und Selbstschaden haben eigene Klangprofile (Fassung 2); gewöhnliche Treffer klingen wie bisher über ihren Schuss.
    if (n.isCritical === true || n.selfDamage === true) {
      k.sound?.verarbeite({ type: 'damage', schaden: n.amount, kritisch: n.isCritical === true, selbst: n.selfDamage === true, x: n.x, y: n.y });
    }
  }),

  malus_angewendet: beide((k, n) => {
    const m = MALUS[n.art];
    if (!m) return;
    const extra = n.stapel > 1 ? `, ${n.stapel} Stapel` : '';
    k.hud?.log(`${k.nameOf?.(n.playerId)}: ${m.label} (${n.dauer} Zug/Züge${extra})`, 'accent');
  }),

  malus_beendet: beide((k, n) => {
    const m = MALUS[n.art];
    if (!m) return;
    const grund = { ablauf: 'abgelaufen', heilung: 'durch Heilung entfernt', wasser: 'im Wasser gelöscht', eis: 'von Eis gelöscht', feuer: 'von Feuer getaut', limit: 'verdrängt' }[n.grund] ?? 'beendet';
    k.hud?.log(`${k.nameOf?.(n.playerId)}: ${m.label} ${grund}`, 'neutral');
  }),

  malus_abgewehrt: beide((k, n) => {
    const grund = { nass: 'Nässe', gummi: 'Gummiboden', schutz: 'Betäubungsschutz', limit: 'zu viele Mali' }[n.grund] ?? n.grund;
    k.hud?.log(`${k.nameOf?.(n.playerId)}: ${MALUS[n.art]?.label ?? 'Betäubung'} abgewehrt (${grund})`, 'neutral');
  }),

  malus_leitung: beide((k, n) => {
    k.hud?.log(`${k.nameOf?.(n.playerId)}: Schock springt über (${n.schaden} Schaden)`, 'danger');
  }),

  turn_skipped: beide((k, n) => {
    if (n.reason === 'passt') k.hud?.log(`${k.nameOf?.(n.playerId)} überspringt den Zug`, 'accent');
    else meldeWichtig(k, `${k.nameOf?.(n.playerId)} setzt aus — eingefroren`);
  }),

  /* Rückzugsfrist nach dem Schuss (Zugregeln 2): nur Anzeige, die Sperre des zweiten Schusses liegt in der Engine. */
  rueckzug: beide((k, n) => {
    k.starteRueckzug?.(n);
    k.hud?.log(`${k.nameOf?.(n.playerId)}: Rückzug (${Math.round((n.ms ?? 0) / 1000)} s — nur Laufen und Springen)`, 'accent');
  }),

  aufgegeben: beide((k, n) => {
    meldeWichtig(k, `${k.nameOf?.(n.playerId)} gibt auf`);
  }),

  dot_tick: beide((k, n) => {
    /*
     * Der Online-Zweig las `elements` mit Vorgabewert, der lokale ohne. Die
     * Engine sendet die Liste immer (`specials.js` gibt `{ damage, elements,
     * frozeThisTurn }` zurück), der Vorgabewert greift also nie — er ist hier
     * beibehalten, damit ein fehlendes Feld keine Ausnahme auslöst.
     */
    const ende = n.lethal ? ' — und erliegt dem Schaden über Zeit' : '';
    const deckel = n.gedeckelt ? ' (Obergrenze)' : '';
    k.hud?.log(`${k.nameOf?.(n.playerId)} erleidet ${Math.round(n.damage)} Schaden (${(n.elements ?? []).join(', ')})${deckel}${ende}`, 'danger');
  }),

  /*
   * Schild: der Text ist gleich, lokal zusätzlich sichtbar.
   *
   * Der Blitz sitzt am Ort der Figur, nicht am Ursprung — ein Blitz bei (0,0)
   * hätte mit der Figur nichts zu tun.
   */
  shield_absorbed: {
    lokal: (k, n) => {
      const geschuetzt = k.findEntity?.(n.playerId);
      if (geschuetzt) k.renderer?.addFlash(geschuetzt.x, geschuetzt.y, 16, { color: '#4cc9f0' });
      schildMeldung(k, n);
      k.sound?.verarbeite({ type: 'schild', ...ortVon(k, n.playerId) });
    },
    online: (k, n) => {
      schildMeldung(k, n);
      k.sound?.verarbeite({ type: 'schild', ...ortVon(k, n.playerId) });
    },
  },

  pulled: beide((k, n) => {
    k.hud?.log(`${k.nameOf?.(n.playerId)} wurde herangezogen`, 'accent');
    k.sound?.verarbeite({ type: 'heranziehen', ...ortVon(k, n.playerId) });
  }),

  /*
   * Günther: seine Streiche laufen in BEIDEN Betriebsarten.
   *
   * KORRIGIERTER KOMMENTAR (belegt). Hier stand:
   *
   *   „Günther: seine Streiche gibt es nur im lokalen Match — der Server kennt
   *    diese Ereignisarten nicht."
   *
   * Das ist nachgemessen WIDERLEGT. Der Server schickt JEDES Engine-Ereignis
   * ohne Whitelist an alle Clients — `src/server/gameServer.js:246–248`:
   *
   *   for (const event of this.match.consumeEvents()) {
   *     this.#broadcastControl(event.type, { round: this.match.round, ...event.payload });
   *   }
   *
   * und er sagt an anderer Stelle selbst, dass die speziellen NPCs bewusst
   * mitlaufen (`src/server/gameServer.js:291–293`). Der Client reicht jede
   * unbekannte Steuernachricht an `game_event` weiter
   * (`src/client/networkClient.js:396–398`, `default:`-Zweig). Die vier Arten
   * kommen online also AN — sie wurden erst HIER, bei der Wirkung, verworfen.
   *
   * Die Meldungen sind in beiden Betriebsarten gleich: Sie nennen die Figur über
   * `k.nameOf`, und der Name steht in beiden Ansichtszuständen (lokal aus
   * `match.getState()`, online aus dem Snapshot). Deshalb `beide(fn)`.
   */
  guenther_wheel: beide((k, n) => {
    /*
     * Der Ruf ist identisch — die Wirkung liegt in `Main#showGuentherWheel`.
     *
     * EIN Unterschied steckt IM Aufgerufenen, nicht hier: die Heimdall-Szene
     * zieht ihren Seed aus `this.match.seedManager.baseSeed`
     * (`src/client/main.js:1622`). Online ist `this.match` null, der Rückfall
     * `?? 0` greift — die Szene läuft mit Seed 0 statt dem Match-Seed. Sichtbar
     * ist das nur an der Heimdall-Animation; das Rad selbst zeigt in beiden
     * Betriebsarten denselben Ausgang.
     */
    k.showGuentherWheel?.(n);
  }),

  /* Fassung 4: Günthers benannter Perk — Name und Erklärung, ohne Zahlen. */
  guenther_perk: beide((k, n) => {
    k.hud?.log(`Günthers Perk: ${n.name} — ${n.erklaerung}`, 'good');
  }),

  guenther_pee: beide((k, n) => {
    k.hud?.log(`Günther pinkelt ${k.nameOf?.(n.playerId)} an (−${n.amount})`, 'neutral');
  }),

  // Ereignisse und Besucher (TODO 2.13, `engine/systems/ereignisSystem.js`): eine Protokollzeile; Schaden, Heilung und
  // Krater zeigt der Client über ihre eigenen Ereignisse.
  ereignis: mitBuehne('ereignis', (k, n) => {
    if ((n.art === 'regen' || n.art === 'gewitter' || n.art === 'blizzard' || n.art === 'sandsturm' || n.art === 'lawine' || n.art === 'hurrikan') && k.renderer) k.renderer.ereignisWetter = { art: n.art, bis: (k.renderer.time ?? 0) + (n.art === 'gewitter' ? 480 : 720) };
    if (n.art === 'gewitter') {
      // Blitzstrahl vom Himmel in die Einschlagstelle: die Strahloptik des Tesla-Turms (pa_129, Familie „blitz“).
      for (const b of n.blitze ?? []) {
        k.renderer?.addBeam(b.x, Math.max(0, b.y - 1400), b.x, b.y, { waffeId: 'pa_129', hit: true });
        k.renderer?.sheetEinschlag(b.x, b.y, 40, 'blitz');
      }
      k.sound?.verarbeite({ type: 'schockwelle' });
    } else if (n.art === 'erdbeben' || n.art === 'vulkanausbruch') k.sound?.verarbeite({ type: 'lava_grollen' });
    if (n.art === 'vulkanausbruch') for (const b of n.bomben ?? []) k.renderer?.sheetEinschlag(b.x, b.y, 50, 'feuer');
    // Unglücke (Fassung 11): Einschlag mit Feuer und Explosionsklang an der Wirkstelle.
    const knall = n.art === 'flugzeugabsturz' ? { x: n.x, y: n.y, r: 80 } : n.art === 'ufo' && n.ausgang === 'absturz' ? { x: n.x, y: n.y, r: 55 }
      : n.art === 'uboot' ? (n.ausgang === 'torpedo' ? null : { x: n.x, y: n.y, r: 55 }) : null;
    // Fassung 13: Meteore und Kristallsplitter.
    for (const m of n.art === 'meteoritenschauer' ? n.einschlaege ?? [] : []) {
      k.renderer?.addBeam(m.x - 260, Math.max(0, m.y - 900), m.x, m.y, { waffeId: 'pa_129', hit: true });
      k.renderer?.sheetEinschlag(m.x, m.y, 45, 'feuer');
    }
    if (n.art === 'meteoritenschauer' && n.einschlaege?.length) k.sound?.verarbeite({ type: 'explosion', x: n.einschlaege[0].x, y: n.einschlaege[0].y, radius: 50 });
    for (const sp of n.art === 'kristallregen' ? n.splitter ?? [] : []) k.renderer?.sheetEinschlag(sp.x, sp.y, 18, 'blitz');
    if (n.art === 'lawine' || n.art === 'sandsturm' || n.art === 'hurrikan' || n.art === 'tsunami') k.sound?.verarbeite({ type: 'lava_grollen' });
    if (knall && Number.isFinite(knall.x)) {
      k.renderer?.sheetEinschlag(knall.x, knall.y, knall.r, 'feuer');
      k.sound?.verarbeite({ type: 'explosion', x: knall.x, y: knall.y, radius: knall.r });
    }
    else if ((n.art === 'blondine' && n.ausgang === 'kuss') || n.art === 'heiler' || n.art === 'strickoma') k.sound?.verarbeite({ type: 'heilung' });
    const wer = { blondine: 'Die Blondine', heiler: 'Dr. Stilzchen-Rumpel', strickoma: 'Die Strickoma', yeti: 'Der Yeti', pilzschamanin: 'Pilzschamanin Morchella', schrotthaendler: 'Schrotti, der Schrotthändler' }[n.besucher] ?? 'Ein Besucher';
    const anzahl = liste => (liste ?? []).length;
    if (n.art === 'besucher_kommt') {
      k.hud?.log(`👀 ${wer} ist aufgetaucht und wirkt am Ende der Runde (${n.leben} Leben, abschießbar)`, 'neutral');
    } else if (n.art === 'besucher_tot') {
      k.hud?.log(`🪦 ${wer} ist ${n.kiste ? 'tot und hinterlässt eine Kiste' : 'in die Tiefe gestürzt'}`, 'bad');
      k.sound?.verarbeite({ type: 'kiste', x: n.x, y: n.y });
    } else if (n.art === 'blondine') {
      k.hud?.log(n.ausgang === 'kuss'
        ? `💋 Die Blondine küsst ${k.nameOf?.(n.playerId)}${n.betrag > 0 ? `: +${n.betrag} Leben` : ' (schon kerngesund)'}`
        : `😂 Die Blondine lacht ${k.nameOf?.(n.playerId)} aus: −${n.betrag} Leben`, n.ausgang === 'kuss' ? 'good' : 'bad');
    } else if (n.art === 'gewitter') {
      const treffer = (n.blitze ?? []).reduce((s, b) => s + (b.getroffen?.length ?? 0), 0);
      k.hud?.log(`⚡ Gewitter: ${n.blitze?.length ?? 0} Blitz(e)${treffer ? `, ${treffer} Figur(en) getroffen` : ''}`, 'neutral');
    } else if (n.art === 'dealer') {
      const waffe = WAFFEN_NAME(n.waffeId);
      if (n.phase === 'angebot') k.hud?.log(`🕶️ Ein Dealer flüstert ${k.nameOf?.(n.playerId)} ein Angebot zu (${{ leben: `${n.preis} Leben`, waffe: 'eine Waffe', opfer: 'eine geopferte Einheit' }[n.angebot] ?? 'Geschäft'} für ${waffe})`, 'neutral');
      else if (n.phase === 'handel') { k.hud?.log(`🤝 ${k.nameOf?.(n.playerId)} macht den Deal: ${waffe}${n.geopfert != null ? ` (${k.nameOf?.(n.geopfert)} wurde geopfert)` : n.abgegeben ? ` für ${WAFFEN_NAME(n.abgegeben)}` : ''}`, 'good'); k.sound?.verarbeite({ type: 'kiste' }); }
      else k.hud?.log('🕶️ Der Dealer ist weitergezogen', 'neutral');
      k.dealer?.(n);
    } else if (n.art === 'tsunami') {
      k.hud?.log(`🌊 Tsunami ${n.richtung < 0 ? 'von rechts' : 'von links'}! Das Wasser steigt${anzahl(n.getroffen) ? `, ${anzahl(n.getroffen)} Figur(en) werden weggespült` : ''}${n.objekte ? `, ${n.objekte} Objekt(e) mitgeschwemmt` : ''}`, 'bad');
    } else if (n.art === 'hurrikan') {
      k.hud?.log(`🌀 Hurrikan ${n.richtung < 0 ? 'nach links' : 'nach rechts'}!${anzahl(n.gestossen) ? ` ${anzahl(n.gestossen)} Figur(en) weggeweht` : ''}${anzahl(n.kisten) ? `, ${anzahl(n.kisten)} Kiste(n) fliegen mit` : ''}`, 'bad');
    } else if (n.art === 'meteoritenschauer') {
      const t = (n.einschlaege ?? []).reduce((s2, e) => s2 + anzahl(e.getroffen), 0);
      k.hud?.log(`☄️ Meteoritenschauer! ${anzahl(n.einschlaege)} Einschläge${t ? `, ${t} Figur(en) getroffen` : ''}`, 'bad');
    } else if (n.art === 'sandsturm') {
      k.hud?.log(`🏜️ Sandsturm ${n.richtung < 0 ? 'nach links' : 'nach rechts'}${anzahl(n.getroffen) ? `, ${anzahl(n.getroffen)} Figur(en) im Freien werden sandgestrahlt` : ''}`, 'neutral');
    } else if (n.art === 'lawine') {
      k.hud?.log(`🏔️ Lawine!${anzahl(n.getroffen) ? ` ${anzahl(n.getroffen)} Figur(en) werden mitgerissen` : ' Sie donnert ins Leere'}`, 'bad');
    } else if (n.art === 'sporenwolke') {
      k.hud?.log(`🍄 Sporenwolke!${anzahl(n.vergiftet) ? ` ${anzahl(n.vergiftet)} Figur(en) husten giftige Sporen` : ' Sie verweht'}`, 'bad');
    } else if (n.art === 'kristallregen') {
      const t = (n.splitter ?? []).flatMap(sp => sp.getroffen ?? []);
      k.hud?.log(`💎 Kristallregen! ${anzahl(n.splitter)} Splitter${t.length ? `, ${t.length} Treffer, ${t.filter(g => g.eingefroren).length} eingefroren` : ''}`, 'neutral');
    } else if (n.art === 'yeti') {
      const teile = (n.wirkung ?? []).map(w => `${k.nameOf?.(w.playerId)} ${w.was === 'umarmung' ? `wird umarmt${w.betrag > 0 ? ` (+${w.betrag})` : ''}` : 'kriegt einen Schneeball (1 Zug eingefroren)'}`);
      k.hud?.log(`❄️ Der Yeti ${teile.length ? teile.join(', ') : 'brüllt und stapft davon'}`, 'neutral');
      k.sound?.verarbeite({ type: 'heilung' });
    } else if (n.art === 'pilzschamanin') {
      const teile = (n.wirkung ?? []).map(w => `${k.nameOf?.(w.playerId)} ${w.was === 'heiltrank' ? `trinkt Heiltrank${w.betrag > 0 ? ` (+${w.betrag})` : ''}` : 'erwischt Gift'}`);
      k.hud?.log(`🍄 Morchella braut ${teile.length ? `: ${teile.join(', ')}` : ' und kichert'}`, 'neutral');
      k.sound?.verarbeite({ type: 'heilung' });
    } else if (n.art === 'schrotthaendler') {
      k.hud?.log(`🧰 Schrotti lässt ${n.kisten ?? 0} Kiste(n) zurück`, 'good');
      k.sound?.verarbeite({ type: 'kiste', x: n.x, y: n.y });
    } else if (n.art === 'flugzeugabsturz') {
      const t = (n.getroffen ?? []).length;
      k.hud?.log(`✈️ Flugzeugabsturz!${t ? ` ${t} Figur(en) getroffen,` : ''} ${n.kisten ?? 0} Kiste(n) aus dem Frachtraum`, 'bad');
    } else if (n.art === 'ufo') {
      k.hud?.log(n.ausgang === 'entfuehrung'
        ? `🛸 Ein UFO entführt ${k.nameOf?.(n.playerId)} und setzt die Figur woanders ab`
        : `🛸 UFO-Absturz!${(n.getroffen ?? []).length ? ` ${(n.getroffen ?? []).length} Figur(en) getroffen,` : ''} eine Kiste aus dem All (vielleicht mit Alien-Technik)`, n.ausgang === 'entfuehrung' ? 'neutral' : 'bad');
    } else if (n.art === 'uboot') {
      const t = (n.getroffen ?? []).length;
      k.hud?.log(n.ausgang === 'torpedo' ? `🚢 Ein U-Boot taucht auf und feuert einen Torpedo${t ? `: ${t} Figur(en) getroffen` : ''}`
        : `🚢 U-Boot-Unfall: es explodiert an der Oberfläche${t ? `, ${t} Figur(en) getroffen` : ''}`, 'bad');
      // Sichtbarer Torpedolauf (2.13j): Die Bahn läuft vom Boot zum Ziel, der
      // Einschlag folgt erst, wenn der Kopf angekommen ist — sonst explodiert
      // das Ziel, bevor der Torpedo überhaupt sichtbar geworden ist.
      if (n.ausgang === 'torpedo' && Number.isFinite(n.x) && Number.isFinite(n.ziel?.x)) {
        k.renderer?.addBeam(n.x, n.y, n.ziel.x, n.ziel.y, { art: 'torpedo', decay: 1 / 38 });
        globalThis.setTimeout?.(() => {
          k.renderer?.sheetEinschlag(n.ziel.x, n.ziel.y, 50, 'feuer');
          k.sound?.verarbeite({ type: 'explosion', x: n.ziel.x, y: n.ziel.y, radius: 50 });
        }, 640);
      }
    } else if (n.art === 'ratten') {
      const g = (n.gebissen ?? []).length;
      k.hud?.log(`🐀 Rattenplage! ${n.anzahl} Ratten rennen durch${g ? `, ${g} Figur(en) gebissen` : ''}${n.kiste ? ', eine Kiste aufgefressen' : ''}`, 'bad');
    } else if (n.art === 'vulkanausbruch') {
      const treffer = (n.bomben ?? []).reduce((s, b) => s + (b.getroffen?.length ?? 0), 0);
      k.hud?.log(`🌋 Vulkanausbruch! ${(n.bomben ?? []).length} Lavabomben${treffer ? `, ${treffer} Figur(en) getroffen` : ''}`, 'bad');
    } else if (n.art === 'blizzard') {
      const n2 = (n.getroffen ?? []).length;
      k.hud?.log(`❄️ Blizzard! Eisiger Sturm ${n.richtung < 0 ? 'nach links' : 'nach rechts'}${n2 ? `, ${n2} Figur(en) im Freien frieren` : ''}`, 'neutral');
    } else if (n.art === 'strickoma') {
      const teile = (n.wirkung ?? []).map(w => `${k.nameOf?.(w.playerId)} ${w.was === 'gummibaer' ? `kriegt ein Gummibärchen${w.betrag > 0 ? ` (+${w.betrag})` : ''}` : w.was === 'eingestrickt' ? 'wird eingestrickt (1 Zug)' : 'hustet vom Mief'}`);
      k.hud?.log(`🧶 Die Strickoma schlurft vorbei${teile.length ? `: ${teile.join(', ')}` : ' und murmelt vor sich hin'}`, 'neutral');
    } else if (n.art === 'regen') {
      k.hud?.log('🌧️ Starkregen! Alle Brände erlöschen, in den Mulden sammelt sich Wasser', 'neutral');
    } else if (n.art === 'heiler') {
      const summe = (n.geheilt ?? []).reduce((s, g) => s + g.betrag, 0);
      k.hud?.log(`🧙 Dr. Stilzchen-Rumpel kommt vorbei und heilt ${(n.geheilt ?? []).length} Figur(en)${summe ? ` (+${summe} Leben)` : ''}`, 'good');
    } else if (n.art === 'erdbeben') {
      k.hud?.log('🌋 Erdbeben! Alle am Boden nehmen Schaden', 'neutral');
    }
  }),

  guenther_poop: beide((k) => {
    k.hud?.log('Günther hat ein Häufchen gemacht', 'neutral');
  }),

  guenther_poop_hit: beide((k, n) => {
    k.hud?.log(`${k.nameOf?.(n.playerId)} ist in ein Häufchen getreten`, 'danger');
  }),

  /*
   * Günthers Aktionen (Fassung 2) und Cookie — in beiden Betriebsarten gleich:
   * Der Server schickt jedes Motorereignis, die Pose steht im Snapshot. Hier nur
   * Protokollzeile und Klang.
   */
  guenther_aktion: mitBuehne('guenther_aktion', (k, n) => {
    const text = {
      essen: 'Günther frisst eine Kiste', huepfen: 'Günther hüpft vor Freude', ziehen: 'Günther zieht am Seil',
      wuehlen: 'Günther wühlt im Boden', kuscheln: 'Günther will kuscheln', kraulen: 'Günther liegt auf dem Rücken — kraul ihn!',
      sitz: 'Günther macht Sitz', platz: 'Günther macht Platz', chaos: 'Günther dreht durch!',
    }[n.aktion];
    if (text) k.hud?.log(text, n.aktion === 'chaos' ? 'danger' : 'neutral');
    const klang = { essen: 'fressen', huepfen: 'bellen', ziehen: 'bellen', chaos: 'bellen', kuscheln: 'winseln', kraulen: 'winseln' }[n.aktion];
    if (klang) k.sound?.verarbeite({ type: klang, x: n.x, y: n.y });
  }),

  guenther_aktion_wirkung: mitBuehne('guenther_aktion_wirkung', (k, n) => {
    if (n.fund) {
      k.hud?.log('Günther hat etwas ausgegraben', 'good');
      k.sound?.verarbeite({ type: 'kiste', x: n.x, y: n.y });
    } else if (n.amount > 0 && n.playerId != null) {
      k.hud?.log(`${k.nameOf?.(n.playerId)} fühlt sich besser (+${n.amount})`, 'good');
      if (n.aktion === 'kuscheln' || n.aktion === 'kraulen') k.sound?.verarbeite({ type: 'schnurren', x: n.x, y: n.y, pegel: 0.6 });
    } else if (n.aktion === 'ziehen' && n.playerId != null) {
      k.hud?.log(`${k.nameOf?.(n.playerId)} wird am Seil gezogen`, 'neutral');
    }
    if (n.aktion === 'chaos') k.sound?.verarbeite({ type: 'bellen', x: n.x, y: n.y, pegel: 0.8 });
  }),

  /* Fassung 4: Cookies benannter Malus — Name und Erklärung, ohne Zahlen. */
  cookie_malus: mitBuehne('cookie_malus', (k, n) => {
    k.hud?.log(`Cookies Malus: ${n.name} — ${n.erklaerung}`, 'danger');
  }),

  cookie_miau: mitBuehne('cookie_miau', (k, n) => {
    // Die Lautstärke IST die Dringlichkeit: leise, laut, Hungerwut.
    k.sound?.verarbeite({ type: `miau_${n.stufe === 'wut' ? 'wut' : n.stufe}`, x: n.x, y: n.y, pegel: n.pegel });
    if (n.stufe === 'laut' || n.stufe === 'wut') k.hud?.log(`Cookie miaut ${n.stufe === 'wut' ? 'in Hungerwut' : 'laut'} (Hunger ${n.hunger})`, n.stufe === 'wut' ? 'danger' : 'neutral');
  }),

  cookie_gefuettert: mitBuehne('cookie_gefuettert', (k, n) => {
    k.hud?.log(n.playerId != null ? `${k.nameOf?.(n.playerId)} füttert Cookie` : 'Cookie frisst eine Kiste', 'good');
    k.sound?.verarbeite({ type: 'fressen', x: n.x, y: n.y });
  }),

  cookie_kuschelt: mitBuehne('cookie_kuschelt', (k, n) => {
    k.hud?.log(`${k.nameOf?.(n.playerId)} kuschelt mit Cookie (+${n.amount})`, 'good');
    k.sound?.verarbeite({ type: 'schnurren', x: n.x, y: n.y, pegel: 0.7 });
  }),

  cookie_tobt: mitBuehne('cookie_tobt', (k, n) => {
    meldeWichtig(k, 'Cookie tobt vor Hunger und zerstört alles!');
    k.sound?.verarbeite({ type: 'miau_wut', x: n.x, y: n.y, pegel: 1 });
  }),

  cookie_erschoepft: mitBuehne('cookie_erschoepft', (k) => {
    k.hud?.log('Cookie bricht erschöpft zusammen', 'neutral');
  }),

  cookie_zerstoert: mitBuehne('cookie_zerstoert', () => {
    // Der Krater kommt als `terrain_destroyed` an und hat seinen eigenen Klang.
  }),

  cookie_schlag: mitBuehne('cookie_schlag', (k, n) => {
    k.hud?.log(`Cookie erwischt ${k.nameOf?.(n.playerId)} (−${n.amount})`, 'danger');
  }),

  cookie_spielt: mitBuehne('cookie_spielt', (k) => {
    k.hud?.log('Cookie will spielen …', 'neutral');
  }),

  cookie_schockwelle: mitBuehne('cookie_schockwelle', (k, n) => {
    k.hud?.log('Kosmische Schockwelle! Cookie hat gespielt.', 'danger');
    k.sound?.verarbeite({ type: 'schockwelle', x: n.x, y: n.y });
  }),

  /*
   * Sprung — in BEIDEN Betriebsarten.
   *
   * Lokal entsteht das Ereignis im eigenen Motor, online kommt es vom Server
   * (`src/server/gameServer.js` schickt jedes Motorereignis als Steuernachricht).
   * Bis O8 gab es NUR den lokalen Zweig: online sprang niemand, also fiel nichts
   * auf — sobald der Server einen Sprung ausführt, wäre der Zweig aber der
   * einzige Ort, an dem der Spieler erfährt, dass seine Figur fliegt.
   *
   * GENAU EINE Meldung je Sprung: Der Client loggt im Online-Pfad NICHT selbst
   * (`Main#jump` sendet nur den Befehl) — sonst stünde dieselbe Handlung zweimal
   * im Live-Bereich. Der Text kommt aus `n.double`, wie lokal.
   *
   * Seit der Sprung keine Obergrenze mehr hat, ist `n.jumpsLeft` `null`
   * („unbegrenzt", siehe `SPRUENGE_UNBEGRENZT` in `src/engine/match.js`) und
   * wird hier NICHT gelesen: Die Unterscheidung „Sprung"/„Doppelsprung" steht in
   * `n.double` (vom Boden / in der Luft) und bleibt richtig, egal wie viele
   * Sprünge folgen. Wer hier später eine Zahl erwartet, liest `null` — das ist
   * die Aussage, keine Lücke.
   *
   * Online kommt dieses Ereignis erst seit 2026-09-27 ungedrosselt an: Vorher
   * stand `jumped` in `GEDROSSELTE_EREIGNISARTEN` (`src/shared/protocol.js`), und
   * der Doppelsprung (gemessen 5 Takte nach dem ersten) fiel in das
   * 30-Takte-Fenster — die Zeile kam online nie an.
   */
  jumped: beide((k, n) => {
    k.hud?.log(`${k.nameOf?.(n.playerId)} springt${n.double ? ' (Doppelsprung)' : ''}`, 'accent');
  }),

  /*
   * Landung nach Sprung oder Fall — in BEIDEN Betriebsarten.
   *
   * FUND (belegt, O2): Hier stand nur `lokal:`; online kam das Ereignis an
   * (`src/server/gameServer.js:246-248`) und fiel bei der Wirkung weg, weil
   * `verarbeiteOnline` nur `.online` liest (`:618`). Der Name kommt aus
   * `k.nameOf` — lokal aus `match.getState()`, online aus dem Snapshot; beide
   * führen ihn.
   */
  landed: beide((k, n) => {
    k.hud?.log(`${k.nameOf?.(n.playerId)} ist gelandet`);
    k.sound?.verarbeite({ type: 'landed', ...ortVon(k, n.playerId) });
  }),

  crate_landed: {
    lokal: (k) => {
      k.hud?.log('Abgeworfene Waffe gelandet', 'neutral');
    },
  },

  /*
   * Abgeworfene Waffe — ONLINE.
   *
   * Lokal meldet `Main#dropWeapon` das Ergebnis direkt im Log (Name, Munition,
   * Listenaktualisierung), deshalb gibt es hier KEINEN lokalen Zweig: eine
   * zweite Zeile wäre eine Dopplung.
   *
   * Online gilt diese Begründung NICHT: Dort gibt es keinen lokalen
   * `dropWeapon`-Erfolgspfad — der Server führt den Abwurf aus. Ohne diesen
   * Zweig fiele `weapon_dropped` STUMM weg, und der Spieler sähe nur eine neue
   * Kiste ohne genannten Grund.
   */
  weapon_dropped: {
    online: (k, n) => {
      const name = waffenName(k, n.weaponId);
      const vorrat = n.ammo < 0 ? '∞' : n.ammo;
      k.hud?.log(`${k.nameOf?.(n.playerId)} wirft ${name} ab (${vorrat} Munition)`, 'accent');
    },
  },

  /*
   * Voller Vorrat: Die Kiste bleibt liegen — die AUFFORDERUNG gilt jetzt in
   * beiden Betriebsarten.
   *
   * Vor O8 war sie NUR lokal richtig: `Main#dropWeapon` stieg online stumm aus
   * (`mode !== 'local'`), deshalb nannte nur der lokale Zweig die Taste (Q), und
   * der Online-Text benannte bloß den Zustand. Seit O8 gibt es einen
   * Abwerf-Weg online (`CONTROL.DROP_WEAPON`) — die Taste wirkt dort genauso wie
   * lokal, also darf und muss die Aufforderung in beiden Zweigen stehen. Ein
   * Online-Text ohne Handlung ließe den Spieler mit vollem Vorrat ohne Ausweg
   * zurück.
   */
  crate_pickup_blocked: beide((k, n) => {
    // Der Vorrat ist voll: das ist der Moment, in dem Abwerfen nötig wird.
    meldeWichtig(k, 'Vorrat voll — erst eine Waffe abwerfen (Q)');
    k.sound?.verarbeite({ type: 'kiste_voll', ...ortVon(k, n.playerId) });
  }),

  /*
   * Kiste aufgenommen — in BEIDEN Betriebsarten, NUR der Name kommt anders.
   *
   * FUND (belegt, O2): Hier stand nur `lokal:`; online fiel das Ereignis bei
   * der Wirkung weg. Der lokale Zweig liest den Namen aus der Spielerliste
   * (`k.match.players`) — online ist `k.match` null (`src/client/ereignisse.js:1380`,
   * `match: this.match` im Kontext), deshalb benutzt der Online-Zweig den
   * gemeinsamen `k.nameOf`, der dort aus dem Snapshot liest.
   */
  crate_pickup: {
    lokal: (k, n) => {
      const who = k.match?.players?.find(player => player.entityId === n.playerId);
      const reward = n.reward;
      const text = reward?.kind === 'weapon'
        ? `${who?.label ?? 'Spieler'} findet ${getWaffe(reward.weaponId, k.match?.waffen ?? WAFFEN_STANDARD)?.displayName ?? 'eine Waffe'}`
        : reward?.kind === 'ammo' ? `${who?.label ?? 'Spieler'} füllt ${getWaffe(reward.weaponId, k.match?.waffen ?? WAFFEN_STANDARD)?.displayName ?? 'eine Waffe'} um ${reward.amount} Munition`
        : reward?.kind === 'heal' ? `${who?.label ?? 'Spieler'} heilt ${reward.amount} HP`
        : reward?.kind === 'trap' ? `${who?.label ?? 'Spieler'} löst eine Sprengfalle aus`
        : `${who?.label ?? 'Spieler'} öffnet eine leere Kiste`;
      k.hud?.log(text, reward?.kind === 'trap' ? 'danger' : 'good');
      k.sound?.verarbeite({ type: 'kiste', ...ortVon(k, n.playerId) });
      if (reward?.kind === 'weapon') {
        const ort = ortVon(k, n.playerId);
        if (ort.x !== undefined) k.renderer?.addFlash(ort.x, ort.y, 16, { color: '#fbbf24' });
      }
    },
    online: (k, n) => {
      const who = k.nameOf?.(n.playerId);
      const reward = n.reward;
      const text = reward?.kind === 'weapon'
        ? `${who} findet ${getWaffe(reward.weaponId, k.match?.waffen ?? WAFFEN_STANDARD)?.displayName ?? 'eine Waffe'}`
        : reward?.kind === 'ammo' ? `${who} füllt ${getWaffe(reward.weaponId, k.match?.waffen ?? WAFFEN_STANDARD)?.displayName ?? 'eine Waffe'} um ${reward.amount} Munition`
        : reward?.kind === 'heal' ? `${who} heilt ${reward.amount} HP`
        : reward?.kind === 'trap' ? `${who} löst eine Sprengfalle aus`
        : `${who} öffnet eine leere Kiste`;
      k.hud?.log(text, reward?.kind === 'trap' ? 'danger' : 'good');
      k.sound?.verarbeite({ type: 'kiste', ...ortVon(k, n.playerId) });
      if (reward?.kind === 'weapon') {
        const ort = ortVon(k, n.playerId);
        if (ort.x !== undefined) k.renderer?.addFlash(ort.x, ort.y, 16, { color: '#fbbf24' });
      }
    },
  },

  /*
   * Heilung — der Text unterscheidet sich: lokal mit Namen der Figur, online
   * (dort kommt die Heilung aus einer Servermeldung) ohne. Zwei benannte
   * Einträge statt einer Angleichung, die den lokalen Text verkürzen würde.
   */
  heal: {
    lokal: (k, n) => {
      k.hud?.log(`+${Math.round(n.amount)} Heilung für ${k.nameOf?.(n.entityId)}`, 'good');
      k.sound?.verarbeite({ type: 'heilung', ...ortVon(k, n.entityId) });
    },
    online: (k, n) => {
      k.hud?.log(`+${Math.round(n.amount)} Heilung`, 'good');
      k.sound?.verarbeite({ type: 'heilung', ...ortVon(k, n.entityId) });
    },
  },

  /*
   * Wasser-Sturz-Kamera (KAMERA C4).
   *
   * Der Zweig steht HIER und nicht in `main.js#trackWater`: Das Ereignis kommt
   * lokal und online gleich an (online gedrosselt, aber mit demselben Feld
   * `level`), und `trackWater` liegt in einer gemeinsamen Datei, die dieser
   * Auftrag nur liest. Der Wächter in `kameraEffekte.js` filtert die
   * Dauermeldungen: Er gibt nur den ÜBERGANG ins Untergetaucht-Sein weiter,
   * nicht die bis zu 60 Meldungen je Sekunde einer schwimmenden Figur.
   *
   * Die Position kommt aus dem Zustand (`findEntity`), weil `entity_in_water`
   * nur `entityId` und `level` trägt. Fehlt die Figur (gerade entfernt), bleibt
   * der Auftrag aus — geraten wird nicht.
   */
  entity_in_water: beide((k, n) => {
    const figur = k.findEntity?.(n.entityId);
    if (!figur) return;
    kameraEffekte.wasserGemeldet({ entityId: n.entityId, x: figur.x, y: figur.y, level: n.level });
  }),

  /*
   * 'drowning' hat bewusst KEINE Wirkung: Das CharacterSystem meldet es bei
   * JEDEM Simulationsschritt, solange die Figur unter Wasser ist — das sind
   * bis zu 60 Meldungen je Sekunde, die das Protokoll überschwemmen. Die
   * Meldung entsteht stattdessen beim ÜBERGANG in `Main#trackWater` und nennt
   * die Figur beim Namen.
   *
   * Der Eintrag steht trotzdem hier: So ist sichtbar, dass die Art BEWUSST
   * ohne Wirkung bleibt und nicht vergessen wurde.
   */
  drowning: {},

  valhalla_omen: {
    lokal: valhallaVorzeichen,
    online: valhallaVorzeichen,
  },

  maelstrom_contract: {
    lokal: mahlstromZiehtSich,
    // Online kennt zusätzlich den Einschnitt als Clientzustand: der Snapshot
    // trägt ihn weiter (`remoteInset`).
    online: (k, n) => {
      k.fernzustand?.setzeEinschnitt(n.inset);
      // Auch die Karte, gegen die die Zielvorschau rechnet — nicht nur das Bild.
      k.karte?.einschnitt(n.inset);
      mahlstromZiehtSich(k, n);
    },
  },

  /*
   * Ausschalten — der Name kommt lokal aus der Spielerliste des Matches,
   * online aus dem letzten Snapshot (`nameOf`).
   * 
   * Zeitlupe (C3): Jede Figur, die ausgeschaltet wird, zählt als „tot".
   */
  death: {
    lokal: (k, n) => {
      kameraEffekte.ketteGlied('Figur');
      // Zeitlupe Zähler: Tote dieses Schusses zählen
      kameraEffekte.zeitlupeTot(1);
      const victim = k.match?.players?.find(player => player.entityId === n.entityId);
      meldeWichtig(k, `${victim?.label ?? `Entity ${n.entityId}`} ausgeschaltet`);
      k.sound?.verarbeite({ type: 'tod', ...ortVon(k, n.entityId) });
      kameraEffekte.todGemeldet({ entityId: n.entityId, ...ortVon(k, n.entityId) }); // TODO 2.9: Kill-Kamera
      { const o = ortVon(k, n.entityId); k.renderer?.merkeGrab?.(n.entityId, o.x, o.y); } // TODO 2.14: dauerhafter Grabstein
      todEpilog(k, n.entityId);
    },
    online: (k, n) => {
      kameraEffekte.ketteGlied('Figur');
      // Zeitlupe Zähler: Tote dieses Schusses zählen
      kameraEffekte.zeitlupeTot(1);
      meldeWichtig(k, `${k.nameOf?.(n?.entityId) ?? 'Eine Einheit'} ausgeschaltet`);
      k.sound?.verarbeite({ type: 'tod', ...ortVon(k, n?.entityId) });
      kameraEffekte.todGemeldet({ entityId: n?.entityId, ...ortVon(k, n?.entityId) }); // TODO 2.9: Kill-Kamera
      { const o = ortVon(k, n?.entityId); k.renderer?.merkeGrab?.(n?.entityId, o.x, o.y); } // TODO 2.14: dauerhafter Grabstein
      todEpilog(k, n?.entityId);
    },
  },

  /*
   * Sturzschaden — in BEIDEN Betriebsarten.
   *
   * FUND (belegt, O2): Hier stand nur `lokal:`; online war der Lebensverlust
   * damit UNERKLÄRT — der Balken sank, aber niemand nannte den Grund. Der Text
   * nennt keinen Namen, deshalb `beide(fn)`.
   */
  fall_damage: beide((k, n) => {
    k.hud?.log(`Sturzschaden: ${Math.round(n.damage)}`, 'danger');
    k.sound?.verarbeite({ type: 'aufprall', staerke: Math.min(1, n.damage / 40), ...ortVon(k, n.entityId) });
  }),

  round_start: beide((k, n) => {
    k.hud?.log(`Runde ${n.round} — Wind ${Number(n.wind ?? 0).toFixed(3)}`, 'neutral');
  }),

  /*
   * Toxischer Regen — in BEIDEN Betriebsarten.
   *
   * FUND (belegt, O2): Hier stand nur `lokal:`; online war der Lebensverlust
   * der Betroffenen ebenfalls unerklärt. Die Zone ist in beiden Betriebsarten
   * dieselbe, deshalb `beide(fn)` und derselbe Text.
   */
  toxic_rain: beide((k, n) => {
    if (n.affected?.length) k.hud?.log('Toxischer Regen trifft die Zone', 'danger');
  }),

  match_over: {
    /*
     * Nur beim ERSTEN Mal protokollieren. Der Server wiederholt die
     * Nachricht auf jede PING-Anfrage, solange das Match entschieden ist
     * (siehe PING-Zweig im Server) — sonst stünde alle zwei Sekunden
     * dieselbe Zeile im Protokoll und verdrängte alles andere.
     */
    lokal: (k) => {
      if (k.fernzustand?.status() !== 'gameover') k.hud?.log('Match beendet', 'accent');
    },
    // Online endet die Partie: Status, Sieger und Endbildschirm.
    online: (k, n) => {
      k.fernzustand?.setzeStatus('gameover');
      k.fernzustand?.setzeSieger(n.winnerTeamId ?? null);
      k.showEndScreen?.(n.winnerTeamId ?? null);
    },
  },

  turn_start: {
    lokal: (k, n) => { k.starteZugpause?.(n); },
    online: (k, n) => {
      k.fernzustand?.setzeStatus('playing');
      k.starteZugpause?.(n);
    },
  },

  /*
     * Die Karte hat eine Figur auf einer unerreichbaren Fläche.
     *
     * Das ist kein Fehler im Ablauf — die Partie läuft weiter —, aber der
     * betroffene Spieler soll es WISSEN. Ohne diesen Eintrag säse er auf
     * einer Insel und wartete darauf, dass etwas passiert, ohne zu ahnen,
     * dass niemand ihn erreichen kann.
     *
     * Die Meldung ist bewusst nüchtern: Sie nennt den Zustand, nicht eine
     * Schuldzuweisung. Es ist eine Eigenschaft der gezogenen Karte.
     *
     * FUND (belegt): Der lokale Zweig fehlte. Die Engine prüft lokal und
     * sendet `karte_unerreichbar` (match.js:755), aber der Client hatte
     * nur `online:`. Lokaler Spieler erfuhr es nicht.
     *
     * BEICHS: dieselbe Meldung in beiden Modi.
     */
    karte_unerreichbar: beide((k, n) => {
      k.hud?.log(
        `Die Karte hat eine abgeschnittene Fläche (${n.grund}) — `
        + 'eine Einheit ist von dort aus nicht erreichbar',
        'warn',
      );
    }),

    /*
     * Auftragswarteschlange 2.4: Der Kartenrand-Abbruch war die einzige stille
     * Stelle — der Zeitablauf detoniert sichtbar, der Rand nicht. Gemeldet wird
     * nur der Rand-Fall; ein Zeitablauf ohne Grund bleibt still, weil seine
     * Explosion bereits die Rückmeldung ist.
     */
    projectile_expired: beide((k, n) => {
      if (n.grund === 'kartenrand') {
        k.hud?.log('Geschoss hat die Karte verlassen — keine Wirkung', 'warn');
      }
    }),
};

/**
 * Verarbeitet EIN Ereignis des lokalen Matches.
 *
 * Der Kontext wird geprüft, BEVOR nachgeschlagen wird: Ein unvollständiger
 * Kontext soll seine eigene Wirkung verlieren — nicht die ganze Ereignisfolge
 * (siehe „Der Kontext" oben).
 *
 * @param {object} kontext Zugänge aus `Main#ereignisKontext()`
 * @param {{type: string, payload: object}} ereignis Eintrag aus `match.consumeEvents()`
 * @returns {void}
 */
export function verarbeiteLokal(kontext, ereignis) {
  if (!kontextBrauchbar('lokal', kontext)) return;
  EREIGNIS_WIRKUNGEN[ereignis?.type]?.lokal?.(kontext, ereignis?.payload);
}

/**
 * Verarbeitet EINE Meldung des Servers.
 *
 * Lokal wie online dieselbe Prüfung: Die Pflichtfelder unterscheiden sich
 * (`match` fehlt online planmäßig), der Umgang mit einem Mangel nicht.
 *
 * @param {object} kontext Zugänge aus `Main#ereignisKontext()`
 * @param {{t: string}} nachricht Servermeldung (`game_event`)
 * @returns {void}
 */
export function verarbeiteOnline(kontext, nachricht) {
  if (!kontextBrauchbar('online', kontext)) return;
  // Dasselbe Ereignis zweimal zugestellt (Wiederholung, Wiederverbindung): genau einmal wirken.
  if (kontext.dedup && !kontext.dedup.neu(nachricht?.t, nachricht)) return;
  EREIGNIS_WIRKUNGEN[nachricht?.t]?.online?.(kontext, nachricht);
}
