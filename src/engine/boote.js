/**
 * Boote (Bodenobjektfassung 13, TODO 2.12f „echte Boote“, Variante 1).
 *
 * Ein Boot ist ein Deck (fest für Figuren, nicht für Geschosse oder Wasser), das auf dem Wasser schwimmt:
 *  - **Schwimmen:** Das Deck liegt `BOOTE.freibord` px über der Wasseroberfläche an der Bootsmitte und folgt ihr um höchstens
 *    `BOOTE.steigen` px je Takt. Ist unter dem Boot kein Wasser (mehr), fällt es, bis der Rumpf auf Fels aufliegt (gestrandet).
 *  - **Treiben:** seitlich mit dem Wind (`wind × BOOTE.wind`) und, wo Biomregel 6 gilt, mit der Strömung; höchstens
 *    `BOOTE.maxTempo` px je Takt. Stößt der Rumpf an Fels, bleibt es stehen.
 *  - **Mitfahren:** Figuren, deren Füße auf dem Deck stehen, werden um denselben Weg verschoben.
 *  - **Zerstören:** Eine Explosion mit Schaden, die das Boot erreicht, zerstört es (`boot_zerstoert`); wer darauf stand, fällt ins Wasser.
 *
 * Die Figurensysteme sehen das Gelände über `figurTerrain` (Gelände plus Decks); Geschosse, Wasser und Zerstörung sehen das
 * echte Gelände. Keine Zufallszahl außer beim Setzen (Seed-Zweig `BOOTE`), feste Reihenfolge (Kennung aufsteigend).
 *
 * @module boote
 */
import { BOOTE } from '../shared/config/bodenobjekte.js';
import { treibweg } from '../shared/config/biomregeln.js';
import { PLAYER_HALF_HEIGHT } from '../shared/config/player.js';

export class BootSystem {
  #boote = [];
  #naechste = 1;
  #q;

  /**
   * @param {object} q - `terrain` (isSolid, width, height), `water` (getLevel, width, height, worldScale), `events`, `world`,
   *   `wind()` → aktueller Windwert, `figuren()` → [{id, x, y}] lebende Figuren
   */
  constructor(q) {
    this.#q = q;
    const terrain = q.terrain;
    const boote = this.#boote;
    /** Gelände für die Figuren: fest, wo Fels ist oder ein Deck liegt. */
    this.figurTerrain = {
      get width() { return terrain.width; },
      get height() { return terrain.height; },
      isSolid: (x, y) => terrain.isSolid(x, y) || boote.some(b => x >= b.x - BOOTE.halb && x <= b.x + BOOTE.halb && y >= b.y && y < b.y + BOOTE.deck),
    };
    q.events?.beobachte?.('explosion', e => this.#explosion(e));
  }

  get anzahl() { return this.#boote.length; }

  /** Zustand für Anzeige, Hash und Netz: Kennung aufsteigend, ganze Pixel. */
  snapshot() {
    return this.#boote.map(b => ({ id: b.id, x: Math.round(b.x), y: b.y, gestrandet: b.gestrandet }));
  }

  /**
   * Wasseroberfläche (Pixel) unter `x` ab etwa Zeile `y`: oberste nasse Zelle (Pegel ≥ 0,3) in einem Fenster von `sucheTiefe` Zellen
   * um `y`; `null` ohne Wasser.
   */
  #oberflaeche(x, y) {
    const w = this.#q.water;
    const s = w.worldScale || 4;
    const gx = Math.floor(x / s);
    if (gx < 0 || gx >= w.width) return null;
    let gy = Math.max(0, Math.floor(y / s));
    // Unter Wasser? Dann nach oben bis zur Oberfläche.
    while (gy > 0 && w.getLevel(gx, gy - 1) >= 0.3) gy -= 1;
    for (let k = 0; k < BOOTE.sucheTiefe && gy + k < w.height; k += 1) {
      const l = w.getLevel(gx, gy + k);
      if (l >= 0.3) return (gy + k) * s + (1 - Math.min(1, l)) * s;
      if (this.#q.terrain.isSolid(Math.floor(x), (gy + k) * s)) return null; // Fels vor dem Wasser: kein Wasser hier
    }
    return null;
  }

  /** Liegt der Rumpf (Deck bis Kiel) an `x` mit Deck `y` irgendwo im Fels? */
  #rumpfFest(x, y) {
    const t = this.#q.terrain;
    for (let dy = 0; dy < BOOTE.deck + BOOTE.rumpf; dy += 2) {
      for (const dx of [-BOOTE.halb, 0, BOOTE.halb]) if (t.isSolid(Math.round(x + dx), y + dy)) return true;
    }
    return false;
  }

  /**
   * Setzt beim Partiebeginn 1–2 Boote aufs offene Meer: Spalten ohne Fels über dem Spiegel, mit Wasser am Spiegel, mindestens
   * `BOOTE.ufer` px vom nächsten Ufer und `BOOTE.abstand` px voneinander. Feste Zahl von Ziehungen.
   * @param {{next:function():number}} rng
   * @param {number} spiegel - Meeresspiegel (Pixel)
   */
  setzeStart(rng, spiegel) {
    const t = this.#q.terrain;
    const w = this.#q.water;
    const s = w.worldScale || 4;
    const gy = Math.floor(spiegel / s);
    if (!(gy > 0 && gy < w.height)) return;
    // Offene Meeresspalten (Wasserraster): Wasser am Spiegel, `luftraum` px darüber kein Fels (Platz für Boot und Figur).
    const offen = new Uint8Array(w.width);
    for (let gx = 0; gx < w.width; gx += 1) {
      if (w.getLevel(gx, gy) < 0.5) continue;
      let frei = true;
      for (let y = Math.max(0, spiegel - BOOTE.luftraum); y < spiegel && frei; y += s) if (t.isSolid(gx * s, y)) frei = false;
      offen[gx] = frei ? 1 : 0;
    }
    // Ufernähe ausschließen: jede Spalte braucht `ufer + halb` px offenes Meer zu beiden Seiten.
    const rand = Math.ceil((BOOTE.ufer + BOOTE.halb) / s);
    const plaetze = [];
    for (let gx = rand; gx < w.width - rand; gx += 1) {
      let ok = true;
      for (let k = -rand; k <= rand && ok; k += 1) if (!offen[gx + k]) ok = false;
      if (ok) plaetze.push(gx * s + s / 2);
    }
    const zahl = BOOTE.anzahl[0] + Math.floor(rng.next() * (BOOTE.anzahl[1] - BOOTE.anzahl[0] + 1));
    for (let i = 0; i < zahl; i += 1) {
      const zufall = rng.next(); // immer gezogen
      const frei = plaetze.filter(x => this.#boote.every(b => Math.abs(b.x - x) >= BOOTE.abstand));
      if (frei.length === 0) continue;
      const x = frei[Math.floor(zufall * frei.length)];
      const ober = this.#oberflaeche(x, spiegel - s);
      if (ober === null) continue;
      const boot = { id: this.#naechste, x, y: Math.round(ober - BOOTE.freibord), gestrandet: false };
      this.#naechste += 1;
      this.#boote.push(boot);
      this.#q.events?.emit('boot_gesetzt', { id: boot.id, x: Math.round(boot.x), y: boot.y });
    }
  }

  /** Ein Takt: schwimmen oder sinken, treiben, Figuren mitnehmen. */
  update() {
    if (this.#boote.length === 0) return;
    const services = this.#q.world?.services ?? {};
    const figuren = this.#q.figuren();
    for (const b of this.#boote) {
      const mit = figuren.filter(f => Math.abs(f.x - b.x) <= BOOTE.halb && Math.floor(f.y + PLAYER_HALF_HEIGHT) === b.y);
      const altX = b.x;
      const altY = b.y;
      // Senkrecht: der Oberfläche folgen, ohne Wasser fallen bis zum Aufsetzen.
      const ober = this.#oberflaeche(b.x, b.y);
      if (ober !== null) {
        const ziel = Math.round(ober - BOOTE.freibord);
        b.y += Math.max(-BOOTE.steigen, Math.min(BOOTE.steigen, ziel - b.y));
        b.gestrandet = false;
      } else if (!this.#rumpfFest(b.x, b.y + 2)) {
        b.y += 2;
      } else {
        b.gestrandet = true;
      }
      // Waagrecht: Wind und Strömung, nicht in den Fels.
      if (!b.gestrandet) {
        const wind = this.#q.wind() * BOOTE.wind / 0.05;
        const strom = treibweg(services, b.x, b.y + BOOTE.deck + BOOTE.rumpf, 1);
        const v = Math.max(-BOOTE.maxTempo, Math.min(BOOTE.maxTempo, wind + strom));
        const nx = Math.max(BOOTE.halb, Math.min(this.#q.terrain.width - BOOTE.halb, b.x + v));
        if (!this.#rumpfFest(nx + Math.sign(v) * 2, b.y)) b.x = nx;
      }
      const dx = b.x - altX;
      const dy = b.y - altY;
      if (dx === 0 && dy === 0) continue;
      for (const f of mit) this.#q.verschiebe(f.id, dx, dy);
    }
  }

  /** Eine Explosion mit Schaden, die das Deck erreicht, zerstört das Boot. */
  #explosion(e) {
    if (!(e?.damage > 0) || !Number.isFinite(e.x) || !Number.isFinite(e.y)) return;
    const radius = Math.max(0, e.radius || 0);
    for (const b of [...this.#boote]) {
      const nx = Math.max(b.x - BOOTE.halb, Math.min(b.x + BOOTE.halb, e.x));
      const ny = Math.max(b.y, Math.min(b.y + BOOTE.deck + BOOTE.rumpf, e.y));
      if (Math.hypot(e.x - nx, e.y - ny) > radius + 2) continue;
      this.#boote.splice(this.#boote.indexOf(b), 1);
      this.#q.events?.emit('boot_zerstoert', { id: b.id, x: Math.round(b.x), y: b.y });
    }
  }
}

export default BootSystem;
