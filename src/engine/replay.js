/**
 * Replay: Aufzeichnung und exakte Wiedergabe eines Matches.
 *
 * Statt den kompletten ECS-Zustand zu serialisieren, wird nur der Match-Seed,
 * die Konfiguration und die geordnete Eingabeliste gespeichert. Da die
 * Simulation deterministisch ist, ergibt das Replay aus (Seed + Eingaben) exakt
 * denselben Matchverlauf — bei einem Bruchteil der Datenmenge.
 *
 * Das dient zwei Zwecken:
 *  1. Session-Persistenz: nach einem Serverneustart kann ein Match wiederhergestellt
 *     werden, indem die Eingaben bis zum aktuellen Tick erneut abgespielt werden.
 *  2. Debug/Replay-Tool: ein aufgezeichnetes Match lässt sich tickweise nachfahren.
 *
 * Wichtig: Eingaben werden mit dem Tick gespeichert, an dem sie ANGEWENDET
 * wurden. Das Replay spielt sie am selben Tick wieder ein, sonst verschiebt sich
 * der Zustand und der Vergleichshash weicht ab.
 *
 * @module replay
 */
import { MatchController } from './match.js';
import { MATCH_RULES, ZUGZEIT_FASSUNG } from '../shared/config/match.js';
import { getTurnDurationForPlayerCount } from './systems/turnSystem.js';
import { KIT_STANDARD, KIT_KLASSE, KIT_AUSRUESTUNG, normalisiereKit } from '../shared/config/loadouts.js';
import { ZERSTOERUNG_STANDARD, ZERSTOERUNG_ALT, normalisiereZerstoerung } from '../shared/config/zerstoerung.js';
import { WAFFEN_STANDARD, WAFFEN_ALT, normalisiereWaffen } from '../shared/config/waffen-fassung.js';
import { KISTEN_STANDARD, KISTEN_ALT, normalisiereKisten } from '../shared/config/kisten.js';
import { GUENTHER_ALT, normalisiereGuenther } from '../shared/config/guenther.js';
import { COOKIE_ALT, normalisiereCookie } from '../shared/config/cookie.js';
import { FEUER_ALT, normalisiereFeuer } from '../shared/config/feuer.js';
import { BEWEGUNG_ALT, normalisiereBewegung } from '../shared/config/bewegung.js';
import { KLASSEN_ALT, normalisiereKlassen } from '../shared/config/klassen-fassung.js';
import { BODENOBJEKTE_ALT, normalisiereBodenobjekte } from '../shared/config/bodenobjekte.js';
import { SEIL_ALT, normalisiereSeil } from '../shared/config/seil.js';
import { WIND_ALT, normalisiereWind } from '../shared/config/wind.js';
import { HAGEL_ALT, normalisiereHagel } from '../shared/config/hagel.js';
import { EREIGNISSE_ALT, normalisiereEreignisse } from '../shared/config/ereignisse.js';
import { BIOMREGELN_ALT, normalisiereBiomregeln } from '../shared/config/biomregeln.js';
import { ZUGREGELN_ALT, normalisiereZugregeln } from '../shared/config/zugregeln.js';
import { GELAENDE_STANDARD, GELAENDE_ALT, normalisiereGelaende, normalisiereBiomWahl, normalisiereKartenart } from '../shared/config/gelaende.js';
import { SCHADEN_STANDARD, SCHADEN_ALT, normalisiereSchaden } from '../shared/config/schaden.js';

/*
 * Format 1 bleibt: Die Aufzeichnung ist ein BEHÄLTER, und die Fassungsmarken
 * im Kopf (guenther, cookie, kit, waffen …) tragen die Verhaltensunterschiede.
 *
 * BEWUSSTE GRENZE (2026-10-25): Mit der Rückkehr auf rundenbasiertes Valhalla
 * (Runde 8–14 statt 6–12 min Spielzeit) simuliert eine Aufzeichnung von VOR
 * diesem Datum einen anderen Sturmbeginn. Sie wird NICHT abgewiesen — die
 * Kompatibilitätssuite dieses Hauses prüft bewusst alte Köpfe unter Format 1.
 * Wer eine alte Aufzeichnung abspielt, sieht also möglicherweise einen anderen
 * Sturm als damals aufgezeichnet.
 */
export const REPLAY_FORMAT_VERSION = 1;

export class ReplayRecorder {
  #config;
  #entries = [];
  #rounds = [];
  #startedAt;
  #seed;
  #totalTicks = 0;

  /**
   * @param {object} options
   * @param {number} options.seed
   * @param {number} [options.teams]
   * @param {number} [options.playersPerTeam]
   * @param {string} [options.preset]
   * @param {number} [options.maxRounds]
   * @param {number} [options.turnDurationMs]
   * @param {number|null} [options.erstelltAm] - Aufnahmezeitpunkt in ms (Metadatum `createdAt`).
   *   Kommt von AUSSEN (der Server übergibt seine Uhr): `src/engine` greift nicht selbst auf die
   *   Wanduhr zu (AGENTS.md §2). Fehlt er, steht `createdAt: null` im Kopf.
   * @param {string[]} [options.sidegrades] - Sidegrade je Spielerplatz. Gehört in
   *   den Kopf, weil er den Verlauf beeinflusst: Ohne ihn spielte die Wiedergabe
   *   ein anderes Match als die Aufzeichnung.
   */
  constructor({
    seed, teams = 2, playersPerTeam = 2, preset = 'hills',
    maxRounds = MATCH_RULES.roundLimitBackstop, turnDurationMs = null, sidegrades = null, loadouts = null, turnPauseTicks = 0, turnReplayTicks = 0,
    kartentyp = null, orientation = 'landscape', format = null, groesse = 'mittel', kit = KIT_STANDARD, fraktionen = null, zerstoerung = ZERSTOERUNG_STANDARD,
    /** Zugzeitfassung im Kopf: fehlt sie in einer Datei, ist sie 1 (Spielerzahl-Regel, `fromJSON`). */
    zugzeitFassung = ZUGZEIT_FASSUNG,
    waffen = WAFFEN_STANDARD, kisten = KISTEN_STANDARD, schaden = SCHADEN_STANDARD, gelaende = GELAENDE_STANDARD, biom = null, kartenart = null,
    guenther = GUENTHER_ALT, cookie = COOKIE_ALT, feuer = FEUER_ALT, bewegung = BEWEGUNG_ALT, zugregeln = ZUGREGELN_ALT, klassen = KLASSEN_ALT, bodenobjekte = BODENOBJEKTE_ALT, seil = SEIL_ALT,
    wind = WIND_ALT,
    hagel = HAGEL_ALT,
    biomregeln = BIOMREGELN_ALT,
    ereignisse = EREIGNISSE_ALT,
    erstelltAm = null,
  } = {}) {
    if (!Number.isInteger(seed)) {
      throw new TypeError('ReplayRecorder benötigt einen ganzzahligen Seed');
    }
    this.#seed = seed;
    // `sidegrades` nur aufnehmen, wenn wirklich welche gesetzt sind. Ein leeres
    // Feld in jedem Kopf wäre Rauschen und machte alte und neue Aufzeichnungen
    // unnötig verschieden.
    const hatSidegrades = Array.isArray(sidegrades) && sidegrades.some(s => s !== null && s !== undefined);
    const hatLoadouts = Array.isArray(loadouts) && loadouts.some(l => l !== null && l !== undefined);
    this.#config = {
      teams, playersPerTeam, preset, maxRounds, turnDurationMs,
      /*
       * Ausrüstungsfassung (Start-Kit-Umbau 2026-10-14). Neue Aufzeichnungen tragen
       * IMMER `kit`; eine Datei OHNE das Feld stammt aus der Zeit davor und ist
       * `KIT_KLASSE` (siehe `fromJSON`) — sonst spielte sie mit dem Start-Kit ein
       * anderes Match. Das Feld fehlt also nur in Altdateien, nie in neuen.
       */
      kit: normalisiereKit(kit),
      // Kit-Fassung 5: die Fraktionswahl je Team bestimmt die Figuren und damit die Spezialwaffen.
      ...(normalisiereKit(kit) >= KIT_AUSRUESTUNG && Array.isArray(fraktionen) ? { fraktionen: fraktionen.slice(0, teams) } : {}),
      /*
       * Zerstörungsfassung (raue Krater, Nachrutschen; Umbau 2026-10-14). Wie `kit`:
       * Neue Aufzeichnungen tragen IMMER `zerstoerung`, eine Datei OHNE das Feld ist
       * `ZERSTOERUNG_ALT` (siehe `fromJSON`) und spielt mit runden Kratern ohne Nachrutschen.
       */
      zerstoerung: normalisiereZerstoerung(zerstoerung),
      /*
       * Katalogfassung der Waffenwerte (Balance-Korrektur 2026-10-14). Wie `kit`: Neue
       * Aufzeichnungen tragen IMMER `waffen`, eine Datei OHNE das Feld ist `WAFFEN_ALT`
       * (siehe `fromJSON`) und spielt mit den Schadenswerten von vorher.
       */
      waffen: normalisiereWaffen(waffen),
      /* Kistenfassung (`config/kisten.js`). Wie `waffen`: eine Datei OHNE das Feld ist `KISTEN_ALT` (Altrate, keine Obergrenze). */
      kisten: normalisiereKisten(kisten),
      /* Geländefassung (`config/gelaende.js`). Wie `kisten`: eine Datei OHNE das Feld ist `GELAENDE_ALT` (Biom folgt der Karte, keine Stoffkarte). */
      gelaende: normalisiereGelaende(gelaende),
      // Die Biomwahl nur, wenn sie gesetzt ist (Sonderbiom oder `klassisch`); sonst entscheidet der Seed.
      ...(normalisiereBiomWahl(biom) ? { biom: normalisiereBiomWahl(biom) } : {}),
      // Die Kartenvorlage nur, wenn gewählt (ab Geländefassung 6); sonst zieht der Seed die Art.
      ...(normalisiereKartenart(kartenart, normalisiereGelaende(gelaende)) ? { kartenart } : {}),
      /* Schadensfassung (`config/schaden.js`). Wie `kisten`: eine Datei OHNE das Feld ist `SCHADEN_ALT` (keine Mali je Schadensart). */
      schaden: normalisiereSchaden(schaden),
      /* Tier-NPCs (`config/guenther.js`, `config/cookie.js`). Wie `kisten`: eine Datei OHNE die Felder ist `GUENTHER_ALT` (nur Laufen, Pinkeln, Kacken, Rad) und `COOKIE_ALT` (kein Cookie). */
      guenther: normalisiereGuenther(guenther),
      cookie: normalisiereCookie(cookie),
      /* Feuerfassung (`config/feuer.js`). Wie `kisten`: eine Datei OHNE das Feld ist `FEUER_ALT` (kein Brand, keine Lava). */
      feuer: normalisiereFeuer(feuer),
      /* Bewegungsfassung (`config/bewegung.js`). Wie `feuer`: eine Datei OHNE das Feld ist `BEWEGUNG_ALT` (kein Gehen). */
      bewegung: normalisiereBewegung(bewegung),
      /* Zugregelfassung (`config/zugregeln.js`): Rückzug, Überspringen, Aufgeben. Eine Datei OHNE das Feld ist `ZUGREGELN_ALT`. */
      zugregeln: normalisiereZugregeln(zugregeln),
      /* Klassenfassung (`config/klassen-fassung.js`): Scout angehoben. Eine Datei OHNE das Feld ist `KLASSEN_ALT`. */
      klassen: normalisiereKlassen(klassen),
      /* Bodenobjektfassung (`config/bodenobjekte.js`): Minen. Eine Datei OHNE das Feld ist `BODENOBJEKTE_ALT` (keine Minen). */
      bodenobjekte: normalisiereBodenobjekte(bodenobjekte),
      /* Seilfassung (`config/seil.js`): Ninja Rope. Eine Datei OHNE das Feld ist `SEIL_ALT` (kein Seil). */
      seil: normalisiereSeil(seil),
      /* Windfassung (`config/wind.js`, AERO/ENG-1): Wind je Zug, Waffenfaktor, Wasser still.
       * Eine Datei OHNE das Feld ist `WIND_ALT` (Wind je Runde, Faktor 1, geteilter Strom).
       * Vorgabe hier ist wie im Motor `WIND_ALT`: Wer Recorder und Match ohne Angabe baut,
       * bekommt zweimal denselben Altstand. Neue Partien (Server, Client) übergeben ihre
       * Fassung ausdrücklich — der Server schreibt `this.match.windFassung` in den Kopf. */
      wind: normalisiereWind(wind),
      /* Hagelfassung (`config/hagel.js`, HAGEL-1): Hagellagen und Körner. Eine Datei OHNE das Feld ist `HAGEL_ALT` (kein Hagel). */
      hagel: normalisiereHagel(hagel),
      /* Biomregelfassung (`config/biomregeln.js`, QV-6): Strömung in Düne, Riff und Tiefsee. Eine Datei OHNE das Feld ist `BIOMREGELN_ALT` (keine Regel). */
      biomregeln: normalisiereBiomregeln(biomregeln),
      /* Ereignisfassung (`config/ereignisse.js`, TODO 2.13). Eine Datei OHNE das Feld ist `EREIGNISSE_ALT` (keine Ereignisse). */
      ereignisse: normalisiereEreignisse(ereignisse),
      // Nur wenn es eine Zugpause gab (sonst bleiben alte und neue Köpfe gleich).
      ...(turnPauseTicks > 0 ? { turnPauseTicks, turnReplayTicks } : {}),
      // Karte: ohne Kartentyp und Ausrichtung spielte die Wiedergabe eine ANDERE Karte (Audit 2026-10-13).
      ...(kartentyp ? { kartentyp } : {}),
      ...(orientation && orientation !== 'landscape' ? { orientation } : {}),
      /*
       * Kartenform und -stufe (Entscheidung 2026-11-05). Nur aufnehmen, wenn sie
       * von der Vorgabe abweichen — 16:9/mittel ist der Altstand und braucht
       * kein Feld. Beide zusammen mit `zugzeitFassung` sind nötig, weil die
       * Stufe seit Fassung 2 die ZUGZEIT bestimmt: Ohne sie spielte eine
       * Wiedergabe mit 40 s statt 30 s und liefe auseinander.
       */
      ...(format && format !== '16:9' ? { mapFormat: format } : {}),
      ...(groesse && groesse !== 'mittel' ? { mapSize: groesse } : {}),
      zugzeitFassung: Number(zugzeitFassung) || 1,
      ...(hatSidegrades ? { sidegrades: [...sidegrades] } : {}),
      // Nur aufnehmen, wenn wirklich etwas gewählt wurde — sonst wären alte und
      // neue Aufzeichnungen ohne Grund verschieden.
      ...(hatLoadouts ? { loadouts: loadouts.map(l => (l ? { ...l } : null)) } : {}),
    };
    /*
     * METADATEN — ein Zeitstempel von AUSSEN, kein Wanduhr-Zugriff dieser Datei.
     *
     * Bis 2026-10-29 las diese Stelle selbst `Date.now()`; das verletzte die Regel „keine
     * `Date.now` in `src/engine`" (AGENTS.md §2) dem Buchstaben nach, auch wenn der Wert nie in die
     * Simulation floss. Jetzt übergibt der Aufrufer ihn als `erstelltAm`.
     *
     * `#startedAt` ist ein PRODUKTIONSZEITSTEMPEL und landet ausschließlich über
     * `toJSON()` als `createdAt` in der Aufzeichnung („wann wurde das
     * aufgenommen"). KEIN Leser führt in die Simulation: `fromJSON` — der Weg,
     * den jede Wiedergabe geht — liest nur `format`, `seed`, `config`,
     * `totalTicks`, `entries` und `rounds`; `createdAt` wird nicht einmal
     * übernommen. `MatchController#zustandsQuelle()` (die Eingabe des
     * Zustandshashs) kennt keinen Zeitstempel.
     *
     * FALLE: Der Zustandshash belegt die Reproduzierbarkeit des ZUSTANDS, nicht
     * die der Datei. Zwei Aufzeichnungen desselben Matches sind hash-gleich,
     * ihre JSON-Bytes unterscheiden sich aber in genau diesem Feld. Wer je
     * Datei-Gleichheit prüfen will, muss `createdAt` vorher entfernen.
     *
     * Wer dieses Feld in den Simulationspfad zieht — als Seed, Timer oder
     * Zustandsfeld —, bricht den Replay-Vertrag. Gemessen und festgehalten ist
     * die Wirkungslosigkeit in `tests/replay-uhr.test.js`; dort schlägt auch der
     * Wächter an, sobald ein zweiter Leser dazukommt.
     */
    this.#startedAt = Number.isFinite(erstelltAm) ? erstelltAm : null;
  }

  get seed() { return this.#seed; }
  get entries() { return [...this.#entries]; }
  get rounds() { return [...this.#rounds]; }
  get entryCount() { return this.#entries.length; }
  get config() { return { ...this.#config }; }
  /** Tickzahl, bis zu der das Match aufgezeichnet wurde. */
  get totalTicks() { return this.#totalTicks; }

  /**
   * Markiert das Ende der Aufzeichnung. Erst damit weiß ein Replay, wie weit es
   * abspielen muss — ohne diese Grenze würde es bis zum (möglicherweise nie
   * erreichten) Spielende laufen.
   */
  finalize(totalTicks) {
    if (!Number.isInteger(totalTicks) || totalTicks < 0) {
      throw new TypeError('totalTicks muss eine nichtnegative Ganzzahl sein');
    }
    this.#totalTicks = Math.max(this.#totalTicks, totalTicks);
    return this;
  }

  /**
   * Zeichnet eine angewendete Eingabe auf.
   *
   * Das Format kennt MEHRERE Eingabearten. Der Schuss ist die älteste; er trägt
   * `angle`/`power`. Der Sprung trägt `seitlich`, der Abwurf `weaponId`. Das
   * `kind` steht IM EINTRAG (nicht im Kopf): Die Art ist je Eingabe verschieden,
   * und ein Kopf-Feld „alle Eingaben sind Schüsse" wäre Rauschen (siehe die
   * Regel bei den Kopf-Feldern oben).
   *
   * RÜCKWÄRTSKOMPATIBILITÄT: Ein Eintrag OHNE `kind` wird als SCHUSS gelesen
   * (Standardwert `'shot'`). Das ist keine Bequemlichkeit, sondern die
   * Voraussetzung dafür, dass bereits gespeicherte Aufzeichnungen — und damit die
   * Sitzungswiederherstellung nach einem Serverneustart — weiter lesbar sind.
   * Ein strenger Leser machte ALLE alten Aufzeichnungen unbrauchbar.
   *
   * @param {object} entry
   * @param {number} entry.tick - Tick, bei dem die Eingabe wirkte
   * @param {number} entry.playerId
   * @param {number} [entry.angle] - Winkel (bei Schüssen)
   * @param {number} [entry.power] - Kraft (bei Schüssen)
   * @param {string|null} [entry.weaponId] - Waffentyp (bei Schüssen UND beim Abwurf)
   * @param {number} [entry.seitlich] - Richtung des Sprungs (−1, 0, 1)
   * @param {'shot'|'jump'|'move'|'seil'|'drop'|'select'|'skip_pause'|'skip_turn'|'surrender'|'dealer'} [entry.kind='shot'] - Art der Eingabe
   *   (`seil` = Seilaktion der Seilfassung 2: `aktion` schuss|loesen|steuer mit `winkel` bzw. `sx`/`sy`)
   *   (`select` = Waffenwahl; sie ist Zustand und entscheidet über spätere Schüsse)
   */
  recordInput({ tick, playerId, angle, power, weaponId = null, seitlich = 0, richtung = 0, salto = false, aktion = null, winkel = null, sx = 0, sy = 0, kind = 'shot', zuendzeit = null }) {
    if (!Number.isInteger(tick) || tick < 0) {
      throw new TypeError('tick muss eine nichtnegative Ganzzahl sein');
    }
    /*
     * Winkel und Kraft werden UNVERÄNDERT aufgezeichnet — nicht gerundet.
     *
     * Fund (belegt): Hier stand `Math.round(angle * 1e6) / 1e6`. Das spart ein
     * paar Zeichen in der Datei, kostet aber die Genauigkeit: Die Wiedergabe
     * schoss mit 1.145398 statt 1.1453981633974482 — ein Unterschied von
     * 1,6 × 10⁻⁷ rad.
     *
     * Bei einer Wurfparabel wächst ein solcher Unterschied an: Gemessen wich die
     * Explosion nach rund 200 Takten um 1,2 × 10⁻⁴ px ab (`893.99380811` gegen
     * `893.99393033`), und der Zustandshash ging auseinander — die Wiedergabe war
     * ab Takt 471 nicht mehr identisch zum Original.
     *
     * Das widerspricht dem Zweck einer Aufzeichnung: Sie soll das Match EXAKT
     * reproduzieren, sonst taugt sie nicht als Beweismittel (Determinismus,
     * Fehlersuche, Anti-Cheat). Die Datei wird dadurch wenige Prozent größer —
     * das ist der Genauigkeit angemessen.
     */
    const eintrag = { tick, playerId, kind };
    if (kind === 'jump') {
      /*
       * Der Sprung trägt NUR die Richtung — kein Winkel, keine Kraft. Der Impuls
       * selbst wird im Motor aus Figurenzustand, Klasse und Zugzähler gerechnet
       * (siehe `MatchController.jump`); ihn hier festzuhalten hieße, die Physik
       * ein zweites Mal zu führen und bei der ersten Balance-Änderung falsch zu
       * liegen.
       */
      eintrag.seitlich = Math.max(-1, Math.min(1, Math.trunc(seitlich) || 0));
      if (salto === true) eintrag.salto = true; // nur wenn gesetzt: alte und neue Sprungeinträge bleiben gleich
    } else if (kind === 'move') {
      // Gehabsicht (Bewegungsfassung 2): nur die Richtung −1/0/1.
      eintrag.richtung = Math.max(-1, Math.min(1, Math.trunc(richtung) || 0));
    } else if (kind === 'seil') {
      // Seilaktion: Winkel unverändert (wie beim Schuss, s. o.), Absicht als −1/0/1.
      eintrag.aktion = aktion;
      if (aktion === 'schuss') eintrag.winkel = winkel;
      if (aktion === 'steuer') { eintrag.sx = Math.trunc(sx) || 0; eintrag.sy = Math.trunc(sy) || 0; }
    } else if (kind === 'skip_pause' || kind === 'skip_turn' || kind === 'surrender' || kind === 'dealer') {
      // nur Zeitpunkt und Spieler
    } else if (kind === 'drop' || kind === 'select') {
      eintrag.weaponId = weaponId ?? null;
    } else {
      eintrag.angle = angle;
      eintrag.power = power;
      eintrag.weaponId = weaponId ?? null;
      // Zündzeit (Waffenfassung 21): nur wenn gewählt; ältere Einträge bleiben unverändert.
      if (zuendzeit !== null && zuendzeit !== undefined) eintrag.zuendzeit = zuendzeit;
    }
    this.#entries.push(eintrag);
    return this;
  }

  /** Zeichnet einen Rundenwechsel auf (dient der Nachvollziehbarkeit). */
  recordRound(round, tick) {
    this.#rounds.push({ round, tick });
    return this;
  }

  /*
 * Hier stand `static forMatch(match, { entries, rounds })`.
 *
 * FUND (belegt, Code-Audit): Die Methode hatte **null Aufrufer** — und sie war
 * unvollständig: Sie kopierte `seed`, `teams`, `playersPerTeam`, `preset`,
 * `maxRounds` und `turnDurationMs` in den Replay-Kopf, aber NICHT `sidegrades`
 * und `loadouts`. Genau diese beiden Felder gehören laut dem Kopf-Kommentar
 * oben dazu, „sonst spielte die Wiedergabe ein anderes Match" (`:40-42`).
 *
 * Sie ist deshalb entfernt statt repariert: Der Server baut seinen Recorder
 * direkt (`gameServer.js:92`) und übergibt die vollständige Konfiguration. Eine
 * zweite, unvollständige Abkürzung wäre eine Falle — sie sieht wie der bequeme
 * Weg aus und reproduziert ein anderes Match.
 *
 * Ein Test hält fest, dass die Kopf-Felder vollständig sind
 * (`tests/replay-head.test.js`).
 */

  toJSON() {
    return {
      format: REPLAY_FORMAT_VERSION,
      createdAt: this.#startedAt,
      seed: this.#seed,
      config: this.#config,
      totalTicks: this.#totalTicks,
      entries: this.#entries,
      rounds: this.#rounds,
    };
  }

  serialize() {
    return JSON.stringify(this.toJSON());
  }

  static fromJSON(data) {
    const parsed = typeof data === 'string' ? JSON.parse(data) : data;
    if (!parsed || parsed.format !== REPLAY_FORMAT_VERSION) {
      throw new Error(`Unbekanntes Replay-Format: ${parsed?.format}`);
    }
    // Altdatei ohne `kit` = Klassenloadout (siehe Kommentar im Konstruktor).
    /*
     * REPLAY-1: Die Vorgabe für `maxRounds` war hier 30, im Motor 300 (`MATCH_RULES.roundLimitBackstop`).
     * Neue Aufzeichnungen ohne Angabe folgen jetzt dem Motor. Eine Datei, deren Kopf das Feld nicht trägt,
     * wurde mit der alten Vorgabe aufgenommen und spielt weiter mit 30 (AGENTS.md §2).
     */
    const altRunden = parsed.config?.maxRounds === undefined ? { maxRounds: 30 } : {};
    const recorder = new ReplayRecorder({ seed: parsed.seed, ...parsed.config, ...altRunden, kit: parsed.config?.kit ?? KIT_KLASSE,
      // Kartenform/-stufe liegen unter `mapFormat`/`mapSize` im Kopf; fehlt die Zugzeitmarke, gilt die alte Regel.
      format: parsed.config?.mapFormat ?? null, groesse: parsed.config?.mapSize ?? 'mittel',
      zugzeitFassung: parsed.config?.zugzeitFassung ?? 1,
      zerstoerung: parsed.config?.zerstoerung ?? ZERSTOERUNG_ALT, waffen: parsed.config?.waffen ?? WAFFEN_ALT,
      kisten: parsed.config?.kisten ?? KISTEN_ALT, schaden: parsed.config?.schaden ?? SCHADEN_ALT, gelaende: parsed.config?.gelaende ?? GELAENDE_ALT,
      guenther: parsed.config?.guenther ?? GUENTHER_ALT, cookie: parsed.config?.cookie ?? COOKIE_ALT, feuer: parsed.config?.feuer ?? FEUER_ALT,
      bewegung: parsed.config?.bewegung ?? BEWEGUNG_ALT, zugregeln: parsed.config?.zugregeln ?? ZUGREGELN_ALT, klassen: parsed.config?.klassen ?? KLASSEN_ALT,
      bodenobjekte: parsed.config?.bodenobjekte ?? BODENOBJEKTE_ALT, seil: parsed.config?.seil ?? SEIL_ALT,
      wind: parsed.config?.wind ?? WIND_ALT, hagel: parsed.config?.hagel ?? HAGEL_ALT, biomregeln: parsed.config?.biomregeln ?? BIOMREGELN_ALT,
      ereignisse: parsed.config?.ereignisse ?? EREIGNISSE_ALT });
    if (Number.isInteger(parsed.totalTicks)) recorder.finalize(parsed.totalTicks);
    for (const entry of parsed.entries ?? []) recorder.recordInput(entry);
    for (const round of parsed.rounds ?? []) recorder.recordRound(round.round, round.tick);
    return recorder;
  }

  static deserialize(text) {
    return ReplayRecorder.fromJSON(text);
  }
}

/**
 * Spielt ein Replay ab.
 *
 * @param {ReplayRecorder|object} replay
 * @param {object} [options]
 * @param {number} [options.untilTick] - nur bis zu diesem Tick abspielen.
 *   Standard ist die aufgezeichnete Tickzahl (recorder.totalTicks), sonst der
 *   letzte aufgezeichnete Eingabe-Tick plus ein Tick. Ohne diese Grenze würde
 *   ein Replay bis zum Spielende laufen — das bei fehlenden Eingaben nie
 *   eintritt.
 * @param {function(number, object):void} [options.onTick] - Callback je Tick
 * @param {function(object):void} [options.onEvent] - Callback je Ereignis
 * @returns {{match: object, appliedInputs: number, ticks: number, rejected: object[]}}
 */
export function playReplay(replay, { untilTick = null, onTick = null, onEvent = null } = {}) {
  /*
   * Einmal-Variante des ReplayPlayers: spult bis zum Ende durch.
   *
   * Die Gruppierung der Eingaben und der Aufbau des Matches liegen im
   * ReplayPlayer, damit es nur EINE Umsetzung gibt — die schrittweise Wiedergabe
   * im Client und das Durchlaufen in der Werkzeugkette müssen sich gleich
   * verhalten, sonst zeigt der Client etwas anderes als `replay --verify` prüft.
   */
  const spieler = new ReplayPlayer(replay, { untilTick });
  while (spieler.step()) {
    if (onEvent) for (const event of spieler.lastEvents) onEvent(event);
    if (onTick) onTick(spieler.tick - 1, spieler.match);
  }
  return {
    match: spieler.match,
    appliedInputs: spieler.appliedInputs,
    ticks: spieler.tick,
    rejected: spieler.rejected,
  };
}

/**
 * Schrittweise Wiedergabe einer Aufzeichnung.
 *
 * `playReplay` spult in einem Zug durch — für die Auswertung richtig, für eine
 * Anzeige unbrauchbar: Dort muss der Zustand zwischen zwei Bildern sichtbar
 * sein, und der Betrachter will pausieren, springen und das Tempo ändern können.
 *
 * Der Player hält deshalb einen eigenen MatchController und wendet je Aufruf von
 * `step()` genau einen Simulationstakt an — dieselben Schritte, dieselbe
 * Reihenfolge, dieselbe Determinismus-Zusage. `seek` baut den Zustand neu auf und
 * spult bis zur Zielstelle; ein Replay ist von vorn reproduzierbar, einen
 * Zwischenzustand gibt es nicht.
 */
export class ReplayPlayer {
  /**
   * @param {object|ReplayRecorder} replay
   * @param {object} [optionen]
   * @param {number|null} [optionen.untilTick] - früher aufhören
   * @param {number} [optionen.speed=1] - Wiedergabegeschwindigkeit (1 = Echtzeit)
   */
  constructor(replay, { untilTick = null, speed = 1 } = {}) {
    this.recorder = replay instanceof ReplayRecorder ? replay : ReplayRecorder.fromJSON(replay);
    this.speed = speed;
    this.untilTick = untilTick;
    this.reset();
  }

  /** Setzt die Wiedergabe an den Anfang zurück. */
  reset() {
    const config = this.recorder.config;
    /*
     * Zugzeit-Fassung (2026-11-05). Neue Köpfe tragen `zugzeitFassung: 2` und
     * leiten die Zugzeit aus der Kartenstufe ab; `turnDurationMs` steht ohnehin
     * im Kopf und schlägt alles. Ein Kopf OHNE Marke stammt aus der Zeit der
     * Spielerzahl-Regel — fehlt dort die Dauer, gilt die alte Ableitung
     * (`getTurnDurationForPlayerCount`), sonst liefe die Aufzeichnung mit 40 s
     * statt 20 s und ihr Hash änderte sich (AGENTS.md §2).
     */
    const zugzeitFassung = Number(config.zugzeitFassung) || 1;
    const turnDurationMs = config.turnDurationMs
      ?? (zugzeitFassung >= ZUGZEIT_FASSUNG
        ? null
        : getTurnDurationForPlayerCount(config.teams * config.playersPerTeam));
    this.match = new MatchController({
      seed: this.recorder.seed,
      teams: config.teams,
      playersPerTeam: config.playersPerTeam,
      preset: config.preset,
      maxRounds: config.maxRounds,
      kit: config.kit,
      fraktionen: config.fraktionen ?? null,
      zerstoerung: config.zerstoerung,
      waffen: config.waffen,
      kisten: config.kisten,
      gelaende: config.gelaende,
      biom: config.biom ?? null,
      kartenart: config.kartenart ?? null,
      schaden: config.schaden,
      guenther: config.guenther,
      cookie: config.cookie,
      feuer: config.feuer,
      bewegung: config.bewegung,
      zugregeln: config.zugregeln,
      klassen: config.klassen,
      bodenobjekte: config.bodenobjekte,
      seil: config.seil,
      wind: config.wind,
      hagel: config.hagel,
      biomregeln: config.biomregeln,
      ereignisse: config.ereignisse,
      ...(turnDurationMs ? { turnDurationMs } : {}),
      ...(config.kartentyp ? { kartentyp: config.kartentyp } : {}),
      ...(config.orientation ? { orientation: config.orientation } : {}),
      ...(config.mapFormat ? { format: config.mapFormat } : {}),
      ...(config.mapSize ? { groesse: config.mapSize } : {}),
      ...(config.turnPauseTicks ? { turnPauseTicks: config.turnPauseTicks, turnReplayTicks: config.turnReplayTicks ?? 0 } : {}),
      /*
       * Sidegrades aus dem Kopf — oder keine.
       *
       * ABWÄRTSKOMPATIBILITÄT: Eine Aufzeichnung aus einer älteren Fassung hat
       * das Feld nicht. `null` bedeutet dann „keine Sidegrades" — und weil das
       * auch vorher der Zustand war, spielt eine alte Aufzeichnung exakt wie
       * bisher. Ohne diese Vorsicht wären alle vorhandenen Replays unbrauchbar.
       */
      ...(Array.isArray(config.sidegrades) ? { sidegrades: config.sidegrades } : {}),
      /*
       * Klassenwahl aus dem Kopf — oder keine.
       *
       * ABWÄRTSKOMPATIBILITÄT: Eine ältere Aufzeichnung hat das Feld nicht.
       * Ohne die Wahl greift die Standardzuteilung — und weil das auch vorher
       * der Zustand war, spielt eine alte Aufzeichnung exakt wie bisher.
       */
      ...(Array.isArray(config.loadouts) ? { loadouts: config.loadouts } : {}),
    });
    this.match.start();

    // Eingaben nach Tick gruppieren, Reihenfolge innerhalb eines Ticks erhalten.
    this.byTick = new Map();
    for (const entry of this.recorder.entries) {
      if (!this.byTick.has(entry.tick)) this.byTick.set(entry.tick, []);
      this.byTick.get(entry.tick).push(entry);
    }

    /*
     * Endtick aus der Aufzeichnung ableiten. Ohne Eingaben endet das Match nie,
     * ein Replay mit `Number.MAX_SAFE_INTEGER` liefe endlos — deshalb die
     * aufgezeichnete Gesamtzahl, sonst der letzte Eingabetick plus eins.
     */
    const letzterEingabeTick = this.recorder.entries
      .reduce((max, entry) => Math.max(max, entry.tick), 0);
    this.totalTicks = this.untilTick ?? (this.recorder.totalTicks > 0
      ? this.recorder.totalTicks
      : letzterEingabeTick + 1);

    this.tick = 0;
    /**
     * Takt der zuletzt angewendeten Eingaben.
     *
     * Verhindert, dass `step()` die Eingaben eines Takts mehrfach anwendet: Nach
     * dem Match-Ende wird `step()` weiter aufgerufen (die Anzeige fragt weiter
     * nach Bildern), und ohne diesen Merker würde der letzte Takt wiederholt.
     */
    this.letzterEingabeTakt = -1;
    this.appliedInputs = 0;
    this.rejected = [];
    /** Ereignisse des letzten Schritts. */
    this.lastEvents = [];
    return this;
  }

  /**
   * Ist die Wiedergabe am Ende?
   *
   * Fund (belegt): Hier stand
   *     `this.match.status !== 'playing' || this.tick >= this.totalTicks`
   * Damit galt die Wiedergabe am LETZTEN Takt als fertig — und der Aufrufer
   * (`playReplay` und die Anzeige) prüft `finished` VOR `step()`. Eine Eingabe,
   * die genau auf den letzten Takt aufgezeichnet wurde, wurde deshalb nie
   * angewendet. Gemessen: 35 statt 36 angewendete Eingaben, letzte auf Tick 1205
   * bei `totalTicks` 1205.
   *
   * Jetzt gilt: Am letzten Takt ist erst Schluss, wenn die Eingaben dieses Takts
   * angewendet sind. `letzterEingabeTakt` verhindert dabei, dass sie mehrfach
   * angewendet werden.
   */
  get finished() {
    if (this.match.status !== 'playing') return true;
    if (this.tick < this.totalTicks) return false;
    // Am letzten Takt: offene Eingaben halten die Wiedergabe am Leben.
    const offen = this.tick > this.letzterEingabeTakt
      && (this.byTick.get(this.tick)?.length ?? 0) > 0;
    return !offen;
  }

  /** Fortschritt 0..1. */
  get progress() {
    if (this.totalTicks <= 0) return 1;
    return Math.min(1, this.tick / this.totalTicks);
  }

  /**
   * Wendet EINE aufgezeichnete Eingabe an — je nach Art.
   *
   * Der Wiedergabepfad kannte früher ausschließlich `match.fire(...)`. Damit
   * konnte eine Aufzeichnung einen Sprung oder einen Abwurf GAR NICHT
   * wiedergeben: Sie sind Simulationszustand (der Sprung setzt `Velocity`, der
   * Abwurf verschiebt über den Wurf den Zufallsstrom und damit den Wind), aber
   * das Format hatte keinen Platz für sie.
   *
   * RÜCKWÄRTSKOMPATIBILITÄT: `entry.kind` fehlt in allen älteren Aufzeichnungen.
   * Der Vergleich läuft deshalb gegen `'jump'`/`'drop'` mit Standardfall
   * SCHUSS — ein Eintrag ohne `kind` wird wie bisher geschossen. Ein strenger
   * Leser würde hier alle vorhandenen Aufzeichnungen unbrauchbar machen.
   *
   * @param {object} entry - Eintrag aus `ReplayRecorder#entries`
   * @returns {{ok:boolean, errors?:string[]}} Ergebnis des Motors
   */
  #wendeEingabeAn(entry) {
    if (entry.kind === 'jump') {
      return this.match.jump(entry.playerId, entry.seitlich ?? 0, entry.salto === true);
    }
    if (entry.kind === 'move') return this.match.gehen?.setzeRichtung(entry.playerId, entry.richtung ?? 0) ?? { ok: false, errors: ['Gehen ist in dieser Fassung nicht vorhanden'] };
    if (entry.kind === 'seil') return this.match.seilSystem?.eingabe(entry.playerId, entry) ?? { ok: false, errors: ['Seil ist in dieser Fassung nicht vorhanden'] };
    if (entry.kind === 'skip_pause') return this.match.skipTurnPause();
    if (entry.kind === 'skip_turn') return this.match.zug?.ueberspringen(entry.playerId) ?? { ok: false, errors: ['Zugregeln 2 fehlen in dieser Partie'] };
    if (entry.kind === 'surrender') return this.match.zug?.aufgeben(entry.playerId) ?? { ok: false, errors: ['Zugregeln 2 fehlen in dieser Partie'] };
    if (entry.kind === 'dealer') return this.match.ereignisSystem?.dealerAnnehmen(entry.playerId) ?? { ok: false, errors: ['Kein Dealer in dieser Fassung'] };
    if (entry.kind === 'drop') {
      return this.match.dropWeapon(entry.playerId, entry.weaponId);
    }
    if (entry.kind === 'select') {
      const ok = this.match.inventory.selectWeapon(entry.playerId, entry.weaponId);
      return ok ? { ok } : { ok, errors: ['Waffe nicht verfügbar'] };
    }
    return this.match.fire(entry.playerId, entry.angle, entry.power, entry.weaponId, entry.zuendzeit ?? null);
  }

  /**
   * Wendet einen Simulationstakt an.
   * @returns {boolean} false, wenn nichts mehr zu tun ist
   */
  step() {
    const tick = this.match.world.tickCount;

    /*
     * Eingaben dieses Takts ZUERST anwenden — auch im letzten Takt.
     *
     * Fund (belegt): Hier stand die Prüfung `if (this.finished) return false;`
     * VOR dem Anwenden. `finished` ist wahr, sobald `tick >= totalTicks` — eine
     * Eingabe, die genau auf dem letzten Takt aufgezeichnet wurde, wurde damit
     * nie angewendet.
     *
     * Gemessen (Seed 4242): Die letzte Aufzeichnung lag auf Tick 1205, und
     * `totalTicks` war ebenfalls 1205. Die Wiedergabe meldete 35 statt 36
     * angewendete Eingaben und einen ABWEICHENDEN Zustandshash — sie war also
     * nicht exakt. Der Fehler war latent: Er tritt nur auf, wenn ein Schuss
     * genau im letzten Takt fällt, und das hing bisher am Timing.
     *
     * `#letzterEingabeTakt` stellt sicher, dass jeder Takt nur EINMAL bearbeitet
     * wird. Ohne den Merker würden die Eingaben des letzten Takts bei jedem
     * weiteren Aufruf erneut angewendet — `step()` wird nach dem Ende
     * weiterhin aufgerufen (die Anzeige fragt weiter nach Bildern).
     */
    if (tick > this.letzterEingabeTakt) {
      this.letzterEingabeTakt = tick;
      for (const entry of this.byTick.get(tick) ?? []) {
        const result = this.#wendeEingabeAn(entry);
        if (result.ok) this.appliedInputs += 1;
        else this.rejected.push({ tick, entry, errors: result.errors });
      }
    }

    if (this.finished) {
      this.lastEvents = [];
      return false;
    }

    this.match.step();
    this.tick = this.match.world.tickCount;
    this.lastEvents = this.match.consumeEvents();
    return true;
  }

  /**
   * Wendet mehrere Takte an (für die Wiedergabe in Echtzeit).
   * @param {number} anzahl
   * @returns {number} tatsächlich angewendete Takte
   */
  stepMany(anzahl) {
    let getan = 0;
    for (let i = 0; i < anzahl; i += 1) {
      if (!this.step()) break;
      getan += 1;
    }
    return getan;
  }

  /**
   * Springt an eine Stelle.
   *
   * Es gibt keinen Zwischenzustand zum Wiederherstellen: Das Match wird neu
   * aufgebaut und bis zur Zielstelle gespult. Das kostet Rechenzeit, ist aber die
   * einzige Variante, die deterministisch bleibt.
   *
   * @param {number} zielTick
   * @returns {number} tatsächlich erreichter Tick
   */
  seek(zielTick) {
    const ziel = Math.max(0, Math.min(this.totalTicks, Math.floor(zielTick)));
    if (ziel < this.tick) this.reset();
    while (this.tick < ziel && this.step());
    return this.tick;
  }

  /** Zustand für die Anzeige (entspricht dem, was der Client sonst zeichnet). */
  getState() {
    return this.match.getState();
  }
}

export default ReplayRecorder;
