/**
 * Spielerkennzahlen.
 *
 * ## Woher die Zahlen kommen
 *
 * Nicht aus einer zweiten Buchführung neben dem Spiel, sondern aus den
 * EREIGNISSEN des Matches: `shot`, `damage`, `death`, `turn_start`, `match_over`. Damit
 * gibt es die Zahlen nur einmal, und sie können nicht von dem abweichen, was
 * tatsächlich geschehen ist. Wer eine neue Kennzahl braucht, braucht ein
 * Ereignis — nicht eine zusätzliche Zählung.
 *
 * ## Näherung, offen benannt
 *
 * „Treffer" ist genähert: Ein Schuss gilt als Treffer, wenn danach Schaden an
 * einem Gegner ankommt, bevor der nächste Schuss desselben Spielers fällt. Bei
 * Flächenwaffen kann das mehrere Gegner treffen — gezählt wird trotzdem EIN
 * Treffer (der Schuss hat getroffen, nicht drei). Das ist die ehrliche Definition
 * für „Trefferquote" (treffende Schüsse / alle Schüsse); die Anzahl getroffener
 * Figuren wäre eine andere Zahl und steht nicht hier.
 *
 * ## Kills
 *
 * `death` trägt nur die gestorbene Figur, keinen Verursacher. Ein Kill gehört
 * deshalb dem GEGNER, der der Figur zuletzt Schaden zugefügt hat — auch wenn
 * sie danach ertrinkt oder abstürzt (der Stoß ins Wasser war sein Werk).
 * Eigenschaden, Teamschaden und Umgebungsschaden ohne Angreifer ändern diese
 * Zuordnung nicht; eine Figur, die nie von einem Gegner getroffen wurde, stirbt
 * ohne Kill für irgendwen. Jede Figur zählt höchstens einmal.
 *
 * ## Schaden über Zeit
 *
 * Ein DoT-Takt kommt als `damage` mit `attackerId` und `dot: true` an — der
 * Urheber bleibt also bis zum Schadensereignis erhalten. Er zählt beim Angreifer
 * und setzt `letzterGegner`, sodass auch ein tödlicher Brand den richtigen Kill
 * ergibt. `dot_tick` ist nur die Zusammenfassung DESSELBEN Takts; dieses Modul
 * verarbeitet es bewusst nicht, damit `damage` und `dot_tick` nicht doppelt
 * gezählt werden. `dot: true` trennt den Takt zugleich vom Direktschaden.
 *
 * ## Kein Zufall, keine Zeitmessung von außen
 *
 * Die Spielzeit kommt aus `match_over.ticks` — nicht aus der Uhr des Rechners.
 * Sonst hinge die Statistik davon ab, wie schnell der Rechner war.
 *
 * @module stats
 */

/** Ein Schuss gilt als Treffer, wenn innerhalb dieser Takte Schaden ankommt. */
const TREFFER_FENSTER_TICKS = 240;

/** Takt auf eine gültige, nichtnegative Ganzzahl bringen. */
function alsTakt(wert) {
  const takt = Number(wert);
  if (!Number.isFinite(takt) || takt < 0) return null;
  return Math.trunc(takt);
}

/**
 * Sammelt Kennzahlen einer Partie.
 *
 * Bewusst als Sammler statt als reine Funktion: Die Ereignisse kommen in der
 * Reihenfolge des Spiels, und „Treffer" hängt an der Reihenfolge (Schuss, dann
 * Schaden). Eine reine Funktion über eine ungeordnete Liste könnte das nicht
 * entscheiden.
 */
export class MatchStats {
  /**
   * @param {object} optionen
   * @param {Map<number, number>|object} optionen.teams - entityId → teamId
   * @param {Map<number, string>|object|null} [optionen.fraktionen] - entityId →
   *   Fraktionskennung. Bewusst je FIGUR (also je Platz), nicht je Team: Die
   *   Lieblingsnation soll auch dann stimmen, wenn ein Team aus Figuren
   *   verschiedener Fraktionen besteht. Fehlt die Angabe, bleibt `fraktion`
   *   `null` — alte Aufrufer und Altreplays ändern sich nicht.
   * @param {Map<number, string>|null} [optionen.einheiten] - entityId → Charakterkennung (Schaden je Einheit im Profil).
   */
  constructor({ teams = new Map(), fraktionen = null, einheiten = null } = {}) {
    /** entityId → teamId */
    this.teams = teams instanceof Map ? teams : new Map(Object.entries(teams).map(([k, v]) => [Number(k), v]));
    /** entityId → Fraktionskennung (oder nichts). */
    this.fraktionen = fraktionen instanceof Map
      ? fraktionen
      : new Map(Object.entries(fraktionen ?? {}).map(([k, v]) => [Number(k), v]));
    this.einheiten = einheiten instanceof Map ? einheiten : new Map();
    /** playerId → Kennzahlen */
    this.spieler = new Map();
    this.tick = 0;
    this.runde = 0;
    this.winde = [];
    this.gewinnerTeamId = null;
    this.endeGrund = null;
    this.entschieden = false;
    /** Zielfigur → letzter gegnerischer Angreifer (für die Kill-Zuordnung). */
    this.letzterGegner = new Map();
    /** Bereits gezählte Tode — ein doppeltes `death` zählt nicht zweimal. */
    this.gestorben = new Set();
  }

  #eintrag(playerId) {
    if (!this.spieler.has(playerId)) {
      this.spieler.set(playerId, {
        playerId,
        schuesse: 0,
        treffer: 0,
        schaden: 0,
        absorbierterSchaden: 0,
        /** Waffe → Anzahl Schüsse. Grundlage für die Lieblingswaffe. */
        waffen: new Map(),
        /** Waffe des letzten Schusses, für die Trefferzuordnung. */
        letzterSchuss: null,
        zuege: 0,
        rundenUeberlebt: 0,
        /** Gegnerische Figuren, die dieser Spieler ausgeschaltet hat. */
        kills: 0,
        spruenge: 0,
        /** Schüsse, die eine eigene Figur (auch sich selbst) getroffen haben. */
        selbsttreffer: 0,
        /** Waffe → { schuesse, treffer, schaden }: Schaden zählt zur Waffe des letzten Schusses im Trefferfenster. */
        waffenWerte: new Map(),
      });
    }
    return this.spieler.get(playerId);
  }

  /** Schaden an der eigenen Mannschaft: je Schuss höchstens ein Selbsttreffer. */
  #zaehleSelbsttreffer(angreifer) {
    const eintrag = this.#eintrag(angreifer);
    const letzter = eintrag.letzterSchuss;
    if (!letzter || letzter.selbst || this.tick - letzter.tick > TREFFER_FENSTER_TICKS) return;
    letzter.selbst = true;
    eintrag.selbsttreffer += 1;
  }

  /** Anzahl der Schüsse, die zu einem Spieler gehören. */
  get schuesseGesamt() {
    let summe = 0;
    for (const e of this.spieler.values()) summe += e.schuesse;
    return summe;
  }

  /**
   * Setzt den Takt fort, aus dem das Trefferfenster gerechnet wird.
   *
   * FUND (belegt, Datenfluss-Audit): Diese Fortschreibung fehlte. `this.tick`
   * wurde nur in `match_over` gesetzt (`p.ticks`) — während der Partie blieb er
   * bei **0** stehen. Das Trefferfenster verglich damit `0 - 0 <= 240`, war
   * also IMMER durchlässig: Ein Schuss, dessen Schaden erst 2000 Takte später
   * ankam, zählte als Treffer (gemessen vorher `treffer: 1`,
   * `trefferquote: 1`; sichtbar für den Spieler in der Trefferquote des
   * Berichts). Kein Test deckte es, weil `tests/stats.test.js` den Takt von Hand
   * nachzog (`stats.tick = match.world.tickCount`) — der Test führte die Zeile
   * aus, die im Produkt fehlte.
   *
   * Der Wert kommt von AUSSEN, weil ihn kein Ereignis trägt: Ereignisse führen
   * nur ihre Nutzlast, der Takt gehört zum Lauf. Ein Aufrufer, der ihn kennt,
   * gibt ihn mit (`MatchStats#feedAll(events, tick)`).
   *
   * @param {number} tick
   * @returns {this}
   */
  setTick(tick) {
    const takt = alsTakt(tick);
    if (takt !== null) this.tick = takt;
    return this;
  }

  /**
   * Verarbeitet ein Ereignis des Matches.
   * @param {object} ereignis
   * @param {number} [tick] - Takt, in dem das Ereignis entstand. Ohne Angabe
   *   gilt der zuletzt gesetzte Takt (siehe `setTick`).
   * @returns {boolean} true, wenn das Ereignis ausgewertet wurde
   */
  feed(ereignis, tick = null) {
    if (tick !== null) this.setTick(tick);
    if (!ereignis || typeof ereignis.type !== 'string') return false;
    const p = ereignis.payload ?? {};

    switch (ereignis.type) {
      case 'turn_start': {
        // Die Rundenzahl und der Wind kommen mit dem Zugbeginn — beides je Runde
        // einmal, deshalb nur beim ersten Zug der Runde übernehmen.
        if (typeof p.round === 'number' && p.round > this.runde) {
          this.runde = p.round;
          if (typeof p.wind === 'number') this.winde.push(p.wind);
        }
        if (typeof p.playerId === 'number') this.#eintrag(p.playerId).zuege += 1;
        return true;
      }

      case 'shot': {
        if (typeof p.playerId !== 'number') return false;
        const eintrag = this.#eintrag(p.playerId);
        eintrag.schuesse += 1;
        eintrag.letzterSchuss = {
          // Der Tick, damit ein späterer Schaden nicht einem alten Schuss
          // zugerechnet wird.
          tick: this.tick,
          waffe: p.weaponId ?? null,
          getroffen: false,
        };
        if (p.weaponId) {
          eintrag.waffen.set(p.weaponId, (eintrag.waffen.get(p.weaponId) ?? 0) + 1);
          if (!eintrag.waffenWerte.has(p.weaponId)) eintrag.waffenWerte.set(p.weaponId, { schuesse: 0, treffer: 0, schaden: 0 });
          eintrag.waffenWerte.get(p.weaponId).schuesse += 1;
        }
        return true;
      }

      case 'jumped': {
        if (typeof p.playerId !== 'number') return false;
        this.#eintrag(p.playerId).spruenge += 1;
        return true;
      }

      case 'damage': {
        /*
         * Schaden am Gegner. Schaden an sich selbst oder durch die Umgebung
         * (Günther, Sturz, Ertrinken) hat keinen Angreifer und zählt nicht.
         */
        const angreifer = p.attackerId;
        const ziel = p.entityId;
        if (typeof angreifer !== 'number' || typeof ziel !== 'number') return false;
        const teamAngreifer = this.teams.get(angreifer);
        const teamZiel = this.teams.get(ziel);
        if (angreifer === ziel || (teamAngreifer !== undefined && teamAngreifer === teamZiel)) {
          this.#zaehleSelbsttreffer(angreifer);
          return false;
        }

        const eintrag = this.#eintrag(angreifer);
        this.letzterGegner.set(ziel, angreifer);
        const betrag = Number(p.amount) || 0;
        if (betrag > 0) eintrag.schaden += betrag;
        if (Number(p.absorbedByShield) > 0) eintrag.absorbierterSchaden += Number(p.absorbedByShield);

        // Treffer: der letzte Schuss dieses Spielers hat angerichtet.
        const letzter = eintrag.letzterSchuss;
        if (letzter && !letzter.getroffen && this.tick - letzter.tick <= TREFFER_FENSTER_TICKS) {
          letzter.getroffen = true;
          eintrag.treffer += 1;
          const waffe = eintrag.waffenWerte.get(letzter.waffe);
          if (waffe) waffe.treffer += 1;
        }
        if (betrag > 0 && letzter && this.tick - letzter.tick <= TREFFER_FENSTER_TICKS) {
          const waffe = eintrag.waffenWerte.get(letzter.waffe);
          if (waffe) waffe.schaden += betrag;
        }
        return true;
      }

      case 'death': {
        const ziel = p.entityId;
        if (typeof ziel !== 'number' || this.gestorben.has(ziel)) return false;
        this.gestorben.add(ziel);
        const verursacher = this.letzterGegner.get(ziel);
        if (typeof verursacher !== 'number') return true;
        this.#eintrag(verursacher).kills += 1;
        return true;
      }

      case 'match_over': {
        this.gewinnerTeamId = p.winnerTeamId ?? null;
        this.endeGrund = p.reason ?? null;
        this.entschieden = true;
        if (typeof p.rounds === 'number') this.runde = p.rounds;
        if (typeof p.ticks === 'number') this.tick = p.ticks;
        return true;
      }

      default:
        return false;
    }
  }

  /**
   * Verarbeitet eine Liste von Ereignissen.
   *
   * @param {object[]} ereignisse
   * @param {number} [tick] - Takt, in dem dieser Stapel entstand. Er wird VOR
   *   der Auswertung gesetzt: Alle Ereignisse eines Simulationsschritts gehören
   *   zu seinem Ende, und genau so rechnet das Trefferfenster.
   */
  feedAll(ereignisse = [], tick = null) {
    if (tick !== null) this.setTick(tick);
    let verarbeitet = 0;
    for (const e of ereignisse) if (this.feed(e)) verarbeitet += 1;
    return verarbeitet;
  }

  /**
   * Kennzahlen eines Spielers.
   *
   * @param {number} playerId
   * @returns {object|null} null, wenn der Spieler nie geschossen oder gezogen hat
   */
  fuer(playerId) {
    const eintrag = this.spieler.get(playerId);
    if (!eintrag) return null;
    return {
      playerId,
      teamId: this.teams.get(playerId) ?? null,
      /**
       * Fraktion dieses Platzes — die Grundlage der Lieblingsnation.
       * `null`, wenn keine Zuordnung vorliegt (Altreplay, alter Aufrufer).
       */
      fraktion: this.fraktionen.get(playerId) ?? null,
      schuesse: eintrag.schuesse,
      treffer: eintrag.treffer,
      schaden: Math.round(eintrag.schaden),
      absorbierterSchaden: Math.round(eintrag.absorbierterSchaden),
      /** Treffer / Schüsse, 0..1. `null`, wenn nicht geschossen wurde. */
      trefferquote: eintrag.schuesse > 0 ? eintrag.treffer / eintrag.schuesse : null,
      zuege: eintrag.zuege,
      kills: eintrag.kills,
      spruenge: eintrag.spruenge,
      selbsttreffer: eintrag.selbsttreffer,
      /** Häufigste Waffe (Gleichstand: die mit den meisten Schüssen, sonst erste). */
      lieblingswaffe: lieblingswaffe(eintrag.waffen),
      /** Sieg aus Sicht dieses Spielers — `null`, solange nicht entschieden. */
      sieg: this.entschieden && this.gewinnerTeamId !== null
        ? this.teams.get(playerId) === this.gewinnerTeamId
        : null,
    };
  }

  /**
   * Werte je Einheit und je Waffe für mehrere Figuren — die Grundlage des Profils der Webseite.
   * `einsaetze` zählt Partien mit dieser Einheit, auch wenn sie nie zum Zug kam.
   */
  aufschluesselung(ids) {
    const einheiten = {};
    const waffen = {};
    for (const id of eigenerSpielerIdListe(ids)) {
      const eintrag = this.spieler.get(id);
      const kennung = this.einheiten.get(id);
      if (kennung) {
        const e = einheiten[kennung] ??= { schaden: 0, kills: 0, einsaetze: 0 };
        e.schaden += Math.round(eintrag?.schaden ?? 0);
        e.kills += eintrag?.kills ?? 0;
        e.einsaetze += 1;
      }
      for (const [waffe, w] of eintrag?.waffenWerte ?? []) {
        const z = waffen[waffe] ??= { schuesse: 0, treffer: 0, schaden: 0 };
        z.schuesse += w.schuesse;
        z.treffer += w.treffer;
        z.schaden += w.schaden;
      }
    }
    for (const w of Object.values(waffen)) w.schaden = Math.round(w.schaden);
    return { einheiten, waffen };
  }

  /** Kennzahlen aller Spieler, nach Schaden sortiert. */
  alle() {
    return [...this.spieler.keys()]
      .map(id => this.fuer(id))
      .filter(Boolean)
      .sort((a, b) => b.schaden - a.schaden || b.schuesse - a.schuesse || a.playerId - b.playerId);
  }

  /**
   * Zusammenfassung der Partie — die Grundlage für das Profil.
   *
   * @param {number|number[]|Set<number>} [eigeneFiguren] - aus Sicht dieser
   *   Figuren (Sieg, „bester Schuss"). Mehrere sind der Normalfall: Ein Mensch
   *   führt im Modus der Matcharten ein ganzes TEAM (3–5 Einheiten), und sein
   *   Profil muss alle seine Einheiten zählen — sonst wären zwei Drittel seiner
   *   Schüsse unsichtbar.
   */
  zusammenfassung(eigeneFiguren = null) {
    const figuren = this.alle();
    const gesamt = figuren.reduce((summe, f) => summe + f.schaden, 0);
    // Spielzeit aus den Takten des Matches, nicht aus der Uhr des Rechners.
    const dauerSekunden = this.tick / 60;
    const eigeneIds = eigenerSpielerIdListe(eigeneFiguren);
    return {
      runden: this.runde,
      ticks: this.tick,
      dauerSekunden,
      entschieden: this.entschieden,
      gewinnerTeamId: this.gewinnerTeamId,
      endeGrund: this.endeGrund,
      // Durchschnittlicher Wind über die Runden — eine Kennzahl der Partie.
      windSchnitt: this.winde.length > 0
        ? this.winde.reduce((a, b) => a + b, 0) / this.winde.length
        : 0,
      figuren,
      schadenGesamt: Math.round(gesamt),
      /** Schaden je Minute — über die TATSÄCHLICHE Spieldauer. */
      schadenProMinute: dauerSekunden > 0 ? Math.round(gesamt / (dauerSekunden / 60)) : 0,
      eigener: eigeneIds.length > 0 ? this.fuerMehrere(eigeneIds) : null,
    };
  }

  /**
   * Kennzahlen MEHRERER Figuren als eine Zeile.
   *
   * Sie werden summiert, nicht gemittelt: Ein Mensch mit drei Einheiten hat
   * dreimal so viele Schüsse abgegeben wie einer mit einer. Gemittelt sähe er
   * aus wie ein Spieler, der ein Drittel so viel tut — und die Erfolge
   * („300 Schaden in einer Partie") wären für ihn unerreichbar.
   *
   * `playerId` nennt die ERSTE Figur, `figuren` alle: So bleibt eine Anzeige
   * möglich, die nur einen Platz kennt.
   */
  fuerMehrere(ids) {
    const liste = eigenerSpielerIdListe(ids);
    if (liste.length === 0) return null;
    const einzelne = liste.map(id => this.fuer(id)).filter(Boolean);
    if (einzelne.length === 0) return null;
    if (einzelne.length === 1) {
      return {
        ...einzelne[0],
        figuren: [einzelne[0].playerId],
        fraktionen: einzelne[0].fraktion ? [einzelne[0].fraktion] : [],
      };
    }

    const summe = feld => einzelne.reduce((s, e) => s + e[feld], 0);
    const schuesse = summe('schuesse');
    const treffer = summe('treffer');
    /*
     * Fraktionen der eigenen Plätze. `fraktion` bleibt die der ERSTEN Figur
     * (Rückwärtskompatibilität für Aufrufer, die nur ein Feld lesen);
     * `fraktionen` nennt alle, dedupliziert und sortiert. Damit kann das Profil
     * entweder die erste Wahl oder jede gespielte Nation verbuchen.
     */
    const fraktionen = [...new Set(einzelne.map(e => e.fraktion).filter(Boolean))].sort();
    return {
      playerId: einzelne[0].playerId,
      figuren: einzelne.map(e => e.playerId),
      // Ein Team hat einen Zustand; gemeldet wird der der ersten Figur.
      teamId: einzelne[0].teamId,
      fraktion: einzelne[0].fraktion ?? null,
      fraktionen,
      schuesse,
      treffer,
      schaden: summe('schaden'),
      absorbierterSchaden: summe('absorbierterSchaden'),
      trefferquote: schuesse > 0 ? treffer / schuesse : null,
      zuege: summe('zuege'),
      kills: summe('kills'),
      spruenge: summe('spruenge'),
      selbsttreffer: summe('selbsttreffer'),
      lieblingswaffe: lieblingswaffe(einzelne
        .map(e => e.lieblingswaffe)
        .filter(Boolean)
        .reduce((karte, w) => karte.set(w.waffeId, (karte.get(w.waffeId) ?? 0) + w.anzahl), new Map())),
      // `null`, solange nicht entschieden — sonst aus Sicht der ersten Figur.
      sieg: einzelne[0].sieg,
    };
  }
}

/** Häufigste Waffe; bei Gleichstand die mit dem kleineren Schlüssel (stabil). */
export function lieblingswaffe(zaehler) {
  if (!zaehler || zaehler.size === 0) return null;
  let beste = null;
  let besterWert = -1;
  for (const [waffe, anzahl] of [...zaehler.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (anzahl > besterWert) { beste = waffe; besterWert = anzahl; }
  }
  return { waffeId: beste, anzahl: besterWert };
}

/**
 * Macht aus einer Kennung, einer Liste oder einem Set eine Liste von IDs.
 *
 * Intern genutzt; Export wurde entfernt (Audit-Befund: kein externer Leser).
 *
 * Die Kennzahlen nahmen früher genau EINE Kennung entgegen. Seit ein Mensch ein
 * ganzes Team führt (3–5 Einheiten), muss dieselbe Stelle mehrere verstehen —
 * ohne dass alle Aufrufer umgeschrieben werden müssen.
 */
function eigenerSpielerIdListe(eingabe) {
  if (eingabe === null || eingabe === undefined) return [];
  if (eingabe instanceof Set) return [...eingabe].filter(id => id !== null && id !== undefined);
  if (Array.isArray(eingabe)) return eingabe.filter(id => id !== null && id !== undefined);
  return [eingabe];
}

/**
 * Ein Spielerprofil über mehrere Partien.
 *
 * `merge` ist der einzige Weg, ein Profil zu verändern: Es nimmt das Ergebnis
 * EINER Partie und schreibt es fort. Die Serie (Siege in Folge) wird dabei
 * gepflegt — sie lässt sich nicht aus Summen rekonstruieren, sondern braucht die
 * Reihenfolge der Partien.
 */
export class PlayerProfile {
  /**
   * @param {object} [felder]
   * @param {string} [felder.name]
   * @param {string} [felder.fraktion] - Lieblingsfraktion (Kennung)
   */
  constructor(felder = {}) {
    this.name = felder.name ?? 'Spieler';
    this.fraktion = felder.fraktion ?? null;
    this.partien = felder.partien ?? 0;
    this.siege = felder.siege ?? 0;
    this.niederlagen = felder.niederlagen ?? 0;
    /** Aktuelle Serie: positiv = Siege in Folge, negativ = Niederlagen. */
    this.serie = felder.serie ?? 0;
    this.serieRekord = felder.serieRekord ?? 0;
    this.schuesse = felder.schuesse ?? 0;
    this.treffer = felder.treffer ?? 0;
    this.schaden = felder.schaden ?? 0;
    this.absorbierterSchaden = felder.absorbierterSchaden ?? 0;
    this.zuege = felder.zuege ?? 0;
    /** Ausgeschaltete gegnerische Figuren, über alle Partien. */
    this.kills = felder.kills ?? 0;
    /** Spielzeit in Sekunden, summiert über alle Partien. */
    this.spielzeitSekunden = felder.spielzeitSekunden ?? 0;
    /** Waffe → Schüsse, über alle Partien. */
    this.waffen = new Map(Object.entries(felder.waffen ?? {}));
    /** Fraktion → Partien. */
    this.fraktionen = new Map(Object.entries(felder.fraktionen ?? {}));
    /**
     * Kennungen der erreichten Erfolge.
     *
     * Als Menge, nicht als Liste: Gefragt wird beim Auswerten nur „ist er
     * erreicht?", und ein doppelt eingetragener Erfolg soll nicht zweimal zählen.
     * Ein bereits erreichter Erfolg wird NICHT wieder entfernt (siehe
     * `achievements.js`): Ein Erfolg, der sich zurücknimmt, wäre keiner.
     */
    this.erfolge = new Set(Array.isArray(felder.erfolge) ? felder.erfolge : []);
  }

  /**
   * Schreibt das Ergebnis einer Partie fort.
   *
   * ## Lieblingsnation (LIEBLING-1)
   *
   * Die Fraktion kommt aus zwei möglichen Quellen:
   *  - `optionen.fraktion`/`optionen.fraktionen` (die ausdrückliche Wahl dieses
   *    Aufrufers — sie ERSETZT die Partieangabe), oder
   *  - `partie.eigener.fraktion`/`fraktionen` (die Fraktion der eigenen Plätze
   *    aus `MatchStats#zusammenfassung`).
   *
   * Mehrere eigene Plätze können verschiedene Fraktionen tragen; dann verbucht
   * das Profil JEDE gespielte Nation genau einmal je Partie (dedupliziert).
   * Fehlt die Angabe, passiert nichts — alte Aufrufer, Altreplays und alte
   * Profile verhalten sich unverändert.
   *
   * @param {object} partie - aus `MatchStats#zusammenfassung(eigenerSpielerId)`
   * @param {{fraktion?: string|null, fraktionen?: string[]}} [optionen]
   * @returns {this}
   */
  merge(partie, optionen = {}) {
    const eigener = partie?.eigener;
    // Ohne eigene Kennzahlen gibt es nichts zu verbuchen — eine Partie ohne
    // eigenen Zug (Zuschauer, sofortiges Ende) verändert das Profil nicht.
    if (!eigener) return this;

    const fraktionen = new Set();
    /*
     * Eine ausdrückliche Wahl ersetzt die Partieangabe, sie ergänzt sie nicht:
     * Wer beim Verbuchen „diese Fraktion" sagt, meint genau diese. Sonst zählte
     * ein Aufrufer, der die falsch aufgelöste Partieangabe korrigieren will,
     * beide Nationen.
     */
    const ausdruecklich = typeof optionen.fraktion === 'string' && optionen.fraktion;
    const ausdruecklicheListe = Array.isArray(optionen.fraktionen) && optionen.fraktionen.length > 0;
    if (ausdruecklich) fraktionen.add(optionen.fraktion);
    if (ausdruecklicheListe) {
      for (const f of optionen.fraktionen) if (typeof f === 'string' && f) fraktionen.add(f);
    }
    if (!ausdruecklich && !ausdruecklicheListe) {
      if (typeof eigener.fraktion === 'string' && eigener.fraktion) fraktionen.add(eigener.fraktion);
      if (Array.isArray(eigener.fraktionen)) {
        for (const f of eigener.fraktionen) if (typeof f === 'string' && f) fraktionen.add(f);
      }
    }
    for (const fraktion of fraktionen) this.spieleMit(fraktion);

    this.partien += 1;
    this.schuesse += eigener.schuesse;
    this.treffer += eigener.treffer;
    this.schaden += eigener.schaden;
    this.absorbierterSchaden += eigener.absorbierterSchaden;
    this.zuege += eigener.zuege;
    this.kills += eigener.kills ?? 0;
    this.spielzeitSekunden += partie.dauerSekunden ?? 0;

    if (eigener.sieg === true) {
      this.siege += 1;
      this.serie = this.serie >= 0 ? this.serie + 1 : 1;
    } else if (eigener.sieg === false) {
      this.niederlagen += 1;
      this.serie = this.serie <= 0 ? this.serie - 1 : -1;
    }
    // Beste Serie: nur die Siegesserie zählt, nicht die Niederlagenserie.
    if (this.serie > this.serieRekord) this.serieRekord = this.serie;

    return this;
  }

  /**
   * Trägt erreichte Erfolge ein.
   *
   * @param {Iterable<string>} kennungen
   * @returns {string[]} die NEU hinzugekommenen (für die Meldung)
   */
  verbucheErfolge(kennungen) {
    const neu = [];
    for (const id of kennungen ?? []) {
      if (typeof id !== 'string' || this.erfolge.has(id)) continue;
      this.erfolge.add(id);
      neu.push(id);
    }
    return neu;
  }

  /** Verbucht die Fraktion einer Partie (für die Lieblingsnation). */
  spieleMit(fraktion) {
    if (!fraktion) return this;
    this.fraktionen.set(fraktion, (this.fraktionen.get(fraktion) ?? 0) + 1);
    return this;
  }

  /** Verbucht die in einer Partie benutzten Waffen. */
  benutzeWaffen(zaehler) {
    if (!zaehler) return this;
    for (const [waffe, anzahl] of zaehler) {
      this.waffen.set(waffe, (this.waffen.get(waffe) ?? 0) + anzahl);
    }
    return this;
  }

  /** Trefferquote über alle Partien (0..1) oder `null`. */
  get trefferquote() {
    return this.schuesse > 0 ? this.treffer / this.schuesse : null;
  }

  /** Schaden je Minute über die gesamte Spielzeit. */
  get schadenProMinute() {
    return this.spielzeitSekunden > 0
      ? Math.round(this.schaden / (this.spielzeitSekunden / 60))
      : 0;
  }

  /** Siegquote (0..1) oder `null`, wenn noch nicht gespielt. */
  get siegquote() {
    return this.partien > 0 ? this.siege / this.partien : null;
  }

  /** Häufigste Waffe über alle Partien. */
  get lieblingswaffe() {
    return lieblingswaffe(this.waffen);
  }

  /** Häufigste Fraktion über alle Partien. */
  get lieblingsfraktion() {
    if (this.fraktionen.size === 0) return null;
    let beste = null;
    let besterWert = -1;
    for (const [fraktion, anzahl] of [...this.fraktionen.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      if (anzahl > besterWert) { beste = fraktion; besterWert = anzahl; }
    }
    return { fraktion: beste, partien: besterWert };
  }

  /** Als schlichtes Objekt — für die Speicherung. */
  toJSON() {
    return {
      name: this.name,
      fraktion: this.fraktion,
      partien: this.partien,
      siege: this.siege,
      niederlagen: this.niederlagen,
      serie: this.serie,
      serieRekord: this.serieRekord,
      schuesse: this.schuesse,
      treffer: this.treffer,
      schaden: this.schaden,
      absorbierterSchaden: this.absorbierterSchaden,
      zuege: this.zuege,
      kills: this.kills,
      spielzeitSekunden: Math.round(this.spielzeitSekunden),
      waffen: Object.fromEntries(this.waffen),
      fraktionen: Object.fromEntries(this.fraktionen),
      // Sortiert, damit die gespeicherte Datei bei gleichem Inhalt gleich
      // aussieht (sonst hinge die Reihenfolge an der Einfügung).
      erfolge: [...this.erfolge].sort(),
    };
  }

  static fromJSON(felder) {
    return new PlayerProfile(felder ?? {});
  }
}

/**
 * Menschenlesbare Kennzahlen für die Anzeige.
 *
 * Rechnet die Rohwerte in Text um — Prozent, Minuten, Vorzeichen der Serie. Die
 * Formatierung liegt hier und nicht in der Anzeige, damit alle Anzeigen dieselbe
 * Zahl gleich schreiben.
 */
export function beschreibe(profil) {
  const prozent = wert => (wert === null || wert === undefined ? '—' : `${Math.round(wert * 100)} %`);
  const dauer = sekunden => {
    if (!sekunden || sekunden < 1) return '0 s';
    const minuten = Math.floor(sekunden / 60);
    const rest = Math.round(sekunden % 60);
    return minuten > 0 ? `${minuten} min ${rest} s` : `${rest} s`;
  };
  const waffe = profil.lieblingswaffe;
  const fraktion = profil.lieblingsfraktion;
  return {
    partien: String(profil.partien),
    bilanz: `${profil.siege} S / ${profil.niederlagen} N`,
    siegquote: prozent(profil.siegquote),
    serie: profil.serie === 0 ? '—'
      : (profil.serie > 0 ? `${profil.serie} Siege in Folge` : `${-profil.serie} Niederlagen in Folge`),
    besteSerie: `${profil.serieRekord} Siege`,
    schuesse: String(profil.schuesse),
    trefferquote: prozent(profil.trefferquote),
    schaden: String(profil.schaden),
    kills: String(profil.kills ?? 0),
    schadenProMinute: `${profil.schadenProMinute} / min`,
    spielzeit: dauer(profil.spielzeitSekunden),
    lieblingswaffe: waffe ? `${waffe.waffeId} (${waffe.anzahl}×)` : '—',
    lieblingsfraktion: fraktion ? `${fraktion.fraktion} (${fraktion.partien}×)` : '—',
  };
}

export default { MatchStats, PlayerProfile, lieblingswaffe, beschreibe };
