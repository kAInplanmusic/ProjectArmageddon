/**
 * Zielen relativ zur Planetenoberfläche (Biomregel-Fassung 14, TODO 2.12a C3).
 *
 * Der Spieler stellt den Winkel wie gewohnt ein (0 bis π, 0 = waagrecht nach rechts), aber im gedrehten Bild der Figur:
 * 0° liegt dann waagrecht zur Oberfläche. Zum Motor geht der Weltwinkel (ganzer Kreis, −π bis π), den der Motor auf
 * Planetenkarten ab Fassung 14 annimmt. Nur Eingabe und Anzeige; der Motor rechnet nichts davon nach.
 *
 * Drehung `w` = `planetDrehung` (Canvas-Drehung der Figur): Weltwinkel = Winkel im Bild − w.
 *
 * @module zielRelativ
 */
import { planetDrehung } from './rendererOverlays.js';

/** Auf (−π, π] bringen. */
export function aufKreis(winkel) {
  let a = winkel % (2 * Math.PI);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a <= -Math.PI) a += 2 * Math.PI;
  return a;
}

/** Weltwinkel aus dem Winkel relativ zur Oberfläche. */
export function weltWinkel(relativ, drehung) {
  return drehung ? aufKreis(relativ - drehung) : relativ;
}

/** Winkel relativ zur Oberfläche aus dem Weltwinkel. */
export function relativerWinkel(welt, drehung) {
  return drehung ? aufKreis(welt + drehung) : welt;
}

/**
 * Drehung der aktiven Figur, wenn relativ gezielt wird, sonst 0.
 * @param {{x:number, y:number}|null} figur
 * @param {{x:number, y:number}|null} zentrum - nur gesetzt, wenn die Partie relativ zielt (Fassung 14 auf Planeten)
 */
export function zielDrehung(figur, zentrum) {
  return figur && zentrum ? planetDrehung(figur.x, figur.y, zentrum) : 0;
}
