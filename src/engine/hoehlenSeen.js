/**
 * Seen in Höhlen (Geländefassung 22, TODO 2.2): Beim Partiebeginn bekommt jeder geschlossene Hohlraum über dem Meeresspiegel
 * (Luft, die weder den Himmel noch den Kartenrand erreicht) einen flachen See am Grund: höchstens `HOEHLEN_SEEN.maxTiefe` px tief
 * (unter der halben Figurenhöhe) und höchstens `HOEHLEN_SEEN.anteil` der Hohlraumhöhe, damit niemand darin ertrinkt. Wird die Höhle aufgeschossen, läuft das Wasser
 * mit dem Wasserlauf (Biomregel 5) aus. Rechnet auf dem Raster des Wasserfelds, ohne Zufall.
 *
 * @module hoehlenSeen
 */
import { HOEHLEN_SEEN, MULDEN, WASSERFALL, WASSERFALL_MEHR } from '../shared/config/gelaende.js';

/**
 * @param {object} feld - Wasserfeld (`width`, `height`, `worldScale`, `setLevel`, `getLevel`)
 * @param {(gx:number, gy:number) => boolean} fest - fest auf dem Wasserraster
 * @param {number} spiegel - Meeresspiegel als Rasterzeile (darunter ist schon geflutet)
 * @returns {{seen:number, zellen:number, becken:object[]}}
 */
export function fuelleHoehlenSeen(feld, fest, spiegel) {
  const W = feld.width;
  const H = feld.height;
  const s = feld.worldScale || 1;
  const grenze = Math.min(H, spiegel);
  const marke = new Int32Array(W * H); // 0 = unbesucht, -1 = außen, k > 0 = Hohlraum k
  const stapel = [];
  const flute = (start, wert, liste) => {
    stapel.length = 0;
    stapel.push(start);
    marke[start] = wert;
    while (stapel.length) {
      const i = stapel.pop();
      if (liste) liste.push(i);
      const x = i % W;
      const y = (i - x) / W;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= grenze) continue;
        const j = ny * W + nx;
        if (marke[j] !== 0 || fest(nx, ny)) continue;
        marke[j] = wert;
        stapel.push(j);
      }
    }
  };
  // 1. Außenluft: alles, was vom oberen Rand, den Seitenrändern oder dem Meer (Zeile über dem Spiegel) erreichbar ist.
  for (let x = 0; x < W; x += 1) {
    if (!fest(x, 0) && marke[x] === 0) flute(x, -1, null);
    const y = grenze - 1;
    if (y > 0 && !fest(x, y) && marke[y * W + x] === 0) flute(y * W + x, -1, null);
  }
  for (let y = 0; y < grenze; y += 1) {
    for (const x of [0, W - 1]) if (!fest(x, y) && marke[y * W + x] === 0) flute(y * W + x, -1, null);
  }
  // 2. Geschlossene Hohlräume: flacher See am Grund.
  const maxTiefe = Math.max(1, Math.floor(HOEHLEN_SEEN.maxTiefe / s));
  let seen = 0;
  let zellen = 0;
  const becken = []; // Fassung 25: Seen für die Wasserfallplanung (Spalten, Pegelzeile, tiefste Zeile)
  let k = 0;
  for (let i = 0; i < W * grenze; i += 1) {
    if (marke[i] !== 0 || fest(i % W, (i - (i % W)) / W)) continue;
    k += 1;
    const raum = [];
    flute(i, k, raum);
    if (raum.length < HOEHLEN_SEEN.minZellen) continue;
    let oben = Infinity;
    let unten = -1;
    for (const j of raum) { const y = Math.floor(j / W); if (y < oben) oben = y; if (y > unten) unten = y; }
    const tiefe = Math.min(maxTiefe, Math.floor((unten - oben + 1) * HOEHLEN_SEEN.anteil));
    if (tiefe < 1) continue;
    const ab = unten - tiefe + 1;
    let n = 0;
    let nx0 = W; let nx1 = -1; let x0 = W; let x1 = -1;
    for (const j of raum) {
      const y = Math.floor(j / W);
      if (y < ab) continue;
      const x = j % W;
      feld.setLevel(x, y, 1);
      n += 1;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y === ab) { if (x < nx0) nx0 = x; if (x > nx1) nx1 = x; }
    }
    if (n > 0) { seen += 1; zellen += n; becken.push({ x0, x1, pegel: ab, boden: unten, nx0, nx1 }); }
  }
  return { seen, zellen, becken };
}

/**
 * Teiche in Mulden (Geländefassung 22, TODO 2.2 „Mulden auf Inseln“): Talsenken der Oberfläche über dem Meer füllen sich bis zum
 * niedrigeren Rand (wie Regen, der stehen bleibt), höchstens `HOEHLEN_SEEN.maxTiefe` px tief; die Wasseroberfläche bleibt eben.
 * Senken schmaler als `MULDEN.minBreite` Zellen bleiben trocken.
 *
 * @returns {{x0:number, x1:number, pegel:number, boden:number}[]} Teiche auf dem Wasserraster (Spalten, Pegelzeile, tiefste Zeile)
 */
export function fuelleMulden(feld, fest, spiegel) {
  const W = feld.width;
  const grenze = Math.min(feld.height, spiegel);
  const s = feld.worldScale || 1;
  const maxT = Math.max(1, Math.floor(HOEHLEN_SEEN.maxTiefe / s));
  const ob = new Int32Array(W).fill(-1);
  for (let x = 0; x < W; x += 1) { for (let y = 0; y < grenze; y += 1) if (fest(x, y)) { ob[x] = y; break; } }
  const teiche = [];
  let a = 0;
  while (a < W) {
    if (ob[a] < 0) { a += 1; continue; }
    let b = a;
    while (b + 1 < W && ob[b + 1] >= 0) b += 1;
    // Abschnitt [a, b] mit Boden: Pegel je Spalte = tieferer der beiden höchsten Ränder (Zeile: kleiner = höher).
    const links = new Int32Array(b - a + 1);
    const rechts = new Int32Array(b - a + 1);
    for (let x = a; x <= b; x += 1) links[x - a] = x === a ? ob[x] : Math.min(links[x - a - 1], ob[x]);
    for (let x = b; x >= a; x -= 1) rechts[x - a] = x === b ? ob[x] : Math.min(rechts[x - a + 1], ob[x]);
    let x = a;
    while (x <= b) {
      const w = Math.max(links[x - a], rechts[x - a]);
      if (w >= ob[x]) { x += 1; continue; }
      let e = x;
      while (e + 1 <= b && Math.max(links[e + 1 - a], rechts[e + 1 - a]) < ob[e + 1]) e += 1;
      if (e - x + 1 >= MULDEN.minBreite) {
        let boden = 0;
        for (let k = x; k <= e; k += 1) boden = Math.max(boden, ob[k]);
        const pegel = Math.max(w, boden - maxT);
        // Dicht? Von den Teichzellen über Luft unter dem Pegel: erreicht der Weg eine Zelle außerhalb des Teichs (Loch in eine Höhle,
        // tieferer Rand), liefe er beim ersten Wecken aus — dann bleibt die Mulde trocken.
        const imTeich = (gx, gy) => gx >= x && gx <= e && gy >= pegel && gy < ob[gx];
        const gesehen = new Set();
        const weg = [];
        for (let k = x; k <= e; k += 1) for (let y = pegel; y < ob[k]; y += 1) { const j = y * W + k; gesehen.add(j); weg.push(j); }
        let dicht = true;
        while (weg.length && dicht) {
          const j = weg.pop();
          const gx = j % W;
          const gy = (j - gx) / W;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1]]) {
            const nx = gx + dx;
            const ny = gy + dy;
            if (nx < 0 || nx >= W || ny >= feld.height || ny < pegel) continue;
            const nj = ny * W + nx;
            if (gesehen.has(nj) || fest(nx, ny)) continue;
            if (!imTeich(nx, ny)) { dicht = false; break; }
            gesehen.add(nj);
            weg.push(nj);
          }
        }
        let n = 0;
        if (dicht) for (let k = x; k <= e; k += 1) for (let y = pegel; y < ob[k]; y += 1) { feld.setLevel(k, y, 1); n += 1; }
        // Nasse Spalten (Boden unter dem Pegel): dort steht wirklich Wasser.
        let nx0 = -1; let nx1 = -1;
        for (let k = x; k <= e; k += 1) if (ob[k] > pegel) { if (nx0 < 0) nx0 = k; nx1 = k; }
        if (n > 0) teiche.push({ x0: x, x1: e, pegel, boden, nx0, nx1 });
      }
      x = e + 1;
    }
    a = b + 1;
  }
  return teiche;
}

/** Wasserfälle je Wasserfeld (Planung beim Bau, Schritt im Takt). */
const FAELLE = new WeakMap();

/**
 * Wasserfälle (Geländefassung 22, TODO 2.2): Liegt ein Teich am Fuß einer Felswand von mindestens `WASSERFALL.minHoehe` Zellen,
 * quillt Wasser knapp unter der Wandkrone aus dem Fels und stürzt in den Teich. Ein Kreislauf pumpt dieselbe Menge aus dem Teich
 * zurück (die Gesamtmenge bleibt gleich, nichts läuft voll). Höchstens `WASSERFALL.anzahl` je Karte, die höchsten Wände zuerst.
 * `amFels` (Geländefassung 24): Die Wand wird direkt neben der ersten nassen Spalte gemessen, nicht neben dem ganzen Teichbereich —
 * so liegt die Quelle am Fels. Bis Fassung 23 stand sie auf Kronenhöhe der Muldenwand über dem Wasser und schwebte, wenn die
 * Mulde breiter war als der Teich (gemessen: 13 von 15 Fällen auf 12 Menükarten).
 */
export function planeWasserfaelle(feld, fest, teiche, amFels = false) {
  const kandidaten = [];
  for (const t of teiche) {
    for (const seite of [-1, 1]) {
      // Bis Fassung 23 die Spalte neben dem Teichbereich; ab 24 die Spalte direkt neben der Quelle (die Wand, aus der sie quillt).
      const rand = amFels ? (seite < 0 ? t.nx0 - 1 : t.nx1 + 1) : seite < 0 ? t.x0 - 1 : t.x1 + 1;
      if (rand < 0 || rand >= feld.width) continue;
      let krone = -1;
      for (let y = 0; y < t.pegel; y += 1) if (fest(rand, y)) { krone = y; break; }
      if (krone < WASSERFALL.kroneAb) continue; // keine Wand bis an den oberen Kartenrand
      const hoehe = t.pegel - krone;
      if (hoehe < WASSERFALL.minHoehe || hoehe > WASSERFALL.maxHoehe) continue;
      // Quelle über der ersten nassen Spalte auf dieser Seite (zwei Zellen breit, zum Teich hin): so stürzt das Wasser in den Teich.
      const qx = seite < 0 ? t.nx0 : t.nx1 - 1;
      const qy = krone + 1;
      if (qx < 0 || qx + 1 >= feld.width || fest(qx, qy) || fest(qx + 1, qy)) continue;
      let frei = true;
      for (let y = qy; y < t.pegel && frei; y += 1) if (fest(qx, y) || fest(qx + 1, y)) frei = false;
      if (!frei) continue;
      kandidaten.push({ hoehe, qx, qy, teich: t });
    }
  }
  kandidaten.sort((p, q) => q.hoehe - p.hoehe || p.qx - q.qx);
  const faelle = kandidaten.slice(0, WASSERFALL.anzahl).map(k => ({ qx: k.qx, qy: k.qy, x0: k.teich.x0, x1: k.teich.x1, pegel: k.teich.pegel, boden: k.teich.boden }));
  if (faelle.length) FAELLE.set(feld, faelle);
  return faelle;
}

/**
 * Mehr Wasserfälle (Geländefassung 25): Kandidaten aus Teichen (Regel der Fassung 24), aus Höhlenseen (Quelle knapp unter der Decke
 * an der Höhlenwand) und von Klippen ins Meer (Quelle knapp unter der Kante, die Pumpe nimmt aus dem Meer am Fuß). Immer zwei Zellen
 * breit, mit Fels neben der Quelle und freiem Fall bis zum Wasser. Die höchsten zuerst, mit Mindestabstand.
 */
export function planeMehrWasserfaelle(feld, fest, teiche, seen, spiegel) {
  const W = feld.width;
  const kandidaten = [];
  const frei = (qx, von, bis) => { for (let y = von; y < bis; y += 1) if (fest(qx, y) || fest(qx + 1, y)) return false; return true; };
  const neben = (seite, qx) => (seite < 0 ? qx - 1 : qx + 2);
  const nimm = (hoehe, qx, qy, becken, art) => {
    if (hoehe < WASSERFALL.minHoehe || hoehe > WASSERFALL.maxHoehe || qx < 0 || qx + 1 >= W) return;
    kandidaten.push({ hoehe, qx, qy, becken, art });
  };
  // Teiche: wie Fassung 24 (Wand direkt neben der ersten nassen Spalte, Quelle knapp unter ihrer Krone).
  for (const t of teiche) {
    for (const seite of [-1, 1]) {
      const qx = seite < 0 ? t.nx0 : t.nx1 - 1;
      const wand = neben(seite, qx);
      if (wand < 0 || wand >= W) continue;
      let krone = -1;
      for (let y = 0; y < t.pegel; y += 1) if (fest(wand, y)) { krone = y; break; }
      if (krone < WASSERFALL.kroneAb) continue;
      const qy = krone + 1;
      if (frei(qx, qy, t.pegel)) nimm(t.pegel - krone, qx, qy, t, 'teich');
    }
  }
  // Höhlenseen: die Wand steht am Seeufer; die Quelle sitzt in der Ecke unter der Decke.
  for (const t of seen) {
    for (const seite of [-1, 1]) {
      const qx = seite < 0 ? t.nx0 : t.nx1 - 1;
      const wand = neben(seite, qx);
      if (wand < 0 || wand >= W || !fest(wand, t.pegel)) continue;
      let y = t.pegel - 1;
      while (y >= 0 && !fest(qx, y) && !fest(qx + 1, y)) y -= 1;
      const qy = y + 1;
      if (y >= 0 && fest(wand, qy)) nimm(t.pegel - qy, qx, qy, t, 'hoehle');
    }
  }
  // Klippen ins Meer: offene Meeresspalte (kein Fels über dem Spiegel, Wasser am Spiegel) neben einer hohen Felsspalte.
  if (spiegel > 0 && spiegel < feld.height) {
    const ob = new Int32Array(W).fill(-1);
    for (let x = 0; x < W; x += 1) for (let y = 0; y < spiegel; y += 1) if (fest(x, y)) { ob[x] = y; break; }
    const meer = x => x >= 0 && x < W && ob[x] < 0 && feld.getLevel(x, spiegel) > 0.5;
    const m = WASSERFALL_MEHR;
    for (let x = 1; x + 1 < W; x += 1) {
      for (const seite of [-1, 1]) {
        const qx = seite < 0 ? x : x - 1;
        const wand = neben(seite, qx);
        if (!meer(qx) || !meer(qx + 1) || wand < 0 || wand >= W || ob[wand] < WASSERFALL.kroneAb) continue;
        const qy = ob[wand] + 1;
        if (!fest(wand, qy)) continue;
        const bx0 = seite < 0 ? qx : Math.max(0, qx + 1 - m.meerBreite);
        const becken = { x0: bx0, x1: Math.min(W - 1, bx0 + m.meerBreite), pegel: spiegel, boden: spiegel + m.meerTiefe };
        nimm(spiegel - ob[wand], qx, qy, becken, 'klippe');
      }
    }
  }
  kandidaten.sort((p, q) => q.hoehe - p.hoehe || p.qx - q.qx);
  const faelle = [];
  for (const k of kandidaten) {
    if (faelle.length >= WASSERFALL_MEHR.anzahl) break;
    if (faelle.some(f => Math.abs(f.qx - k.qx) < WASSERFALL_MEHR.abstand)) continue;
    faelle.push({ qx: k.qx, qy: k.qy, x0: k.becken.x0, x1: k.becken.x1, pegel: k.becken.pegel, boden: k.becken.boden, art: k.art });
  }
  if (faelle.length) FAELLE.set(feld, faelle);
  return faelle;
}

/** Die geplanten Wasserfälle eines Wasserfelds (Kopie, für Tests und Messungen); leer, wenn keine. */
export function wasserfaelleVon(feld) {
  return (FAELLE.get(feld) ?? []).map(f => ({ ...f }));
}

/** Ein Takt der Wasserfälle: alle `WASSERFALL.alle` Takte die Quelle auffüllen, dieselbe Menge unten aus dem Teich nehmen. */
export function wasserfallSchritt(feld, takt) {
  const faelle = FAELLE.get(feld);
  if (!faelle || takt % WASSERFALL.alle !== 0) return;
  const s = feld.worldScale || 1;
  for (const f of faelle) {
    let bedarf = Math.min(WASSERFALL.menge, 2 - feld.getLevel(f.qx, f.qy) - feld.getLevel(f.qx + 1, f.qy));
    if (bedarf <= 0) continue;
    let genommen = 0;
    for (let y = f.boden; y >= f.pegel && bedarf > 0; y -= 1) {
      for (let x = f.x0; x <= f.x1 && bedarf > 0; x += 1) {
        const l = feld.getLevel(x, y);
        if (l <= 0 || (y === f.qy && (x === f.qx || x === f.qx + 1))) continue;
        const d = Math.min(l, bedarf);
        feld.setLevel(x, y, l - d);
        bedarf -= d;
        genommen += d;
      }
    }
    if (genommen <= 0) continue;
    const links = Math.min(genommen, 1 - feld.getLevel(f.qx, f.qy));
    feld.setLevel(f.qx, f.qy, feld.getLevel(f.qx, f.qy) + links);
    feld.setLevel(f.qx + 1, f.qy, feld.getLevel(f.qx + 1, f.qy) + genommen - links);
    feld.wecke?.(f.qx * s, f.qy * s, (f.boden - f.qy + 4) * s);
  }
}

/** Seen in Höhlen, Teiche in Mulden und Wasserfälle in einem Zug (Partiebeginn, Geländefassung 22). */
export function baueWasserstellen(feld, fest, spiegel, amFels = false, mehr = false) {
  const { seen, zellen, becken } = fuelleHoehlenSeen(feld, fest, spiegel);
  const teiche = fuelleMulden(feld, fest, spiegel);
  const faelle = mehr ? planeMehrWasserfaelle(feld, fest, teiche, becken, spiegel) : planeWasserfaelle(feld, fest, teiche, amFels);
  return { seen, zellen, teiche: teiche.length, faelle: faelle.length, arten: faelle.map(f => f.art ?? 'teich') };
}
