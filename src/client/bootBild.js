/**
 * Bootsbild (Bodenobjektfassung 13, TODO 2.12f): die schwimmenden Boote im Renderer.
 *
 * Die Engine führt Boote als schlichte Einträge `{id, x, y, gestrandet}` (`engine/boote.js`,
 * Snapshot); das Bild entsteht hier aus `BOOTE`-Maßen — Rumpf mit Spiegel, Deckstreifen und
 * Gischt an der Wasserlinie. `gestrandet` zeichnet ohne Gischt (das Boot liegt am Fels).
 * Alles stehend: die Bewegung liefert die Engine in `x`/`y`, eine eigene Animation würde
 * online und lokal auseinanderlaufen.
 *
 * Der Renderer hängt an einem bestehenden Zeilenbudget (QV-5): Import und Aufruf laufen
 * zeilenneutral mit, deshalb dieses eigene Modul statt Code in `renderer.js`.
 *
 * @module bootBild
 */
import { BOOTE } from '../shared/config/bodenobjekte.js';

/** Rumpf, Deck und Gischt für ein Boot an `(b.x, b.y)` (b.y = Decksobenkante). */
export function zeichneBoote(ctx, boote) {
  if (!Array.isArray(boote) || !boote.length || !ctx) return;
  for (const b of boote) {
    if (!Number.isFinite(b?.x) || !Number.isFinite(b.y)) continue;
    const halb = BOOTE.halb;
    const deck = BOOTE.deck;
    const rumpf = BOOTE.rumpf;
    ctx.save();
    ctx.translate(Math.round(b.x), Math.round(b.y));
    // Rumpf: oben voll breit, nach unten zusammenlaufend, mit gerundetem Kiel.
    ctx.beginPath();
    ctx.moveTo(-halb, deck);
    ctx.lineTo(-halb + 6, deck + rumpf + 5);
    ctx.quadraticCurveTo(0, deck + rumpf + 11, halb - 6, deck + rumpf + 5);
    ctx.lineTo(halb, deck);
    ctx.closePath();
    ctx.fillStyle = '#7a4f2a';
    ctx.strokeStyle = '#43280f';
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    // Deckstreifen zwischen den Relings.
    ctx.beginPath();
    ctx.rect(-halb + 4, 0, halb * 2 - 8, deck);
    ctx.fillStyle = '#d9a86a';
    ctx.strokeStyle = '#8a5a2f';
    ctx.lineWidth = 1;
    ctx.fill();
    ctx.stroke();
    // Bug und Heck ragen als kleine Knie über das Deck.
    ctx.fillStyle = '#7a4f2a';
    ctx.strokeStyle = '#43280f';
    ctx.lineWidth = 1.5;
    for (const seite of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(seite * (halb - 1), deck);
      ctx.lineTo(seite * halb, -5);
      ctx.lineTo(seite * (halb - 7), deck);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Gischt an der Wasserlinie — nur schwimmend, nicht gestrandet.
    if (!b.gestrandet) {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-halb + 9, deck + rumpf + 3, 5, Math.PI * 1.1, Math.PI * 1.9);
      ctx.arc(halb - 9, deck + rumpf + 3, 5, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.restore();
  }
}
