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
import { waehleWaffeNachStufe } from './lootSystem.js';
import { EREIGNISSE, EREIGNISSE_FEUER_RISSE, EREIGNISSE_HEILER, EREIGNISSE_REGEN, EREIGNISSE_STRICKOMA, EREIGNISSE_BLIZZARD, EREIGNISSE_VULKAN, EREIGNISSE_RATTEN, EREIGNISSE_BESUCHER, EREIGNISSE_UNGLUECKE, EREIGNISSE_BIOME, EREIGNISSE_BIOMWELT, EREIGNISSE_HURRIKAN, EREIGNISSE_TSUNAMI, EREIGNISSE_DEALER, EREIGNISSE_DIREKT, EREIGNISSE_OEL, DEALER_ANGEBOTE, ZIEL_BESUCHER_13, BIOM_NUR, BIOM_EREIGNIS_FAKTOREN, VULKAN_BIOME_12, ZIEL_BESUCHER, VULKAN_BIOME } from '../../shared/config/ereignisse.js';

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
  /** Fassung 16: offenes Angebot des Dealers `{kunde, art, waffeId}` oder `null`. */
  #angebot = null;

  /** Fassung 15 (TODO 2.13c): offene Tsunami-Staus — aufgetürmte Wasserzellen mit Rundenziel. */
  #rueckstau = [];

  /** Laufende Runde (für `#rueckstau`; `rundenbeginn` trägt sie ein). */
  #runde = 0;

  /** Fassung 16: das offene Angebot (für Anzeige und Tests) oder `null`. */
  get dealerAngebot() { return this.#angebot ? { ...this.#angebot } : null; }

  /** Fassung 16: Der Dealer bietet einer zufälligen Figur ein Geschäft an; die Ware steht sofort fest (Seed). */
  #dealer(figuren) {
    const kunde = figuren[Math.floor(this.#rng.next() * figuren.length)];
    const arten = Object.keys(DEALER_ANGEBOTE);
    const summe = arten.reduce((a, k) => a + DEALER_ANGEBOTE[k], 0);
    let rest = this.#rng.next() * summe;
    let art = arten[arten.length - 1];
    for (const k of arten) { rest -= DEALER_ANGEBOTE[k]; if (rest < 0) { art = k; break; } }
    const stufe = art === 'opfer' ? { legendary: 1 } : art === 'leben' ? { epic: 3, legendary: 1 } : { rare: 3, epic: 2, legendary: 1 };
    const waffe = waehleWaffeNachStufe(this.#rng, stufe);
    this.#angebot = { kunde: kunde.id, art, waffeId: waffe.id };
    this.#match.events.emit('ereignis', { art: 'dealer', phase: 'angebot', playerId: kunde.id, angebot: art, waffeId: waffe.id, preis: art === 'leben' ? this.#regeln.dealerLebenPreis : null, x: kunde.x, y: kunde.y });
  }

  /**
   * Fassung 16: Die Figur nimmt das Angebot an (Eingabe `dealer`, vom Server geprüft). Nur der Kunde, nur solange es gilt, nur
   * wenn der Preis bezahlbar ist. Liefert `{ok, errors?}`.
   */
  dealerAnnehmen(playerId) {
    const a = this.#angebot;
    const m = this.#match;
    if (!a) return { ok: false, errors: ['Kein Angebot des Dealers'] };
    if (a.kunde !== playerId) return { ok: false, errors: ['Das Angebot gilt einer anderen Figur'] };
    if (m.status !== 'playing' || !m.isPlayerAlive(playerId)) return { ok: false, errors: ['Die Figur kann nicht handeln'] };
    const h = m.tierKontext;
    const inv = m.inventory;
    let abgegeben = null;
    let geopfert = null;
    if (a.art === 'leben') {
      if (h.leben(playerId) <= this.#regeln.dealerLebenPreis) return { ok: false, errors: ['Zu wenig Leben'] };
      h.schaden(playerId, this.#regeln.dealerLebenPreis);
    } else if (a.art === 'waffe') {
      const aktiv = inv.getActiveWeaponId(playerId);
      abgegeben = aktiv && !inv.isUnlimited(playerId, aktiv) ? aktiv : (inv.getWeapons(playerId) ?? []).find(w => !inv.isUnlimited(playerId, w)) ?? null;
      if (!abgegeben) return { ok: false, errors: ['Keine Waffe zum Bezahlen (Startwaffen nimmt er nicht)'] };
      const weg = inv.removeWeapon(playerId, abgegeben);
      if (!weg.ok) return { ok: false, errors: [weg.reason ?? 'Bezahlen mit der Waffe nicht möglich'] };
    } else {
      // Opfer: eine andere lebende Einheit des eigenen Teams, die mit den wenigsten Leben (bei Gleichstand die kleinere Kennung).
      const team = m.players.find(p => p.entityId === playerId)?.teamId;
      const kandidaten = m.players.filter(p => p.teamId === team && p.entityId !== playerId && m.isPlayerAlive(p.entityId))
        .sort((x, y) => h.leben(x.entityId) - h.leben(y.entityId) || x.entityId - y.entityId);
      if (kandidaten.length === 0) return { ok: false, errors: ['Keine andere Einheit zum Opfern'] };
      geopfert = kandidaten[0].entityId;
      m.world.setComponent(geopfert, 'Health', 'current', 0); // wie Aufgeben: sicher tot, ohne Schild oder Rüstung
    }
    inv.grantWeapon(playerId, a.waffeId);
    this.#angebot = null;
    m.events.emit('ereignis', { art: 'dealer', phase: 'handel', playerId, angebot: a.art, waffeId: a.waffeId, abgegeben, geopfert });
    return { ok: true };
  }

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
    const abstand = this.trifftBesucher(e.x, e.y) ? 0 : Math.hypot(e.x - b.x, e.y - (b.y - 16)); // Fassung 17: Mitte im Körper = voll
    if (abstand > reichweite || !(e.damage > 0)) return;
    this.#verletze(b, e.damage * (1 - abstand / reichweite));
  }

  /** Fassung 17: Liegt der Punkt im Körper des wartenden Besuchers? Bis Fassung 16 immer `false` (alles fliegt durch). */
  trifftBesucher(x, y) {
    const b = this.#offen;
    if (!b || this.#fassung < EREIGNISSE_DIREKT) return false;
    return Math.abs(x - b.x) <= this.#regeln.besucherKoerperBreite && y <= b.y && y >= b.y - this.#regeln.besucherKoerperHoehe;
  }

  /** Fassung 17: Ein Strahl hat den Besucher getroffen und wirkt mit vollem Schaden. */
  direktTreffer(schaden) {
    const b = this.#offen;
    if (b && this.#fassung >= EREIGNISSE_DIREKT && schaden > 0) this.#verletze(b, schaden);
  }

  #verletze(b, schaden) {
    b.leben -= Math.max(1, Math.round(schaden));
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
    else if (b.art === 'yeti') this.#yeti(h, figuren, ort);
    else if (b.art === 'pilzschamanin') this.#schamanin(h, figuren, ort);
    else if (b.art === 'schrotthaendler') this.#schrotti(h, ort);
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
    this.#runde = runde;
    if (this.#fassung >= EREIGNISSE_BESUCHER) this.#besucherWirkt();
    if (this.#angebot) { this.#match.events.emit('ereignis', { art: 'dealer', phase: 'weg', playerId: this.#angebot.kunde }); this.#angebot = null; }
    this.#rueckstauPruefen(runde); // TODO 2.13c: unabhängig von der Ereignisschwelle — der Stau sinkt immer
    if (runde < r.abRunde || this.#match.status !== 'playing') return null;
    if (this.#rng.next() >= r.chance) return null;
    return this.#zufallsEreignis();
  }

  /**
   * Bodenobjektfassung 12: eine Druckplatte startet sofort ein Ereignis — dieselbe Ziehung wie zu Rundenbeginn, ohne Chance und
   * Rundenschwelle. Liefert die Art oder `null`.
   */
  sofort() {
    if (this.#match.status !== 'playing') return null;
    return this.#zufallsEreignis();
  }

  /** Ziehung der Art und Ausführung (gemeinsam für Rundenbeginn und `sofort`, Reihenfolge der Ziehungen unverändert). */
  #zufallsEreignis() {
    const r = this.#regeln;
    const wasser = this.#fassung >= EREIGNISSE_UNGLUECKE ? this.#wasserstellen() : [];
    const gewichte = this.#fassung >= EREIGNISSE_DEALER && r.gewichte16 ? this.#mitWasser(this.#jeBiom(r.gewichte16), wasser)
      : this.#fassung >= EREIGNISSE_TSUNAMI && r.gewichte15 ? this.#mitWasser(this.#jeBiom(r.gewichte15), wasser)
      : this.#fassung >= EREIGNISSE_HURRIKAN && r.gewichte14 ? this.#mitWasser(this.#jeBiom(r.gewichte14), wasser)
      : this.#fassung >= EREIGNISSE_BIOMWELT && r.gewichte13 ? this.#mitWasser(this.#jeBiom(r.gewichte13), wasser)
      : this.#fassung >= EREIGNISSE_BIOME && r.gewichte11 ? this.#mitWasser(this.#jeBiom(r.gewichte11), wasser)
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
    if (this.#fassung >= EREIGNISSE_BESUCHER && (this.#fassung >= EREIGNISSE_BIOMWELT ? ZIEL_BESUCHER_13 : ZIEL_BESUCHER).includes(art)) this.#besucherKommt(h, art, figuren);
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
    else if (art === 'meteoritenschauer') this.#meteore(h, figuren);
    else if (art === 'sandsturm') this.#sandsturm(h, figuren);
    else if (art === 'lawine') this.#lawine(h, figuren);
    else if (art === 'sporenwolke') this.#sporen(h, figuren);
    else if (art === 'kristallregen') this.#kristalle(h, figuren);
    else if (art === 'hurrikan') this.#hurrikan(h, figuren);
    else if (art === 'tsunami') this.#tsunami(h, figuren, wasser);
    else if (art === 'dealer') this.#dealer(figuren);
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
      if (BIOM_NUR[art] && !BIOM_NUR[art].includes(biom)) continue; // Fassung 13: nur in seinen Biomen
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

  /** Fassung 11: ohne Wasser kein U-Boot; Fassung 15: Tsunami erst ab `tsunamiMinStellen` Wasserstellen. */
  #mitWasser(gewichte, wasser) {
    const ohne = { ...gewichte };
    if (wasser.length === 0) delete ohne.uboot;
    if (wasser.length < (this.#regeln.tsunamiMinStellen ?? 3)) delete ohne.tsunami;
    return ohne;
  }

  /** Fassung 15: Tsunami — Wasser türmt sich an jeder Wasserstelle auf und läuft über; Figuren nahe am Wasser werden gestoßen. */
  #tsunami(h, figuren, wasser) {
    const r = this.#regeln;
    const feld = this.#match.water;
    if (!feld || wasser.length === 0) return;
    const richtung = this.#rng.next() < 0.5 ? -1 : 1;
    const s = feld.worldScale;
    const gestaucht = new Set();
    for (const st of wasser) {
      const gx = Math.floor(st.x / s);
      const gy = Math.floor(st.y / s);
      for (let dx = -1; dx <= 1; dx += 1) for (let k = 1; k <= r.tsunamiHoehe; k += 1) {
        feld.setLevel(gx + dx, gy - k, 1);
        gestaucht.add(`${gx + dx},${gy - k}`);
      }
      feld.wecke(st.x, st.y, s * (r.tsunamiHoehe + 4));
    }
    // Fassung 18 (TODO 2.13c): Der Stau sinkt nach 2 Zügen von selbst — die Zellen
    // lagen vor der Welle über dem Wasser, auf 0 gesetzt versickern sie.
    if (gestaucht.size > 0) this.#rueckstau.push({ zellen: [...gestaucht].map(p => p.split(',').map(Number)), zug: this.#runde + 2 });
    // Fässer und Minen in Reichweite mit der Welle werfen (Meldung `objekt_bewegt`).
    const objekte = this.#match.bodenobjektSystem?.weheFaesserUndMinen?.(
      richtung, this.#zahl(r.tsunamiObjektMin, r.tsunamiObjektMax),
      x => wasser.some(st => Math.abs(st.x - x) <= r.tsunamiReichweite),
    ) ?? [];
    const getroffen = [];
    for (const f of figuren) {
      if (!this.#imFreien(f) || !wasser.some(st => Math.abs(st.x - f.x) <= r.tsunamiReichweite)) continue;
      getroffen.push({ playerId: f.id, betrag: this.#nichtToedlich(h, f.id, this.#zahl(r.tsunamiSchadenMin, r.tsunamiSchadenMax)) });
      h.stosse(f.id, richtung * r.tsunamiStoss, -r.tsunamiStoss * 0.6);
    }
    this.#match.events.emit('ereignis', { art: 'tsunami', richtung, stellen: wasser.length, getroffen, objekte: objekte.length, x: wasser[Math.floor(wasser.length / 2)].x, y: wasser[Math.floor(wasser.length / 2)].y });
  }

  /**
   * Fassung 18 (TODO 2.13c): Abgelaufene Tsunami-Staus versickern — die aufgetürmten
   * Zellen gehen auf 0. Läuft zu jedem Rundenbeginn, vor der Ereigniszugabe.
   *
   * @param {number} runde laufende Runde
   * @returns {void}
   */
  #rueckstauPruefen(runde) {
    if (this.#rueckstau.length === 0) return;
    const feld = this.#match.water;
    const rest = [];
    for (const stau of this.#rueckstau) {
      if (runde < stau.zug) { rest.push(stau); continue; }
      if (feld) for (const [gx, gy] of stau.zellen) feld.setLevel(gx, gy, 0);
    }
    this.#rueckstau = rest;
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
      const p = h.kistenPunkt(kx); // Biomregel 21: auf dem Planeten radial (TODO 2.12a), sonst kx, surfaceYAt − KISTE_KANTE
      if (p && Number.isFinite(p.y) && p.y + KISTE_KANTE < this.#match.height - 2 && h.legeKiste?.(this.#rng, p.x, p.y) != null) kisten += 1;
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
    const legen = this.#fassung >= EREIGNISSE_HURRIKAN && h.legeSelteneKiste ? h.legeSelteneKiste : h.legeKiste; // Fassung 14: seltene Waffe
    const kiste = legen?.(this.#rng, x, y - r.ufoKrater - KISTE_KANTE) != null;
    this.#match.events.emit('ereignis', { art: 'ufo', ausgang: 'absturz', x, y, getroffen, kiste });
  }

  /** Fassung 11: U-Boot taucht an einer Wasserstelle auf: Torpedo auf die nächste Figur oder Explosion. */
  #uboot(h, figuren, wasser) {
    const r = this.#regeln;
    if (wasser.length === 0) return;
    const stelle = wasser[Math.floor(this.#rng.next() * wasser.length)];
    // Fassung 18 (Ölteppich): Beim Auftauchen läuft Öl aus — die Explosion darunter entzündet
    // die Schicht (Hitze-Einschlag), der Torpedo lässt sie liegen, bis eine Waffe sie findet.
    if (this.#fassung >= EREIGNISSE_OEL) this.#match.feuerSystem?.oelVerteilen(stelle.x, stelle.y, r.oelRadius);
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

  /** Fassung 13: Meteoritenschauer — Einschläge an zufälligen Stellen (nie tödlich). */
  #meteore(h, figuren) {
    const r = this.#regeln;
    const einschlaege = [];
    const anzahl = this.#zahl(r.meteorMin, r.meteorMax);
    for (let i = 0; i < anzahl; i += 1) {
      const x = Math.round(20 + this.#rng.next() * (this.#match.width - 40));
      const y = h.surfaceYAt(x);
      if (!Number.isFinite(y) || y >= this.#match.height - 2) continue;
      const getroffen = this.#einschlag(h, figuren, x, y, r.meteorKrater, r.meteorRadius, this.#zahl(r.meteorSchadenMin, r.meteorSchadenMax), { brand: true });
      einschlaege.push({ x, y, getroffen });
    }
    this.#match.events.emit('ereignis', { art: 'meteoritenschauer', einschlaege });
  }

  /** Fassung 13: Sandsturm — volle Windstärke, Schaden für alle im Freien (nie tödlich). */
  #sandsturm(h, figuren) {
    const r = this.#regeln;
    const richtung = this.#rng.next() < 0.5 ? -1 : 1;
    this.#match.windSetzen?.(richtung * MAX_WIND);
    const getroffen = [];
    for (const f of figuren) if (this.#imFreien(f)) getroffen.push({ playerId: f.id, betrag: this.#nichtToedlich(h, f.id, r.sandsturmSchaden) });
    this.#match.events.emit('ereignis', { art: 'sandsturm', richtung, getroffen });
  }

  /** Fassung 13: Lawine — Figuren im Freien werden mitgerissen (nie tödlich). */
  #lawine(h, figuren) {
    const r = this.#regeln;
    const richtung = this.#rng.next() < 0.5 ? -1 : 1;
    const getroffen = [];
    const stellen = [];
    for (const f of figuren) {
      if (!this.#imFreien(f)) continue;
      getroffen.push({ playerId: f.id, betrag: this.#nichtToedlich(h, f.id, this.#zahl(r.lawineSchadenMin, r.lawineSchadenMax)) });
      stellen.push({ x: f.x, y: f.y + 4 });
      h.stosse(f.id, richtung * r.lawineStoss, -r.lawineStoss * 0.4);
    }
    // Fassung 18 (Lawinenschnee): Die Lawine legt echten Schnee ins Gelände — je Trefferstelle
    // eine Fläche; donnert sie ins Leere, rutscht sie auf einer zufälligen Oberfläche aus.
    if (this.#fassung >= EREIGNISSE_OEL) {
      const fs = this.#match.feuerSystem;
      if (fs) {
        if (stellen.length === 0) {
          const x = Math.round(40 + this.#rng.next() * (this.#match.width - 80));
          const y = h.surfaceYAt(x);
          if (Number.isFinite(y)) stellen.push({ x, y });
        }
        for (const s of stellen) fs.schneeVonLawine(s.x, s.y, r.lawineSchneeRadius);
      }
    }
    this.#match.events.emit('ereignis', { art: 'lawine', richtung, getroffen });
  }

  /** Fassung 13: Sporenwolke — Gift über Züge im Umkreis einer zufälligen Figur. */
  #sporen(h, figuren) {
    const r = this.#regeln;
    const mitte = figuren[Math.floor(this.#rng.next() * figuren.length)];
    const vergiftet = [];
    for (const f of figuren) {
      if (Math.hypot(f.x - mitte.x, f.y - mitte.y) > r.sporenRadius) continue;
      this.#match.statuses?.addDot(f.id, { damagePerTurn: r.sporenGift, turns: r.sporenZuege, element: 'poison' });
      vergiftet.push({ playerId: f.id, betrag: r.sporenGift });
    }
    this.#match.events.emit('ereignis', { art: 'sporenwolke', x: mitte.x, y: mitte.y, radius: r.sporenRadius, vergiftet });
  }

  /** Fassung 13: Kristallregen — Splitter (nie tödlich), Getroffene frieren manchmal ein. */
  #kristalle(h, figuren) {
    const r = this.#regeln;
    const splitter = [];
    const anzahl = this.#zahl(r.kristallMin, r.kristallMax);
    for (let i = 0; i < anzahl; i += 1) {
      const x = Math.round(20 + this.#rng.next() * (this.#match.width - 40));
      const y = h.surfaceYAt(x);
      if (!Number.isFinite(y) || y >= this.#match.height - 2) continue;
      const getroffen = this.#einschlag(h, figuren, x, y, r.kristallKrater, r.kristallRadius, this.#zahl(r.kristallSchadenMin, r.kristallSchadenMax));
      for (const g of getroffen) if (this.#rng.next() < r.kristallFrostChance) { this.#match.statuses?.freeze(g.playerId, 1); g.eingefroren = true; }
      splitter.push({ x, y, getroffen });
    }
    this.#match.events.emit('ereignis', { art: 'kristallregen', splitter });
  }

  /** Fassung 13: Der Yeti umarmt (Heilung) oder wirft Schneebälle (Einfrieren) im Umkreis. */
  #yeti(h, figuren, ort) {
    const r = this.#regeln;
    const wirkung = [];
    for (const f of figuren) {
      if (Math.hypot(f.x - ort.x, f.y - ort.y) > r.yetiRadius) continue;
      if (this.#rng.next() < 0.5) {
        const vorher = h.leben(f.id);
        h.heile(f.id, r.yetiUmarmung);
        wirkung.push({ playerId: f.id, was: 'umarmung', betrag: h.leben(f.id) - vorher });
      } else {
        this.#match.statuses?.freeze(f.id, 1);
        wirkung.push({ playerId: f.id, was: 'schneeball', betrag: 1 });
      }
    }
    this.#match.events.emit('ereignis', { art: 'yeti', x: ort.x, y: ort.y, wirkung });
  }

  /** Fassung 13: Pilzschamanin Morchella braut: Heiltrank oder Gift für jede Figur im Umkreis. */
  #schamanin(h, figuren, ort) {
    const r = this.#regeln;
    const wirkung = [];
    for (const f of figuren) {
      if (Math.hypot(f.x - ort.x, f.y - ort.y) > r.schamaneRadius) continue;
      if (this.#rng.next() < r.schamaneHeilAnteil) {
        const vorher = h.leben(f.id);
        h.heile(f.id, r.schamaneHeil);
        wirkung.push({ playerId: f.id, was: 'heiltrank', betrag: h.leben(f.id) - vorher });
      } else {
        this.#match.statuses?.addDot(f.id, { damagePerTurn: r.sporenGift, turns: r.sporenZuege, element: 'poison' });
        wirkung.push({ playerId: f.id, was: 'gift', betrag: r.sporenGift });
      }
    }
    this.#match.events.emit('ereignis', { art: 'pilzschamanin', x: ort.x, y: ort.y, wirkung });
  }

  /** Fassung 13: Schrotti lässt Kisten fallen. */
  #schrotti(h, ort) {
    const r = this.#regeln;
    let kisten = 0;
    const anzahl = this.#zahl(r.schrottKistenMin, r.schrottKistenMax);
    for (let i = 0; i < anzahl; i += 1) {
      const kx = Math.round(Math.max(20, Math.min(this.#match.width - 20, ort.x + (i - (anzahl - 1) / 2) * 40)));
      const p = h.kistenPunkt(kx); // Biomregel 21: auf dem Planeten radial (TODO 2.12a), sonst kx, surfaceYAt − KISTE_KANTE
      if (p && Number.isFinite(p.y) && p.y + KISTE_KANTE < this.#match.height - 2 && h.legeKiste?.(this.#rng, p.x, p.y) != null) kisten += 1;
    }
    this.#match.events.emit('ereignis', { art: 'schrotthaendler', x: ort.x, y: ort.y, kisten });
  }

  /** Fassung 14: Hurrikan — volle Windstärke, Figuren im Freien werden gestoßen, Kisten fliegen ein Stück mit. */
  #hurrikan(h, figuren) {
    const r = this.#regeln;
    const richtung = this.#rng.next() < 0.5 ? -1 : 1;
    this.#match.windSetzen?.(richtung * MAX_WIND);
    const gestossen = [];
    for (const f of figuren) {
      if (!this.#imFreien(f)) continue;
      h.stosse(f.id, richtung * r.hurrikanStoss, -r.hurrikanStoss * 0.5);
      gestossen.push(f.id);
    }
    const kisten = [];
    for (const k of h.kisten?.() ?? []) {
      if (!this.#imFreien(k)) continue;
      const x = Math.round(Math.max(20, Math.min(this.#match.width - 20, k.x + richtung * this.#zahl(r.hurrikanKisteMin, r.hurrikanKisteMax))));
      const boden = h.surfaceYAt(x);
      if (!Number.isFinite(boden) || boden >= this.#match.height - 2) continue;
      h.verschiebeKiste?.(k.id, x, boden - KISTE_KANTE);
      kisten.push({ von: { x: k.x, y: k.y }, nach: { x, y: boden - KISTE_KANTE } });
    }
    this.#match.events.emit('ereignis', { art: 'hurrikan', richtung, gestossen, kisten });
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
    // Fassung 18 (TODO 2.13a): Der Sturm legt eine Schneeschicht auf den offenen Boden
    // (Gehen bremst über `bremst` der Stoffkarte) und friert die Wasseroberfläche —
    // dieselbe Kälte wie die Kältewaffe, nur flächig. Vor dem Ereignis, wie die Lawine.
    if (this.#fassung >= EREIGNISSE_OEL) {
      const fs = this.#match.feuerSystem;
      fs?.schneeVonBlizzard?.();
      fs?.gefriereWasserOberflaeche?.();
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
