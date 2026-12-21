/**
 * Die Diagnose-Schnittstelle `window.__PA__`.
 *
 * AUSGEZOGEN aus `src/client/main.js` (Zerlegung 2026-09-20, Schritt 1). Dort war
 * sie eine 166-zeilige private Methode der Spielklasse — reine Verdrahtung, aber
 * mitten in einer 3.698-Zeilen-Datei.
 *
 * Die Schnittstelle ist kein Beiwerk: **Jede** E2E-Spezifikation dieses Projekts
 * liest den Spielzustand über sie (`window.__PA__.getState()`,
 * `setAutoLoop()`, `startMatch()` …). Sie ist damit der Vertrag zwischen Tests
 * und Spiel — und genau deshalb steht sie jetzt in einer eigenen Datei mit einem
 * eigenen Namen.
 *
 * Die Klasse bleibt die Fassade: `#exposeDebugApi() { exposeDebugApi(this); }`.
 */
import { MAP_WIDTH, MAP_HEIGHT } from '../engine/karte.js';
import { WATER_SCALE } from '../shared/config/match-konstanten.js';
import { ruckVersatz } from './gefuehl.js';
import { kameraEffekte } from './kameraEffekte.js';
import { FIXED_TIMESTEP } from '../shared/zeit.js';
import { WEAPONS, getWeapon } from '../shared/config/weapons.js';
import { buildEffect } from '../engine/specials.js';
import { waffenSpritesZustand } from './waffenSprites.js';
import { waffenAnimZustand } from './waffenAnim.js';
import { GUENTHER_WHEEL } from '../shared/config/guenther.js';
import {
  kennzahlen as erfolgsKennzahlen,
  uebersicht as erfolgsUebersicht,
} from '../shared/achievements.js';

/**
 * Hängt `window.__PA__` an das Spiel.
 * @param {object} game - die laufende Spielinstanz (in der Klasse `this`)
 */
export function exposeDebugApi(game) {
    window.__PA__ = {
      game,
      getMode: () => game.mode,
      /** Hintergrundmusik: Zustand (an, Lautstärke, Stimmung, Titel, Zähler). */
      musik: () => game.musik?.zustand ?? null,
      /** Effekte: Schalter, Zähler pro Klangart/Kategorie/Profil, Stimmen, letzter Klang. */
      sound: () => game.sound?.zustand ?? null,
      /** Laufende Schussvorhersage (Diagnose und Tests). */
      prediction: () => ({
        active: game.shotPredictor.active,
        stats: game.shotPredictor.stats,
        pending: game.shotPredictor.pending
          ? {
            playerId: game.shotPredictor.pending.playerId,
            weaponId: game.shotPredictor.pending.weaponId,
            points: game.shotPredictor.pending.trajectory?.points?.length ?? 0,
            impact: game.shotPredictor.pending.trajectory?.impact ?? null,
          }
          : null,
      }),
      /** Replay: Zustand der Wiedergabe (oder null). */
      replay: () => (game.replayPlayer ? {
        tick: game.replayPlayer.tick,
        totalTicks: game.replayPlayer.totalTicks,
        progress: game.replayPlayer.progress,
        playing: game.replayPlaying,
        speed: game.replaySpeed,
        finished: game.replayPlayer.finished,
        appliedInputs: game.replayPlayer.appliedInputs,
        rejected: game.replayPlayer.rejected.length,
      } : null),
      /** Replay: eine Aufzeichnung als Objekt laden (für Tests). */
      loadReplay: dokument => game.loadReplayDocument(dokument),
      /** Replay: steuern — 'play' | 'pause' | 'toggle' | 'restart' | 'step'. */
      replayAction: (aktion, wert) => game.replayAction(aktion, wert),
      /** Replay: an eine Stelle springen (Tick). */
      replaySeek: tick => game.replaySeek(tick),
      /** Spielerprofil (Kennzahlen über alle Partien). */
      profil: () => game.profil.toJSON(),
      /** Kennzahlen der laufenden Partie (oder null). */
      matchKennzahlen: () => (game.stats
        ? game.stats.zusammenfassung(game.eigeneSpielerIds)
        : null),
      /**
       * Profil zurücksetzen (für Tests und den Menü-Knopf).
       *
       * Gibt schlichtes JSON zurück, nicht das PlayerProfile: Darin sind
       * `erfolge` und `waffen` Mengen bzw. Karten, und die kommen über die
       * Serialisierung nach außen als `{}` an — ein Test läse `undefined`.
       */
      profilZuruecksetzen: () => {
        game.profilZuruecksetzen();
        return game.profil.toJSON();
      },
      /** Erfolgsübersicht mit Fortschritt und Hinweisen. */
      erfolge: () => {
        const partei = game.stats ? game.stats.zusammenfassung(game.eigeneSpielerIds) : null;
        return erfolgsUebersicht(
          erfolgsKennzahlen(partei, game.profil.toJSON()),
          game.profil.erfolge,
        );
      },
      getMatch: () => game.match,
      /** Schwebende Schadenszahlen (Text und Art) — für die Prüfung von Farbe und Zeichen je Schadensart. */
      schadenszahlen: () => game.renderer.zahlen.map(z => ({ text: z.text, art: z.art })),
      getNetwork: () => game.network,
      getState: () => game.currentState(),
      /** Sicherer Bereich, Figurenrechtecke und ausweichende Panels (CSS-Pixel). */
      sichtbereich: () => game.hudAusweichen.diagnose(game.currentState(), game.kamera),
      /** Kamera: Ansicht, Phase, Modus (Diagnose, Tests). */
      kamera: () => (game.kamera ? {
        ...game.kamera.ansicht(), phase: game.kameraRegie.phase, modus: game.kameraRegie.modus,
        uebersteuert: game.kameraRegie.uebersteuert, ganzeKarte: game.kamera.zoomGanzeKarte,
        stoss: game.kamera.transformation().versatzX - game.kamera.transformation({ ohneStoss: true }).versatzX,
      } : null),
      /** Aktueller Bildruck (Erdbeben, Aufprall, Krater) in Bildschirmpixeln. */
      ruck: () => ruckVersatz(game.renderer.ruck, { bild: game.renderer.time, reducedMotion: game.renderer.reducedMotion }),
      /** Kameraeffekte: Einstellungen, Bebenstärke und Kettenzähler (KAMERA C1-C6). */
      kameraEffekte: () => ({
        ...kameraEffekte.stand,
        bebenFaktor: kameraEffekte.bebenFaktor,
        kette: kameraEffekte.kette,
      }),
      /** Erdbeben-Optik wie das Ereignis `terrain_quake` (nur Anzeige; für Tests lokal auslösbar). */
      beben: nutzlast => game.renderer.bebenOptik(nutzlast),
      /** Ereignis an die Tierbühne geben (nur Anzeige, Besucher-Auftritt ohne Motor; für Tests). */
      tierEreignis: (typ, nutzlast) => game.renderer.tierBuehne.ereignis(typ, nutzlast),
      /** Ladestand einer Tier- oder Besucherpose: true, sobald das Bild bereitliegt. */
      tierPoseGeladen: (art, pose) => Boolean(game.renderer.tierBuehne.besucherBild?.(art, pose)?.bild),
      /** Risse und Geröllzellen nach Einschlägen (Zähler und die letzten Zellen). */
      optik: () => ({ ...game.renderer.optik }),
      /** Bildschirmpunkt (Zeichenflächenpixel) eines Kartenpunkts bei aktueller Kamera. */
      kartePunktImSchirm: (x, y) => {
        const t = game.kamera.transformation();
        return { x: x * t.skalierung + t.versatzX, y: y * t.skalierung + t.versatzY };
      },
      /** Kartenausschnitt, der gerade sichtbar ist (Kartenpixel). */
      sichtbarerAusschnitt: () => {
        const k = game.kamera;
        const a = k.schirmZuKarte(0, 0);
        const b = k.schirmZuKarte(k.schirm.b, k.schirm.h);
        return { x0: a.x, y0: a.y, x1: b.x, y1: b.y, karte: k.karte };
      },
      startMatch: options => game.startMatch(options),
      startOnline: options => game.startOnline(options),
      refreshLobbies: () => game.refreshLobbies(),
      /** Waffe wählen wie über die Liste (Index im Inventar). */
      selectWeapon: index => game.selectWeapon(index),
      /** Waffe über ihre ID wählen (wie im Waffenmenü). */
      selectWeaponById: weaponId => game.selectWeaponById(weaponId),
      /** Geltende Grafikstufe (Lite/Ultra) mit Grund und Grenzen. */
      grafik: () => ({ wahl: game.grafik?.wahl, stufe: game.grafik?.stufe, grund: game.grafik?.grund, grenzen: game.grafik?.grenzen }),
      /**
       * Waffen-Animation (Diagnose, Tests): Zustand des Sprite-Laders, Zähler des
       * letzten Bildes, die letzte Pose je Figur und die fliegenden Geschosse.
       */
      waffenAnimation: () => ({
        lader: waffenSpritesZustand(),
        /** Zusatzanimationen (W05/W11): immer gesperrt, bis Rolle und Identität abgenommen sind. */
        zusatzAnim: waffenAnimZustand(),
        stat: { ...game.renderer.waffenStat },
        reduziert: game.renderer.reducedMotion,
        posen: Object.fromEntries(game.renderer.waffenDiagnose),
        /** Zustandsanzeigen (N-15): Schildblasen je Figur (Wert, Zeitstempel) und Zahl der verfolgten Minen. */
        zustand: {
          schild: Object.fromEntries([...game.renderer.schildAnzeige.stand].map(([id, z]) => [id, { wert: z.wert, platzt: z.platzt, treffer: z.treffer }])),
          minen: game.renderer.minenAlter.gesehen.size,
        },
        geschosse: [...game.renderer.geschosse.lagen].map(([id, g]) => ({
          id, waffeId: g.waffeId, sprite: Boolean(g.sp), winkel: g.winkel, flug: g.flug, schweif: g.ring.anzahl,
        })),
      }),
      /** Pose der gehaltenen Waffe `seitSchuss` s nach dem Schuss (reine Funktion der Zeit, siehe `Renderer#probePose`). */
      waffenPoseBei: (entityId, seitSchuss) => game.renderer.probePose(entityId, seitSchuss),
      /** Waffenmenü (für Tests). */
      waffenMenue: () => game.waffenMenue,
      /** Waffe abwerfen (Position wie in der Liste). */
      dropWeapon: index => game.dropWeapon(index),
      /** Günther-Zustand (aktiv, Position, Haufen, Plan). */
      guenther: () => game.match?.getState()?.guenther ?? null,
      /** Alle Rad-Ausgänge (für Tests und Anzeige). */
      guentherWheelOutcomes: () => GUENTHER_WHEEL.map(o => ({ id: o.id, label: o.label, detail: o.detail })),
      /** Zeigt das Glücksrad mit einem vorgegebenen Ausgang (für Tests). */
      showGuentherWheel: payload => game.showGuentherWheel(payload),
      /**
       * Aktuelle Darstellungsgrundlage.
       *
       * Es gibt zwei Wege, und sie schließen einander aus:
       *  - `bild`: eine gewählte Bildkulisse (`backdropKey`), oder
       *  - `szene`: die GENERATIVE Kulisse (`scenery`), die Vorgabe.
       *
       * Beide zusammen abzufragen ist nötig, weil `backdropKey` bei der
       * generativen Kulisse absichtlich `null` bleibt — wer nur ihn prüft, hält
       * ein korrekt gezeichnetes Spiel für eine leere Darstellung. (Genau das
       * ist beim Schreiben des Geländeform-Tests passiert.)
       */
      backdrop: () => ({
        key: game.renderer.backdropKey,
        file: game.renderer.backdrop?.file ?? null,
        preset: game.renderer.backdrop?.mapPreset ?? null,
        palette: game.renderer.palette,
        /** Generative Szene: Biomgruppe, Himmel, Wasser, Ambiente. */
        szene: game.renderer.scenery ? {
          biom: game.renderer.scenery.biomeId ?? null,
          // `sky` und `water` sind Objekte mit eigener Kennung.
          himmel: game.renderer.scenery.sky?.id ?? null,
          wasser: game.renderer.scenery.water?.id ?? null,
        } : null,
      }),
      /** Kulissenauswahl im Menü befüllen (für Tests). */
      fillBackdropOptions: () => game.fillBackdropOptions(),
      fillBiomOptions: () => game.fillBiomOptions(),
      /** Springen (seitlich: -1, 0, 1). */
      jump: (seitlich, salto) => game.jump(seitlich ?? 0, salto === true),
      /** Gehabsicht setzen (−1 links, 0 Stopp, 1 rechts); wie A/D. */
      walk: richtung => game.walk(richtung ?? 0),
      /** Steht die Figur am Zug auf festem Grund? */
      isGrounded: () => game.match ? game.match.isGrounded(game.match.activePlayerId) : false,
      /**
       * Verbleibende Sprünge des Spielers am Zug.
       *
       * `null` bedeutet UNBEGRENZT — seit 2026-09-27 gibt es keine Obergrenze
       * mehr (siehe `docs/sprung-regel.md`). Kein Match: 0.
       */
      jumpsLeft: () => game.match ? game.match.jumpsLeft(game.match.activePlayerId) : 0,
      /**
       * Waffenkatalog und Wirkungen für Tests und Automatisierung.
       * Ohne diese Zugänge müssten E2E-Tests Module dynamisch nachladen, was im
       * Browser an der Pfadauflösung scheitert.
       */
      weapons: () => WEAPONS,
      getWeapon: id => getWeapon(id),
      buildEffect: id => buildEffect(getWeapon(id)),
      findWeaponByEffect: kind => WEAPONS.find(weapon => buildEffect(weapon)?.kind === kind) ?? null,
      fire: (angle, power) => {
        if (angle !== undefined) game.aim = { angle, power: power ?? game.aim.power };
        return game.fire();
      },
      aimPreview: (angle, power) => game.match?.aimPreview(game.match.activePlayerId, angle, power) ?? [],
      setAutoLoop: flag => {
        game.autoLoop = Boolean(flag);
        return game.autoLoop;
      },
      stateHash: () => game.match?.stateHash() ?? null,
      activePlayerId: () => game.currentState()?.activePlayerId ?? null,
      players: () => game.match?.players ?? [],
      advance: ticks => {
        if (game.mode !== 'local' || !game.match) return game.currentState();
        for (let i = 0; i < ticks; i++) {
          game.step();
          if (game.match.status !== 'playing') break;
        }
        return game.match.getState();
      },
      events: () => game.lastEvents,
      /** Wasserstand an einer Weltposition (0..1) — für Tests und Diagnose. */
      waterLevelAt: (x, y) => game.match?.waterLevelAt(x, y) ?? 0,
      /** Wasserstand setzen (Weltposition); true, wenn die Zelle auf der Karte lag. */
      setWaterLevelAt: (x, y, level) => game.match?.setWaterLevelAt(x, y, level) ?? false,
      /** Wasserstand des Spielers am Zug. */
      activeWaterLevel: () => {
        const state = game.currentState();
        const aktiv = state?.entities?.find(entity => entity.entityId === state.activePlayerId);
        return aktiv?.waterLevel ?? 0;
      },
      constants: { MAP_WIDTH, MAP_HEIGHT, WATER_SCALE, FIXED_TIMESTEP },
    };
}
