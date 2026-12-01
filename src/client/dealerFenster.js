/**
 * Angebotsfenster des Dealers (Ereignisfassung 16, TODO 2.13m). Nur Anzeige: Annehmen schickt die Eingabe `dealer`
 * (online an den Server, lokal an den Motor); geprüft wird dort. Ablehnen schließt nur das Fenster.
 *
 * @module dealerFenster
 */
import { WEAPONS_BY_ID } from '../shared/config/weapons.js';

/** Angebotstext (rein, für Tests). */
export function dealerText({ angebot, waffeId, preis }) {
  const waffe = WEAPONS_BY_ID[waffeId]?.displayName ?? waffeId ?? 'eine Waffe';
  if (angebot === 'leben') return `„Psst … ${waffe}? Kostet dich nur ${preis ?? 30} Leben, Kumpel.“`;
  if (angebot === 'tausch') return `„Deine Knarre gegen ${waffe}? Ehrlicher Tausch, ehrlich.“`;
  return `„${waffe} für dich, wenn du einen Zug aussetzt. Chillig, oder?“`;
}

export class DealerFenster {
  #el = null;
  #doc;

  constructor(doc = globalThis.document) { this.#doc = doc; }

  /** Zeigt das Angebot; `annehmen()` wird beim Klick auf „Deal!“ gerufen. */
  zeige(angebot, annehmen) {
    if (!this.#doc?.createElement) return false;
    this.schliesse();
    const el = this.#doc.createElement('div');
    el.className = 'dealer-fenster';
    el.setAttribute('role', 'dialog');
    el.style.cssText = 'position:fixed;left:50%;bottom:22%;transform:translateX(-50%);z-index:60;background:#1d1a24ee;color:#f4efe6;'
      + 'border:2px solid #d9a441;border-radius:12px;padding:12px 16px;max-width:min(92vw,460px);font:15px/1.35 sans-serif;text-align:center';
    const text = this.#doc.createElement('p');
    text.textContent = `🕶️ Der Dealer: ${dealerText(angebot)}`;
    text.style.margin = '0 0 10px';
    const ja = this.#doc.createElement('button');
    ja.textContent = 'Deal!';
    ja.className = 'dealer-ja';
    const nein = this.#doc.createElement('button');
    nein.textContent = 'Nein danke';
    nein.className = 'dealer-nein';
    for (const b of [ja, nein]) b.style.cssText = 'min-height:44px;min-width:110px;margin:0 6px;border-radius:8px;border:0;font:inherit;cursor:pointer';
    ja.style.background = '#d9a441';
    ja.addEventListener('click', () => { this.schliesse(); annehmen(); });
    nein.addEventListener('click', () => this.schliesse());
    el.append(text, ja, nein);
    this.#doc.body.append(el);
    this.#el = el;
    return true;
  }

  schliesse() {
    this.#el?.remove();
    this.#el = null;
  }

  get offen() { return Boolean(this.#el); }
}
