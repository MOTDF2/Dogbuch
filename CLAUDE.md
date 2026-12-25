# Dogbuch – Projektgedächtnis

Private Offline-PWA für Brändi-Dog-Partien: Mitglieder, Gruppen, Partien (Gruppe oder spontan), Statistik (Allgemein, Gruppe, Mitglied).
Ein Gerät, kein Login, kein Sync. Aufbau und Bedienung nach Vorbild Siedlerbuch, erstellt nach Skill `app-handy-offline`.

- Hosting: GitHub Pages, `https://motdf2.github.io/Dogbuch/` (grosses D; Repo muss öffentlich sein)

## Dateien
`index.html` (gesamte App), `sw.js`, `manifest.json`, `icon-192.png`, `icon-512.png`, `CLAUDE.md`, `README.md`
`.nojekyll` (leer): Pages liefert ohne Jekyll-Build aus. `tests/app.test.mjs`: Browsertest.

## Pflichtschritte bei jeder Änderung
1. `CACHE_NAME` in `sw.js` hochzählen (`dogbuch-vN`); die App zeigt die Version daraus an.
2. Prüfskript (`check_app.py` aus dem Skill) ohne Fehler, `node tests/app.test.mjs` (390 × 844, braucht Playwright). `SHOTS=<ordner>` speichert Bildschirmfotos.
3. Diese Datei nachführen.

## Git-Ablauf
Aktuellen `main` holen → Branch → Commit (deutsch, mit Version) → PR gegen `main` → selbst mergen, wenn Prüfung grün.
PR per REST: `gh api repos/MOTDF2/dogbuch/pulls ...`, Merge per `gh api -X PUT .../pulls/<nr>/merge`.

## Datenmodell (IndexedDB `dogbuch-db`, Store `kv` – Name und Keys NIE ändern)
- `members`: `[{id, name, archived, created}]`
- `groups`: `[{id, name, memberIds[], format, created}]` – `format` = Vorschlag für neue Partien
- `games`: `[{id, date 'YYYY-MM-DD', groupId, format, teams:[{memberIds[], marbles|null}], winner (Index in teams), created, updated}]`
  – `groupId: ''` = spontan; `format` = `2v2`, `3v3`, `2v2v2`, `solo` (jede Person ein Team)
  – Partien bis v2 können noch `durationMin` und `notes` enthalten: nicht anzeigen, beim Bearbeiten und im Backup unverändert mitführen
- `settings`: `{lastBackup, backupReminderDays, eloEnabled, theme}` – Standard 90 Tage, 0 = aus; Elo an; `theme` = `auto` (wie das Gerät), `light`, `dark`
Neue Felder immer optional (`Object.assign(createX(), alt)` in `normalize()`).

## Backup-Format
`{app:'dogbuch', version:1, exported, data:{members, groups, games, settings}}`. Import prüft `app` und `version`, zählt übersprungene Einträge, fragt vor dem Überschreiben, behält `lastBackup` dieses Geräts.

## Fachregeln
- 2–6 Personen; 6 Personen als 3 gegen 3 oder 2 gegen 2 gegen 2 (belegt: wellplayed.ch, Brändi Dog 6). Zu 5. ist die Teamform nicht belegt: über «Jeder für sich».
- Pflicht: alle Plätze besetzt und ein Siegerteam. Optional: Murmeln im Ziel der Verlierer (höchstens 4 pro Person minus 1; «Jeder für sich» zu zweit bis 7, weil eine Person zwei Farben führen kann – Annahme).
- Rang (`rankTeam`): Sieger 1; übrige nach Murmeln, wenn bei allen Verlierern erfasst, sonst alle Rang 2.
- Formular: Personen antippen füllt die Teams der Reihe nach; zwei Namen antippen = tauschen; «Auslosen»; «Wie letztes Mal» (gleiche Gruppe, nur wenn alle noch wählbar sind).
- Gruppe ist im Formular nur Text. Spontane Partie lässt sich beim Bearbeiten einer Gruppe zuweisen (nicht umkehrbar; Aussenstehende bleiben als Gast).
- Neue Mitglieder direkt in Gruppen- und spontanem Partie-Formular erfassbar; sie werden sofort gespeichert.
- Mitglied oder Gruppe mit Partien nicht löschbar; Mitglied → archivieren.

## Bewusst entfernt (v3, Wunsch Gregi) – nicht wieder einbauen
Dauer und Notiz einer Partie; in der Statistik Dauer, Spielzeit, «zuletzt», längste/kürzeste Partie. Damit entfällt auch die Idee Partie-Timer.

## Statistik
Murmeln der Verlierer: bei zwei Teams nur für «Ø Murmeln» (Mitglied, nach Spielform). Ab drei Teams bestimmen sie zusätzlich die Reihenfolge der Verlierer und damit Elo und «Gegen». Nie Einfluss auf Siege und Siegquote.
Filter Jahr und Spielform, bei Mitglied auch Gruppe. Allgemein = alle Partien inkl. spontane.
Rangliste nach Siegquote (unter 5 Partien am Schluss, `MIN_RANKED`), Duos (unter 3 am Schluss, `MIN_DUO`), Form (letzte 10), Rekorde, Spielform; Mitglied: «Im Team mit», «Gegen».
Statistik als «Blöcke» (`blocksHTML` Bildschirm, `drawReport` Bild/PDF, Diagramme nur Bildschirm).
Elo (`computeElo`, nicht gespeichert): Start 1000, K = 32/(Teams−1), Teamstärke = Durchschnitt, gleiche Veränderung für alle im Team. Liste/Formular/Mitglieder = alle Partien, Statistik = gefilterte.

## Partienliste: Suche und Spieltag (v2)
- 🔍 öffnet Suche (Namen, Gruppe, Datum, Spielform; alle Wörter müssen vorkommen, Akzente egal), Person und Jahr. Zuklappen setzt die Filter zurück, damit nie ein unsichtbarer Filter wirkt.
- «Spieltag» = alle Partien mit gleichem Datum, Knopf ab 2 Partien. Mehrere Gruppen am selben Tag: Auswahl im Blatt. Rang nach Siegen, gleich viele = gleicher Rang. Elo = Summe des Tages aus der Gesamtrechnung. Nach Mitternacht gilt das eingetragene Datum.

## Farben (v2)
Alle Farben als CSS-Variablen, dunkel über `html[data-theme=dark]` (`applyTheme()`), Diagramme `--c0`–`--c7`. Neue Farben nie fest eintragen. `drawReport` (Bild/PDF) bleibt bewusst immer hell.

## Datensicherheit
Lesefehler → Sperrbild `loadError`, `save()` schreibt nichts. `save()` = eine Transaktion, true/false; bei Fehler Meldung, gespeicherter Stand zurück, Formular bleibt offen. `once()` gegen Doppeltipp, «Abbrechen» fragt bei Änderungen nach.

## Icon
v1: Hundepfote aus vier farbigen Murmeln, selbst gezeichnet (Pillow), kein offizielles Artwork.

## Offene Punkte
- Ideen aus dem App-Vergleich (12.2026), nicht umgesetzt: ausgeglichene Teams nach Elo, Abzeichen, Foto pro Partie.
- Verhalten als Homescreen-App auf dem iPhone (Safe-Area, Tastatur, Teilen-Menü) auf dem Gerät noch zu bestätigen.
