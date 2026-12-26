/**
 * Warteraum (Audit 2026-12-25, F7 und F10).
 *
 * Eine Partie beginnt erst, wenn jedes Team einen verbundenen Menschen hat. Bis dahin zeigt dieses Fenster die Plätze,
 * den Einladungslink und die Lobby-ID. Vorher stand das nur als Zeile im Protokoll, davor ein stehendes Bild.
 *
 * Reine Anzeige aus `lobby_state`. Das Feld `seats` ist freiwillig: Ein älterer Server nennt nur die Zahl der Teams.
 *
 * @module warteraum
 */
import { einladungslink } from './onlineEinstieg.js';
import { fokusfalle } from './menueReiter.js';

/**
 * Ein Eintrag je Team: Name des Menschen oder frei.
 * @returns {Array<{team: number, name: string|null, verbunden: boolean, du: boolean}>}
 */
export function plaetzeJeTeam(payload, eigenerPlatz = null) {
  const teams = Math.max(0, Number(payload?.teams) || 0);
  const sitze = Array.isArray(payload?.seats) ? payload.seats : null;
  const besetzt = Number(payload?.besetzteTeams) || 0;
  return Array.from({ length: teams }, (_, team) => {
    if (!sitze) return { team, name: team < besetzt ? 'besetzt' : null, verbunden: team < besetzt, du: false };
    const eigene = sitze.filter(s => s.teamId === team);
    return {
      team,
      name: eigene.length > 0 ? String(eigene[0].name ?? 'Spieler') : null,
      verbunden: eigene.some(s => s.connected),
      du: eigene.some(s => s.seatIndex === eigenerPlatz),
    };
  });
}

/** Wartezeile für Protokoll und Fenster. */
export function warteText(payload) {
  const teams = Number(payload?.teams) || 0;
  const fehlen = Math.max(0, teams - (Number(payload?.besetzteTeams) || 0));
  return `Warte auf Mitspieler: ${teams - fehlen}/${teams} Teams besetzt, ${fehlen === 1 ? 'ein Mensch fehlt' : `${fehlen} Menschen fehlen`} noch.`;
}

export class Warteraum {
  #doc; #feld; #payload = null; #platz = null; #gesperrt = [];

  constructor({ doc = document, verlassen, farben = [] }) {
    this.#doc = doc;
    this.farben = farben;
    this.#feld = doc.getElementById('warteraum');
    if (!this.#feld) return;
    doc.getElementById('warteraum-verlassen')?.addEventListener('click', () => verlassen());
    doc.getElementById('warteraum-kopieren')?.addEventListener('click', () => { void this.#kopiere(); });
    fokusfalle(this.#feld, doc);
  }

  get offen() { return Boolean(this.#feld && !this.#feld.hidden); }

  /** Der eigene Platz (aus dem Beitritt); markiert das eigene Team. */
  setzePlatz(seatIndex) { this.#platz = seatIndex ?? null; if (this.offen) this.#zeichne(); }

  /** Lobbystand vom Server: wartet sie noch, geht das Fenster auf, sonst zu. */
  zustand(payload, lobbyId) {
    if (!this.#feld) return;
    if (payload?.laeuft !== false) { this.verberge(); return; }
    this.#payload = payload;
    const text = id => this.#doc.getElementById(id);
    text('warteraum-id').textContent = lobbyId;
    text('warteraum-link').value = einladungslink(lobbyId);
    this.#zeichne();
    if (this.offen) return;
    this.#feld.hidden = false;
    this.#gesperrt = ['game-canvas', 'hud'].map(id => this.#doc.getElementById(id)).filter(el => el && !el.inert);
    for (const el of this.#gesperrt) el.inert = true;
    this.#doc.getElementById('warteraum-titel')?.focus({ preventScroll: true });
  }

  verberge() {
    if (!this.offen) return;
    this.#feld.hidden = true;
    for (const el of this.#gesperrt) el.inert = false;
    this.#gesperrt = [];
    this.#payload = null;
    this.#doc.getElementById('warteraum-kopieren').textContent = 'Link kopieren';
  }

  #zeichne() {
    const doc = this.#doc;
    doc.getElementById('warteraum-stand').textContent = warteText(this.#payload);
    doc.getElementById('warteraum-plaetze').replaceChildren(...plaetzeJeTeam(this.#payload, this.#platz).map(p => {
      const zeile = doc.createElement('li');
      zeile.dataset.zustand = p.name === null ? 'frei' : p.verbunden ? 'da' : 'getrennt';
      zeile.style.setProperty('--team', this.farben[p.team % this.farben.length] ?? 'currentColor');
      const team = doc.createElement('b');
      team.textContent = `Team ${p.team + 1}`;
      const wer = doc.createElement('span');
      wer.textContent = p.name === null ? 'frei' : `${p.name}${p.du ? ' (du)' : ''}${p.verbunden ? '' : ' · getrennt'}`;
      zeile.append(team, wer);
      return zeile;
    }));
  }

  async #kopiere() {
    const feld = this.#doc.getElementById('warteraum-link');
    const knopf = this.#doc.getElementById('warteraum-kopieren');
    try {
      await globalThis.navigator.clipboard.writeText(feld.value);
      knopf.textContent = 'Kopiert';
    } catch {
      // Ohne Zwischenablage (kein HTTPS, keine Erlaubnis): markieren, der Rest geht von Hand.
      feld.focus(); feld.select();
      knopf.textContent = 'Link markiert';
    }
  }
}
