/**
 * Liest `.github/releases.txt` und gibt die noch fehlenden Tags als `offen=[…]` für GitHub Actions aus.
 * Bricht ab, wenn ein Commit nicht auf main liegt, die Version nicht passt oder seine CI nicht grün ist.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** @returns {{tag: string, commit: string}[]} */
export function liesFreigaben(text) {
  return text.split('\n').map(z => z.trim()).filter(z => z && !z.startsWith('#')).map((z) => {
    const treffer = /^(v\d+\.\d+\.\d+) ([0-9a-f]{40})$/.exec(z);
    if (!treffer) throw new Error(`Ungültige Freigabe: ${z}`);
    return { tag: treffer[1], commit: treffer[2] };
  });
}

/** Prüfungen eines Commits, die für ein Release grün sein müssen (wie `needs` von `release-paket` in ci.yml). */
export const PFLICHT = Object.freeze(['Lint, Tests & Build', 'Langzeit-Tests (tests/langsam/)']);

/** @param {{name: string, conclusion: string|null}[]} laeufe */
export function fehlendePruefungen(laeufe) {
  return PFLICHT.filter(name => !laeufe.some(l => l.name === name && l.conclusion === 'success'));
}

const rufe = (befehl, ...args) => execFileSync(befehl, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).trim();

function main() {
  const vorhanden = new Set(rufe('git', 'tag', '--list').split('\n'));
  const offen = liesFreigaben(readFileSync('.github/releases.txt', 'utf8')).filter(f => !vorhanden.has(f.tag));
  for (const { tag, commit } of offen) {
    rufe('git', 'merge-base', '--is-ancestor', commit, 'origin/main');
    const { version } = JSON.parse(rufe('git', 'show', `${commit}:package.json`));
    if (tag !== `v${version}`) throw new Error(`${tag} passt nicht zu package.json (${version})`);
    const { check_runs: laeufe } = JSON.parse(rufe('gh', 'api', `repos/${process.env.GITHUB_REPOSITORY}/commits/${commit}/check-runs?per_page=100`));
    const fehlt = fehlendePruefungen(laeufe);
    if (fehlt.length > 0) throw new Error(`${tag}: nicht grün: ${fehlt.join(', ')}`);
  }
  console.log(`offen=${JSON.stringify(offen)}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
