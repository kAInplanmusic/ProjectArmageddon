/**
 * Ereignisse und Besucher (Ereignisfassung 2–10, TODO 2.13; ab Fassung 10 sind Blondine, Heiler und Strickoma bis Rundenende Ziele; Regeln in `shared/config/ereignisse.js`).
 *
 * Der Motor ruft `rundenbeginn` direkt nach `round_start` (`match.js#onRoundStart`); gezogen wird aus dem eigenen Zweig `EREIGNISSE`. Wirkung nur über die
 * Handgriffe des Motors (Heilen, Schaden, Krater, Stoß), damit Schilde, Mali und Ereignisse wie bei jedem Treffer laufen.
 * Jedes Ereignis meldet sich als `ereignis` mit `art` (Anzeige im Client, `client/ereignisse.js`).
 *
 * @module systems/ereignisSystem
 */
import { COMPONENT_SIGNATURES } from '../ecs/world.js';
import { MAX_WIND } from '../../shared/config/wind.js';
import { KISTE_KANTE } from '../../shared/config/kisten.js';
import { WET_LEVEL } from '../../shared/config/water.js';
import { PLAYER_HALF_HEIGHT } from '../../shared/config/player.js';
import { beameZumPortal } from '../portal.js';
import { EREIGNISSE, EREIGNISSE_FEUER_RISSE, EREIGNISSE_HEILER, EREIGNISSE_REGEN, EREIGNISSE_STRICKOMA, EREIGNISSE_BLIZZARD, EREIGNISSE_VULKAN, EREIGNISSE_RATTEN, EREIGNISSE_BESUCHER, EREIGNISSE_UNGLUECKE, EREIGNISSE_BIOME, BIOM_EREIGNIS_FAKTOREN, VULKAN_BIOME_12, ZIEL_BESUCHER, VULKAN_BIOME } from '../../shared/config/ereignisse.js';

export class EreignisSystem {
  #match;
  #rng;
  #regeln;

  /**
   * @param {object} match - MatchController (Welt, Gelände, Ereignisse, Handgriffe)
   * @param {{next: () => number}} rng - Zweig `EREIGNISSE`
   * @param {object} [regeln] - Werte (Vorgabe `EREIGNISSE`)
   */
  #fassung;
  /** Fassung 10: der wartende Besucher `{art, x, y, leben, max}` oder `null`. */
  #offen = null;

  constructor(match, rng, regeln = EREIGNISSE, fassung = EREIGNISSE_FEUER_RISSE) {
    this.#fassung = fassung;
    this.#match = match;
    this.#rng = rng;
    this.#regeln = regeln;
    if (fassung >= EREIGNISSE_BESUCHER) match.events?.beobachte?.('explosion', e => this.#explosion(e));
  }

  /** Fassung 10: der wartende Besucher für den Zustand (Snapshot, Hash, Anzeige) oder `null`. */
  get besucher() {
    const b = this.#offen;
    return b ? { art: b.art, x: b.x, y: b.y, leben: b.leben, max: b.max } : null;
  }

  /** Fassung 10: Eine Explosion im Umkreis trifft den wartenden Besucher (linear abnehmend zum Rand). */
  #explosion(e) {
    const b = this.#offen;
    if (!b || !Number.isFinite(e?.x) || !Number.isFinite(e?.y)) return;
    const reichweite = Math.max(0, e.radius || 0) + this.#regeln.besucherTrefferRadius;
    const abstand = Math.hypot(e.x - b.x, e.y - (b.y - 16));
    if (abstand > reichweite || !(e.damage > 0)) return;
    b.leben -= Math.max(1, Math.round(e.damage * (1 - abstand / reichweite)));
    if (b.leben <= 0) this.#besucherTot(b, true);
    else this.#match.events.emit('ereignis', { art: 'besucher_treffer', besucher: b.art, x: b.x, y: b.y, leben: b.leben });
  }

  /** Fassung 10: Besucher stirbt; mit Grabstein bleibt eine zufällige Kiste an seiner Stelle. */
  #besucherTot(b, grabstein) {
    this.#offen = null;
    const h = this.#match.tierKontext;
    const kiste = grabstein ? h.legeKiste?.(this.#rng, b.x, b.y - KISTE_KANTE) ?? null : null;
    this.#match.events.emit('ereignis', { art: 'besucher_tot', besucher: b.art, x: b.x, y: b.y, kiste: kiste != null });
  }

  /** Fassung 10: Am Rundenende wirkt der wartende Besucher, wenn er noch lebt und Boden unter den Füßen hat. */
  #besucherWirkt() {
    const b = this.#offen;
    if (!b) return;
    const h = this.#match.tierKontext;
    const y = h.surfaceYAt(Math.round(b.x));
    if (!Number.isFinite(y) || y >= this.#match.height - 2) { this.#besucherTot(b, false); return; }
    this.#offen = null;
    const figuren = this.#figuren();
    if (figuren.length === 0 || this.#match.status !== 'playing') return;
    const ort = { x: b.x, y };
    if (b.art === 'blondine') this.#blondine(h, figuren);
    else if (b.art === 'heiler') this.#heiler(h, figuren, ort);
    else this.#strickoma(h, figuren, ort);
  }

  /** Fassung 10: Besucher erscheint neben einer zufälligen Figur und wartet bis zum Rundenende. */
  #besucherKommt(h, art, figuren) {
    const r = this.#regeln;
    const nahe = figuren[Math.floor(this.#rng.next() * figuren.length)];
    const x = Math.round(Math.max(20, Math.min(this.#match.width - 20, nahe.x + (this.#rng.next() * 2 - 1) * r.besucherStreuung)));
    const y = h.surfaceYAt(x);
    if (!Number.isFinite(y) || y >= this.#match.height - 2) return;
    this.#offen = { art, x, y, leben: r.besucherLeben, max: r.besucherLeben };
    this.#match.events.emit('ereignis', { art: 'besucher_kommt', besucher: art, x, y, leben: r.besucherLeben });
  }

  #zahl(min, max) { return min + Math.floor(this.#rng.next() * (max - min + 1)); }

  /** Lebende Figuren, Entity-ID aufsteigend. */
  #figuren() {
    const welt = this.#match.world;
    const ids = [...welt.getEntitiesBySignature(COMPONENT_SIGNATURES.POSITION | COMPONENT_SIGNATURES.HEALTH)].sort((a, b) => a - b);
    return ids.filter(id => welt.isActive(id) && this.#match.isPlayerAlive(id))
      .map(id => ({ id, x: welt.getComponent(id, 'Position', 'x') ?? 0, y: welt.getComponent(id, 'Position', 'y') ?? 0 }));
  }

  /** Schaden, der nie tötet (Naturereignis ohne Schützen): mindestens 1 Leben bleibt. */
  #nichtToedlich(h, id, betrag) {
    const echt = Math.min(betrag, Math.max(0, h.leben(id) - 1));
    if (echt > 0) h.schaden(id, echt);
    return echt;
  }

  /** Zu Rundenbeginn: höchstens ein Ereignis. Liefert die Art oder `null`. */
  rundenbeginn(runde) {
    const r = this.#regeln;
    if (this.#fassung >= EREIGNISSE_BESUCHER) this.#besucherWirkt();
    if (runde < r.abRunde || this.#match.status !== 'playing') return null;
    if (this.#rng.next() >= r.chance) return null;
    const wasser = this.#fassung >= EREIGNISSE_UNGLUECKE ? this.#wasserstellen() : [];
    const gewichte = this.#fassung >= EREIGNISSE_BIOME && r.gewichte11 ? this.#mitWasser(this.#jeBiom(r.gewichte11), wasser)
      : this.#fassung >= EREIGNISSE_UNGLUECKE && r.gewichte11 ? this.#mitWasser(this.#mitBiom(r.gewichte11), wasser)
      : this.#fassung >= EREIGNISSE_RATTEN && r.gewichte9 ? this.#mitBiom(r.gewichte9)
      : this.#fassung >= EREIGNISSE_VULKAN && r.gewichte8 ? this.#mitBiom(r.gewichte8)
      : this.#fassung >= EREIGNISSE_BLIZZARD && r.gewichte7 ? r.gewichte7
      : this.#fassung >= EREIGNISSE_STRICKOMA && r.gewichte6 ? r.gewichte6
      : this.#fassung >= EREIGNISSE_REGEN && r.gewichte5 ? r.gewichte5
      : this.#fassung >= EREIGNISSE_HEILER && r.gewichte4 ? r.gewichte4 : r.gewichte;
    const arten = Object.keys(gewichte);
    const summe = arten.reduce((s, a) => s + gewichte[a], 0);
    let rest = this.#rng.next() * summe;
    let art = arten[arten.length - 1];
    for (const a of arten) { rest -= gewichte[a]; if (rest < 0) { art = a; break; } }
    const figuren = this.#figuren();
    if (figuren.length === 0) return null;
    const h = this.#match.tierKontext;
    if (this.#fassung >= EREIGNISSE_BESUCHER && ZIEL_BESUCHER.includes(art)) this.#besucherKommt(h, art, figuren);
    else if (art === 'blondine') this.#blondine(h, figuren);
    else if (art === 'gewitter') this.#gewitter(h, figuren);
    else if (art === 'heiler') this.#heiler(h, figuren);
    else if (art === 'regen') this.#regen(h);
    else if (art === 'strickoma') this.#strickoma(h, figuren);
    else if (art === 'blizzard') this.#blizzard(h, figuren);
    else if (art === 'vulkanausbruch') this.#vulkan(h, figuren);
    else if (art === 'ratten') this.#ratten(h, figuren);
    else if (art === 'flugzeugabsturz') this.#flugzeug(h, figuren);
    else if (art === 'ufo') this.#ufo(h, figuren);
    else if (art === 'uboot') this.#uboot(h, figuren, wasser);
    else this.#erdbeben(h, figuren);
    return art;
  }

  #blondine(h, figuren) {
    const r = this.#regeln;
    const ziel = figuren[Math.floor(this.#rng.next() * figuren.length)];
    const [kuss, lachen] = r.kussZuAuslachen;
    if (this.#rng.next() * (kuss + lachen) < kuss) {
      const vorher = h.leben(ziel.id);
      h.heile(ziel.id, this.#zahl(r.kussMin, r.kussMax)); // nie über die Höchstlebenspunkte (`damageSystem.heal`)
      this.#match.events.emit('ereignis', { art: 'blondine', ausgang: 'kuss', playerId: ziel.id, betrag: h.leben(ziel.id) - vorher, x: ziel.x, y: ziel.y });
    } else {
      h.schaden(ziel.id, r.auslachen);
      this.#match.events.emit('ereignis', { art: 'blondine', ausgang: 'auslachen', playerId: ziel.id, betrag: r.auslachen, x: ziel.x, y: ziel.y });
    }
  }

  #gewitter(h, figuren) {
    const r = this.#regeln;
    const breite = this.#match.width;
    const blitze = [];
    const anzahl = this.#zahl(r.blitzMin, r.blitzMax);
    for (let i = 0; i < anzahl; i += 1) {
      let x = 0;
      let y = Infinity;
      for (let k = 0; k < 3; k += 1) {
        const kx = Math.round(20 + this.#rng.next() * (breite - 40));
        const ky = h.surfaceYAt(kx);
        if (ky < y) { x = kx; y = ky; }
      }
      const schaden = this.#zahl(r.blitzSchadenMin, r.blitzSchadenMax);
      const getroffen = [];
      for (const f of figuren) {
        if (Math.hypot(f.x - x, f.y - y) > r.blitzRadius || !this.#match.isPlayerAlive(f.id)) continue;
        getroffen.push({ playerId: f.id, betrag: this.#nichtToedlich(h, f.id, schaden) });
      }
      h.krater(x, y, r.blitzKrater, 100);
      if (this.#fassung >= EREIGNISSE_FEUER_RISSE) this.#match.feuerSystem?.einschlag(x, y, r.blitzKrater, 'hitze'); // Fassung 3: Blitz entzündet
      blitze.push({ x, y, getroffen });
    }
    this.#match.events.emit('ereignis', { art: 'gewitter', blitze });
  }

  /** Fassung 4: Dr. Stilzchen-Rumpel heilt alle im Umkreis eines zufälligen Bodenpunkts (nahe einer Figur, sonst sinnlos). */
  #heiler(h, figuren, ort = null) {
    const r = this.#regeln;
    let x = ort?.x;
    if (!ort) {
      const nahe = figuren[Math.floor(this.#rng.next() * figuren.length)];
      x = Math.round(Math.max(20, Math.min(this.#match.width - 20, nahe.x + (this.#rng.next() * 2 - 1) * r.heilerRadius * 0.6)));
    }
    const y = ort ? ort.y : h.surfaceYAt(x);
    const geheilt = [];
    for (const f of figuren) {
      if (Math.hypot(f.x - x, f.y - y) > r.heilerRadius) continue;
      const vorher = h.leben(f.id);
      h.heile(f.id, this.#zahl(r.heilerMin, r.heilerMax));
      geheilt.push({ playerId: f.id, betrag: h.leben(f.id) - vorher });
    }
    this.#match.events.emit('ereignis', { art: 'heiler', x, y, geheilt });
  }

  /** Fassung 5: Starkregen löscht jeden Brand und lässt Wasser auf den Boden fallen, das in Mulden zusammenläuft. */
  #regen(h) {
    const r = this.#regeln;
    const breite = this.#match.width;
    const feuer = this.#match.feuerSystem;
    if (feuer) for (let x = 40; x < breite; x += 80) feuer.einschlag(x, h.surfaceYAt(x), 90, 'nass');
    const wasser = this.#match.water;
    let tropfen = 0;
    if (wasser) {
      const s = wasser.worldScale;
      for (let i = 0; i < r.regenTropfen; i += 1) {
        const x = Math.round(20 + this.#rng.next() * (breite - 40));
        const y = h.surfaceYAt(x);
        if (!Number.isFinite(y) || y >= this.#match.height - 2) continue;
        const gx = Math.floor(x / s);
        const gy = Math.floor(y / s);
        for (let k = 1; k <= r.regenHoehe; k += 1) wasser.setLevel(gx, gy - k, 1);
        wasser.wecke(x, y, s * (r.regenHoehe + 2));
        tropfen += 1;
      }
    }
    this.#match.events.emit('ereignis', { art: 'regen', tropfen });
  }

  /** Fassung 6: Die Strickoma verteilt Gummibärchen, strickt Figuren ein oder lässt sie husten. */
  #strickoma(h, figuren, ort = null) {
    const r = this.#regeln;
    let x = ort?.x;
    if (!ort) {
      const nahe = figuren[Math.floor(this.#rng.next() * figuren.length)];
      x = Math.round(Math.max(20, Math.min(this.#match.width - 20, nahe.x + (this.#rng.next() * 2 - 1) * r.omaRadius * 0.5)));
    }
    const y = ort ? ort.y : h.surfaceYAt(x);
    const statuses = this.#match.statuses;
    const wirkung = [];
    for (const f of figuren) {
      if (Math.hypot(f.x - x, f.y - y) > r.omaRadius) continue;
      const z = this.#rng.next();
      if (z < r.omaAnteile[0]) {
        const vorher = h.leben(f.id);
        h.heile(f.id, r.omaGummibaer);
        wirkung.push({ playerId: f.id, was: 'gummibaer', betrag: h.leben(f.id) - vorher });
      } else if (z < r.omaAnteile[0] + r.omaAnteile[1]) {
        statuses?.freeze(f.id, r.omaStrickZuege);
        wirkung.push({ playerId: f.id, was: 'eingestrickt', betrag: r.omaStrickZuege });
      } else {
        statuses?.addDot(f.id, { damagePerTurn: r.omaHusten, turns: r.omaHustenZuege, element: 'neutral' });
        wirkung.push({ playerId: f.id, was: 'husten', betrag: r.omaHusten });
      }
    }
    this.#match.events.emit('ereignis', { art: 'strickoma', x, y, wirkung });
  }

  /** Fassung 8: den Vulkanausbruch gibt es nur in vulkanischen Sonderbiomen. */
  #mitBiom(gewichte) {
    if (VULKAN_BIOME.includes(this.#match.sonderbiom)) return gewichte;
    const ohne = { ...gewichte };
    delete ohne.vulkanausbruch;
    return ohne;
  }

  /** Fassung 12: Gewichte mit den Faktoren des Bioms; Arten mit Faktor 0 fallen weg. */
  #jeBiom(gewichte) {
    const biom = this.#match.sonderbiom ?? this.#match.biomId ?? null;
    const faktoren = BIOM_EREIGNIS_FAKTOREN[biom] ?? {};
    const neu = {};
    for (const [art, g] of Object.entries(gewichte)) {
      if (art === 'vulkanausbruch' && !VULKAN_BIOME_12.includes(biom)) continue;
      const w = g * (faktoren[art] ?? 1);
      if (w > 0) neu[art] = w;
    }
    return neu;
  }

  /** Fassung 8: Lavabomben reißen Krater, setzen Brennbares in Brand und treffen Figuren im Umkreis (nie tödlich). */
  #vulkan(h, figuren) {
    const r = this.#regeln;
    const breite = this.#match.width;
    const bomben = [];
    const anzahl = this.#zahl(r.vulkanBombenMin, r.vulkanBombenMax);
    for (let i = 0; i < anzahl; i += 1) {
      const x = Math.round(20 + this.#rng.next() * (breite - 40));
      const y = h.surfaceYAt(x);
      if (!Number.isFinite(y) || y >= this.#match.height - 2) continue;
      const schaden = this.#zahl(r.vulkanSchadenMin, r.vulkanSchadenMax);
      const getroffen = [];
      for (const f of figuren) {
        if (Math.hypot(f.x - x, f.y - y) > r.vulkanRadius || !this.#match.isPlayerAlive(f.id)) continue;
        getroffen.push({ playerId: f.id, betrag: this.#nichtToedlich(h, f.id, schaden) });
      }
      h.krater(x, y, r.vulkanKrater, 100);
      this.#match.feuerSystem?.einschlag(x, y, r.vulkanKrater, 'hitze');
      bomben.push({ x, y, getroffen });
    }
    this.#match.events.emit('ereignis', { art: 'vulkanausbruch', bomben });
  }

  /** Fassung 9: Rattenschwarm über eine Strecke um eine zufällige Figur; Bisse (nie tödlich) und eine aufgefressene Kiste. */
  #ratten(h, figuren) {
    const r = this.#regeln;
    const breite = this.#match.width;
    const mitte = figuren[Math.floor(this.#rng.next() * figuren.length)].x;
    const richtung = this.#rng.next() < 0.5 ? -1 : 1;
    const von = Math.max(10, Math.min(breite - 10, mitte - (richtung * r.rattenStrecke) / 2));
    const bis = Math.max(10, Math.min(breite - 10, mitte + (richtung * r.rattenStrecke) / 2));
    const pfad = [];
    for (let i = 0; i <= 16; i += 1) {
      const x = Math.round(von + ((bis - von) * i) / 16);
      pfad.push([x, h.surfaceYAt(x)]);
    }
    const links = Math.min(von, bis);
    const rechts = Math.max(von, bis);
    const gebissen = [];
    for (const f of figuren) {
      if (f.x < links || f.x > rechts) continue;
      if (Math.abs(h.surfaceYAt(Math.round(f.x)) - f.y) > 40) continue; // nur am Boden
      if (this.#rng.next() >= r.rattenBissChance) continue;
      gebissen.push({ playerId: f.id, betrag: this.#nichtToedlich(h, f.id, this.#zahl(r.rattenBissMin, r.rattenBissMax)) });
    }
    const kiste = (h.kisten?.() ?? []).find(k => k.x >= links && k.x <= rechts) ?? null;
    if (kiste) h.kisteVerzehren(kiste.id);
    this.#match.events.emit('ereignis', { art: 'ratten', anzahl: this.#zahl(r.rattenMin, r.rattenMax), richtung, pfad, gebissen,
      kiste: kiste ? { x: kiste.x, y: kiste.y } : null });
  }

  /** Fassung 11: Stellen mit Wasser an der Oberfläche `{x, y}` (y = Wasserspiegel), Raster 24 px. */
  #wasserstellen() {
    const m = this.#match;
    if (typeof m.waterLevelAt !== 'function') return [];
    const stellen = [];
    for (let x = 24; x < m.width - 24; x += 24) {
      const boden = m.surfaceYAt(x);
      if (!Number.isFinite(boden) || m.waterLevelAt(x, boden - 2) < WET_LEVEL) continue;
      let y = boden - 2;
      while (y > 4 && m.waterLevelAt(x, y - 2) >= WET_LEVEL) y -= 2;
      stellen.push({ x, y });
    }
    return stellen;
  }

  /** Fassung 11: ohne Wasser kein U-Boot. */
  #mitWasser(gewichte, wasser) {
    if (wasser.length > 0) return gewichte;
    const ohne = { ...gewichte };
    delete ohne.uboot;
    return ohne;
  }

  /** Fassung 11: Einschlag eines Unglücks: Krater, Schaden (nie tödlich), optional Brand und Stoß. */
  #einschlag(h, figuren, x, y, krater, radius, schaden, { brand = false, stoss = 0 } = {}) {
    const getroffen = [];
    for (const f of figuren) {
      const d = Math.hypot(f.x - x, f.y - y);
      if (d > radius || !this.#match.isPlayerAlive(f.id)) continue;
      getroffen.push({ playerId: f.id, betrag: this.#nichtToedlich(h, f.id, schaden) });
      if (stoss) h.stosse(f.id, Math.sign(f.x - x || 1) * stoss, -stoss * 0.7);
    }
    h.krater(x, y, krater, 100);
    if (brand) this.#match.feuerSystem?.einschlag(x, y, krater, 'hitze');
    return getroffen;
  }

  /** Fassung 11: Flugzeugabsturz neben einer zufälligen Figur; Kisten fallen heraus. */
  #flugzeug(h, figuren) {
    const r = this.#regeln;
    const nahe = figuren[Math.floor(this.#rng.next() * figuren.length)];
    const richtung = this.#rng.next() < 0.5 ? -1 : 1;
    const x = Math.round(Math.max(30, Math.min(this.#match.width - 30, nahe.x + (this.#rng.next() * 2 - 1) * r.flugzeugStreuung)));
    const y = h.surfaceYAt(x);
    if (!Number.isFinite(y) || y >= this.#match.height - 2) return;
    const getroffen = this.#einschlag(h, figuren, x, y, r.flugzeugKrater, r.flugzeugRadius, this.#zahl(r.flugzeugSchadenMin, r.flugzeugSchadenMax), { brand: true, stoss: r.flugzeugStoss });
    let kisten = 0;
    const anzahl = this.#zahl(r.flugzeugKistenMin, r.flugzeugKistenMax);
    for (let i = 0; i < anzahl; i += 1) {
      const kx = Math.round(Math.max(20, Math.min(this.#match.width - 20, x + (this.#rng.next() * 2 - 1) * r.flugzeugRadius)));
      const ky = h.surfaceYAt(kx);
      if (Number.isFinite(ky) && ky < this.#match.height - 2 && h.legeKiste?.(this.#rng, kx, ky - KISTE_KANTE) != null) kisten += 1;
    }
    this.#match.events.emit('ereignis', { art: 'flugzeugabsturz', x, y, richtung, getroffen, kisten });
  }

  /** Fassung 11: UFO entführt eine Figur (versetzt sie) oder stürzt ab. */
  #ufo(h, figuren) {
    const r = this.#regeln;
    const opfer = figuren[Math.floor(this.#rng.next() * figuren.length)];
    if (this.#rng.next() < r.ufoEntfuehrung) {
      const m = this.#match;
      for (let versuch = 0; versuch < 16; versuch += 1) {
        const x = Math.round(30 + this.#rng.next() * (m.width - 60));
        const boden = h.surfaceYAt(x);
        if (Math.abs(x - opfer.x) < r.ufoMinWeg || !Number.isFinite(boden) || boden >= m.height - 2 || boden < PLAYER_HALF_HEIGHT * 3) continue;
        if (typeof m.waterLevelAt === 'function' && m.waterLevelAt(x, boden - 2) >= WET_LEVEL) continue;
        const { von, nach } = beameZumPortal(m.world, opfer.id, { x, y: boden - PLAYER_HALF_HEIGHT - 2 });
        m.events.emit('ereignis', { art: 'ufo', ausgang: 'entfuehrung', playerId: opfer.id, von, nach, x: von.x, y: von.y });
        return;
      }
    }
    const x = Math.round(Math.max(30, Math.min(this.#match.width - 30, opfer.x + (this.#rng.next() * 2 - 1) * 300)));
    const y = h.surfaceYAt(x);
    if (!Number.isFinite(y) || y >= this.#match.height - 2) return;
    const getroffen = this.#einschlag(h, figuren, x, y, r.ufoKrater, r.ufoRadius, this.#zahl(r.ufoSchadenMin, r.ufoSchadenMax), { brand: true });
    const kiste = h.legeKiste?.(this.#rng, x, y - r.ufoKrater - KISTE_KANTE) != null;
    this.#match.events.emit('ereignis', { art: 'ufo', ausgang: 'absturz', x, y, getroffen, kiste });
  }

  /** Fassung 11: U-Boot taucht an einer Wasserstelle auf: Torpedo auf die nächste Figur oder Explosion. */
  #uboot(h, figuren, wasser) {
    const r = this.#regeln;
    if (wasser.length === 0) return;
    const stelle = wasser[Math.floor(this.#rng.next() * wasser.length)];
    const schaden = this.#zahl(r.ubootSchadenMin, r.ubootSchadenMax);
    if (this.#rng.next() < r.ubootTorpedo) {
      const ziel = [...figuren].sort((a, b) => Math.abs(a.x - stelle.x) - Math.abs(b.x - stelle.x) || a.id - b.id)[0];
      const getroffen = this.#einschlag(h, figuren, ziel.x, ziel.y, r.ubootKrater, r.ubootRadius, schaden);
      this.#match.events.emit('ereignis', { art: 'uboot', ausgang: 'torpedo', x: stelle.x, y: stelle.y, ziel: { x: ziel.x, y: ziel.y }, getroffen });
    } else {
      const getroffen = this.#einschlag(h, figuren, stelle.x, stelle.y, r.ubootKrater, r.ubootRadius, schaden, { brand: true });
      this.#match.events.emit('ereignis', { art: 'uboot', ausgang: 'explosion', x: stelle.x, y: stelle.y, getroffen });
    }
  }

  /** Unter freiem Himmel? Von der Figur senkrecht nach oben bis zum Kartenrand kein festes Gelände (wie beim Hagel). */
  #imFreien(f) {
    const t = this.#match.terrain;
    const x = Math.round(f.x);
    for (let y = Math.round(f.y) - 14; y >= 0; y -= 2) if (t.isSolid(x, y)) return false;
    return true;
  }

  /** Fassung 7: Sturm (volle Windstärke) und Kälte für alle unter freiem Himmel, nie tödlich. */
  #blizzard(h, figuren) {
    const r = this.#regeln;
    const richtung = this.#rng.next() < 0.5 ? -1 : 1;
    this.#match.windSetzen?.(richtung * MAX_WIND);
    const getroffen = [];
    for (const f of figuren) {
      if (!this.#imFreien(f)) continue;
      getroffen.push({ playerId: f.id, betrag: this.#nichtToedlich(h, f.id, r.blizzardKaelte) });
    }
    this.#match.events.emit('ereignis', { art: 'blizzard', richtung, getroffen });
  }

  #erdbeben(h, figuren) {
    const r = this.#regeln;
    const getroffen = [];
    for (const f of figuren) {
      getroffen.push({ playerId: f.id, betrag: this.#nichtToedlich(h, f.id, r.bebenSchaden) });
      h.stosse(f.id, (this.#rng.next() * 2 - 1) * r.bebenStoss, -r.bebenStoss * 0.6);
    }
    const risse = [];
    if (this.#fassung >= EREIGNISSE_FEUER_RISSE) {
      // Fassung 3: kleine Risse in der Oberfläche; trennt einer einen Überhang ab, bricht er (Inselsuche der Zerstörung).
      for (let i = 0; i < r.bebenRisse; i += 1) {
        const x = Math.round(20 + this.#rng.next() * (this.#match.width - 40));
        const y = h.surfaceYAt(x);
        if (!Number.isFinite(y) || y >= this.#match.height - 2) continue;
        h.krater(x, y + r.bebenRissRadius * 0.5, r.bebenRissRadius, 100);
        risse.push({ x, y });
      }
    }
    this.#match.events.emit('ereignis', { art: 'erdbeben', getroffen, risse });
  }
}
