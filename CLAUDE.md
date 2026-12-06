# Projektkontext: Website Carnevalverein Petersberg e.V. (CVP)

Diese Datei fasst Stand, Entscheidungen und Abläufe des Projekts zusammen, damit eine neue
Sitzung (Claude Code liest sie automatisch) oder ein anderer Chat nahtlos weiterarbeiten kann.
Technische Details für Menschen stehen in `README.md`. Stand: 06.12.2026.

## Auf einen Blick

- **Live:** https://cv-petersberg.de (seit 14.11.2026; vorher WordPress)
- **Repository:** https://github.com/R3mbrandt/cv-petersberg-website (öffentlich), Branch `main`
- **Test/Kopie:** https://r3mbrandt.github.io/cv-petersberg-website/ (GitHub Pages, soll später abgeschaltet werden)
- **Redaktion:** https://cv-petersberg.de/admin/ (Sveltia CMS, Login per GitHub-Token)
- **Ansprechpartner/Betreuer:** Sebastian (Commits als `Sebastian <sebastian@cv-petersberg.de>`)
- Sprache der Website und aller Texte: **Deutsch**, Besucher werden mit **„du“** angesprochen.

## Technik

- **Eleventy 3** (ESM, `eleventy.config.js`), Nunjucks-Vorlagen, Markdown-Beiträge, YAML-Daten.
- Keine Frameworks im Browser: ein CSS (`src/assets/css/main.css`), ein Skript (`src/assets/js/main.js`).
- Schriften lokal (Bricolage Grotesque, Inter), keine Cookies, kein Tracking.
- **Sveltia CMS** lokal ausgeliefert (`src/admin/sveltia-cms.js`, Version und SHA-256 im Kommentar in
  `src/admin/index.html`), Konfiguration in `src/admin/config.yml`.
- Befehle: `npm start` (Vorschau), `npm run build` (nach `_site/`), `npm test` (prüft gebaute Seite).

### Wichtige Dateien

| Bereich | Datei(en) | im CMS unter |
|---|---|---|
| Vereinsdaten, Farben, Kontakt-E-Mails | `src/_data/site.yaml` | Einstellungen |
| Startseite (Überschrift, Hauptbeitrag, Gruppenauswahl, Aufruf) | `src/_data/startseite.yaml` | Startseite |
| Kampagne, Prinzenpaar + Kinderprinzenpaar (Startseiten-Blöcke) | `src/_data/kampagne.yaml` | Termine, Gruppen & Verein → Kampagne & Prinzenpaare |
| Termine (Startseite, /termine/, ICS) | `src/_data/termine.yaml` | … → Termine |
| Einmarschplan (Seite /aktive/) | `src/_data/einmarschplan.yaml` | … → Einmarschplan |
| Garden & Gruppen | `src/_data/gruppen.yaml` | … → Garden & Gruppen |
| Vorstand, Chronik, Ex-Prinzenpaare, Dokumente, Partner (Randstaaten) | `vorstand.yaml`, `chronik.yaml`, `exprinzen.yaml`, `dokumente.yaml`, `partner.yaml` | … |
| Beiträge | `src/aktuelles/JJJJ-MM-TT-slug.md` (URL `/JJJJ/MM/TT/slug/`) | Aktuelles |
| Seiten | `src/*.md` (Kontakt, Mitmachen, Impressum, Datenschutz, Für Aktive) | Seiten |
| Alte WordPress-Adressen → neue | `src/_data/weiterleitungen.yaml` (173 Einträge, 301 per `.htaccess`) | – |
| Apache-Konfiguration | `src/htaccess.njk` (Weiterleitungen, HTTPS, Caching, Sicherheits-Header, CSP) | – |
| Bilder/Dokumente | `src/uploads/JJJJ/MM/` | Medien |

### Besonderheiten im Code

- **E-Mail-Schutz:** `mailto:`-Adressen werden beim Bauen verschlüsselt (Transform in `eleventy.config.js`), der Browser setzt sie per JS zusammen. `npm test` schlägt fehl, wenn irgendwo eine Adresse im Klartext steht.
- **Content-Security-Policy** in `src/htaccess.njk`: nur eigene Dateien. Die zwei Inline-Blöcke im `<head>` sind per SHA-256 erlaubt (`src/_data/inline.js` berechnet sie automatisch). `/admin/` ist ausgenommen. **Fremde Einbettungen (YouTube, Karten, Instagram) brauchen eine CSP-Ergänzung.**
- **Zeitzone:** Termine werden im Build und im Browser einheitlich in Europe/Berlin ausgewertet; ein Termin gilt bis Ende seines Tages. „Nächster Termin“ auf der Startseite wählt der Browser selbst.
- **Beitragsfotos:** Bilder ab 700 px in Beiträgen werden automatisch per Klick vergrößerbar (Lightbox); Hochformat-Fotos werden schmaler dargestellt (Transform `beitragsbilder-zoom`).
- **Kalender:** `/termine.ics` und je Termin eine `.ics`, RFC 5545 (CRLF, Zeilenfaltung, DTSTAMP).
- **Design:** Hell ist Standard, Dunkel nur per Schalter (Speicherung in `localStorage`, Datenschutzerklärung erwähnt das). Farben aus dem offiziellen Logo-SVG.
- **Startseite:** Ohne gesetzten Hauptbeitrag zeigt sie die Blöcke Prinzenmannschaft + Kinderprinzenpaar aus `kampagne.yaml`; „Unsere Garden & Gruppen“ zeigt nur die in `startseite.yaml → gruppen` gewählten (aktuell Elferrat, Ratsfrauen, Green Diamonds).
- **Einmarschplan (/aktive/):** nach Tagen, Filter „Meine Gruppe“ per `?gruppe=<id>` (teilbar), vergangene Tage eingeklappt, Druckansicht. Rollen je Termin: `dabei` (X), `tanz` (T), `sonderdienst` (S = Sonderdienstplan), `freiwillig` ((X)); `offen` = „wird bekanntgegeben“. **Kita- und Schulbesuche ohne Uhrzeit veröffentlichen**; das Original-PDF wird deshalb nicht hochgeladen.

## Veröffentlichung (GitHub Actions, `.github/workflows/deploy.yml`)

Jeder Push auf `main` (auch aus dem CMS) und nachts um 03:17 UTC: Build → `npm test` → Upload.
Schlägt `npm test` fehl, wird **nichts** hochgeladen.

- **OVH (live):** SFTP mit `lftp mirror --reverse --delete` in den Ordner `www` des Webhostings.
  - Repository-Secrets: `FTP_SERVER`, `FTP_BENUTZER`, `FTP_PASSWORT`, `FTP_HOSTKEY` (Serverschlüssel, festgelegt). Variable: `FTP_ZIELORDNER` = `./`, optional `FTP_PORT`, `GITHUB_PAGES`.
  - Der FTP-Benutzer ist auf `www` beschränkt.
  - **Schutz:** Upload nur in leere Ordner oder Ordner mit Kennzeichendatei `.cvp-website` (von außen 404); bricht ab bei WordPress-Dateien, Ordner `www` im Ziel oder fremden Dateien.
- **GitHub Pages:** Kopie unter Unterpfad, läuft solange `GITHUB_PAGES` ≠ `false`.
- Actions sind auf Commit-SHAs festgelegt; Dependabot schlägt monatlich Updates als PR vor.
- Nie Zugangsdaten in Dateien schreiben; nur als GitHub-Secrets.

## OVH-Webhosting (Stand nach dem Livegang)

- Hauptverzeichnis `/home/cvpetersun`: `www` = neue Website, `www-wordpress-alt` = altes WordPress (Sicherung, noch nicht gelöscht), dazu eine alte `.htaccess` mit `PHP_VER 5_3` (wirkungslos, später löschen).
- Multisite: `cv-petersberg.de` und `www.cv-petersberg.de` → `./www`, beide mit Let's-Encrypt-Zertifikat (automatische Verlängerung). CDN ist **aus** (Datenschutzerklärung entsprechend). Rechenzentrum Gravelines.
- `.htaccess` leitet HTTP → HTTPS und `www` → ohne `www` um (fest auf `https://cv-petersberg.de`).
- E-Mail-Adressen `kontakt@`, `einmarsch@`, `vorstand@` eingerichtet. AVV mit OVH abgeschlossen und abgelegt.

## Inhaltliche Regeln und Entscheidungen

- Telefonnummer nur in Impressum und Datenschutz, nicht auf der Kontaktseite.
- Impressum: VR 606, Vertretungsregelung ohne Geburtsdaten.
- Den **Musikzug gibt es nicht mehr** (nicht als aktuelle Gruppe führen; historisch in der Chronik ok).
- Wiederkehrende Einladungs-/Flyer-Beiträge der alten Seite wurden bewusst nicht übernommen.
- Kinder (Kinderprinzenpaar): Nachnamen dürfen genannt werden, mit den Eltern abgestimmt.
- Chronik: nur belegte Fakten aufnehmen (Quelle prüfen, Originaltext lesen, nicht Suchzusammenfassungen).
  Gründung 11.11.1950; Jubiläen werden ab 1951 gezählt (60 J. 2011, 70 J. 2021, 75 J. 2026).
- **Fuldaer Zeitung** sperrt automatisierte Abrufe – respektieren, nicht umgehen. Osthessen|News,
  Osthessen-Zeitung und Petersberg-Aktuell sind abrufbar.
- Mitgliedsbeitrag im Aufruf: 21 € im Jahr, Kinder 12 €.

## Wiederkehrende Aufgaben

1. **Nach der Prinzenkürung (November):** Beitrag in `src/aktuelles/` (Fotos optimiert nach `src/uploads/JJJJ/MM/`, max. ~2000 px, Metadaten entfernen, zusätzlich `-480x…`-Vorschau); `kampagne.yaml` (Prinzenmannschaft + Kinderprinzenpaar, Link zum Bericht) aktualisieren; bisherige Mannschaft oben in `exprinzen.yaml` ergänzen; Chronik-Eintrag ergänzen.
2. **Neue Kampagne:** Termine in `termine.yaml` (mit Uhrzeit, Einlass, Eintritt), Einmarschplan in `einmarschplan.yaml` (aus dem Excel/PDF des Vereins übernehmen, offene Punkte als `offen`, Kita-/Schulzeiten weglassen).
3. Nach jeder Änderung: `npm run build && npm test`, dann committen und pushen; Upload live prüfen.

## Offene Punkte

- Nach einigen stabilen Wochen: `GITHUB_PAGES` = `false` setzen; `www-wordpress-alt`, WordPress-Datenbank und alte Haupt-`.htaccess` löschen.
- Optional: Google Search Console anmelden; Repository auf privat stellen (CMS und Upload laufen weiter).
- Tanzgruppen-Steckbriefe (Alter, Trainerteam, Training, Ort, E-Mail) im CMS befüllen.
- Ex-Prinzenpaare: 71 von 72 Fotos sind nur Mini-Vorschauen (250×180). Größere Fassungen liegen evtl. lokal beim Betreuer → Abgleich per Bildvergleich (lokale Sitzung nötig, Aufgabe ist beschrieben).
- Chronik: Einführungsjahr der Frauenfastnacht unbekannt; Lücken vor 2006 (z. B. 1953–55, 1968/69, 1995) nur über Vereinsarchiv schließbar.
- Einmarschplan 2026/27: offene Angaben (VinFast Angrillen, Heurich/Wiesenmühle, Garden für Garden, Löschenrod, Matinee Südend, OB-Wecken Fahrt, Almendorf Tanzmariechen) nachtragen, sobald bekannt.
- Logo für den Südend-Partner fehlt (`partner.yaml`).
- Dependabot-PRs für Actions gelegentlich prüfen und zusammenführen.
