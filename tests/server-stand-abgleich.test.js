/**
 * Standabgleich beim Serverstart (scripts/betrieb/server-erstinstallation.sh): Der Server aus dem Abbild
 * muss den Commit der Webseite bekommen, darf aber nie am Einspielen scheitern. Die echten Funktionen
 * laufen in bash; ersetzt sind nur Netz, systemd und der Bau.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { WURZEL } from '../scripts/release/bauinfo.mjs';
import { baueUserData, leseKonfig } from '../scripts/betrieb/web/gateway-kern.mjs';
import installerText from '../scripts/betrieb/web/installer-text.mjs';

const SKRIPT = readFileSync(join(WURZEL, 'scripts/betrieb/server-erstinstallation.sh'), 'utf8');
const ALT = 'aaaaaaa1111122222333334444455555666667777';
const NEU = 'bbbbbbb11111';

function funktion(name) {
  const m = SKRIPT.match(new RegExp(`^${name}\\(\\) \\{[\\s\\S]*?^\\}|^${name}\\(\\) \\{.*\\}$`, 'm'));
  assert.ok(m, `Funktion ${name} fehlt`);
  return m[0];
}
const shaFeld = SKRIPT.match(/^sha_feld\(\) \{[\s\S]*?\|\| true; \}$/m)[0];
const gleich = SKRIPT.match(/^gleicher_stand\(\) .*$/m)[0];
const istStand = SKRIPT.match(/^ist_stand\(\) .*$/m)[0];

/** @param {{web?: string|null, git?: string, bau?: string, ist?: string}} fall */
function lauf({ web = null, git = '', bau = 'gut', ist = ALT }) {
  const ordner = mkdtempSync(join(tmpdir(), 'pa-stand-'));
  try {
    mkdirSync(join(ordner, 'current'));
    writeFileSync(join(ordner, 'current/RELEASE.json'), JSON.stringify({ gitSha: ist.slice(0, 12) }));
    if (web !== null) writeFileSync(join(ordner, 'version.json'), web);
    const bauArt = {
      gut: 'printf \'{"gitSha":"%s"}\' "$1" > "$BASIS/current/RELEASE.json"',
      // `false` muss abbrechen: läuft die nächste Zeile, wäre set -e im Unterlauf wirkungslos.
      kaputt: 'false\n  echo WEITERGELAUFEN',
    }[bau];
    const r = spawnSync('bash', ['-c', `
set -Eeuo pipefail
BASIS=${ordner}; PA_STAND_URL=https://web.example/version.json; PA_GIT_URL=x; PA_GIT_REF=main
log() { echo "LOG $*"; }; etikett() { echo "ETIKETT $1=$2"; }; phase() { :; }
systemctl() { echo "SYSTEMCTL $*"; }
curl() { cat "$BASIS/version.json" 2>/dev/null || return 22; }
timeout() { shift; "$@"; }
git() { [ -n "${git}" ] || return 128; printf '%s\\trefs/heads/main\\n' "${git}"; }
bei_fehler() { echo FALLE; exit 9; }; trap bei_fehler ERR
quelle_aufraeumen() { :; }
bauen_und_einspielen() {
  echo "BAU $1"
  ${bauArt}
}
${shaFeld}
${funktion('soll_stand')}
${istStand}
${gleich}
${funktion('stand_abgleichen')}
stand_abgleichen
echo START
false
`], { encoding: 'utf8' });
    return { ...r, aus: r.stdout };
  } finally { rmSync(ordner, { recursive: true, force: true }); }
}

test('Serverstand: gleicher Commit wie die Webseite — kein Bau, direkt starten', () => {
  const r = lauf({ web: JSON.stringify({ gitSha: ALT.slice(0, 12) }) });
  assert.match(r.aus, /projectarmageddon-stand=aktuell/); assert.match(r.aus, /START/);
  assert.doesNotMatch(r.aus, /BAU|SYSTEMCTL/);
});

test('Serverstand: Webseite ist neuer — genau dieser Commit wird eingespielt, Caddy ist solange aus', () => {
  const r = lauf({ web: JSON.stringify({ gitSha: NEU }) });
  assert.match(r.aus, new RegExp(`SYSTEMCTL stop caddy[\\s\\S]*BAU ${NEU}[\\s\\S]*stand=aktuell[\\s\\S]*START`));
});

test('Serverstand: Bau scheitert — bricht sofort ab, der Server startet mit dem alten Stand, die Fehlerfalle gilt danach wieder', () => {
  const r = lauf({ web: JSON.stringify({ gitSha: NEU }), bau: 'kaputt' });
  assert.match(r.aus, /stand=veraltet[\s\S]*START[\s\S]*FALLE/);
  assert.doesNotMatch(r.aus, /WEITERGELAUFEN/);
  assert.equal(r.status, 9);
});

test('Serverstand: Webseite antwortet nicht oder Unsinn — Spitze von main zählt; antwortet nichts, bleibt der alte Stand', () => {
  const spitze = 'c'.repeat(40);
  assert.match(lauf({ web: null, git: spitze }).aus, new RegExp(`BAU ${spitze}`));
  assert.match(lauf({ web: '<!doctype html>', git: spitze }).aus, new RegExp(`BAU ${spitze}`));
  assert.match(lauf({ web: '{"gitSha":"x; rm -rf /"}', git: spitze }).aus, new RegExp(`BAU ${spitze}`));
  const r = lauf({ web: null });
  assert.match(r.aus, /stand=unbekannt[\s\S]*START/); assert.doesNotMatch(r.aus, /BAU/);
});

test('Serverstand: beide Startwege nennen dem Server die Webseite; der eingebundene Installer ist aktuell', () => {
  const k = leseKonfig({ HCLOUD_TOKEN: 't'.repeat(64), PA_SPIEL_GEHEIMNIS: 's'.repeat(64), PA_WEB_ORIGIN: 'https://a.example,https://b.example' });
  const daten = baueUserData(k, '1-2-3-4.sslip.io', SKRIPT, '--aus-abbild');
  assert.match(daten, /PA_STAND_URL=https:\/\/a\.example\/version\.json/);
  assert.ok(daten.length < 32000);
  assert.match(readFileSync(join(WURZEL, 'scripts/betrieb/server-hochfahren.sh'), 'utf8'), /"PA_STAND_URL="\+e\["STAND"\]/);
  assert.equal(installerText, SKRIPT);
});
