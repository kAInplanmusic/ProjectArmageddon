/**
 * Erreichbarkeitsprüfung: Kann jede Figur jeden Gegner erreichen?
 *
 * ## Warum diese Datei existiert
 *
 * Der autonome Generator erzeugt 2D-Masken mit Höhlen und — bei hoher
 * Inseligkeit — getrennte Landmassen. Das ist gewollt. Aber es gibt einen
 * Fall, der das Spiel kaputt macht, ohne dass es auffällt:
 *
 *   **Eine Figur steht auf einer Insel, die niemand erreichen kann.**
 *
 * Sie kann nicht beschossen werden (keine Sichtlinie über eine zu große
 * Lücke), und sie kann nicht hinüberkommen. Die Partie wird dann nicht
 * verloren, sondern **läuft aus** — bis die Rundengrenze greift und der Sieger
 * nach übrigem Leben bestimmt wird. Ein Spieler, der 40 Minuten auf einer
 * unerreichbaren Insel sitzt, hat nicht gespielt.
 *
 * ## Was geprüft wird
 *
 * Die Landmasse wird in **zusammenhängende Flächen** zerlegt (Flutfüllung über
 * die 4er-Nachbarschaft). Für jede Figur wird festgestellt, auf welcher Fläche
 * sie steht. Dann gilt:
 *
 *   **Jede Fläche, auf der eine Figur steht, muss ein Projektil erreichen.**
 *
 * ## Warum nicht „alle Flächen müssen verbunden sein"
 *
 * Ein durchgehender Landweg ist NICHT nötig — Artillerie schießt über Lücken.
 * Eine Insel in Schussweite ist vollwertiger Teil des Spiels. Geprüft wird
 * deshalb nicht „erreichbar zu Fuß", sondern **„erreichbar überhaupt"**:
 * Entweder über einen Landweg ODER über eine Flugbahn.
 *
 * ## Die Flugbahnprüfung
 *
 * Eine Wurfparabel von A nach B existiert, wenn B innerhalb der maximalen
 * Wurfweite liegt. Die Weite hängt von der Abschussgeschwindigkeit ab; sie ist
 * hier aus der stärksten Waffe des Spiels abgeleitet — nicht geraten.
 *
 * @module erreichbarkeit
 */

/**
 * Zerlegt die Landmasse in zusammenhängende Flächen.
 *
 * Die 4er-Nachbarschaft (nicht 8er): Über eine Diagonale kann eine Figur nicht
 * laufen, und ein Projektil fliegt ohnehin frei. Ein 8er-Zusammenhang würde
 * Flächen verschmelzen, die praktisch getrennt sind.
 *
 * @param {Uint8Array} bitmap
 * @param {number} width
 * @param {number} height
 * @returns {Int32Array} Flächennummer je Pixel, -1 für Luft
 */
export function findeFlaechen(bitmap, width, height) {
  const { anzahlLaeufe, anfang, ende, zeile, nummer, groessen } = zerlegeLaeufe(bitmap, width, height);
  const flaeche = new Int32Array(width * height).fill(-1);
  for (let i = 0; i < anzahlLaeufe; i += 1) {
    const basis = zeile[i] * width;
    flaeche.fill(nummer[i], basis + anfang[i], basis + ende[i]);
  }
  return { flaeche, groessen, anzahl: groessen.length };
}

/**
 * Die Zusammenhangsflächen als Zeilenläufe (Union-Find): Ein Lauf ist ein Stück fester Pixel einer Zeile, zwei Läufe
 * benachbarter Zeilen gehören zusammen, wenn sie sich in der Spalte überlappen (4er-Nachbarschaft).
 *
 * Nummeriert wird nach dem ersten Pixel in Scan-Reihenfolge — dieselben Nummern und Größen wie bei der früheren
 * Flutfüllung je Pixel (Matchstart: sie war der größte Einzelposten). Wer nur die Größen braucht
 * (`terrainGen3.massenUeberWasser`), spart das Flächenfeld.
 *
 * @returns {{anzahlLaeufe:number, anfang:Int32Array, ende:Int32Array, zeile:Int32Array, nummer:Int32Array, groessen:number[]}}
 */
export function zerlegeLaeufe(bitmap, width, height) {
  let platz = 1024;
  let anfang = new Int32Array(platz);
  let ende = new Int32Array(platz);
  let zeile = new Int32Array(platz);
  let eltern = new Int32Array(platz);
  const groesser = (alt) => { const neu = new Int32Array(platz); neu.set(alt); return neu; };
  const wurzel = (i) => {
    while (eltern[i] !== i) { eltern[i] = eltern[eltern[i]]; i = eltern[i]; }
    return i;
  };

  let n = 0;
  let vorigeVon = 0;
  let vorigeBis = 0;
  for (let y = 0; y < height; y += 1) {
    const basis = y * width;
    const hier = n;
    let oben = vorigeVon;
    let x = 0;
    while (x < width) {
      if (!bitmap[basis + x]) { x += 1; continue; }
      const x0 = x;
      do { x += 1; } while (x < width && bitmap[basis + x]);
      if (n === platz) {
        platz *= 2;
        anfang = groesser(anfang); ende = groesser(ende); zeile = groesser(zeile); eltern = groesser(eltern);
      }
      anfang[n] = x0; ende[n] = x; zeile[n] = y; eltern[n] = n;
      // Alle überlappenden Läufe der Zeile darüber vereinen; die kleinere Lauf-Nummer bleibt Wurzel.
      while (oben < vorigeBis && ende[oben] <= x0) oben += 1;
      for (let k = oben; k < vorigeBis && anfang[k] < x; k += 1) {
        const a = wurzel(k);
        const b = wurzel(n);
        if (a < b) eltern[b] = a; else if (b < a) eltern[a] = b;
      }
      n += 1;
    }
    vorigeVon = hier;
    vorigeBis = n;
  }

  const nummer = new Int32Array(n);
  const groessen = [];
  for (let i = 0; i < n; i += 1) {
    const r = wurzel(i);
    if (r === i) { nummer[i] = groessen.length; groessen.push(0); } else nummer[i] = nummer[r];
    groessen[nummer[i]] += ende[i] - anfang[i];
  }
  return { anzahlLaeufe: n, anfang, ende, zeile, nummer, groessen };
}

/**
 * Die größte Wurfweite in Pixeln.
 *
 * ## Herleitung, nicht Schätzung
 *
 * Abgeleitet aus den Werten, die der Motor für Projektile nutzt:
 *
 *   `POWER_TO_SPEED` — Kraft in Geschwindigkeit
 *   `MAX_POWER` — die höchste Kraft
 *   die Schwerkraft des Projektilsystems
 *
 * Bei waagerechtem Schuss ist die Wurfweite `v²·sin(2α)/g`; maximal bei 45°.
 * Der Wert dient als **Grenze für „überhaupt erreichbar"**, nicht als
 * Zielgenauigkeit — deshalb ist er bewusst großzügig.
 *
 * @param {object} werte
 * @returns {number} Pixel
 */
export function maxWurfweite({ powerToSpeed, maxPower, gravity, windReserve = 1.15 }) {
  const v = maxPower * powerToSpeed;
  const ohneWind = (v * v) / gravity;
  /*
   * Ein Zuschlag für den Wind: Ein Rückenwind trägt weiter als die reine
   * Wurfparabel. 15 % sind eine Reserve, keine Messung — sie verhindert, dass
   * eine Grenzinsel fälschlich als unerreichbar gilt.
   */
  return ohneWind * windReserve;
}

/**
 * Der Abstand zum nächsten Gegner für jede Figur.
 *
 * ## Warum diese Zahl und nicht „Abstand der äußersten Figuren"
 *
 * FUND (belegt, eigener Denkfehler): Eine erste Fassung verglich die Wurfweite
 * mit dem Abstand der **äußersten** Figuren — auf einer 2560er Karte 1536 px —
 * und schloss daraus, die Waffen reichten zu kurz.
 *
 * Das war falsch gedacht. Figur 1 muss nicht Figur 4 erreichen, sondern **den
 * nächsten Gegner**. Das ist rund die halbe Strecke. Gemessen:
 *
 *     Figur bei x=512:  nächster Gegner 513 px = 0,73× Wurfweite
 *     Figur bei x=1536: nächster Gegner 545 px = 0,77× Wurfweite
 *
 * Dazu kommt: Die Figuren sterben im Verlauf, die Aufstellung rückt nach — und
 * wer am Zug ist, schlägt auf den nächsten Gegner, nicht auf den weitesten.
 *
 * @param {{x:number,y:number,teamId:number}[]} figuren
 * @returns {number[]} Abstand je Figur, `Infinity` ohne Gegner
 */
export function abstandZumNaechstenGegner(figuren) {
  return figuren.map((eigene, i) => {
    let naechster = Infinity;
    for (let j = 0; j < figuren.length; j += 1) {
      if (i === j) continue;
      if (figuren[j].teamId === eigene.teamId) continue;
      const dx = figuren[j].x - eigene.x;
      const dy = figuren[j].y - eigene.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < naechster) naechster = d;
    }
    return naechster;
  });
}

/**
 * Prüft, ob alle Flächen mit Figuren erreichbar sind.
 *
 * ## Die Regel
 *
 * Eine Fläche ist erreichbar, wenn sie
 *
 *   (a) dieselbe ist wie die Mehrheit der übrigen Figuren (Landweg), ODER
 *   (b) innerhalb der maximalen Wurfweite einer anderen Figur liegt.
 *
 * Trifft beides nicht zu, sitzt dort eine Figur fest.
 *
 * @param {object} optionen
 * @param {Uint8Array} optionen.bitmap
 * @param {number} optionen.width
 * @param {number} optionen.height
 * @param {{x:number,y:number}[]} optionen.figuren - Standpositionen
 * @param {number} optionen.wurfweite - aus `maxWurfweite`
 * @returns {{ok:boolean, grund:string, flaechen:object}}
 */
export function pruefeErreichbarkeit({ bitmap, width, height, figuren, wurfweite }) {
  if (!figuren || figuren.length === 0) {
    return { ok: true, grund: '', flaechen: null };
  }

  const flaechen = findeFlaechen(bitmap, width, height);

  /** Die Fläche an einer Position — notfalls die nächstgelegene feste. */
  const flaecheBei = (figur) => {
    const { x, y } = figur;
    const px = Math.max(0, Math.min(width - 1, Math.round(x)));
    const py = Math.max(0, Math.min(height - 1, Math.round(y)));
    if (flaechen.flaeche[py * width + px] !== -1) {
      return flaechen.flaeche[py * width + px];
    }
    // Nach unten suchen — die Figur steht auf dem Boden.
    for (let ny = py; ny < height; ny += 1) {
      if (flaechen.flaeche[ny * width + px] !== -1) {
        return flaechen.flaeche[ny * width + px];
      }
    }
    return -1;
  };

  const zugehoerig = figuren.map(flaecheBei);

  /*
   * Die Hauptfläche: Wo die meisten Figuren stehen. Das ist die Landmasse, auf
   * der gespielt wird — nicht unbedingt die größte Karte, aber die, auf der
   * das Geschehen beginnt.
   */
  const zaehler = new Map();
  for (const f of zugehoerig) {
    if (f === -1) continue;
    zaehler.set(f, (zaehler.get(f) ?? 0) + 1);
  }
  let haupt = -1;
  let beste = 0;
  for (const [f, n] of zaehler) {
    if (n > beste) { beste = n; haupt = f; }
  }

  /*
   * Jede Figur prüfen: Sitzt sie auf der Hauptfläche, oder ist diese Fläche
   * innerhalb der Wurfweite erreichbar?
   */
  const unerreichbar = [];

  for (let i = 0; i < figuren.length; i += 1) {
    const eigene = zugehoerig[i];
    if (eigene === haupt || eigene === -1) continue;

    /*
     * Erreichbar ist die Fläche, wenn ein GEGNER sie erreichen kann — der
     * nächste genügt.
     *
     * FUND (belegt, eigener Denkfehler): Ein erster Anlauf verglich die
     * Wurfweite mit dem Abstand der ÄUSSERSTEN Figuren und hielt die Karten
     * für zu groß. Richtig ist der Abstand zum NÄCHSTEN Gegner: Wer am Zug
     * ist, zielt auf den nächsten, nicht auf den weitesten.
     *
     * Ein Gegner muss es sein — eine verbündete Figur auf derselben Fläche
     * hilft nicht. Und die Gegenrichtung zählt nicht: Es genügt, wenn die
     * andere Seite herüberschießen kann, denn beschossen zu werden heißt,
     * am Spiel teilzunehmen.
     */
    let erreichbar = false;
    for (let j = 0; j < figuren.length; j += 1) {
      if (i === j) continue;

      // Nur Gegner zählen — und nur solche auf der Hauptfläche, von der aus
      // gespielt wird.
      if (figuren[j].teamId === figuren[i].teamId) continue;
      if (zugehoerig[j] !== haupt) continue;

      const dx = figuren[i].x - figuren[j].x;
      const dy = figuren[i].y - figuren[j].y;
      if (Math.sqrt(dx * dx + dy * dy) <= wurfweite) {
        erreichbar = true;
        break;
      }
    }

    if (!erreichbar) unerreichbar.push(i);
  }

  if (unerreichbar.length > 0) {
    return {
      ok: false,
      grund: `${unerreichbar.length} Figur(en) auf einer unerreichbaren Fläche`,
      flaechen,
    };
  }
  return { ok: true, grund: '', flaechen };
}

export default pruefeErreichbarkeit;
