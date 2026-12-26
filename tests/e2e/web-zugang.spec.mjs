/**
 * E2E: Web-Zugang (docs/zugang-www.md) im Browser. Die Funktionen unter /api/web/* sind durch Mocks ersetzt
 * (kein Hoster, kein Hetzner); das Modul `webStart.js` wird in die Dev-Seite geladen, wie es der Web-Build tut.
 */
import { test, expect } from './helfer/test-basis.mjs';

async function vorbereiten(page, { eingeloggt = false, zweiter = false } = {}) {
  const log = { aufrufe: [], startBody: null };
  let angemeldet = eingeloggt; let zustand = 'aus'; let bio = '<b>Hallo</b>';
  await page.route('**/pa-web.json', r => r.fulfill({ json: { gateway: true } }));
  await page.route('**/api/web/**', async route => {
    const req = route.request(); const pfad = new URL(req.url()).pathname.split('/').pop();
    const body = req.method() === 'POST' ? (req.postDataJSON() ?? {}) : {};
    log.aufrufe.push(`${req.method()} ${pfad}`);
    const nutzer = { id: 'u1', name: 'Tester', email: 't@example.org' };
    if (pfad === 'ich') return route.fulfill(angemeldet ? { json: { nutzer } } : { status: 401, json: { fehler: 'Bitte anmelden.' } });
    if (pfad === 'registrieren') {
      if (body.anmeldepasswort !== 'richtig') return route.fulfill({ status: 403, json: { fehler: 'Das Anmeldepasswort ist falsch' } });
      angemeldet = true; return route.fulfill({ json: { ok: true, nutzer } });
    }
    if (pfad === 'login') { angemeldet = true; return route.fulfill({ json: { ok: true, nutzer } }); }
    if (pfad === 'logout') { angemeldet = false; return route.fulfill({ json: { ok: true } }); }
    if (!angemeldet) return route.fulfill({ status: 401, json: { fehler: 'Bitte anmelden.' } });
    if (pfad === 'bestenliste') return route.fulfill({ json: {
      eintraege: [{ platz: 1, id: 'u1', name: 'Tester', elo: 1016, partien: 1, siege: 1, niederlagen: 0, siegquote: 1, kills: 2, schaden: 140 }, ...(zweiter ? [{ platz: 2, id: 'u2', name: 'Frigg', elo: 984, partien: 1, siege: 0, niederlagen: 1, siegquote: 0, kills: 0, schaden: 20 }] : [])],
      bestwerte: { meisteSchuesse: { name: 'Tester', wert: 8 }, besteKd: null, schlechtesteKd: null, meisteSiege: null }, stand: '' } });
    if (pfad === 'profil' && req.method() === 'POST') { log.profil = body; bio = body.bio; return route.fulfill({ json: { ok: true } }); }
    if (pfad === 'foto' && req.method() === 'POST') { log.foto = body.bild; return route.fulfill({ json: { ok: true } }); }
    if (pfad === 'profil') {
      const fremd = new URL(req.url()).searchParams.get('id') === 'u2';
      return route.fulfill({ json: { profil: {
        id: fremd ? 'u2' : 'u1', name: fremd ? 'Frigg' : 'Tester', eigen: !fremd, seit: 1_790_000_000_000, bio, foto: null, angepinnteEinheit: null, einheit: 'nullpointer-exception', platz: fremd ? 2 : 1, elo: 1016,
        stat: { partien: 4, siege: 3, niederlagen: 1, schaden: 1234, kills: 6, tode: 2, schuesse: 20, treffer: 10, selbsttreffer: 1, spruenge: 17,
          einheiten: { 'nullpointer-exception': { schaden: 900, kills: 5, einsaetze: 4 } }, waffen: { pa_001: { schuesse: 9, treffer: 5, schaden: 700 } } } } } });
    }
    if (pfad === 'spieltoken') return route.fulfill({ json: { token: `pa1.${'t'.repeat(40)}`, laeuftAb: Date.now() + 7_200_000, name: 'Tester' } });
    if (pfad === 'status') return route.fulfill({ json: zustand === 'bereit' ? { zustand, spielUrl: 'https://1-2-3-4.sslip.io', version: null } : { zustand, abbild: true } });
    if (pfad === 'start') {
      log.startBody = body;
      if (body.startcode !== 'code') return route.fulfill({ status: 403, json: { fehler: 'Startcode falsch.' } });
      zustand = 'bereit'; return route.fulfill({ status: 202, json: { zustand: 'startet' } });
    }
    if (pfad === 'passwort-aendern') return route.fulfill(body.altes === 'altespw' ? { json: { ok: true } } : { status: 403, json: { fehler: 'Das alte Passwort ist falsch' } });
    if (pfad === 'konto-loeschen') {
      if (body.passwort !== 'altespw') return route.fulfill({ status: 403, json: { fehler: 'Das Passwort ist falsch' } });
      angemeldet = false; return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto('/');
  await page.addScriptTag({ type: 'module', url: '/src/client/webStart.js' });
  return log;
}

test('Web-Zugang: Login zuerst, Wechsel zu Registrieren, danach Serverstand und beschriftetes Startcode-Feld', async ({ page }) => {
  const log = await vorbereiten(page);
  const dialog = page.getByRole('dialog', { name: 'Anmelden' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Benutzername oder E-Mail')).toBeFocused();
  expect(await page.locator('#menu-overlay').evaluate(e => Boolean(e.closest('[inert]')))).toBe(true);

  await dialog.getByRole('button', { name: 'Noch kein Konto? Registrieren' }).click();
  const reg = page.getByRole('dialog', { name: 'Registrieren' });
  await reg.getByLabel('E-Mail').fill('t@example.org');
  await reg.getByLabel('Benutzername (frei wählbar)').fill('Tester');
  await reg.getByLabel('Passwort (mindestens 8 Zeichen)').fill('geheim-1234');
  await reg.getByLabel('Anmeldepasswort für die Registrierung').fill('falsch');
  await reg.getByRole('button', { name: 'Registrieren', exact: true }).click();
  await expect(reg.getByRole('alert')).toHaveText('Das Anmeldepasswort ist falsch');
  await reg.getByLabel('Anmeldepasswort für die Registrierung').fill('richtig');
  await reg.getByRole('button', { name: 'Registrieren', exact: true }).click();

  await expect(page.locator('.pa-web-deck')).toHaveCount(0);
  expect(await page.locator('#menu-overlay').evaluate(e => Boolean(e.closest('[inert]')))).toBe(false);
  await expect(page.locator('#menu-overlay .menu-logo')).toBeVisible();
  const leiste = page.locator('#pa-web-leiste');
  await expect(leiste).toContainText('Angemeldet als Tester');
  await page.click('#reiter-knopf-online');
  const feld = leiste.getByRole('textbox', { name: 'Startcode' });
  await expect(feld).toBeVisible();
  await expect(leiste.locator('label')).toHaveText('Startcode'); // sichtbar beschriftet (Audit F5)
  await expect(page.locator('#pa-web-status')).toHaveText('Spielserver: aus.');

  await feld.fill('falsch'); await feld.press('Enter');
  await expect(page.locator('#pa-web-status')).toHaveText('Startcode falsch.');
  await expect(feld).toHaveValue('');
  await feld.fill('code'); await leiste.getByRole('button', { name: 'Server starten' }).click();
  await expect.poll(() => log.startBody).toEqual({ startcode: 'code' });
  await expect(page.locator('#pa-web-status')).toHaveText('Spielserver: bereit.');
  await expect(page.locator('#cfg-server')).toHaveValue('https://1-2-3-4.sslip.io');
  const sitzung = await page.evaluate(() => JSON.parse(sessionStorage.getItem('pa.konto.v1')));
  expect(sitzung.name).toBe('Tester'); expect(sitzung.token.startsWith('pa1.')).toBe(true);
  await expect(page.getByRole('button', { name: 'Not-aus' })).toBeVisible();
  await expect(leiste.getByRole('button', { name: 'Server starten' })).toBeHidden();
});

test('Web-Zugang: bestehende Sitzung überspringt den Login; Läuft der Server, braucht niemand einen Startcode; Passwort ändern', async ({ page }) => {
  await vorbereiten(page, { eingeloggt: true });
  await expect(page.locator('#pa-web-leiste')).toContainText('Angemeldet als Tester');
  await expect(page.locator('.pa-web-deck')).toHaveCount(0);
  await page.click('#reiter-knopf-online');
  await page.getByRole('button', { name: 'Passwort ändern' }).click();
  const dlg = page.getByRole('dialog', { name: 'Passwort ändern' });
  await dlg.getByLabel('Altes Passwort').fill('falschpw');
  await dlg.getByLabel('Neues Passwort (mindestens 8 Zeichen)').fill('neues-passwort-1');
  await dlg.getByRole('button', { name: 'Passwort ändern' }).click();
  await expect(dlg.getByRole('alert')).toHaveText('Das alte Passwort ist falsch');
  await dlg.getByLabel('Altes Passwort').fill('altespw');
  await dlg.getByRole('button', { name: 'Passwort ändern' }).click();
  await expect(page.locator('.pa-web-deck')).toHaveCount(0);
  await expect(page.locator('#pa-web-status')).toHaveText('Passwort geändert.');
  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page.getByRole('dialog', { name: 'Anmelden' })).toBeVisible();
});

test('Web-Zugang: Konto löschen fragt nach dem Passwort und führt zurück zur Anmeldung', async ({ page }) => {
  await vorbereiten(page, { eingeloggt: true });
  await page.click('#reiter-knopf-online');
  await page.getByRole('button', { name: 'Konto löschen' }).click();
  const dlg = page.getByRole('dialog', { name: 'Konto löschen' });
  await expect(dlg).toContainText('endgültig gelöscht');
  await dlg.getByLabel('Passwort zur Bestätigung').fill('falsch');
  await dlg.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(dlg.getByRole('alert')).toHaveText('Das Passwort ist falsch');
  await dlg.getByLabel('Passwort zur Bestätigung').fill('altespw');
  await dlg.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.getByRole('dialog', { name: 'Anmelden' })).toBeVisible();
});

test('Web-Zugang: Die Rangliste kommt von der Webseite, auch wenn der Spielserver aus ist', async ({ page }) => {
  const log = await vorbereiten(page, { eingeloggt: true });
  await expect(page.locator('#pa-web-status')).toHaveText('Spielserver: aus.');
  // Der Block kann in einem zugeklappten Menüteil liegen; geprüft wird die Quelle, nicht der Weg dorthin.
  await page.locator('#rangliste-browser').evaluate(e => { e.open = true; });
  await expect(page.locator('#rangliste-status')).toHaveText('1 Einträge.');
  await expect(page.locator('#rangliste')).toContainText('1. Tester');
  await expect(page.locator('#rangliste')).toContainText('1.016 Elo');
  expect(log.aufrufe).toContain('GET bestenliste');
});

test('Web-Zugang: Eigenes Profil zeigen und bearbeiten (Text, Einheit, Foto); fremder Text bleibt Text', async ({ page }) => {
  const log = await vorbereiten(page, { eingeloggt: true });
  await page.click('#reiter-knopf-online');
  await page.getByRole('button', { name: 'Mein Profil' }).click();
  const dlg = page.getByRole('dialog', { name: 'Tester' });
  await expect(dlg).toContainText('Platz 1 · 1.016 Elo');
  await expect(dlg.locator('.pa-web-bio')).toHaveText('<b>Hallo</b>');
  await expect(dlg).toContainText('Hexfang');
  await expect(dlg).toContainText('Baseballschläger: 700 Schaden');
  await expect(dlg.locator('.pa-web-zahlen')).toContainText('Sprünge');
  await dlg.getByText('Profil bearbeiten').click();
  await dlg.getByLabel('Über mich (höchstens 280 Zeichen)').fill('Neu hier');
  await dlg.getByLabel('Angepinnte Einheit').selectOption({ label: 'Hexfang' });
  await dlg.getByLabel('Profilfoto').setInputFiles('src/client/assets/characters/pixel/01_pyrofox-a.png');
  await dlg.getByRole('button', { name: 'Speichern' }).click();
  await expect(dlg.locator('.pa-web-bio')).toHaveText('Neu hier');
  expect(log.profil).toEqual({ bio: 'Neu hier', angepinnteEinheit: 'nullpointer-exception' });
  expect(log.foto).toMatch(/^data:image\/jpeg;base64,/);
  await page.keyboard.press('Escape');
  await expect(page.locator('.pa-web-deck')).toHaveCount(0);
});

test('Web-Zugang: Aus der Rangliste öffnet ein Name das fremde Profil, nur zum Lesen', async ({ page }) => {
  await vorbereiten(page, { eingeloggt: true, zweiter: true });
  await expect(page.locator('#pa-web-status')).toHaveText('Spielserver: aus.');
  await page.locator('#rangliste-browser').evaluate(e => { for (let d = e; d; d = d.parentElement?.closest('details')) d.open = true; });
  await expect(page.locator('#rangliste .rangliste-zeile[data-eigen]')).toContainText('Tester');
  await page.locator('#rangliste').getByRole('button', { name: '2. Frigg', includeHidden: true }).evaluate(b => b.click());
  const dlg = page.getByRole('dialog', { name: 'Frigg' });
  await expect(dlg).toContainText('Platz 2');
  await expect(dlg.getByText('Profil bearbeiten')).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Schließen' }).click();
  await expect(page.locator('.pa-web-deck')).toHaveCount(0);
});

test('Web-Zugang: Registrieren ist im Handy-Querformat vollständig erreichbar (Audit 2026-12-25, F3)', async ({ page }) => {
  await page.setViewportSize({ width: 750, height: 342 });
  await vorbereiten(page);
  await page.getByRole('button', { name: 'Noch kein Konto? Registrieren' }).click();
  const lage = await page.locator('.pa-web-deck').evaluate(deck => {
    const oben = () => { deck.scrollTop = 0; return deck.querySelector('.pa-web-karte').getBoundingClientRect().top; };
    const unten = () => { deck.scrollTop = deck.scrollHeight; return deck.querySelector('.pa-web-karte').getBoundingClientRect().bottom; };
    return { oben: oben(), unten: unten(), hoehe: innerHeight };
  });
  expect(lage.oben, 'der Kartenkopf muss erreichbar sein').toBeGreaterThanOrEqual(0);
  expect(lage.unten, 'das Kartenende muss erreichbar sein').toBeLessThanOrEqual(lage.hoehe);
});

test('Web-Zugang: Ohne Server startet nichts; die Seite sagt, was fehlt (Audit F4, F6: kein lokales Spiel)', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.removeItem('pa.home.v1'));
  await vorbereiten(page, { eingeloggt: true });
  await expect(page.locator('#intro-splash')).toBeHidden({ timeout: 10_000 });
  await expect(page.locator('#home-status')).toHaveText('Spielserver: aus. Zum Spielen erst starten.');
  await page.getByRole('button', { name: 'Server starten' }).click();
  await expect(page.locator('#start-hinweis')).toContainText('Der Spielserver ist aus');
  await expect(page.locator('#pa-startcode')).toBeFocused();
  for (const knopf of ['#start-button', '#ueberrasch-button']) {
    await page.click('#reiter-knopf-spiel');
    await page.click(knopf);
    await expect(page.locator('#reiter-online')).toBeVisible();
    await expect(page.locator('#start-hinweis')).toContainText('Der Spielserver ist aus');
  }
  await page.waitForTimeout(1000); // ein lokaler Start hätte jetzt eine Partie
  expect(await page.evaluate(() => Boolean(window.__PA__.game.match))).toBe(false);
  await expect(page.locator('#menu-overlay')).toBeVisible();
});
