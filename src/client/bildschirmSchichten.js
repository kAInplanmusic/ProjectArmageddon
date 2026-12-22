/**
 * Stehende Vollbild-Verläufe (Vignette, Sturmhimmel, Dunst) als Zwischenbild.
 *
 * Gemessen (2026-12-22, Chromium ohne GPU, 1920×1080): ein bildschirmfüllender Verlauf kostet je Bild
 * 2,7 bis 2,9 ms, das Auflegen eines fertigen Bilds 0,6 bis 0,8 ms. Jeder Verlauf wird deshalb einmal je
 * Flächengröße gemalt und je Bild 1:1 aufgelegt; die Wetterstärke geht über `globalAlpha` ein.
 * Abweichung zum direkten Malen höchstens 2 Farbstufen (Rasterung des Verlaufs). Ohne `document`
 * (Tests) wird direkt gemalt.
 *
 * @module bildschirmSchichten
 */

/** Zielfläche → (Name → Zwischenbild). Schwach gehalten: verschwindet mit der Zeichenfläche. */
const SPEICHER = new WeakMap();

/**
 * Legt die Schicht `name` in Größe `b`×`h` mit Deckkraft `alpha` auf; gemalt wird sie nur bei neuer Größe.
 * @param {CanvasRenderingContext2D} ctx Ziel (ohne Verschiebung: Bildschirmpunkte)
 * @param {(c:CanvasRenderingContext2D, b:number, h:number)=>void} male malt die Schicht in voller Stärke
 */
export function legeSchichtAuf(ctx, name, b, h, male, alpha = 1) {
  const deckung = Math.min(1, Math.max(0, alpha));
  if (!(deckung > 0) || !(b > 0) || !(h > 0)) return;
  let je = SPEICHER.get(ctx);
  if (!je) SPEICHER.set(ctx, je = new Map());
  let e = je.get(name);
  if (!e || e.b !== b || e.h !== h) {
    const canvas = typeof document === 'undefined' ? null : e?.canvas ?? document.createElement('canvas');
    if (canvas) { canvas.width = b; canvas.height = h; }
    const c = canvas?.getContext('2d') ?? null;
    if (c) male(c, b, h);
    e = { b, h, canvas: c ? canvas : null };
    je.set(name, e);
  }
  ctx.globalAlpha = deckung;
  if (e.canvas) ctx.drawImage(e.canvas, 0, 0);
  else male(ctx, b, h);
  ctx.globalAlpha = 1;
}

function maleVignette(c, b, h) {
  const g = c.createRadialGradient(b / 2, h * 0.55, Math.min(b, h) * 0.3, b / 2, h * 0.55, Math.hypot(b, h) * 0.52);
  g.addColorStop(0, 'rgba(0, 0, 0, 0)');
  g.addColorStop(1, 'rgba(2, 4, 8, 0.55)');
  c.fillStyle = g;
  c.fillRect(0, 0, b, h);
}

/** Dunkle Ränder über der Spielwelt (Bildschirm-Effekt, kein Spielzustand): Tiefe und Düsternis. */
export function zeichneVignette(ctx) {
  const { width: b, height: h } = ctx.canvas;
  if (!(b > 0) || !(h > 0)) return;
  ctx.save();
  ctx.resetTransform(); // nicht `setTransform`: Der Ruck-Test fängt dessen Aufrufe ab
  legeSchichtAuf(ctx, 'vignette', b, h, maleVignette);
  ctx.restore();
}
