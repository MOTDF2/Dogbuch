/* Browsertest in iPhone-Grösse. Aufruf: node tests/app.test.mjs   (braucht Playwright, z. B. global installiert)
   Optional: SHOTS=<ordner> speichert Bildschirmfotos. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const server = createServer(async (q, r) => {
  const f = q.url.split('?')[0] === '/' ? '/index.html' : q.url.split('?')[0];
  try { const b = await readFile(path.join(root, path.normalize(f))); r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'text/plain' }); r.end(b); } catch { r.writeHead(404); r.end(); }
});
await new Promise(r => server.listen(0, r));
const URL_ = `http://localhost:${server.address().port}/`;
const browser = await pw.chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, locale: 'de-CH', acceptDownloads: true });
const page = await ctx.newPage();
page.setDefaultTimeout(6000);
const errors = []; let dialogs = [], accept = true;
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('dialog', d => { dialogs.push(d.message()); accept ? d.accept() : d.dismiss(); });
const shot = async (n, full) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, n + '.png'), fullPage: !!full }); };
const tab = p => page.click(`nav [data-page=${p}]`);
const chip = (box, name) => page.click(`${box} .chip:text-is("${name}")`);
const step = async (n, fn) => { await fn(); console.log('ok  ', n); };
const noOverflow = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'seitlicher Überlauf');

try {
  await page.goto(URL_); await page.waitForFunction('dataReady');
  await step('Mitglieder erfassen, doppelte Namen abweisen', async () => {
    await shot('01-leer');
    await tab('members');
    for (const n of ['Anna', 'Beat', 'Carla', 'Dario', 'Eva']){ await page.click('#fab'); await page.fill('#memberName', n); await page.click('#memberSave'); await page.waitForSelector('#sheetMember', { state: 'hidden' }); }
    await page.click('#fab'); await page.fill('#memberName', 'anna'); await page.click('#memberSave');
    assert.match(dialogs.pop(), /bereits/); await page.click('#memberCancel');
    assert.equal(await page.evaluate('state.members.length'), 5);
  });
  await step('Gruppe mit neuem Mitglied anlegen', async () => {
    await tab('groups'); await page.click('#fab'); await page.fill('#groupName', 'Freitagsrunde');
    for (const n of ['Anna', 'Beat', 'Carla', 'Dario']) await chip('#groupMemberChips', n);
    await page.fill('#groupNewName', 'Fritz'); await page.click('#groupNewAdd'); await page.waitForSelector('#groupMemberChips .chip.on:text-is("Fritz")');
    await shot('02-gruppe'); await page.click('#groupSave'); await page.waitForSelector('#sheetGroup', { state: 'hidden' });
    assert.equal(await page.evaluate('state.groups[0].memberIds.length'), 5);
  });
  await step('Gruppenpartie 2 gegen 2: Pflichtangaben, Tausch, Murmeln', async () => {
    await tab('games'); await page.click('#fab'); await page.click('.pick:has-text("Freitagsrunde")');
    await page.click('#gameSave'); assert.match(dialogs.pop(), /4 Personen/);
    for (const n of ['Anna', 'Beat', 'Carla', 'Dario']) await chip('#gamePickChips', n);
    assert.equal(await page.locator('#gamePickChips .chip:text-is("Eva")').count(), 0);
    await page.click('#gameSave'); assert.match(dialogs.pop(), /Siegerteam/);
    await page.click('.slot:text-is("Beat")'); await page.click('.slot:text-is("Carla")');   // Anna+Carla gegen Beat+Dario
    await page.click('[data-win="0"]'); await page.fill('#marble1', '8'); await page.click('#gameSave');
    assert.match(dialogs.pop(), /höchstens 7/); await page.fill('#marble1', '5');
    await shot('03-partie'); await page.click('#gameSave'); await page.waitForSelector('#sheetGame', { state: 'hidden' });
    const g = await page.evaluate('({n:state.games.length,t:state.games[0].teams.map(teamName),m:state.games[0].teams[1].marbles,e:Math.round(computeElo(state.games).r[state.members[0].id])})');
    assert.deepEqual(g, { n: 1, t: ['Anna & Carla', 'Beat & Dario'], m: 5, e: 1016 });
  });
  await step('Spontane Partie, jeder für sich, mit neuem Mitglied', async () => {
    await page.click('#fab'); await page.click('.pick.spontan'); await page.selectOption('#gameFormat', 'solo');
    for (const n of ['Eva', 'Anna']) await chip('#gamePickChips', n);
    await page.fill('#newMemberName', 'Gina'); await page.click('#newMemberAdd'); await page.waitForSelector('.team:has-text("Gina")');
    await page.click('.team:has-text("Gina") .winbtn'); await chip('#gamePickChips', 'Eva');
    assert.equal(await page.locator('.team.win').innerText().then(t => /Gina/.test(t)), true);
    await page.click('#gameSave'); await page.waitForSelector('#sheetGame', { state: 'hidden' });
    assert.equal(await page.evaluate('state.games[1].groupId'), '');
  });
  await step('Wiederholen, Abbrechen mit Rückfrage, Doppeltipp', async () => {
    await page.click('#fab'); await page.click('.pick:has-text("Freitagsrunde")'); await page.click('#btnRepeat');
    assert.equal(await page.locator('.slot:not(.free)').count(), 4);
    await page.click('#btnShuffle'); accept = false; await page.click('#gameCancel'); assert.match(dialogs.pop(), /verwerfen/);
    assert.ok(await page.isVisible('#sheetGame')); accept = true;
    await page.click('[data-win="1"]'); await page.evaluate("$('gameSave').click(); $('gameSave').click();"); await page.waitForSelector('#sheetGame', { state: 'hidden' });
    assert.equal(await page.evaluate('state.games.length'), 3);
  });
  await step('Spontane Partie einer Gruppe zuweisen und zurück prüfen', async () => {
    await page.click('#gamesList .card:has-text("Spontan")'); await page.selectOption('#gameAssign', { label: 'Freitagsrunde' });
    await page.click('#gameSave'); await page.waitForSelector('#sheetGame', { state: 'hidden' });
    assert.equal(await page.evaluate('state.games.filter(g=>!g.groupId).length'), 0);
    await page.evaluate("state.games[1].groupId='';save('games')");
  });
  await step('Rechenlogik: drei Teams, Ränge, Elo-Summe, Duos', async () => {
    const r = await page.evaluate(() => {
      const mk = (w, m) => ({ id: 'x', date: '2026-01-01', created: '', format: '2v2v2', winner: w, teams: [['a', 'b'], ['c', 'd'], ['e', 'f']].map((x, i) => ({ memberIds: x, marbles: m[i] })) });
      const g = mk(0, [null, 3, 6]), h = mk(0, [null, 3, null]), e = computeElo([g]).r;
      return { r1: [0, 1, 2].map(i => rankTeam(g, i)), r2: [0, 1, 2].map(i => rankTeam(h, i)), e: 'abcdef'.split('').map(k => e[k]), duos: duoStats([g]).length, s: memberStats('e', [g]).opp };
    });
    assert.deepEqual(r.r1, [1, 3, 2]); assert.deepEqual(r.r2, [1, 2, 2]);
    assert.deepEqual(r.e, [1016, 1016, 984, 984, 1000, 1000]); assert.equal(r.duos, 3);
    assert.deepEqual(r.s.c, { n: 1, ahead: 1, behind: 0 });
  });
  await step('Neu laden: Daten bleiben', async () => { await page.reload(); await page.waitForFunction('dataReady'); assert.equal(await page.evaluate('state.games.length'), 3); });
  await step('Statistiken mit vielen Partien', async () => {
    await page.evaluate(async () => {
      const ids = state.members.map(m => m.id); let z = 7; const rnd = () => (z = (z * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 40; i++){ const f = ['2v2', '2v2', '2v2', '3v3', '2v2v2', 'solo'][i % 6], F = formatById(f), p = [...ids].map(x => [rnd(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
        const n = f === 'solo' ? 4 : F.teams, w = Math.floor(rnd() * n);
        state.games.push(Object.assign(createGame(), { id: 't' + i, created: '2026-0', format: f, winner: w, groupId: i % 3 ? state.groups[0].id : '', date: `2026-${String(1 + i % 11).padStart(2, '0')}-1${i % 9}`,
          teams: Array.from({ length: n }, (_, k) => ({ memberIds: p.slice(k * F.size, (k + 1) * F.size), marbles: k !== w && i % 2 ? Math.floor(rnd() * 3) : null })) })); }
      await save('games'); render();
    });
    await noOverflow(); await shot('04-liste'); await tab('stats'); await noOverflow(); await shot('05-allgemein', true);
    assert.match(await page.innerText('#statsContent'), /Nach Gruppe[\s\S]*Rekorde/); assert.doesNotMatch(await page.innerText('#statsContent'), /dauer|spielzeit|zuletzt|längste partie/i);
    await page.click('[data-mode=group]'); await noOverflow(); assert.equal(await page.locator('#statsGroup option').count(), 2); await shot('06-gruppe', true);
    await page.click('[data-mode=member]'); await noOverflow(); assert.match(await page.innerText('#statsContent'), /Im Team mit[\s\S]*Gegen/); await shot('07-mitglied', true);
    await page.selectOption('#statsYear', '2026'); await page.selectOption('#statsFormat', 'solo'); assert.doesNotMatch(await page.innerText('#statsContent'), /Im Team mit/);
    await page.selectOption('#statsFormat', '');
    await page.waitForFunction('preparedPdf && preparedImage'); const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-share=pdf]')]);
    assert.match((await readFile(await dl.path())).subarray(0, 8).toString(), /^%PDF-1\.4/);
    if (process.env.SHOTS){ const [im] = await Promise.all([page.waitForEvent('download'), page.click('[data-share=img]')]); await im.saveAs(path.join(process.env.SHOTS, '08-bild.png')); }
  });
  await step('Suche und Filter in der Partienliste', async () => {
    /* Alte Partie mit Dauer und Notiz (bis v2): unsichtbar, bleibt aber beim Bearbeiten gespeichert */
    await page.evaluate(async () => { const g = state.games.find(x => x.id === 't3'); Object.assign(g, { notes: 'Revanche', durationMin: 77, date: '2024-02-03' }); await save('games'); });
    await tab('games'); const all = await page.locator('#gamesList .card').count(); assert.equal(all, 43);
    await page.click('#btnFind'); await page.fill('#gamesSearch', '03.02.2024 gégen');
    assert.equal(await page.locator('#gamesList .card').count(), 1); assert.equal(await page.innerText('#findCount'), '1 von 43 Partien');
    assert.doesNotMatch(await page.innerText('#gamesList'), /Revanche|77|1 h/);
    await page.click('#gamesList .card'); await page.click('#gameSave'); await page.waitForSelector('#sheetGame', { state: 'hidden' });
    assert.deepEqual(await page.evaluate("(g => [g.notes, g.durationMin])(state.games.find(x => x.id === 't3'))"), ['Revanche', 77]);
    await page.fill('#gamesSearch', 'revanche'); assert.match(await page.innerText('#gamesList'), /Keine Partie gefunden/);
    await page.fill('#gamesSearch', ''); await page.selectOption('#gamesMember', { label: 'Eva' });
    assert.equal(await page.locator('#gamesList .card').count(), await page.evaluate("state.games.filter(g => teamIndex(g, state.members.find(m => m.name === 'Eva').id) >= 0).length"));
    await page.selectOption('#gamesYear', '2026'); await noOverflow(); await shot('11-suche');
    await page.click('#btnFind'); assert.equal(await page.locator('#gamesList .card').count(), 43); assert.ok(await page.isHidden('#findCount'));
  });
  await step('Spieltag: Siege, Rang, Gruppenauswahl, Bild', async () => {
    const day = await page.evaluate(async () => {
      const m = state.members.map(x => x.id), mk = (i, a, b, w, gid) => Object.assign(createGame(), { id: 'd' + i, created: 'd' + i, date: '2025-05-02', groupId: gid, winner: w, teams: [{ memberIds: a, marbles: w ? 3 : null }, { memberIds: b, marbles: w ? null : 5 }] });
      window.vorher = state.games; const gid = state.groups[0].id;
      state.games = state.games.concat([mk(1, [m[0], m[1]], [m[2], m[3]], 0, gid), mk(2, [m[0], m[2]], [m[1], m[3]], 0, gid), mk(3, [m[0], m[3]], [m[1], m[2]], 1, '')]); renderGames();
      return dayRows(state.games.filter(g => g.date === '2025-05-02')).map(r => [r.rank, r.name, r.n, r.w]);
    });
    assert.deepEqual(day, [[1, 'Anna', 3, 2], [1, 'Beat', 3, 2], [1, 'Carla', 3, 2], [4, 'Dario', 3, 0]]);
    await page.click('[data-day="2025-05-02"]'); assert.ok(await page.isVisible('#dayGroupWrap')); await noOverflow();
    assert.equal(await page.locator('#dayContent .card').count(), 4); assert.match(await page.innerText('#dayContent'), /3 Partien · 4 Spielende[\s\S]*Partie 3[\s\S]*Beat & Carla/); await shot('12-spieltag');
    await page.selectOption('#dayGroup', { label: 'Freitagsrunde' }); assert.equal(await page.locator('#dayContent .card').count(), 3);
    await page.waitForFunction('preparedImage && preparedPdf'); const [im] = await Promise.all([page.waitForEvent('download'), page.click('#dayContent [data-share=img]')]);
    assert.equal(im.suggestedFilename(), 'dogbuch-spieltag-2025-05-02.png'); if (process.env.SHOTS) await im.saveAs(path.join(process.env.SHOTS, '13-spieltag-bild.png'));
    await page.click('#dayClose'); await page.evaluate(() => { state.games = window.vorher; renderGames(); });
  });
  await step('Dunkelmodus: automatisch, fest gewählt, nach Neustart', async () => {
    const theme = () => page.evaluate('document.documentElement.dataset.theme');
    assert.equal(await theme(), 'light'); await page.emulateMedia({ colorScheme: 'dark' }); await page.waitForFunction("document.documentElement.dataset.theme === 'dark'");
    await shot('14-dunkel-liste'); await tab('stats'); await page.click('[data-mode=all]'); await shot('15-dunkel-statistik', true);
    await tab('games'); await page.click('#gamesList .card'); await shot('16-dunkel-partie'); await page.click('#gameCancel');
    await tab('more'); await shot('17-dunkel-mehr', true); await page.selectOption('#themeSelect', 'light'); assert.equal(await theme(), 'light');
    await page.emulateMedia({ colorScheme: 'light' }); await page.selectOption('#themeSelect', 'dark'); await page.waitForTimeout(150);
    await page.reload(); await page.waitForFunction('dataReady'); assert.equal(await theme(), 'dark');
    await tab('more'); await page.selectOption('#themeSelect', 'auto'); assert.equal(await theme(), 'light'); await page.waitForTimeout(150);
  });
  await step('Mitglied mit Partien nicht löschbar', async () => { await tab('members'); await shot('09-mitglieder'); await page.click('#membersList .card:has-text("Anna")'); await page.click('#memberDelete'); assert.match(dialogs.pop(), /nicht gelöscht/); await page.click('#memberCancel'); });
  await step('Backup erstellen und einlesen, fremde Datei abweisen', async () => {
    await tab('more'); await shot('10-mehr', true);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnExport')]); const file = await dl.path(), b = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(b.app, 'dogbuch'); assert.equal(b.data.games.length, 43); await page.waitForFunction('state.settings.lastBackup');
    const lb = await page.evaluate('state.settings.lastBackup');
    await page.setInputFiles('#importFile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"siedlerbuch","version":1,"data":{}}') }); await page.waitForTimeout(150); assert.match(dialogs.pop(), /kein Dogbuch/);
    b.data.games = b.data.games.slice(0, 5).concat([{ id: 'kaputt' }]);
    await page.setInputFiles('#importFile', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(b)) }); await page.waitForFunction('state.games.length===5');
    assert.match(dialogs.pop(), /1 ungültiger Eintrag/); assert.equal(await page.evaluate('state.settings.lastBackup'), lb);
    const [c] = await Promise.all([page.waitForEvent('download'), page.click('#btnCsv')]); assert.match(await readFile(await c.path(), 'utf8'), /^\ufeffPartie;Datum;Gruppe;Spielform;Team;Name;Sieger;Rang;Murmeln im Ziel\r/);
  });
  await step('Offline neu laden', async () => { await page.evaluate('navigator.serviceWorker.ready'); await page.waitForTimeout(500); await ctx.setOffline(true); await page.reload(); await page.waitForFunction('dataReady'); assert.equal(await page.evaluate('state.games.length'), 5); await tab('more'); assert.match(await page.innerText('#versionTag'), /^v\d+$/); await ctx.setOffline(false); });
  assert.deepEqual(errors, []);
  await step('Lesefehler: Sperrbild, nichts wird überschrieben, erneut versuchen', async () => {
    const p2 = await ctx.newPage();
    await p2.addInitScript(() => { const o = IDBDatabase.prototype.transaction; window.kaputt = true; IDBDatabase.prototype.transaction = function (...a){ if (window.kaputt) throw new Error('Test'); return o.apply(this, a); }; });
    await p2.goto(URL_); await p2.waitForSelector('#loadError:not([hidden])'); assert.equal(await p2.evaluate("save('games')"), false);
    await p2.evaluate('window.kaputt=false'); await p2.click('#btnReload'); await p2.waitForFunction('dataReady'); assert.equal(await p2.evaluate('state.games.length'), 5); await p2.close();
  });
  await step('Schreibfehler: Meldung, Formular bleibt offen', async () => {
    await tab('members'); await page.click('#fab'); await page.fill('#memberName', 'Hans'); await page.evaluate(() => { window.alt = Storage.setMany; Storage.setMany = async () => false; });
    await page.click('#memberSave'); await page.waitForTimeout(200); assert.match(dialogs.pop(), /fehlgeschlagen/); assert.ok(await page.isVisible('#sheetMember')); assert.equal(await page.evaluate("state.members.some(m=>m.name==='Hans')"), false);
    await page.evaluate(() => { Storage.setMany = window.alt; }); await page.click('#memberSave'); await page.waitForSelector('#sheetMember', { state: 'hidden' });
  });
  console.log('\nAlle Tests bestanden.');
} catch (e){ console.error('FEHLER', e, errors, dialogs); process.exitCode = 1; }
await browser.close(); server.close();
