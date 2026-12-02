/**
 * Geheimgänge im Bild (Geländefassung 23, `shared/geheimgang.js`): Der Gang ist im Motor Luft. Die Geländeschicht wird aber aus einer
 * Kopie der Bitmap gebaut, in der die Gänge gefüllt sind (`fuelleFuerAnzeige`): Textur, Umrisse, Zapfen und Pflanzen wissen nichts
 * von ihm. Berührt ein Krater den Gang, wird er ausgeschnitten und sichtbar (einmal, mit Protokollzeile). Nur Anzeige.
 *
 * @module geheimgang
 */

/** Kopie der Bitmap mit gefüllten Gängen für den Bau der Geländeschicht; ohne Gänge die Bitmap selbst. */
export function fuelleFuerAnzeige(bitmap, breite, liste) {
  if (!bitmap || !liste?.length) return bitmap;
  const kopie = Uint8Array.from(bitmap);
  for (const g of liste) for (let y = g.y0; y <= g.y1; y += 1) kopie.fill(1, y * breite + g.x0, y * breite + g.x1 + 1);
  return kopie;
}

export class GeheimGaenge {
  constructor() { this.liste = []; }

  /**
   * Neue Karte: Gänge merken. `anzeige` ist die Bitmap, aus der die Geländeschicht gebaut wurde (`fuelleFuerAnzeige`); ein geöffneter
   * Gang wird auch dort Luft, damit ein späterer Neubau der Ebene (Texturen nachgeladen) ihn offen lässt.
   */
  setze(liste, anzeige = null, breite = 0) {
    this.liste = (liste ?? []).map(g => ({ x0: g.x0, y0: g.y0, x1: g.x1, y1: g.y1, offen: false }));
    this.anzeige = anzeige;
    this.breite = breite;
  }

  /**
   * Ein Krater bei (x, y) mit Radius r: berührt er einen verdeckten Gang (mit 2 px Rand), wird der Gang sichtbar.
   * @returns {number} Zahl der eben geöffneten Gänge
   */
  pruefe(x, y, r, layer) {
    let n = 0;
    for (const g of this.liste) {
      if (g.offen) continue;
      const nx = Math.max(g.x0 - 2, Math.min(x, g.x1 + 2));
      const ny = Math.max(g.y0 - 2, Math.min(y, g.y1 + 2));
      if ((nx - x) ** 2 + (ny - y) ** 2 > r * r) continue;
      g.offen = true;
      layer?.getContext?.('2d')?.clearRect(g.x0, g.y0, g.x1 - g.x0 + 1, g.y1 - g.y0 + 1);
      if (this.anzeige && this.breite) for (let yy = g.y0; yy <= g.y1; yy += 1) this.anzeige.fill(0, yy * this.breite + g.x0, yy * this.breite + g.x1 + 1);
      n += 1;
    }
    return n;
  }
}

export default GeheimGaenge;
