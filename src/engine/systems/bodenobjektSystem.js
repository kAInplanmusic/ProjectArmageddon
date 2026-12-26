/**
 * Bodenobjekte: Minen (Bodenobjektfassung 2, `config/bodenobjekte.js`).
 *
 * ## Regeln (Auftraggeber, 2026-10-29)
 *
 * - Jede Mine ist sofort scharf — abgeworfen, abgelegt oder liegend vom Kartenaufbau.
 * - Sie löst aus, sobald eine Figur (auch eine eigene, auch der Werfer) in den Auslöseradius kommt.
 * - Je Auslösung entscheidet EINE Zufallszahl aus dem Seed-Zweig `BODENOBJEKTE`: 80 % normale Explosion,
 *   5 % Superexplosion (doppelter Schaden), 15 % Blindgänger (wirkungslos, löst nie wieder aus).
 * - Explosionen lösen Minen in ihrem Wirkradius aus (Kettenreaktion).
 *
 * ## Bauweise
 *
 * Das System hält schlichte Einträge, keine ECS-Entities — wie die Geschütze (`match.js#deployTurret`). Es kennt
 * die Welt nur über die Abfragen `q` und über `world` für die Explosionswirkung (`engine/explosion.js`, dieselbe
 * wie beim Geschoss). Alles läuft in Takten; es gibt weder Wanduhr noch `Math.random`.
 *
 * ## Determinismus
 *
 * Mine nach Kennung aufsteigend, Figur nach Entity-ID aufsteigend, eine Zufallszahl je Auslösung in dieser
 * Reihenfolge. Die Kette arbeitet eine Warteschlange in fester Reihenfolge ab und ist je Takt begrenzt
 * (`MINEN.kettenProTakt`); der Rest bleibt als `ausgeloest` markiert und läuft im nächsten Takt weiter.
 *
 * @module BodenobjektSystem
 */
import { liegtRadial, sinkeRadial } from '../planetBoden.js';
import { COMPONENT_SIGNATURES } from '../ecs/world.js';
import { beameZumPortal } from '../portal.js';
import { MINEN, FAESSER, BIOMOBJEKTE, BIOMOBJEKTE_LISTEN, BIOMOBJEKTE_REGELN, biomobjektProfil, BODENOBJEKTE_BREIT_BASIS, BODENOBJEKTE_BREIT_MAX, MINEN_AUSGANG, minenAusgang, PLATTEN, SACKEN } from '../../shared/config/bodenobjekte.js';
import { damageTypeId } from '../damageTypes.js';
import { wendeExplosionAn } from '../explosion.js';
import { freierPlatz } from '../turret.js';
import { treibweg, TREIBEN } from '../../shared/config/biomregeln.js';

/** Herkunft einer Mine (steht im Zustand und im Ereignis, die Anzeige kann sie unterscheiden). */
export const MINEN_ART = Object.freeze({ ABGEWORFEN: 'abgeworfen', ABGELEGT: 'abgelegt', LIEGEND: 'liegend' });

/** Art des Bodenobjekts. */
export const OBJEKT_TYP = Object.freeze({ MINE: 'mine', FASS: 'fass', PLATTE: 'platte' });

export class BodenobjektSystem {
  #rng;
  #world;
  #events;
  #q;
  #faesser;
  #biom;
  #abwurf;
  /** Bodenobjektfassung 11: Objekte ohne Auflage fallen nach. */
  #sacken = false;
  /** Bodenobjektfassung 12: Platten starten auch Ereignis oder Portal. */
  #platten2 = false;
  #faktor = 1;
  #minen = new Map();
  #naechsteId = 1;

  /**
   * @param {object} optionen
   * @param {object} optionen.rng - Seed-Zweig `BODENOBJEKTE`
   * @param {object} optionen.world - ECS-Welt (für Figuren und Explosionswirkung)
   * @param {object} optionen.events - Ereigniswarteschlange des Matches
   * @param {boolean} [optionen.breit=false] - Bodenobjektfassung 6: Zahl und Obergrenzen wachsen mit der Kartenbreite
   * @param {boolean} [optionen.abwurf=false] - Bodenobjektfassung 4: Fässer fallen wie Kisten vom Himmel (`rundenWurf`)
   * @param {boolean} [optionen.faesser=false] - Bodenobjektfassung 3: liegende Fässer und Explosionsketten über Fässer
   * @param {object} optionen.q - Abfragen: `breite`, `surfaceYAt(x)`, `bodenNahe(x, y)`, `waterLevelAt(x, y)`,
   *   `startplaetze()` → [{x, y}] (Mindestabstand zu liegenden Minen)
   */
  /** Bodenobjektfassung 10: Druckplatten liegen und lösen aus. */
  #platten = false;

  /** Bodenobjektfassung 14: Objektvielfalt je Biom — Listen, Eigenschaften (`hp`, `beweglich`, `brennbar`, `baum`) und Varianten. */
  #biom4 = false;

  /** Biomregel 21 (TODO 2.12a): geworfene Minen und abgelegte Fässer suchen ihren Platz radial um die Kartenmitte. */
  #rundum2 = false;

  constructor({ rng, world, events, q, faesser = false, abwurf = false, biom = null, breit = false, biomobjekte = BIOMOBJEKTE, platten = false, sacken = false, platten2 = false, biom4 = false, rundum2 = false }) {
    this.#platten = platten;
    this.#platten2 = platten2;
    this.#sacken = sacken;
    this.#biom4 = biom4;
    this.#rundum2 = rundum2;
    // Bodenobjektfassung 6: auf breiter Karte wachsen Zahl und Obergrenzen der Bodenobjekte mit der Breite (Faktor Breite/2560, 1 bis 2,5);
    // bis 2560 px Breite ist der Faktor 1 und der Zufallsstrom identisch zur Fassung 5.
    this.#faktor = breit ? Math.max(1, Math.min(BODENOBJEKTE_BREIT_MAX, q.breite / BODENOBJEKTE_BREIT_BASIS)) : 1;
    this.#faesser = faesser;
    this.#biom = Object.hasOwn(biomobjekte, biom) ? biom : null; // Bodenobjektfassung 7: `biomobjekte` enthält auch BIOMOBJEKTE_2
    this.#abwurf = abwurf;
    this.#rng = rng;
    this.#world = world;
    this.#events = events;
    this.#q = q;
  }

  get anzahl() { return this.#minen.size; }

  /**
   * Die Mine der Waffenfassung 12: vor die Figur legen oder weiter weg werfen (Entfernung nach der Kraft).
   *
   * Entfernung = `kraft * MINEN.wurfWeite`, mindestens `MINEN.ablegeAbstand` und höchstens `MINEN.wurfMax`. Sie ist
   * größer als der Auslöseradius, damit „ablegen“ nicht „sich selbst sprengen“ heißt. Der Ort ist der Boden an dieser Stelle
   * (freier, trockener Platz in der Nähe, wie beim Geschütz); es gibt keine Flugbahn.
   *
   * @param {number} figurX
   * @param {number} figurY
   * @param {number} seite - −1 links, 1 rechts
   * @param {number} kraft - Schusskraft in Punkten (0 bis 100)
   * @returns {object|null} der Eintrag, `null` ohne freien Platz oder bei voller Karte
   */
  wirf(figurX, figurY, seite, kraft, { ownerId = null, teamId = null } = {}) {
    const abstand = Math.min(MINEN.wurfMax, Math.max(MINEN.ablegeAbstand, (Number(kraft) || 0) * MINEN.wurfWeite));
    const platz = freierPlatz({
      breite: this.#q.breite,
      surfaceYAt: x => this.#q.surfaceYAt(x),
      bodenNahe: (x, y) => this.#q.bodenNahe(x, y),
      waterLevelAt: (x, y) => this.#q.waterLevelAt(x, y),
      planetPunkt: this.#rundum2 ? this.#q.planetPunkt ?? null : null, // Biomregel 21: geworfene Minen radial (TODO 2.12a)
      planetNahe: this.#q.planetNahe ?? null, // Biomregel 24
    }, figurX, figurY, (seite < 0 ? -1 : 1) * abstand);
    if (!platz) return null;
    return this.lege(platz.x, platz.y, {
      ownerId, teamId, art: abstand > MINEN.ablegeAbstand ? MINEN_ART.ABGEWORFEN : MINEN_ART.ABGELEGT,
    });
  }

  /**
   * Waffenfassung 22: Wurfmine / Wurffass bleiben dort liegen, wo das Geschoss aufgeprallt ist (freier trockener Platz in der Nähe,
   * dieselbe Platzsuche wie `wirf`). Ohne Platz (Wasser, Fels ringsum) oder bei voller Karte entsteht nichts.
   *
   * @returns {object|null}
   */
  setzeAn(x, y, { typ = OBJEKT_TYP.MINE, ownerId = null, teamId = null } = {}) {
    if (typ === OBJEKT_TYP.FASS && !this.#faesser) return null;
    const platz = freierPlatz({
      breite: this.#q.breite,
      surfaceYAt: px => this.#q.surfaceYAt(px),
      bodenNahe: (px, py) => this.#q.bodenNahe(px, py),
      waterLevelAt: (px, py) => this.#q.waterLevelAt(px, py),
      planetPunkt: this.#rundum2 ? this.#q.planetPunkt ?? null : null, // Biomregel 21: abgelegte Fässer radial (TODO 2.12a)
      planetNahe: this.#q.planetNahe ?? null, // Biomregel 24
    }, x, y);
    return platz ? this.lege(platz.x, platz.y, { ownerId, teamId, art: MINEN_ART.ABGEWORFEN, typ }) : null;
  }

  /** Zustand für Anzeige, Hash und Netz: feste Reihenfolge (Kennung aufsteigend), nur Zahlen und Kennworte. */
  snapshot() {
    return [...this.#minen.values()]
      .sort((a, b) => a.id - b.id)
      .map(m => ({
        ...(m.biomobjekt ? { biomobjekt: m.biomobjekt } : {}),
        // Bodenobjektfassung 14: nur wenn die Instanz sie hat — die älteren Fassungen bleiben bitgleich.
        ...(m.variante !== undefined ? { variante: m.variante } : {}),
        ...(m.hp !== undefined ? { hp: m.hp } : {}),
        ...(m.brennt > 0 ? { brennt: m.brennt } : {}),
        id: m.id, typ: m.typ, x: m.x, y: m.y, ownerId: m.ownerId, teamId: m.teamId, art: m.art,
        blindgaenger: m.blindgaenger, ausgeloest: m.ausgeloest, fallend: Boolean(m.fallend),
      }));
  }

  /**
   * Legt eine Mine. Sie ist sofort scharf.
   *
   * @returns {object|null} der Eintrag, `null` bei voller Karte
   */
  lege(x, y, { ownerId = null, teamId = null, art = MINEN_ART.ABGELEGT, typ = OBJEKT_TYP.MINE, landetBeiTick = null, biomobjekt = null } = {}) {
    if (this.#minen.size >= MINEN.maximum) return null;
    const mine = {
      id: this.#naechsteId, typ, x: Math.round(x), y: Math.round(y), ownerId, teamId, art,
      blindgaenger: false, ausgeloest: false, fallend: landetBeiTick !== null, landetBeiTick,
    };
    if (typ === OBJEKT_TYP.FASS && this.#biom) {
      if (this.#biom4) {
        // Bodenobjektfassung 14: Objekt aus der Liste des Bioms — der Kartenaufbau nennt es fest (Reihenfolge der Liste),
        // Abwurf und Waffe ziehen aus dem Seed. Die Variante (Größe/Farbe/Form) und die Lebenspunkte kommen aus dem Profil.
        const liste = BIOMOBJEKTE_LISTEN[this.#biom];
        const key = biomobjekt ?? (liste ? liste[this.#rng.nextIntBelow(liste.length)] : this.#biom);
        mine.biomobjekt = key;
        mine.variante = this.#rng.nextIntBelow(BIOMOBJEKTE_REGELN.skalierung.length);
        const profil = biomobjektProfil(key);
        if (profil?.hp !== undefined) mine.hp = profil.hp;
      } else mine.biomobjekt = this.#biom;
    }
    this.#naechsteId += 1;
    this.#minen.set(mine.id, mine);
    if (typ === OBJEKT_TYP.FASS && landetBeiTick !== null) {
      this.#events.emit('fass_abgeworfen', { ...(mine.biomobjekt ? { biomobjekt: mine.biomobjekt } : {}), ...(mine.variante !== undefined ? { variante: mine.variante } : {}), fassId: mine.id, x: mine.x, y: mine.y, flugTicks: FAESSER.flugTicks });
    } else if (typ === OBJEKT_TYP.PLATTE) {
      this.#events.emit('platte_placed', { platteId: mine.id, x: mine.x, y: mine.y });
    } else if (typ === OBJEKT_TYP.FASS) {
      this.#events.emit('fass_placed', { ...(mine.biomobjekt ? { biomobjekt: mine.biomobjekt } : {}), ...(mine.variante !== undefined ? { variante: mine.variante } : {}), fassId: mine.id, x: mine.x, y: mine.y });
    } else {
      this.#events.emit('mine_placed', {
        mineId: mine.id, x: mine.x, y: mine.y, ownerId, teamId, art,
      });
    }
    return mine;
  }

  /**
   * Eine Explosion irgendwo (Geschoss, Mine, Fass): Objekte, die sie erreicht, lösen mit aus (Kettenreaktion).
   * Aufgerufen von `engine/explosion.js` für JEDE Explosion der Partie. Ein Blindgänger und ein schon ausgelöstes Objekt bleiben unberührt.
   * Fässer lösen nur mit Bodenobjektfassung 3 aus; Minen ab Fassung 2.
   */
  explosionBei(x, y, radius) {
    for (const objekt of this.#minen.values()) {
      if (objekt.blindgaenger || objekt.ausgeloest || objekt.fallend) continue; // ein fliegendes Fass ist nicht sprengbar
      if (objekt.typ === OBJEKT_TYP.PLATTE) continue; // Druckplatten löst nur eine Figur aus (Fassung 10)
      if (objekt.typ === OBJEKT_TYP.FASS && !this.#faesser) continue;
      const reichweite = radius + (objekt.typ === OBJEKT_TYP.FASS ? FAESSER.halbeBreite : 0);
      if (Math.hypot(objekt.x - x, objekt.y - y) > reichweite) continue;
      const profil = this.#biom4 && objekt.biomobjekt ? biomobjektProfil(objekt.biomobjekt) : null;
      if (profil?.hp !== undefined) {
        // Bodenobjektfassung 14, zerstörbar: je erreichte Explosionsreichweite ein Lebenspunkt; ohne `schaden`
        // löst das Objekt nicht aus, es geht höchstens weg.
        objekt.hp -= 1;
        if (objekt.hp <= 0) this.#zerstoere(objekt, 'explosion');
        else if (profil.beweglich) this.#schiebe(objekt, x);
        continue;
      }
      if (profil?.beweglich) this.#schiebe(objekt, x);
      if (profil && profil.schaden === undefined) continue; // unzerstörbar, ohne Wirkung: bleibt liegen
      objekt.ausgeloest = true;
    }
  }

  /**
   * Liegende Minen des Kartenaufbaus: Anzahl und Orte aus dem Seed.
   *
   * Je Mine eine feste Zahl von Ziehungen (`VERSUCHE`), damit der Zufallsstrom unabhängig vom Erfolg gleich
   * viel verbraucht. Abstand zu Startplätzen und untereinander, nur trockener Boden.
   */
  setzeLiegende() {
    const maxN = Math.round(MINEN.liegendMax * this.#faktor);
    const anzahl = Math.round(MINEN.liegendMin * this.#faktor) + this.#rng.nextIntBelow(maxN - Math.round(MINEN.liegendMin * this.#faktor) + 1);
    const VERSUCHE = 12;
    const start = this.#q.startplaetze();
    for (let i = 0; i < anzahl; i += 1) {
      let gesetzt = false;
      for (let versuch = 0; versuch < VERSUCHE; versuch += 1) {
        const zufall = this.#rng.next(); // immer gezogen, auch nach dem Erfolg
        if (gesetzt) continue;
        const x = Math.round(zufall * this.#q.breite);
        const platz = freierPlatz({
          breite: this.#q.breite,
          surfaceYAt: sx => this.#q.surfaceYAt(sx), planetPunkt: this.#q.planetPunkt ?? null,
          bodenNahe: null,
          waterLevelAt: (sx, sy) => this.#q.waterLevelAt(sx, sy),
        }, x, null);
        if (!platz) continue;
        const nahBeiStart = start.some(s => this.#abstand(s, platz) < MINEN.liegendAbstandStart);
        const nahBeiMine = [...this.#minen.values()].some(m => this.#abstand(m, platz) < MINEN.liegendAbstandUntereinander);
        if (nahBeiStart || nahBeiMine) continue;
        if (this.lege(platz.x, platz.y, { art: MINEN_ART.LIEGEND })) gesetzt = true;
      }
    }
    if (this.#faesser) this.#setzeFaesser(start);
    if (this.#platten) this.#setzePlatten(start);
  }

  /** Druckplatten (Fassung 10): wie die liegenden Fässer, mit eigener Anzahl und denselben Abständen. */
  #setzePlatten(start) {
    const anzahl = PLATTEN.liegendMin + this.#rng.nextIntBelow(PLATTEN.liegendMax - PLATTEN.liegendMin + 1);
    for (let i = 0; i < anzahl; i += 1) {
      let gesetzt = false;
      for (let versuch = 0; versuch < 12; versuch += 1) {
        const zufall = this.#rng.next();
        if (gesetzt) continue;
        const platz = freierPlatz({
          breite: this.#q.breite,
          surfaceYAt: sx => this.#q.surfaceYAt(sx), planetPunkt: this.#q.planetPunkt ?? null,
          bodenNahe: null,
          waterLevelAt: (sx, sy) => this.#q.waterLevelAt(sx, sy),
        }, Math.round(zufall * this.#q.breite), null);
        if (!platz) continue;
        if (start.some(s => this.#abstand(s, platz) < MINEN.liegendAbstandStart)) continue;
        if ([...this.#minen.values()].some(m => this.#abstand(m, platz) < MINEN.liegendAbstandUntereinander)) continue;
        if (this.lege(platz.x, platz.y, { art: MINEN_ART.LIEGEND, typ: OBJEKT_TYP.PLATTE })) gesetzt = true;
      }
    }
  }

  /** Eine Druckplatte löst aus (einmal): Wirkung aus dem Seed. */
  #loesePlatteAus(platte, figurId) {
    this.#minen.delete(platte.id);
    const tabelle = this.#platten2 ? PLATTEN.wirkungen12 : PLATTEN.wirkungen;
    const arten = Object.keys(tabelle);
    const summe = arten.reduce((a, k) => a + tabelle[k], 0);
    let rest = this.#rng.next() * summe;
    let wirkung = arten[arten.length - 1];
    for (const k of arten) { rest -= tabelle[k]; if (rest < 0) { wirkung = k; break; } }
    let ereignisArt = null;
    let kisten = 0;
    const knall = (x, y, p) => {
      const damageType = damageTypeId(p === PLATTEN.falle ? 'explosive' : 'physical');
      const material = wendeExplosionAn(this.#world, {
        x, y, damage: p.schaden, blastRadius: p.radius, knockback: p.rueckstoss, terrainDamage: p.gelaendeSchaden,
        owner: null, damageType, weaponId: 'sprengung',
      });
      this.#events.emit('explosion', { x, y, radius: p.radius, damage: p.schaden, owner: null, projectile: null, damageType, material });
    };
    // Fassung 12: Ereignis sofort, Portal beamt die Figur; ohne Ereignissystem oder Portal wird es ein Kistenfund.
    if (wirkung === 'ereignis') { ereignisArt = this.#q.ereignis?.() ?? null; if (!ereignisArt) wirkung = 'kisten'; }
    if (wirkung === 'portal') {
      const portal = this.#q.portal?.() ?? null;
      if (portal) {
        const { von, nach } = beameZumPortal(this.#world, figurId, portal);
        this.#events.emit('portal_sprung', { playerId: figurId, von, nach });
      } else wirkung = 'kisten';
    }
    if (wirkung === 'ereignis' || wirkung === 'portal') { /* erledigt */ } else if (wirkung === 'falle') knall(platte.x, platte.y, PLATTEN.falle);
    else if (wirkung === 'steinschlag') {
      for (const dx of [-1, 0, 1]) {
        const x = Math.round(platte.x + dx * PLATTEN.stein.abstand);
        const y = this.#q.surfaceYAt(x);
        if (Number.isFinite(y)) knall(x, y, PLATTEN.stein);
      }
    } else {
      for (let i = 0; i < PLATTEN.kisten; i += 1) {
        const x = Math.round(platte.x + (i === 0 ? -40 : 40));
        const y = this.#q.surfaceYAt(x);
        if (Number.isFinite(y) && this.#q.legeKiste?.(this.#rng, x, y - 14) != null) kisten += 1;
      }
    }
    this.#events.emit('platte_ausgeloest', { platteId: platte.id, x: platte.x, y: platte.y, wirkung, playerId: figurId, kisten, ...(ereignisArt ? { ereignis: ereignisArt } : {}) });
  }

  /** Liegende Fässer (Bodenobjektfassung 3): wie die liegenden Minen, mit eigener Anzahl und denselben Abständen. */
  #setzeFaesser(start) {
    // Bodenobjektfassung 14: je Biom einmal jedes Objekt seiner Liste (2–4), in Listenreihenfolge; ohne Liste wie bisher.
    const liste = this.#biom4 && this.#biom ? BIOMOBJEKTE_LISTEN[this.#biom] ?? null : null;
    const minF = Math.round((this.#biom ? 1 : FAESSER.liegendMin) * this.#faktor);
    const anzahl = liste ? liste.length : minF + this.#rng.nextIntBelow(Math.round(FAESSER.liegendMax * this.#faktor) - Math.round(FAESSER.liegendMin * this.#faktor) + 1);
    const VERSUCHE = 12;
    for (let i = 0; i < anzahl; i += 1) {
      let gesetzt = false;
      for (let versuch = 0; versuch < VERSUCHE; versuch += 1) {
        const zufall = this.#rng.next();
        if (gesetzt) continue;
        const platz = freierPlatz({
          breite: this.#q.breite,
          surfaceYAt: sx => this.#q.surfaceYAt(sx), planetPunkt: this.#q.planetPunkt ?? null,
          bodenNahe: null,
          waterLevelAt: (sx, sy) => this.#q.waterLevelAt(sx, sy),
        }, Math.round(zufall * this.#q.breite), null);
        if (!platz) continue;
        const nahBeiStart = start.some(s => this.#abstand(s, platz) < MINEN.liegendAbstandStart);
        const nahBeiAnderem = [...this.#minen.values()].some(m => this.#abstand(m, platz) < MINEN.liegendAbstandUntereinander);
        if (nahBeiStart || nahBeiAnderem) continue;
        if (this.lege(platz.x, platz.y, { art: MINEN_ART.LIEGEND, typ: OBJEKT_TYP.FASS, ...(liste ? { biomobjekt: liste[i] } : {}) })) gesetzt = true;
      }
    }
  }

  /**
   * Abwurf (Bodenobjektfassung 4): je Runde mit `FAESSER.abwurfChance` fällt ein Fass wie eine Kiste vom Himmel.
   * Aufgerufen zum Rundenbeginn. Der Landeplatz steht sofort fest (freier, trockener Boden); bis zur Landung
   * (`FAESSER.flugTicks`) ist das Fass nicht sprengbar. Zwei Ziehungen je Runde, unabhängig vom Erfolg (fester Zufallsstrom).
   */
  rundenWurf() {
    if (!this.#abwurf) return;
    const chance = this.#rng.next();
    const zufallX = this.#rng.next();
    if (chance >= FAESSER.abwurfChance) return;
    if ([...this.#minen.values()].filter(o => o.typ === OBJEKT_TYP.FASS).length >= Math.round(FAESSER.maximum * this.#faktor)) return;
    const links = FAESSER.abwurfRand;
    const x = Math.round(links + zufallX * (this.#q.breite - 2 * links));
    const platz = freierPlatz({
      breite: this.#q.breite,
      surfaceYAt: sx => this.#q.surfaceYAt(sx), planetPunkt: this.#q.planetPunkt ?? null,
      bodenNahe: null,
      waterLevelAt: (sx, sy) => this.#q.waterLevelAt(sx, sy),
    }, x, null);
    if (!platz) return;
    this.lege(platz.x, platz.y, {
      art: MINEN_ART.LIEGEND, typ: OBJEKT_TYP.FASS, landetBeiTick: this.#world.tickCount + FAESSER.flugTicks,
    });
  }

  /** Fassung 11: Liegt unter dem Objekt in `SACKEN.stuetze` px kein Boden, fällt es bis zu `SACKEN.tempo` px; aus der Karte gefallen = weg. */
  #sackeNach() {
    const fest = (x, y) => this.#q.isSolid(Math.round(x), Math.round(y));
    const liegt = (o, y) => { for (let r = 1; r <= SACKEN.stuetze; r += 1) if (fest(o.x, y + r)) return true; return false; };
    for (const o of this.#sortierte()) {
      if (o.fallend) continue;
      let y = o.y;
      for (let s = 0; s < SACKEN.tempo && !liegt(o, y); s += 1) y += 1;
      if (y === o.y) {
        // Gelandet: dem Online-Client die neue Lage melden (er kennt die Objekte nur aus Startstand und Ereignissen).
        if (o.sackt) { o.sackt = false; this.#events.emit('bodenobjekt_sackt', { id: o.id, x: o.x, y: o.y }); }
        continue;
      }
      if (y >= (this.#q.hoehe ?? Infinity)) { this.#minen.delete(o.id); this.#events.emit('bodenobjekt_sackt', { id: o.id, weg: true }); continue; }
      o.y = y;
      o.sackt = true;
    }
  }

  /** Biomregel 24: wie `#sackeNach`, aber zur Kartenmitte. */
  #sackeRadial() {
    const { terrain, zentrum } = this.#q;
    for (const o of this.#sortierte()) {
      if (o.fallend) continue;
      if (!o.sackt && liegtRadial(terrain, zentrum, o.x, o.y, SACKEN.stuetze + 1)) continue;
      const p = sinkeRadial(terrain, zentrum, o.x, o.y, SACKEN.stuetze - 2, SACKEN.tempo);
      o.x = p.x;
      o.y = p.y;
      o.sackt = !p.liegt;
      if (p.liegt) this.#events.emit('bodenobjekt_sackt', { id: o.id, x: o.x, y: o.y });
    }
  }

  /** Abstand für die Platzregeln: waagrecht wie bisher, auf dem Planeten (Biomregel 15) die echte Entfernung. */
  #abstand(a, b) {
    if (!this.#q.planetPunkt) return Math.abs(a.x - b.x);
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /** Ein Takt: Landungen, dann Figuren im Auslöseradius; die Kette läuft in fester Reihenfolge ab. */
  update() {
    if (this.#minen.size === 0) return;

    // 0. Abgeworfene Fässer, deren Flugzeit um ist, stehen jetzt (sprengbar ab diesem Takt).
    for (const objekt of this.#sortierte()) {
      if (objekt.fallend && this.#world.tickCount >= objekt.landetBeiTick) {
        objekt.fallend = false;
        this.#events.emit('fass_gelandet', { fassId: objekt.id, x: objekt.x, y: objekt.y });
      }
    }

    // 0b. Biomregel Treiben (Fassung 6): liegende Objekte im Wasser wandern seitlich mit der Strömung (Kennung aufsteigend).
    if (this.#world.services?.match?.wasserTreiben) {
      for (const objekt of this.#sortierte()) {
        if (objekt.fallend || objekt.ausgeloest || objekt.blindgaenger) continue;
        const px = objekt.px ?? objekt.x;
        const weg = treibweg(this.#world.services, px, objekt.y, TREIBEN.treibenBoden);
        if (weg !== 0) { objekt.px = px + weg; objekt.x = Math.round(objekt.px); }
      }
    }

    // 0c. Fassung 11: Objekte ohne Auflage sacken nach (Kennung aufsteigend; nicht auf Planeten).
    if (this.#sacken && this.#q.zentrum) this.#sackeRadial(); // Biomregel 24: zur Mitte
    else if (this.#sacken && !this.#q.planetPunkt && this.#q.isSolid) this.#sackeNach();

    // 0d. Bodenobjektfassung 14: brennbare Objekte fangen am brennenden Boden Feuer, brennen `brandTicks` und sind dann
    // weg (explosiv: sie gehen in Flammen auf; die Kette in Stufe 2 sprengt sie im selben Takt).
    if (this.#biom4) this.#brenneMit();

    // 1. Neue Auslösungen durch Figuren (Mine nach Kennung, Figur nach Entity-ID).
    const figuren = this.#figuren();
    if (figuren.length > 0) {
      for (const mine of this.#sortierte()) {
        if (mine.typ === OBJEKT_TYP.PLATTE) {
          const figur = figuren.find(f => Math.abs(f.x - mine.x) <= PLATTEN.ausloeseX && Math.abs(f.y - mine.y) <= PLATTEN.ausloeseY);
          if (figur && this.#minen.has(mine.id)) this.#loesePlatteAus(mine, figur.id);
          continue;
        }
        if (mine.typ === OBJEKT_TYP.FASS || mine.blindgaenger || mine.ausgeloest) continue; // Fässer lösen nur durch Explosionen aus
        const r = MINEN.ausloeseRadius;
        if (figuren.some(f => Math.abs(f.x - mine.x) <= r && Math.abs(f.y - mine.y) <= r)) mine.ausgeloest = true;
      }
    }

    // 2. Warteschlange abarbeiten (auch Reste aus dem vorigen Takt), höchstens `kettenProTakt` Auslösungen.
    let bearbeitet = 0;
    for (;;) {
      const naechste = this.#sortierte().find(m => m.ausgeloest && !m.blindgaenger);
      if (!naechste || bearbeitet >= MINEN.kettenProTakt) break;
      this.#ausloesen(naechste);
      bearbeitet += 1;
    }
  }

  #sortierte() {
    return [...this.#minen.values()].sort((a, b) => a.id - b.id);
  }

  #figuren() {
    const welt = this.#world;
    const ids = welt.getEntitiesBySignature(COMPONENT_SIGNATURES.POSITION | COMPONENT_SIGNATURES.HEALTH);
    return [...ids].sort((a, b) => a - b)
      .filter(id => welt.isActive(id) && (welt.getComponent(id, 'Health', 'current') || 0) > 0)
      .map(id => ({ id, x: welt.getComponent(id, 'Position', 'x') || 0, y: welt.getComponent(id, 'Position', 'y') || 0 }));
  }

  /** Eine Auslösung: Ausgang würfeln, Blindgänger markieren oder explodieren lassen und die Kette weitergeben. */
  #ausloesen(mine) {
    if (mine.typ === OBJEKT_TYP.FASS) { this.#sprengeFass(mine); return; }
    const ausgang = minenAusgang(this.#rng.next());
    if (ausgang === MINEN_AUSGANG.BLINDGAENGER) {
      mine.blindgaenger = true;
      mine.ausgeloest = false;
      this.#events.emit('mine_dud', { mineId: mine.id, x: mine.x, y: mine.y });
      return;
    }
    this.#minen.delete(mine.id);
    const faktor = ausgang === MINEN_AUSGANG.SUPER ? MINEN.superFaktor : 1;
    const damage = MINEN.schaden * faktor;
    const damageType = damageTypeId(MINEN.schadensart);
    const material = wendeExplosionAn(this.#world, {
      x: mine.x, y: mine.y, damage, blastRadius: MINEN.radius, knockback: MINEN.rueckstoss,
      terrainDamage: MINEN.gelaendeSchaden, owner: mine.ownerId, damageType,
      // Zerstörungscharakter „Sprengung“ (kein Katalogindex).
      weaponId: 'sprengung',
    });
    this.#events.emit('mine_exploded', {
      mineId: mine.id, x: mine.x, y: mine.y, ausgang, ownerId: mine.ownerId, teamId: mine.teamId,
    });
    this.#events.emit('explosion', {
      x: mine.x, y: mine.y, radius: MINEN.radius, damage, owner: mine.ownerId, projectile: null, damageType, material,
    });
    // Die Kette (Minen und Fässer im Wirkradius) läuft über `explosionBei`, das `wendeExplosionAn` für jede Explosion aufruft.
  }

  /**
   * Bodenobjektfassung 14: ein brennbares Objekt zündet, solange die Zelle darunter brennt; nach `brandTicks` ist es
   * weg — ein explosives Objekt geht in Flammen auf und läuft über die Kette weiter. Reihenfolge wie immer nach Kennung.
   */
  #brenneMit() {
    for (const objekt of this.#sortierte()) {
      if (objekt.typ !== OBJEKT_TYP.FASS || objekt.fallend || objekt.ausgeloest) continue;
      const profil = objekt.biomobjekt ? biomobjektProfil(objekt.biomobjekt) : null;
      if (!profil?.brennbar) continue;
      if (objekt.brennt > 0) {
        objekt.brennt -= 1;
        if (objekt.brennt <= 0) {
          if (profil.schaden !== undefined) objekt.ausgeloest = true;
          else this.#zerstoere(objekt, 'feuer');
        }
        continue;
      }
      if (this.#q.feuerBrennt?.(objekt.x, objekt.y)) {
        objekt.brennt = BIOMOBJEKTE_REGELN.brandTicks;
        this.#events.emit('objekt_brennt', { id: objekt.id, brennt: objekt.brennt });
      }
    }
  }

  /**
   * Bodenobjektfassung 14: ein Objekt ist weg (Explosion oder Feuer). Bäume fallen um — Richtung aus dem Seed
   * (`BODENOBJEKTE`-Zweig), damit zwei Rechner dasselbe Melden.
   */
  #zerstoere(objekt, grund) {
    this.#minen.delete(objekt.id);
    const profil = objekt.biomobjekt ? biomobjektProfil(objekt.biomobjekt) : null;
    const baum = profil?.baum ? 1 : 0;
    const richtung = baum ? (this.#rng.next() < 0.5 ? -1 : 1) : 0;
    this.#events.emit('objekt_zerstoert', {
      id: objekt.id, x: objekt.x, y: objekt.y, ...(objekt.biomobjekt ? { objekt: objekt.biomobjekt } : {}),
      grund, baum, richtung, ...(objekt.variante !== undefined ? { variante: objekt.variante } : {}),
    });
  }

  /** Bodenobjektfassung 14, beweglich: eine Explosion schiebt das Objekt `schub` px zurück — nicht in den Fels. */
  #schiebe(objekt, vonX) {
    const richtung = Math.sign(objekt.x - vonX);
    if (richtung === 0) return;
    const neu = Math.round(objekt.x + richtung * BIOMOBJEKTE_REGELN.schub);
    if (this.#q.isSolid?.(neu, objekt.y)) return;
    objekt.x = neu;
    objekt.px = neu;
    this.#events.emit('objekt_bewegt', { id: objekt.id, x: objekt.x, y: objekt.y });
  }

  /**
   * Tsunami (TODO 2.13c): Fässer und Minen mit der Welle werfen — `strecke` px in
   * `richtung` (−1 oder 1), waagerecht und nur wenn das Ziel frei ist, wie `#schiebe`.
   * Druckplatten bleiben liegen. Meldet je Wechsel `objekt_bewegt`.
   *
   * @param {number} richtung −1 oder 1
   * @param {number} strecke Strecke in Pixeln
   * @param {(x: number) => boolean} [nahe] Filter auf Objektpositionen (z. B. Wasserreichweite)
   * @returns {Array<{id: number, von: {x: number, y: number}, nach: {x: number, y: number}}>} die Wege
   */
  weheFaesserUndMinen(richtung, strecke, nahe = null) {
    const wege = [];
    if ((richtung !== -1 && richtung !== 1) || !(strecke > 0)) return wege;
    for (const objekt of this.#sortierte()) {
      if (objekt.typ !== OBJEKT_TYP.FASS && objekt.typ !== OBJEKT_TYP.MINE) continue;
      if (nahe && !nahe(objekt.x)) continue;
      const von = { x: objekt.x, y: objekt.y };
      const neu = Math.round(objekt.x + richtung * strecke);
      if (neu === von.x || this.#q.isSolid?.(neu, objekt.y)) continue;
      objekt.x = neu;
      objekt.px = neu;
      this.#events.emit('objekt_bewegt', { id: objekt.id, x: objekt.x, y: objekt.y });
      wege.push({ id: objekt.id, von, nach: { x: neu, y: objekt.y } });
    }
    return wege;
  }

  /** Ein Fass explodiert: immer, ohne Zufall; löst Nachbarn über `explosionBei` aus. */
  #sprengeFass(fass) {
    this.#minen.delete(fass.id);
    const profil = biomobjektProfil(fass.biomobjekt) ?? FAESSER; // nur gelegt, wenn die Fassung das Objekt kennt
    const damageType = damageTypeId(profil.schadensart);
    const material = wendeExplosionAn(this.#world, {
      x: fass.x, y: fass.y, damage: profil.schaden, blastRadius: profil.radius, knockback: profil.rueckstoss,
      terrainDamage: profil.gelaendeSchaden, owner: null, damageType, weaponId: 'sprengung',
    });
    this.#events.emit('fass_exploded', { ...(fass.biomobjekt ? { biomobjekt: fass.biomobjekt } : {}), fassId: fass.id, x: fass.x, y: fass.y });
    this.#events.emit('explosion', {
      x: fass.x, y: fass.y, radius: profil.radius, damage: profil.schaden, owner: null, projectile: null, damageType, material,
    });
  }
}

export default BodenobjektSystem;
