/**
 * FeuerSystem: Brand, Lava und die Eskalation des Weltuntergangs (`config.feuer` 2, `config/feuer.js`).
 *
 * ## Zustand
 *
 * Alles liegt auf dem Gitter der Stoffkarte (Zellen zu 8 px, `shared/stoffkarte.js`); die Stoffkarte
 * selbst bleibt unverändert (ihr Hash wird mit dem Client verglichen). Was sich ändert, steht in
 * `karte.ueber` (Überlagerung: Kennung + 1, 0 = keine): ausgebrannte Zellen werden Asche, erstarrte
 * Lava Basalt oder Obsidian. `stoffAm` liest die Überlagerung zuerst.
 *
 *   - `#brennt`  Zelle → `{rest, luft}`; `luft` = Flamme ohne Brennstoff (Flammenwand)
 *   - `#nass`    Zelle → Restschritte, in denen sie nicht brennt
 *   - `#lava`    Zelle → `{alter, leben, fliessen, ruhe}`
 *
 * ## Zufall und Reihenfolge
 *
 * Nur der Seed-Zweig `FEUER` (`rng`); Karten (`Map`) laufen in Einfügereihenfolge, jede Ziehung hängt an
 * einer festen Stelle. Der Takt ist der Tick des Systems, nicht die Uhr.
 *
 * ## Netz
 *
 * Es gehen nur Änderungen als kurze Zellenlisten (`feuer_schritt`, `feuer_lava`, `lava_erstarrt`) und
 * einzelne Marken (`lava_ausbruch`, `flammenwand`, `ragnarok_riss`) hinaus; der Client baut Flammen, Rauch,
 * Funken und Lavaglühen aus diesen Ereignissen und der Stoffkarte (`client/feuerOptik.js`).
 * Weil Ereignislisten gekappt werden (`maxZellenJeEreignis`) und ein später Beitritt sie nie sah, geht
 * zusätzlich alle ~2 s der ganze sichtbare Stand mit (`sichtStand`, Feld `feuer` der Meldung
 * `terrain_hash`, `shared/feuerStand.js`); der Client ersetzt damit seine Flammen- und Lavazellen.
 *
 * @module FeuerSystem
 */
import { STOFF, STOFF_OEL, stoffById } from '../../shared/config/stoffe.js';
import { FEUER, FEUER_ZELLE as ZELLE, FEUER_ENTFACHT, FEUER_EIS, FEUER_METALL, FEUER_HITZEWAFFE, METALL_SCHMELZEN, feuerfestFaktor } from '../../shared/config/feuer.js';

const METALL = new Set(METALL_SCHMELZEN.stoffe);
import { WET_LEVEL } from '../../shared/config/water.js';
import { ARCHETYPE_IDS } from '../../shared/config/classes.js';
import { geschuetztAm } from '../../shared/stoffkarte.js';
import { damageTypeId } from '../damageTypes.js';

const FEUER_ART = damageTypeId('fire');

/** Nachbarn (dx, dy, Faktor auf die Ausbreitung); oben ist y kleiner. */
const NACHBARN = Object.freeze([
  [0, -1, FEUER.aufwaerts], [-1, 0, 1], [1, 0, 1], [0, 1, 0.6],
  [-1, -1, FEUER.diagonal * FEUER.aufwaerts], [1, -1, FEUER.diagonal * FEUER.aufwaerts],
  [-1, 1, FEUER.diagonal * 0.6], [1, 1, FEUER.diagonal * 0.6],
]);
const VIER = Object.freeze([[0, 1], [-1, 0], [1, 0], [0, -1]]);

const zwischen = (rng, [lo, hi]) => lo + Math.floor(rng.next() * (hi - lo + 1));

export class FeuerSystem {
  #rng;

  #karte;

  #terrain;

  #events;

  #zerstoerung;

  #q;

  #brennt = new Map();

  #nass = new Map();

  #lava = new Map();

  /** Fassung 4: Metallzelle → gesammelte Hitze. */
  #glut = new Map();

  #tick = 0;

  /** Feuerfassung (`config/feuer.js`); ab 3 gefriert Wasser und schmilzt Eis. */
  #fassung;

  #nachsterAusbruch;

  #ragnarokAb = -1;

  #ragnarokZaehler = 0;

  #nachsteRagnarok = 0;

  /**
   * @param {object} o
   * @param {object} o.rng - Seed-Zweig `FEUER`
   * @param {object} o.karte - Stoffkarte
   * @param {object} o.terrain - Kollisionsmaske
   * @param {object} o.events - Ereignispuffer
   * @param {object|null} o.zerstoerung - für Löcher durch Durchbrand und Schmelzen
   * @param {string|null} o.sonderbiom
   * @param {object} o.q - Abfragen: `figuren()`, `waterLevelAt(x,y)`, `surfaceYAt(x)`, `ragnarok()`, `schaden(id,betrag)`, `mali(id)`
   */
  constructor({ rng, karte, terrain, events, zerstoerung = null, sonderbiom = null, q, fassung = FEUER_ENTFACHT }) {
    this.#fassung = fassung;
    this.#rng = rng;
    this.#karte = karte;
    this.#terrain = terrain;
    this.#events = events;
    this.#zerstoerung = zerstoerung;
    this.#q = q;
    this.vulkan = sonderbiom === 'vulkan';
    this.#nachsterAusbruch = FEUER.lava.ersterAusbruch + zwischen(rng, FEUER.lava.pauseTicks);
    if (!karte.ueber) karte.ueber = new Uint8Array(karte.feld.length);
  }

  get signature() { return 0; }

  get brennendeZellen() { return this.#brennt.size; }

  /** Brennt an der Stelle eine Zelle? (Bodenobjektfassung 14: brennbare Objekte fangen Feuer.) */
  brenntBei(x, y) { return this.#brennt.has(this.#zelleAn(x, y)); }

  get lavaZellen() { return this.#lava.size; }

  /** Stand für Werkzeuge und Tests. */
  zustand() {
    return { brennt: [...this.#brennt.keys()], lava: [...this.#lava.keys()], nass: this.#nass.size, glut: [...this.#glut.entries()] };
  }

  /**
   * Sichtbarer Stand für den Online-Abgleich (EREIGNIS-1): brennende Zellen und RUHENDE Lava (`ruhe >= 2`,
   * genau die Zellen, die `feuer_lava.an` meldet), je aufsteigend sortiert. Liest nur: kein Zufall, keine
   * Änderung, der Zustands-Hash bleibt gleich.
   */
  sichtStand() {
    const lava = [];
    for (const [idx, z] of this.#lava) if (z.ruhe >= 2) lava.push(idx);
    return { brennt: [...this.#brennt.keys()].sort((a, b) => a - b), lava: lava.sort((a, b) => a - b) };
  }

  /* ----------------------------------------------------------- Zellen */

  #zelleAn(x, y) {
    const k = this.#karte;
    const gx = Math.floor(x / ZELLE);
    const gy = Math.floor(y / ZELLE);
    if (gx < 0 || gy < 0 || gx >= k.spalten || gy >= k.zeilen) return -1;
    return gy * k.spalten + gx;
  }

  #mitteX(idx) { return (idx % this.#karte.spalten) * ZELLE + ZELLE / 2; }

  #mitteY(idx) { return Math.floor(idx / this.#karte.spalten) * ZELLE + ZELLE / 2; }

  #nachbar(idx, dx, dy) {
    const k = this.#karte;
    const gx = (idx % k.spalten) + dx;
    const gy = Math.floor(idx / k.spalten) + dy;
    if (gx < 0 || gy < 0 || gx >= k.spalten || gy >= k.zeilen) return -1;
    return gy * k.spalten + gx;
  }

  #fest(idx) { return this.#terrain.isSolid(this.#mitteX(idx), this.#mitteY(idx)); }

  #unterWasser(idx) { return this.#q.waterLevelAt(this.#mitteX(idx), this.#mitteY(idx)) >= WET_LEVEL; }

  #stoff(idx) {
    const u = this.#karte.ueber[idx];
    return stoffById(u ? u - 1 : this.#karte.feld[idx]);
  }

  #brennbar(idx) {
    if (idx < 0 || this.#brennt.has(idx) || this.#lava.has(idx) || this.#nass.has(idx)) return false;
    if (geschuetztAm(this.#karte, this.#mitteX(idx), this.#mitteY(idx))) return false;
    // Fassung 18 (Ölteppich): Die Ölschicht auf dem Wasser brennt — weder Boden noch Unterwasser
    // zählen; Waffen-Nässe kann sie nicht tränken (#nass setzt nur auf Überlagerung-frei).
    if (this.#karte.ueber[idx] === STOFF_OEL + 1) return true;
    if (this.#karte.ueber[idx] !== 0 || !stoffById(this.#karte.feld[idx]).brennbar) return false;
    return this.#fest(idx) && !this.#unterWasser(idx);
  }

  #entzuende(idx, neu) {
    if (this.#brennt.size >= FEUER.maxBrennend || !this.#brennbar(idx)) return false;
    this.#brennt.set(idx, { rest: zwischen(this.#rng, FEUER.brenndauer), luft: false });
    neu.push(idx);
    return true;
  }

  /* ----------------------------------------------------------- Einschlag */

  /**
   * Haken der Zerstörung: Ein Waffeneinschlag entzündet (Hitze) oder löscht (Nässe, Kälte).
   * @param {number} x
   * @param {number} y
   * @param {number} radius - Kraterradius vor dem Stoff
   * @param {string} gruppe - Wirkgruppe der Schadensart
   */
  einschlag(x, y, radius, gruppe) {
    if (gruppe !== 'hitze' && gruppe !== 'nass' && gruppe !== 'kaelte') return;
    const reich = gruppe === 'hitze' ? radius * FEUER.einschlagReichweite + ZELLE : radius * FEUER.loeschReichweite + ZELLE;
    const k = this.#karte;
    const gx0 = Math.max(0, Math.floor((x - reich) / ZELLE));
    const gx1 = Math.min(k.spalten - 1, Math.floor((x + reich) / ZELLE));
    const gy0 = Math.max(0, Math.floor((y - reich) / ZELLE));
    const gy1 = Math.min(k.zeilen - 1, Math.floor((y + reich) / ZELLE));
    const neu = [];
    const aus = [];
    for (let gy = gy0; gy <= gy1; gy += 1) {
      for (let gx = gx0; gx <= gx1; gx += 1) {
        const dx = gx * ZELLE + ZELLE / 2 - x;
        const dy = gy * ZELLE + ZELLE / 2 - y;
        if (dx * dx + dy * dy > reich * reich) continue;
        const idx = gy * k.spalten + gx;
        if (gruppe === 'hitze') {
          if (this.#brennbar(idx) && this.#rng.next() < FEUER.entzuendung) this.#entzuende(idx, neu);
          if (this.#fassung >= FEUER_HITZEWAFFE) this.#erhitze(idx, METALL_SCHMELZEN.hitzeWaffe); // Fassung 5: Hitzewaffen erhitzen Metall
        } else {
          if (this.#brennt.delete(idx)) aus.push(idx);
          if (gruppe === 'nass' && this.#karte.ueber[idx] === 0 && stoffById(k.feld[idx]).brennbar) this.#nass.set(idx, FEUER.nassSchritte);
        }
      }
    }
    this.#melde('feuer_schritt', { neu, aus, asche: [] });
    if (this.#fassung >= FEUER_EIS && (gruppe === 'kaelte' || gruppe === 'hitze')) this.#eisUndWasser(x, y, radius, gruppe);
  }

  /**
   * Fassung 3 (TODO 2.12e): Kälte lässt Wasserzellen im Radius gefrieren (festes Gelände, Überlagerung Eis, das Wasser
   * verschwindet), Hitze schmilzt Eis im Radius (Loch und Wasser an seiner Stelle). Deterministisch, ohne Zufall.
   */
  #eisUndWasser(x, y, radius, gruppe) {
    const feld = this.#q.wasser?.() ?? null;
    if (!feld) return;
    const k = this.#karte;
    const reich = radius + ZELLE;
    const gx0 = Math.max(0, Math.floor((x - reich) / ZELLE));
    const gx1 = Math.min(k.spalten - 1, Math.floor((x + reich) / ZELLE));
    const gy0 = Math.max(0, Math.floor((y - reich) / ZELLE));
    const gy1 = Math.min(k.zeilen - 1, Math.floor((y + reich) / ZELLE));
    const s = feld.worldScale;
    const gefroren = [];
    const pixel = [];
    for (let gy = gy0; gy <= gy1; gy += 1) {
      for (let gx = gx0; gx <= gx1; gx += 1) {
        const dx = gx * ZELLE + ZELLE / 2 - x;
        const dy = gy * ZELLE + ZELLE / 2 - y;
        if (dx * dx + dy * dy > reich * reich) continue;
        const idx = gy * k.spalten + gx;
        if (gruppe === 'kaelte') this.#kaelteZelle(idx, feld, gefroren, pixel);
        else if (this.#fest(idx) && this.#stoff(idx).key === 'eis' && this.#zerstoerung) {
          const mx = this.#mitteX(idx);
          const my = this.#mitteY(idx);
          this.#zerstoerung.krater(mx, my, ZELLE * 0.75, 100, 'brand');
          if (!this.#fest(idx)) {
            for (let wy = Math.floor(gy * ZELLE / s); wy < Math.ceil((gy + 1) * ZELLE / s); wy += 1) {
              for (let wx = Math.floor(gx * ZELLE / s); wx < Math.ceil((gx + 1) * ZELLE / s); wx += 1) feld.setLevel(wx, wy, 1);
            }
            feld.wecke?.(mx, my, ZELLE * 2);
            if (k.ueber[idx] === STOFF.EIS + 1) k.ueber[idx] = 0;
            this.#events.emit('feuer_schmilzt', { x: mx, y: my, stoff: 'eis' });
          }
        }
      }
    }
    if (gefroren.length > 0) {
      this.#events.emit('wasser_gefriert', { zellen: gefroren });
      if (pixel.length > 0) {
        this.#terrain.logEintrag(['p', ...pixel]);
        this.#events.emit('terrain_added', { zellen: pixel });
      }
      feld.wecke?.(x, y, reich * 2);
    }
  }

  /**
   * Fassung 18 (TODO 2.13j, Ölteppich): Ölschicht auf die Wasserzellen im Radius legen —
   * Überlagerung auf der Stoffkarte, das Wasser bleibt stehen. Meldet `oelteppich` mit
   * Zellenpaaren `[idx, stoff, ...]` (dieselbe Kodierung wie `wasser_gefriert`).
   *
   * @param {number} x Pixelmitte
   * @param {number} y Pixelmitte
   * @param {number} radius Reichweite in Pixeln
   * @returns {number[]} die belegten Zellen als Paare; leer, wenn keine Wasserzelle erfasst ist
   */
  oelVerteilen(x, y, radius) {
    const k = this.#karte;
    const reich = radius + ZELLE;
    const gx0 = Math.max(0, Math.floor((x - reich) / ZELLE));
    const gx1 = Math.min(k.spalten - 1, Math.floor((x + reich) / ZELLE));
    const gy0 = Math.max(0, Math.floor((y - reich) / ZELLE));
    const gy1 = Math.min(k.zeilen - 1, Math.floor((y + reich) / ZELLE));
    const zellen = [];
    for (let gy = gy0; gy <= gy1; gy += 1) {
      for (let gx = gx0; gx <= gx1; gx += 1) {
        const dx = gx * ZELLE + ZELLE / 2 - x;
        const dy = gy * ZELLE + ZELLE / 2 - y;
        if (dx * dx + dy * dy > reich * reich) continue;
        const idx = gy * k.spalten + gx;
        if (this.#fest(idx) || !this.#unterWasser(idx)) continue;
        if (k.ueber[idx] !== 0) continue;
        k.ueber[idx] = STOFF_OEL + 1;
        zellen.push(idx, STOFF_OEL);
      }
    }
    if (zellen.length > 0) this.#events.emit('oelteppich', { zellen });
    return zellen;
  }

  /**
   * Fassung 18 (TODO 2.13r, Lawine): Schnee auf den festen Boden im Radius legen — nur die
   * oberste Schicht (die Zelle darüber ist Luft), vorhandene Überlagerungen bleiben unberührt.
   * Meldet `schnee_auf_boden` mit Zellenpaaren `[idx, stoff, ...]`.
   *
   * @param {number} x Pixelmitte (Trefferstelle oder Oberfläche)
   * @param {number} y Pixelmitte
   * @param {number} radius Reichweite in Pixeln
   * @returns {number[]} die belegten Zellen als Paare
   */
  schneeVonLawine(x, y, radius) {
    const k = this.#karte;
    const reich = radius + ZELLE;
    const gx0 = Math.max(0, Math.floor((x - reich) / ZELLE));
    const gx1 = Math.min(k.spalten - 1, Math.floor((x + reich) / ZELLE));
    const gy0 = Math.max(0, Math.floor((y - reich) / ZELLE));
    const gy1 = Math.min(k.zeilen - 1, Math.floor((y + reich) / ZELLE));
    const zellen = [];
    for (let gy = gy0; gy <= gy1; gy += 1) {
      for (let gx = gx0; gx <= gx1; gx += 1) {
        const dx = gx * ZELLE + ZELLE / 2 - x;
        const dy = gy * ZELLE + ZELLE / 2 - y;
        if (dx * dx + dy * dy > reich * reich) continue;
        const idx = gy * k.spalten + gx;
        if (!this.#fest(idx) || k.ueber[idx] !== 0) continue;
        if (gy > 0) {
          const ober = idx - k.spalten;
          if (this.#terrain.isSolid(this.#mitteX(ober), this.#mitteY(ober))) continue;
        }
        k.ueber[idx] = STOFF.SCHNEE + 1;
        zellen.push(idx, STOFF.SCHNEE);
      }
    }
    if (zellen.length > 0) this.#events.emit('schnee_auf_boden', { zellen });
    return zellen;
  }

  /**
   * Eine nasse Zelle gefrieren lassen (Kälte, TODO 2.12e): Die Geländepixel der Zelle
   * werden fest, das Wasser der Zelle geht auf 0, die Überlagerung steht auf `eis`.
   * Deterministisch, ohne Zufall; Festes und Trockenes schützt die Methode selbst.
   * Zweiter Aufrufer: `gefriereWasserOberflaeche` (TODO 2.13a).
   *
   * @param {number} idx Zelle der Stoffkarte
   * @param {object} feld Wasserfeld (`wasser()`)
   * @param {number[]} gefroren Sammelliste für `wasser_gefriert` (Paare)
   * @param {number[]} pixel Sammelliste für `terrain_added` (Pixel)
   * @returns {boolean} ob die Zelle gefroren wurde
   */
  #kaelteZelle(idx, feld, gefroren, pixel) {
    if (this.#fest(idx) || !this.#unterWasser(idx)) return false;
    const k = this.#karte;
    const gx = idx % k.spalten;
    const gy = Math.floor(idx / k.spalten);
    const s = feld.worldScale;
    for (let py = gy * ZELLE; py < (gy + 1) * ZELLE; py += 1) {
      for (let px = gx * ZELLE; px < (gx + 1) * ZELLE; px += 1) {
        if (px >= this.#terrain.width || py >= this.#terrain.height || this.#terrain.isSolid(px, py)) continue;
        this.#terrain.setPixel(px, py, true);
        pixel.push(px, py);
      }
    }
    for (let wy = Math.floor(gy * ZELLE / s); wy < Math.ceil((gy + 1) * ZELLE / s); wy += 1) {
      for (let wx = Math.floor(gx * ZELLE / s); wx < Math.ceil((gx + 1) * ZELLE / s); wx += 1) feld.setLevel(wx, wy, 0);
    }
    k.ueber[idx] = STOFF.EIS + 1;
    gefroren.push(idx, STOFF.EIS);
    return true;
  }

  /**
   * Fassung 18 (TODO 2.13a, Blizzard): Schneeschicht über den ganzen offenen Boden —
   * nur die oberste trockene Schicht (Zelle darüber ist Luft und nicht nass),
   * bestehende Überlagerungen bleiben unberührt. Dieselben Bedingungen wie
   * `schneeVonLawine`, nur ohne Radius. Meldet `schnee_auf_boden` mit Zellenpaaren.
   *
   * @returns {number[]} die belegten Zellen als Paare
   */
  schneeVonBlizzard() {
    const k = this.#karte;
    const zellen = [];
    for (let idx = 0; idx < k.ueber.length; idx += 1) {
      if (!this.#fest(idx) || k.ueber[idx] !== 0 || this.#unterWasser(idx)) continue;
      const gy = Math.floor(idx / k.spalten);
      if (gy > 0) {
        const ober = idx - k.spalten;
        if (this.#terrain.isSolid(this.#mitteX(ober), this.#mitteY(ober))) continue;
        if (this.#unterWasser(ober)) continue;
      }
      k.ueber[idx] = STOFF.SCHNEE + 1;
      zellen.push(idx, STOFF.SCHNEE);
    }
    if (zellen.length > 0) this.#events.emit('schnee_auf_boden', { zellen });
    return zellen;
  }

  /**
   * Fassung 18 (TODO 2.13a, Blizzard): Die Wasseroberfläche gefriert — die oberste
   * nasse Zelle jeder Wassersäule wird zu Eis (wie die Kältewaffe, `#kaelteZelle`),
   * das Wasser darunter bleibt flüssig. Meldet `wasser_gefriert` und `terrain_added`
   * und weckt die Wassersimulation im gefrorenen Bereich.
   *
   * @returns {number[]} die gefrorenen Zellen als Paare
   */
  gefriereWasserOberflaeche() {
    const k = this.#karte;
    const feld = this.#q.wasser?.() ?? null;
    if (!feld) return [];
    const gefroren = [];
    const pixel = [];
    // Zweipassig: Die Oberfläche gilt NUR nach dem Zustand VOR dem Gefrieren —
    // sonst friert das Austrocknen der einen Zelle die darunter zur „Oberfläche"
    // und die ganze Säule stürzt wie ein Kartenhaus nach unten weg.
    const oben = [];
    for (let idx = 0; idx < k.ueber.length; idx += 1) {
      if (!this.#unterWasser(idx)) continue;
      const gy = Math.floor(idx / k.spalten);
      if (gy > 0 && this.#unterWasser(idx - k.spalten)) continue; // nur die Oberfläche
      oben.push(idx);
    }
    for (const idx of oben) this.#kaelteZelle(idx, feld, gefroren, pixel);
    if (gefroren.length > 0) {
      this.#events.emit('wasser_gefriert', { zellen: gefroren });
      if (pixel.length > 0) {
        this.#terrain.logEintrag(['p', ...pixel]);
        this.#events.emit('terrain_added', { zellen: pixel });
      }
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      for (let i = 0; i < gefroren.length; i += 2) {
        const cx = (gefroren[i] % k.spalten) * ZELLE + ZELLE / 2;
        const cy = Math.floor(gefroren[i] / k.spalten) * ZELLE + ZELLE / 2;
        x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy);
      }
      feld.wecke?.((x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) / 2 + ZELLE);
    }
    return gefroren;
  }

  #melde(typ, daten) {
    if (typ === 'feuer_schritt' && daten.neu.length + daten.aus.length + daten.asche.length === 0) return;
    const grenze = FEUER.maxZellenJeEreignis;
    if (typ === 'feuer_schritt') {
      for (const feld of ['neu', 'aus', 'asche']) if (daten[feld].length > grenze) daten[feld] = daten[feld].slice(0, grenze);
    }
    this.#events.emit(typ, daten);
  }

  /* ----------------------------------------------------------- Takt */

  /** Ein Tick. */
  update() {
    this.#tick += 1;
    if (this.#tick % FEUER.takt === 0) this.#feuerSchritt();
    if (this.#tick % FEUER.laveTakt === 0) this.#lavaSchritt();
    if (this.vulkan && this.#tick >= this.#nachsterAusbruch) {
      const ort = this.#ausbruchsort(FEUER.lava.abstandZuFiguren);
      this.#nachsterAusbruch = this.#tick + zwischen(this.#rng, FEUER.lava.pauseTicks);
      if (ort !== null) this.#ausbruch(ort, false);
    }
    if (this.#q.ragnarok()) this.#ragnarok();
  }

  #ausbruchsort(abstand) {
    const breite = this.#karte.breite;
    for (let versuch = 0; versuch < 8; versuch += 1) {
      const x = Math.round(breite * (0.08 + 0.84 * this.#rng.next()));
      const y = this.#q.surfaceYAt(x);
      if (!(y > 0) || y >= this.#karte.hoehe - 24) continue;
      if (this.#q.waterLevelAt(x, y - 4) >= WET_LEVEL) continue;
      if (this.#q.figuren().some(f => Math.abs(f.x - x) < abstand)) continue;
      return { x, y };
    }
    return null;
  }

  /* ----------------------------------------------------------- Feuer */

  #feuerSchritt() {
    const neu = [];
    const aus = [];
    const asche = [];
    for (const [idx, n] of this.#nass) {
      if (n <= 1) this.#nass.delete(idx);
      else this.#nass.set(idx, n - 1);
    }
    for (const [idx, z] of [...this.#brennt]) {
      // Fassung 18: Die Ölschicht brennt auf dem Wasser weiter (die Nässe-Regel löscht nur Bodenfeuer).
      if (this.#nass.has(idx) || (!z.luft && this.#unterWasser(idx) && this.#karte.ueber[idx] !== STOFF_OEL + 1)) {
        this.#brennt.delete(idx);
        aus.push(idx);
        continue;
      }
      z.rest -= 1;
      for (const [dx, dy, faktor] of NACHBARN) {
        const n = this.#nachbar(idx, dx, dy);
        if (n >= 0 && this.#brennbar(n) && this.#rng.next() < FEUER.ausbreitung * faktor) this.#entzuende(n, neu);
      }
      if (z.rest > 0) continue;
      this.#brennt.delete(idx);
      if (z.luft) { aus.push(idx); continue; }
      this.#karte.ueber[idx] = STOFF.ASCHE + 1;
      asche.push(idx);
      if (this.#zerstoerung && this.#karte.feld[idx] === STOFF.HOLZ && this.#rng.next() < FEUER.holzDurchbrand) {
        this.#zerstoerung.krater(this.#mitteX(idx), this.#mitteY(idx), FEUER.durchbrandRadius, 100, 'brand');
      }
    }
    this.#melde('feuer_schritt', { neu, aus, asche });
    if (this.#fassung >= FEUER_METALL) this.#metallSchritt();
    this.#verbrenneFiguren();
  }

  #verbrenneFiguren() {
    if (this.#brennt.size === 0 && this.#lava.size === 0) return;
    for (const f of this.#q.figuren()) {
      const hoehen = [f.y + 4, f.y - 6];
      let lava = false;
      let flamme = false;
      for (const hy of hoehen) {
        const idx = this.#zelleAn(f.x, hy);
        if (idx < 0) continue;
        if (this.#lava.has(idx)) lava = true;
        else if (this.#brennt.has(idx)) flamme = true;
      }
      if (!lava && !flamme) continue;
      const betrag = (lava ? FEUER.schadenLava : FEUER.schadenFlamme) * feuerfestFaktor(ARCHETYPE_IDS[f.archetyp ?? 0]);
      this.#q.schaden(f.id, betrag, FEUER_ART);
      this.#q.mali(f.id);
      this.#events.emit('feuer_verbrennt', { playerId: f.id, lava, betrag: Math.round(betrag * 10) / 10, x: Math.round(f.x), y: Math.round(f.y) });
    }
  }

  /* ----------------------------------------------------------- Lava */

  /**
   * Lava-Ausbruch an einem Ort der Oberfläche. `riss`: Ragnarök-Riss (mit Marke für die Optik).
   * @param {{x:number,y:number}} ort
   * @param {boolean} riss
   */
  #ausbruch(ort, riss) {
    const k = this.#karte;
    const n = zwischen(this.#rng, FEUER.lava.ausbruchZellen);
    const gx0 = Math.floor(ort.x / ZELLE);
    const gy0 = Math.max(0, Math.floor(ort.y / ZELLE) - 2);
    let gesetzt = 0;
    for (let i = 0; i < n * 3 && gesetzt < n && this.#lava.size < FEUER.maxLava; i += 1) {
      const gx = gx0 + Math.floor((this.#rng.next() - 0.5) * 5);
      const gy = gy0 - (i >> 2);
      if (gx < 0 || gy < 0 || gx >= k.spalten) continue;
      const idx = gy * k.spalten + gx;
      if (this.#lava.has(idx) || this.#fest(idx)) continue;
      this.#lava.set(idx, { alter: 0, leben: zwischen(this.#rng, FEUER.lava.leben), fliessen: FEUER.lava.fliessen, ruhe: 0 });
      gesetzt += 1;
    }
    this.#events.emit('lava_ausbruch', { x: ort.x, y: ort.y, n: gesetzt, riss });
  }

  #frei(idx) { return idx >= 0 && !this.#lava.has(idx) && !this.#fest(idx); }

  #lavaSchritt() {
    if (this.#lava.size === 0) return;
    const an = [];
    const ab = [];
    for (const [idx, z] of [...this.#lava]) {
      z.alter += 1;
      const unten = this.#nachbar(idx, 0, 1);
      if (unten < 0) { this.#lava.delete(idx); ab.push(idx); continue; }
      if (this.#frei(unten) && this.#unterWasser(unten)) {
        z.leben = 0;
      } else {
        const ziel = this.#fliesseNach(idx, z, unten);
        if (ziel !== idx) {
          this.#lava.delete(idx);
          this.#lava.set(ziel, z);
          if (z.ruhe >= 2) ab.push(idx);
          z.ruhe = 0;
          continue;
        }
      }
      z.ruhe += 1;
      if (z.ruhe === 2) an.push(idx);
      if (z.alter >= z.leben) this.#erstarre(idx, ab);
      else if (z.ruhe > 0 && z.ruhe % FEUER.lava.nachbarIntervall === 0) this.#lavaNachbarn(idx);
    }
    if (an.length + ab.length > 0) this.#events.emit('feuer_lava', { an: an.slice(0, FEUER.maxZellenJeEreignis), ab: ab.slice(0, FEUER.maxZellenJeEreignis) });
  }

  /** Zielzelle der Lava: fallen, diagonal, seitwärts (mit Budget) oder bleiben (= `idx`). */
  #fliesseNach(idx, z, unten) {
    if (this.#frei(unten)) return unten;
    const seiten = this.#rng.next() < 0.5 ? [-1, 1] : [1, -1];
    for (const s of seiten) {
      const d = this.#nachbar(idx, s, 1);
      if (d >= 0 && this.#nachbar(idx, s, 0) >= 0 && this.#frei(d) && this.#frei(this.#nachbar(idx, s, 0))) return d;
    }
    if (z.fliessen > 0) {
      for (const s of seiten) {
        const n = this.#nachbar(idx, s, 0);
        if (n >= 0 && this.#frei(n) && this.#frei(this.#nachbar(n, 0, 1))) { z.fliessen -= 1; return n; }
      }
    }
    return idx;
  }

  /** Ruhende Lava: Schnee und Eis schmelzen, Brennbares fängt Feuer. */
  #lavaNachbarn(idx) {
    const neu = [];
    for (const [dx, dy] of VIER) {
      const n = this.#nachbar(idx, dx, dy);
      if (n < 0) continue;
      if (this.#brennbar(n)) this.#entzuende(n, neu);
      if (this.#fassung >= FEUER_METALL) this.#erhitze(n, METALL_SCHMELZEN.hitzeLava);
      const s = this.#stoff(n);
      if (s.schmelzbar && this.#fest(n) && this.#zerstoerung) {
        this.#zerstoerung.krater(this.#mitteX(n), this.#mitteY(n), 6, 100, 'brand');
        this.#events.emit('feuer_schmilzt', { x: this.#mitteX(n), y: this.#mitteY(n), stoff: s.key });
      }
    }
    this.#melde('feuer_schritt', { neu, aus: [], asche: [] });
  }

  /* ----------------------------------------------------------- Metall (Fassung 4) */

  /** Ist die Zelle festes Metall, das schmelzen kann? */
  #metall(idx) {
    return idx >= 0 && !this.#lava.has(idx) && METALL.has(this.#stoff(idx).key) && this.#fest(idx)
      && !geschuetztAm(this.#karte, this.#mitteX(idx), this.#mitteY(idx));
  }

  /** Hitze in eine Metallzelle; schmilzt sie, wird sie frei und fließt als Lava weiter. */
  #erhitze(idx, betrag) {
    if (!this.#metall(idx)) return;
    const vorher = this.#glut.get(idx)?.hitze ?? 0;
    const hitze = vorher + betrag;
    this.#glut.set(idx, { hitze, frisch: true });
    if (vorher < METALL_SCHMELZEN.glutAb && hitze >= METALL_SCHMELZEN.glutAb) this.#events.emit('metall_glueht', { zellen: [idx] });
    if (hitze >= METALL_SCHMELZEN.schmelzAb) this.#schmelze(idx);
  }

  /** Feuerschritt: Flammen erhitzen Metall in den vier Nachbarzellen; ohne Hitze kühlt Glut um 1 ab. */
  #metallSchritt() {
    for (const z of this.#glut.values()) z.frisch = false;
    for (const idx of [...this.#brennt.keys()]) {
      for (const [dx, dy] of VIER) this.#erhitze(this.#nachbar(idx, dx, dy), METALL_SCHMELZEN.hitzeFlamme);
    }
    const kalt = [];
    for (const [idx, z] of [...this.#glut]) {
      if (z.frisch) continue;
      z.hitze -= 1;
      if (z.hitze <= 0 || !this.#metall(idx)) { this.#glut.delete(idx); kalt.push(idx); }
      else if (z.hitze === METALL_SCHMELZEN.glutAb - 1) kalt.push(idx);
    }
    if (kalt.length > 0) this.#events.emit('metall_kalt', { zellen: kalt.slice(0, FEUER.maxZellenJeEreignis) });
  }

  /** Metall schmilzt: die festen Pixel der Zelle verschwinden (Spaltenläufe `['x', …]`), an ihrer Stelle fließt Lava. */
  #schmelze(idx) {
    const gx = idx % this.#karte.spalten;
    const gy = Math.floor(idx / this.#karte.spalten);
    const runs = [];
    for (let px = gx * ZELLE; px < Math.min(this.#terrain.width, (gx + 1) * ZELLE); px += 1) {
      let y0 = -1;
      for (let py = gy * ZELLE; py <= Math.min(this.#terrain.height, (gy + 1) * ZELLE); py += 1) {
        const fest = py < Math.min(this.#terrain.height, (gy + 1) * ZELLE) && this.#terrain.isSolid(px, py);
        if (fest && y0 < 0) y0 = py;
        if (!fest && y0 >= 0) { runs.push(px, y0, py - 1); y0 = -1; }
      }
    }
    for (let i = 0; i < runs.length; i += 3) for (let py = runs[i + 1]; py <= runs[i + 2]; py += 1) this.#terrain.setPixel(runs[i], py, false);
    this.#glut.delete(idx);
    const x = this.#mitteX(idx);
    const y = this.#mitteY(idx);
    const stoff = this.#stoff(idx).key;
    if (runs.length > 0) {
      this.#terrain.logEintrag(['x', ...runs]);
      this.#events.emit('terrain_removed', { runs, art: 'schmelzen' });
    }
    this.#events.emit('metall_kalt', { zellen: [idx] });
    this.#events.emit('feuer_schmilzt', { x, y, stoff });
    if (this.#lava.size < FEUER.maxLava) {
      this.#lava.set(idx, { alter: 0, leben: zwischen(this.#rng, FEUER.lava.leben), fliessen: FEUER.lava.fliessen, ruhe: 0 });
    }
  }

  #erstarre(idx, ab) {
    const x = this.#mitteX(idx);
    const y = this.#mitteY(idx);
    const r = FEUER.figurRadius;
    if (this.#q.figuren().some(f => Math.abs(f.x - x) < r + ZELLE / 2 && Math.abs(f.y - y) < r + ZELLE)) {
      this.#lava.get(idx).leben += 3;
      return;
    }
    let nahWasser = false;
    for (const [dx, dy] of VIER) {
      const n = this.#nachbar(idx, dx, dy);
      if (n >= 0 && this.#unterWasser(n)) nahWasser = true;
    }
    const stoff = nahWasser ? STOFF.OBSIDIAN : STOFF.BASALT;
    const gx = idx % this.#karte.spalten;
    const gy = Math.floor(idx / this.#karte.spalten);
    const pixel = [];
    for (let py = gy * ZELLE; py < (gy + 1) * ZELLE; py += 1) {
      for (let px = gx * ZELLE; px < (gx + 1) * ZELLE; px += 1) {
        if (px >= this.#terrain.width || py >= this.#terrain.height || this.#terrain.isSolid(px, py)) continue;
        this.#terrain.setPixel(px, py, true);
        pixel.push(px, py);
      }
    }
    this.#lava.delete(idx);
    ab.push(idx);
    this.#karte.ueber[idx] = stoff + 1;
    this.#events.emit('lava_erstarrt', { zellen: [idx, stoff] });
    if (pixel.length > 0) {
      this.#terrain.logEintrag(['p', ...pixel]);
      this.#events.emit('terrain_added', { zellen: pixel });
    }
  }

  /* ----------------------------------------------------------- Ragnarök */

  #ragnarok() {
    if (this.#ragnarokAb < 0) {
      this.#ragnarokAb = this.#tick;
      this.#nachsteRagnarok = this.#tick + zwischen(this.#rng, FEUER.ragnarok.pauseTicks);
      this.#events.emit('ragnarok_beginnt', {});
    }
    if (this.#tick < this.#nachsteRagnarok) return;
    const R = FEUER.ragnarok;
    this.#nachsteRagnarok = this.#tick + Math.max(R.mindestPause, Math.round(zwischen(this.#rng, R.pauseTicks) * R.verkuerzung ** this.#ragnarokZaehler));
    const wand = this.#ragnarokZaehler % 2 === 0;
    this.#ragnarokZaehler += 1;
    const ort = this.#ausbruchsort(R.abstandZuFiguren);
    if (ort === null) return;
    if (wand) this.#flammenwand(ort);
    else this.#ausbruch(ort, true);
  }

  /** Flammenwand: Flammen ohne Brennstoff über einem Streifen der Oberfläche; sie entzünden Brennbares. */
  #flammenwand(ort) {
    const k = this.#karte;
    const breite = zwischen(this.#rng, FEUER.ragnarok.flammenwandBreite);
    const gx0 = Math.floor(ort.x / ZELLE) - (breite >> 1);
    const neu = [];
    for (let i = 0; i < breite; i += 1) {
      const gx = gx0 + i;
      if (gx < 0 || gx >= k.spalten) continue;
      const y = this.#q.surfaceYAt(gx * ZELLE + ZELLE / 2);
      if (!(y > 0)) continue;
      const gy = Math.floor(y / ZELLE) - 1;
      if (gy < 0) continue;
      const idx = gy * k.spalten + gx;
      if (this.#brennt.has(idx) || this.#fest(idx) || this.#brennt.size >= FEUER.maxBrennend) continue;
      this.#brennt.set(idx, { rest: FEUER.ragnarok.flammenwandSchritte, luft: true });
      neu.push(idx);
    }
    this.#events.emit('flammenwand', { x: ort.x, y: ort.y, breite: breite * ZELLE });
    this.#melde('feuer_schritt', { neu, aus: [], asche: [] });
  }
}

export default FeuerSystem;
