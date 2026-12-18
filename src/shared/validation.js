/**
 * Serverseitige Input-Validierung.
 *
 * Der Server ist die Source of Truth: Diese Funktionen prüfen eingehende
 * Spielerbefehle gegen die in network.js definierten Regeln, bevor sie in die
 * Simulation gelangen. Sie sind bewusst frei von Seiteneffekten.
 *
 * @module validation
 */
import { WEAPONS_BY_ID } from './config/weapons.js';
import { istZuendzeit } from './config/waffen-f21.js';

export const INPUT_LIMITS = Object.freeze({
  angleMin: 0,
  angleMax: Math.PI,
  powerMin: 0,
  powerMax: 100,
  /**
   * Betrugsgrenze für den Tick eines Befehls — in TICKS (400 Ticks ≈ 6,7 s bei 60 Hz).
   *
   * Fund (SRV-7): Hier stand `NETWORK_RULES.lagCompensationBufferMs * 2` — ein
   * Wert in MILLISEKUNDEN (400 ms), der als Tickzahl verwendet wird
   * (`isTickInWindow`). Die wirksame Grenze war also immer 400 Ticks, nicht
   * 400 ms. Die Zahl bleibt (sie ist gewollt: ein langsamer Client liegt
   * gemessen 34 Ticks zurück, `tests/langsam/anti-cheat.test.js`), nur die Einheit
   * steht jetzt richtig da und hängt nicht mehr an einer ms-Konstante.
   *
   * Grenzen, die bewusst bleiben: Fehlt `tick` im Befehl, nimmt der Server den
   * aktuellen Takt (`#handleInput`) — der Tick wird nirgends zur Trefferrechnung
   * benutzt (`MatchController.fire` nimmt keinen entgegen), er füllt nur
   * `interpolatedFrom` in der Antwort.
   */
  maxTickDrift: 400,
  /**
   * Größte zulässige Nutzlast einer Nachricht vom Client an den Server.
   *
   * Fund (belegt): Dieser Wert war definiert, wurde aber NIRGENDS verwendet
   * (`grep -rn maxPayloadBytes src/` fand nur diese Zeile). `parseControlMessage`
   * rief `JSON.parse` auf beliebig große Eingaben auf. Gemessen: Eine Nachricht
   * mit 1 MB Füllsel wurde angenommen. Die Grenze war also eine Absicht ohne
   * Wirkung.
   *
   * Sie gilt für die Richtung CLIENT → SERVER. Server → Client darf größer sein
   * (die Waffenbestände aller Spieler gehen als eine Nachricht raus), deshalb
   * steht die Prüfung im Server und nicht im gemeinsamen Parser.
   *
   * 512 Byte sind reichlich: Die größte echte Clientnachricht ist ein JOIN mit
   * Name und Token oder ein Schuss mit Winkel, Kraft, Waffe und Tick — beide
   * unter 200 Byte.
   */
  maxPayloadBytes: 512,
});

/** Ganzer Kreis für Planetenkarten ab Biomregel-Fassung 14 (Zielen relativ zur Oberfläche, TODO 2.12a C3). */
export const WINKEL_VOLLKREIS = Object.freeze({ angleMin: -Math.PI, angleMax: Math.PI });

function isValidAngle(angle, grenzen = INPUT_LIMITS) {
  return Number.isFinite(angle) && angle >= grenzen.angleMin && angle <= grenzen.angleMax;
}

function isValidPower(power) {
  return Number.isFinite(power) && power >= INPUT_LIMITS.powerMin && power <= INPUT_LIMITS.powerMax;
}

export function normalizeInput(raw = {}, { vollkreis = false } = {}) {
  /*
   * Winkel und Kraft müssen ZAHLEN sein — nicht nur in Zahlen umwandelbar.
   *
   * Fund (belegt): Hier stand `Number(raw.angle)`. Damit galt für JSON-Werte
   * alles als gültig, was sich umwandeln lässt:
   *
   *   Number(null)  === 0     → ein fehlender Winkel wurde zu 0
   *   Number(true)  === 1     → `true` wurde zu Winkel 1
   *   Number([])    === 0     → ein leeres Feld wurde zu 0
   *   Number('1.5') === 1.5   → Zeichenketten wurden angenommen
   *
   * Gemessen mit `validateCommand`: `{angle: null}`, `{power: null}`,
   * `{angle: '1.5'}`, `{angle: true}` und `{angle: []}` wurden alle AKZEPTIERT.
   *
   * Ein Vorteil war damit nicht zu erlangen (die Werte liegen im erlaubten
   * Bereich), aber das Format verliert seine Aussage: Der Draht sagt „Zahl", und
   * eine kaputte Nachricht wurde zu einem echten Schuss statt zu einer Ablehnung.
   * Genau das ist der Fall, den eine Validierung abfangen soll.
   *
   * Mit der Typprüfung ergibt jeder nicht-numerische Wert `NaN`, und
   * `isValidAngle`/`isValidPower` lehnen ihn ab.
   */
  const angle = typeof raw.angle === 'number' ? raw.angle : Number.NaN;
  const power = typeof raw.power === 'number' ? raw.power : Number.NaN;
  const result = { angle, power, type: raw.type ?? 'fire', weaponId: raw.weaponId ?? null };
  // Zündzeit (Waffenfassung 21): fehlt = Katalogwert der Waffe; sonst genau 1, 3 oder 5 (Zahl, keine Zeichenkette).
  if (raw.zuendzeit !== undefined && raw.zuendzeit !== null) result.zuendzeit = raw.zuendzeit;

  const errors = [];
  /*
   * FUND (belegt, Audit 2026-10-09, B-1): Hier stand
   * `!NETWORK_RULES.clientValidatedInputs.includes('angle') === false && …` —
   * eine doppelte Verneinung, die genau verkehrt herum wirkte: Die Prüfung lief
   * nur, solange 'angle' als client-validiert markiert war, und entfiel, wenn der
   * Client die Prüfung gerade NICHT übernahm. Eine stille Sicherheitslücke, die
   * auf einer Zeichensetzung beruhte.
   *
   * Der Server ist die Source of Truth (siehe Modulkopf): Er prüft den Winkel
   * immer, unabhängig davon, was der Client bereits validiert hat.
   */
  const grenzen = vollkreis ? WINKEL_VOLLKREIS : INPUT_LIMITS;
  if (!isValidAngle(angle, grenzen)) {
    errors.push(`angle muss zwischen ${grenzen.angleMin} und ${grenzen.angleMax} liegen`);
  }
  if (!isValidPower(power)) {
    errors.push(`power muss zwischen ${INPUT_LIMITS.powerMin} und ${INPUT_LIMITS.powerMax} liegen`);
  }
  if (result.zuendzeit !== undefined && !istZuendzeit(result.zuendzeit)) {
    errors.push('zuendzeit muss 1, 3 oder 5 sein');
  }
  if (raw.type !== undefined && typeof raw.type !== 'string') {
    errors.push('type muss eine Zeichenkette sein');
  }
  if (result.weaponId !== null && typeof result.weaponId !== 'string') {
    errors.push('weaponId muss eine Zeichenkette oder null sein');
  } else if (result.weaponId !== null && !Object.hasOwn(WEAPONS_BY_ID, result.weaponId)) {
    errors.push(`Unbekannte Waffe: ${result.weaponId}`);
  }

  if (errors.length > 0) {
    return { valid: false, errors, input: null };
  }
  return { valid: true, errors: [], input: result };
}

/**
 * Prüft, ob ein Input zum aktuellen Tick-Zeitfenster gehört.
 * Verhindert Replay-/Latenzmissbrauch durch zu alte oder zu junge Befehle.
 */
export function isTickInWindow(inputTick, currentTick, maxDrift = INPUT_LIMITS.maxTickDrift) {
  if (!Number.isInteger(inputTick) || !Number.isInteger(currentTick)) return false;
  if (inputTick < 0) return false;
  return inputTick >= currentTick - maxDrift && inputTick <= currentTick + maxDrift;
}

/**
 * Vollständige Befehlprüfung inklusive Tick-Fenster und Spielerberechtigung.
 */
export function validateCommand(command, { currentTick, activePlayerId, knownPlayerIds = [], vollkreis = false } = {}) {
  const errors = [];

  if (!command || typeof command !== 'object') {
    return { valid: false, errors: ['Kommando fehlt'], input: null };
  }
  if (activePlayerId !== undefined && command.playerId !== activePlayerId) {
    errors.push('Spieler ist nicht am Zug');
  }
  if (knownPlayerIds.length > 0 && !knownPlayerIds.includes(command.playerId)) {
    errors.push('Unbekannter Spieler');
  }
  if (currentTick !== undefined && !isTickInWindow(command.tick, currentTick)) {
    errors.push('Tick liegt ausserhalb des erlaubten Fensters');
  }

  const normalized = normalizeInput(command, { vollkreis });
  errors.push(...normalized.errors);

  if (errors.length > 0) {
    return { valid: false, errors, input: null };
  }
  return { valid: true, errors: [], input: normalized.input };
}

/** Erlaubte Seilaktionen (Seilfassung 2, `engine/seil.js`). */
export const SEIL_AKTIONEN = Object.freeze(['schuss', 'loesen', 'steuer']);

/**
 * Prüft eine Seil-Nachricht vom Client streng — Typen, Wertebereiche, keine Zusatzfelder (AGENTS.md §6).
 *
 *   `{aktion:'schuss', winkel}`  winkel: Zahl in [0, π] (nie unter den Horizont)
 *   `{aktion:'loesen'}`
 *   `{aktion:'steuer', sx, sy}`  sx, sy: Ganzzahl −1, 0 oder 1
 *
 * Felder des Umschlags (`t`, `tick`) sind erlaubt; alles andere wird abgelehnt.
 *
 * @returns {{valid:boolean, errors:string[], eingabe:object|null}}
 */
export function pruefeSeilEingabe(nachricht) {
  const fehler = [];
  if (!nachricht || typeof nachricht !== 'object' || Array.isArray(nachricht)) return { valid: false, errors: ['Seil-Nachricht fehlt'], eingabe: null };
  const { aktion } = nachricht;
  if (!SEIL_AKTIONEN.includes(aktion)) return { valid: false, errors: ['Unbekannte Seilaktion'], eingabe: null };
  const erlaubt = new Set(['t', 'tick', 'aktion', ...(aktion === 'schuss' ? ['winkel'] : aktion === 'steuer' ? ['sx', 'sy'] : [])]);
  for (const feld of Object.keys(nachricht)) if (!erlaubt.has(feld)) fehler.push(`Unerwartetes Feld: ${feld}`);
  const eingabe = { aktion };
  if (aktion === 'schuss') {
    if (typeof nachricht.winkel !== 'number' || !isValidAngle(nachricht.winkel)) {
      fehler.push(`winkel muss zwischen ${INPUT_LIMITS.angleMin} und ${INPUT_LIMITS.angleMax} liegen`);
    }
    eingabe.winkel = nachricht.winkel;
  } else if (aktion === 'steuer') {
    for (const feld of ['sx', 'sy']) {
      const wert = nachricht[feld];
      if (!Number.isInteger(wert) || wert < -1 || wert > 1) fehler.push(`${feld} muss -1, 0 oder 1 sein`);
      eingabe[feld] = wert;
    }
  }
  return fehler.length > 0 ? { valid: false, errors: fehler, eingabe: null } : { valid: true, errors: [], eingabe };
}

export default validateCommand;
