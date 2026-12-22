#!/usr/bin/env node
/**
 * Browser-Profiling: Rendering-Kosten im echten Chrome.
 *
 * Warum dieses Skript zusätzlich zu `npm run perf` existiert
 * ----------------------------------------------------------
 * `npm run perf` misst die SIMULATION ohne Rendering (`MatchController` direkt
 * in Node). Das war die offene Lücke in MASTERDOTO.md: Die teuersten Arbeiten
 * des Spiels laufen nicht in der Simulation, sondern in der Anzeige —
 * Terrain-Backen (900 000 Pixel je Karte), Wasser-Feld, Partikel, Kulisse.
 * Keine davon erscheint in einer Headless-Messung.
 *
 * Gemessen wird am ECHTEN Frame-Takt des Browsers (`requestAnimationFrame`),
 * nicht an einer nachgebauten Schleife: Nur dort zählen Layout, Compositing und
 * der Hauptthread, der sich Anzeige und Spielcode teilt.
 *
 * Aufruf:
 *   node scripts/browser-perf.mjs [--frames=N] [--json] [--seed=N | --seeds=A,B]
 *                                 [--preset=NAME] [--teams=N] [--players=N]
 *                                 [--laeufe=N] [--telefon] [--profil] [--top=N]
 *   Server-Adresse über PA_URL (Standard http://127.0.0.1:5173/); der Dev-Server muss laufen
 *   (Zugpause 0: `VITE_ZUGPAUSE_SEKUNDEN=0 npm run dev`, sonst fallen die Schüsse in die Pause).
 *
 *  --telefon  Telefonansicht (844×390, DPR 3, Touch) mit 4-fach gedrosselter CPU
 *  --profil   zusätzlich CPU- und Allokationsprofil (Funktionen mit dem größten Anteil)
 *
 * Was die Zahlen bedeuten
 * -----------------------
 *  - `frameMs` ist die Zeit zwischen zwei Frames. Bei 60 Hz sind das 16,7 ms.
 *  - `p95`/`p99` sind die wichtigen Werte, nicht der Mittelwert: Ein einzelner
 *    Ausreißer über dem Budget ist das, was der Spieler als Ruckler sieht.
 *  - `overBudget` zählt Frames über dem Budget.
 *  - `rasterMs` ist `render()` samt erzwungener Rasterung bei angehaltener Spielschleife.
 *  - `renderMs` ist die JavaScript-Zeit in `renderer.render` je Bild (ohne Rasterung/Compositing).
 *  - `KiB/Bild` ist die per Heap-Sampling geschätzte Allokation im JavaScript-Heap der ganzen Seite
 *    (Spiel, HUD, Renderer); Canvas- und ImageData-Speicher außerhalb des Heaps zählt nicht mit.
 *  - Headless ohne GPU: Software-Rasterung. Die absoluten Zahlen gelten nur für den Vergleich auf
 *    derselben Maschine.
 *  - `terrainBakeMs` ist eigens ausgewiesen, weil das Terrain-Backen ein
 *    einzelner, sehr teurer Vorgang ist (er fällt beim Kartenaufbau an, nicht
 *    je Frame).
 *
 * Das Skript ist ein MESSWERKZEUG, kein Gate: Es schlägt nicht fehl, wenn ein
 * Wert über dem Budget liegt — es berichtet. Ein Gate wäre hier willkürlich,
 * weil die Zahlen von der Maschine abhängen (CI hat keine GPU).
 */
import { chromium } from '@playwright/test';

function parseArgs(argv) {
  const args = {};
  for (const token of argv) {
    if (!token.startsWith('--')) continue;
    const [key, value] = token.slice(2).split('=');
    args[key] = value === undefined ? true : value;
  }
  return args;
}

function num(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const args = parseArgs(process.argv.slice(2));
const frames = num(args.frames, 300);
const seeds = String(args.seeds ?? args.seed ?? '20260916,4711').split(',').map(Number).filter(Number.isFinite);
const preset = args.preset ?? 'islands';
const teams = num(args.teams, 2);
const players = num(args.players, 2);
const laeufe = num(args.laeufe, 1);
const telefon = Boolean(args.telefon);
const profil = Boolean(args.profil);
const top = num(args.top, 20);
const asJson = Boolean(args.json);
const url = process.env.PA_URL ?? 'http://127.0.0.1:5173/';

const frameBudgetMs = 1000 / 60;

/** Perzentil aus einer sortierten Liste. */
function percentile(sorted, fraction) {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.floor(sorted.length * fraction));
  return sorted[index];
}

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, value) => acc + value, 0);
  return {
    count: sorted.length,
    mean: sorted.length > 0 ? sum / sorted.length : 0,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    max: sorted[sorted.length - 1] ?? 0,
    overBudget: sorted.filter(value => value > frameBudgetMs).length,
  };
}

/** Startet Chrome. Fällt auf das gebündelte Chromium zurück, wenn nötig. */
async function launchBrowser() {
  const varianten = [
    { channel: 'chrome' },
    { channel: 'chrome', args: ['--enable-unsafe-swiftshader'] },
    {},
  ];
  let letzterFehler = null;
  for (const optionen of varianten) {
    try {
      return await chromium.launch(optionen);
    } catch (error) {
      letzterFehler = error;
    }
  }
  throw letzterFehler ?? new Error('Kein Browser startbar');
}

/** Summiert einen Heap-Sampling-Baum: Gesamtbytes und Bytes je Funktion (Eigenanteil). */
function werteAllokationAus(kopf) {
  const je = new Map();
  let gesamt = 0;
  const lauf = knoten => {
    const f = knoten.callFrame;
    if (knoten.selfSize > 0) {
      const name = `${f.functionName || '(anonym)'} ${f.url.split('/').pop().split('?')[0]}:${f.lineNumber + 1}`;
      je.set(name, (je.get(name) ?? 0) + knoten.selfSize);
      gesamt += knoten.selfSize;
    }
    for (const kind of knoten.children ?? []) lauf(kind);
  };
  lauf(kopf);
  return { gesamt, je };
}

/** Eigenzeit je Funktion aus einem CDP-CPU-Profil (ms). */
function werteCpuAus(profile) {
  const byId = new Map(profile.nodes.map(n => [n.id, n]));
  const je = new Map();
  profile.samples.forEach((id, i) => {
    const f = byId.get(id).callFrame;
    const name = `${f.functionName || '(anonym)'} ${f.url.split('/').pop().split('?')[0]}:${f.lineNumber + 1}`;
    je.set(name, (je.get(name) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000);
  });
  return je;
}

const rangliste = (je, teiler) => [...je.entries()].sort((a, b) => b[1] - a[1]).slice(0, top)
  .map(([funktion, wert]) => ({ funktion, wert: +(wert / teiler).toFixed(3) }));

/**
 * Zeit je Bild einschließlich Rasterung: Die Spielschleife wird angehalten (kein `render` mehr) und das
 * letzte Bild `anzahl`-mal neu gezeichnet; ein 1×1-Rücklesen erzwingt die Rasterung. Anders als der
 * Bildabstand ist der Wert nicht auf den Bildtakt gerundet.
 */
async function messeRaster(page, anzahl) {
  return stats(await page.evaluate(async anzahl => {
    const renderer = window.__PA__.game.renderer;
    const mitMessung = renderer.render;
    let args;
    await new Promise(resolve => {
      renderer.render = (...a) => { args = a; renderer.render = () => {}; resolve(); };
    });
    const zeiten = [];
    for (let i = -5; i < anzahl; i++) {
      const t0 = performance.now();
      mitMessung(...args);
      renderer.ctx.getImageData(0, 0, 1, 1);
      if (i >= 0) zeiten.push(performance.now() - t0);
    }
    return zeiten;
  }, anzahl));
}

/** Misst `anzahl` Bilder; `schiessen` feuert alle 20 Bilder, damit Krater, Partikel und Rauch entstehen. */
async function messeSzene(page, cdp, anzahl, schiessen) {
  await cdp.send('HeapProfiler.startSampling', {
    samplingInterval: 16384, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true,
  });
  if (profil) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
  }
  const roh = await page.evaluate(({ anzahl, schiessen }) => new Promise(resolve => {
    const game = window.__PA__.game;
    const mess = window.__paMess;
    mess.render.length = 0;
    const zeiten = [];
    let vorher = null;
    let schuesse = 0;
    let takt = 0;
    let partikelMax = 0;
    function messen(jetzt) {
      if (vorher !== null) zeiten.push(jetzt - vorher);
      vorher = jetzt;
      partikelMax = Math.max(partikelMax, game.renderer.particles?.length ?? 0);
      if (schiessen && takt % 20 === 0 && game.match?.status === 'playing') {
        const id = game.match.activePlayerId;
        if (id !== null && game.match.fire(id, Math.PI / 3 + (schuesse % 5) * 0.1, 60)?.ok !== false) schuesse += 1;
      }
      takt += 1;
      if (zeiten.length >= anzahl) return resolve({ zeiten, render: [...mess.render], schuesse, partikelMax });
      requestAnimationFrame(messen);
    }
    requestAnimationFrame(messen);
  }), { anzahl, schiessen });
  const cpu = profil ? werteCpuAus((await cdp.send('Profiler.stop')).profile) : null;
  const { profile } = await cdp.send('HeapProfiler.stopSampling');
  const allok = werteAllokationAus(profile.head);
  const bilder = Math.max(1, roh.render.length);
  return {
    frameMs: stats(roh.zeiten),
    renderMs: stats(roh.render),
    kibProBild: allok.gesamt / 1024 / bilder,
    schuesse: roh.schuesse,
    partikelMax: roh.partikelMax,
    ...(profil ? { cpuMsProBild: rangliste(cpu, bilder), kibProBildJe: rangliste(allok.je, 1024 * bilder) } : {}),
  };
}

async function messeSeed(browser, seed) {
  const context = await browser.newContext(telefon
    ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
    : { viewport: { width: 1440, height: 900 } });
  // Startseite und Einstieg als gesehen markieren (Schlüssel wie `tests/e2e/helfer/test-basis.mjs`),
  // sonst liegt `#start-button` verdeckt hinter dem Home-Bildschirm.
  await context.addInitScript(() => {
    try { sessionStorage.setItem('pa.home.v1', '1'); localStorage.setItem('pa.einstieg.v1', '1'); } catch { /* kein Speicher */ }
  });
  const page = await context.newPage();
  const seitenfehler = [];
  page.on('pageerror', error => seitenfehler.push(error.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__PA__));

  // Ein Match über das Menü starten — derselbe Weg wie beim Spieler.
  await page.selectOption('#cfg-preset', preset).catch(() => {});
  await page.selectOption('#cfg-teams', String(teams)).catch(() => {});
  await page.selectOption('#cfg-players', String(players)).catch(() => {});
  await page.evaluate(() => { const d = document.getElementById('cfg-erweitert'); if (d) d.open = true; });
  await page.fill('#cfg-seed', String(seed));
  await page.click('#start-button');
  await page.waitForFunction(() => Boolean(window.__PA__?.game?.match), null, { timeout: 30_000 });
  // Kartenaufbau, Ladebild und Kulisse abwarten, sonst zählt die Messung das Backen mit.
  await page.waitForTimeout(3000);

  /*
   * Das Terrain-Backen wird EINZELN gemessen: Es ist der teuerste Vorgang und
   * fällt nur beim Kartenaufbau an. Als eigener Wert ist erkennbar, ob eine
   * Änderung daran etwas verschoben hat — im Frame-Durchschnitt ginge es unter.
   */
  const terrainBake = await page.evaluate(() => {
    const renderer = window.__PA__.game.renderer;
    const quelle = renderer.terrainSource;
    if (!quelle) return null;
    const messungen = [];
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      renderer.buildTerrainLayer(quelle.bitmap, quelle.width, quelle.height);
      messungen.push(performance.now() - start);
    }
    return { messungen, width: quelle.width, height: quelle.height };
  });
  await page.waitForTimeout(500);

  await page.evaluate(() => {
    const renderer = window.__PA__.game.renderer;
    const mess = window.__paMess = { render: [] };
    const original = renderer.render.bind(renderer);
    renderer.render = (...a) => {
      const t0 = performance.now();
      original(...a);
      mess.render.push(performance.now() - t0);
    };
  });

  const cdp = await context.newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  if (telefon) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  const idle = await messeSzene(page, cdp, frames, false);
  const shooting = await messeSzene(page, cdp, frames, true);
  const raster = await messeRaster(page, 60);
  const browserInfo = await page.evaluate(() => ({ ua: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency ?? null }));
  await context.close();
  const bake = terrainBake?.messungen ?? [];
  return {
    seed,
    browser: browserInfo,
    idle,
    shooting,
    rasterMs: raster,
    terrainBakeMs: {
      mean: bake.length ? bake.reduce((a, b) => a + b, 0) / bake.length : 0,
      width: terrainBake?.width ?? null,
      height: terrainBake?.height ?? null,
    },
    pageErrors: seitenfehler,
  };
}

async function main() {
  const browser = await launchBrowser();
  const messungen = [];
  try {
    for (let lauf = 1; lauf <= laeufe; lauf++) {
      for (const seed of seeds) messungen.push({ lauf, ...await messeSeed(browser, seed) });
    }
  } finally {
    await browser.close();
  }

  if (asJson) {
    console.log(JSON.stringify({ preset, telefon, frames, budgetMs: frameBudgetMs, messungen }, null, 2));
    return;
  }

  console.log('Browser-Profiling — Rendering im echten Frame-Takt (headless: Software-Rasterung ohne GPU)');
  console.log(`  Karte ${preset}, ${telefon ? 'Telefon 844×390 DPR 3, CPU 4-fach gedrosselt' : 'Rechner 1440×900'}, ${frames} Bilder je Szene`);
  console.log('  Lauf Seed      Szene    | Bildzeit p50/p95 ms | render() p50/p95 ms | KiB/Bild | über Budget | Schüsse/Partikel');
  for (const m of messungen) {
    for (const [name, s] of [['ruhig', m.idle], ['Schüsse', m.shooting]]) {
      console.log(`  ${String(m.lauf).padStart(4)} ${String(m.seed).padEnd(9)} ${name.padEnd(8)} | `
        + `${s.frameMs.p50.toFixed(1).padStart(8)} / ${s.frameMs.p95.toFixed(1).padStart(8)} | `
        + `${s.renderMs.p50.toFixed(2).padStart(8)} / ${s.renderMs.p95.toFixed(2).padStart(8)} | `
        + `${s.kibProBild.toFixed(1).padStart(8)} | ${String(s.frameMs.overBudget).padStart(11)} | ${s.schuesse}/${s.partikelMax}`);
    }
    console.log(`       render()+Rasterung (angehalten, nach den Schüssen) p50/p95 ${m.rasterMs.p50.toFixed(1)} / ${m.rasterMs.p95.toFixed(1)} ms`);
    console.log(`       Terrain-Backen ${m.terrainBakeMs.mean.toFixed(0)} ms (${m.terrainBakeMs.width}×${m.terrainBakeMs.height})`);
    for (const fehler of m.pageErrors.slice(0, 5)) console.log(`       SEITENFEHLER: ${fehler.slice(0, 120)}`);
    if (profil) {
      for (const [name, s] of [['ruhig', m.idle], ['Schüsse', m.shooting]]) {
        console.log(`  Profil ${name}: CPU-Eigenzeit je Bild (ms)`);
        for (const z of s.cpuMsProBild) console.log(`    ${z.wert.toFixed(3).padStart(8)}  ${z.funktion}`);
        console.log(`  Profil ${name}: Allokation je Bild (KiB)`);
        for (const z of s.kibProBildJe) console.log(`    ${z.wert.toFixed(3).padStart(8)}  ${z.funktion}`);
      }
    }
  }
}

main().catch(error => {
  console.error('Profiling fehlgeschlagen:', error.message);
  process.exit(1);
});
