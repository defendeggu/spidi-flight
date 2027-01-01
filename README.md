# Spidi Flight ✈️

![Version](https://img.shields.io/badge/version-1.10.1-ffcc00)
![Lizenz Code](https://img.shields.io/badge/code-MIT-blue)
![Docker](https://img.shields.io/badge/docker-ready-2496ED)

Arcade-Flugspiel im Browser über dem **echten Gelände der Zentralschweiz**: vom Lindenberg über Luzern und den Pilatus
bis nach Schwyz und Andermatt. Schwesterprojekt von [Spidi Race](https://github.com/defendeggu/spidi-race),
[Spidi Run](https://github.com/defendeggu/spidi-run) und [Spidi Ski](https://github.com/defendeggu/spidi-ski), im gleichen Stil
und mit der gleichen Technik: Three.js, TypeScript, Vite, Node und Docker.

![Hauptmenü](docs/menu.jpg)

| Rennen zu zweit | Cockpit |
| --- | --- |
| ![Rennen zu zweit](docs/splitscreen.jpg) | ![Cockpit](docs/cockpit.jpg) |
| **Ringe über dem Hallwilersee** | **Landessender Beromünster** |
| ![Ringe über dem Hallwilersee](docs/ringe.jpg) | ![Landessender Beromünster](docs/landessender.jpg) |
| **Luzern mit Kapellbrücke** | **Segelflug am Pilatus** |
| ![Luzern mit Kapellbrücke](docs/luzern.jpg) | ![Segelflug am Pilatus](docs/segelflug.jpg) |
| **Rettung mit der Winde** | **Rennen im Netzwerk** |
| ![Rettung mit der Winde](docs/rettung.jpg) | ![Rennen im Netzwerk](docs/netzwerk.jpg) |
| **Air Race in Emmen** | **F/A-18 mit Nachbrenner** |
| ![Air Race in Emmen](docs/airrace.jpg) | ![F/A-18 mit Nachbrenner](docs/fa18.jpg) |
| **F-5E Tiger der Patrouille Suisse** | **An-225 in Emmen** |
| ![F-5E Tiger der Patrouille Suisse](docs/tiger.jpg) | ![An-225 in Emmen](docs/an225.jpg) |
| **DHC-2 Beaver auf dem Hallwilersee** | |
| ![DHC-2 Beaver auf dem Hallwilersee](docs/beaver.jpg) | |
| **Vierwaldstättersee und Pilatus** | **Dörfer am echten Ort** |
| ![Vierwaldstättersee und Pilatus](docs/pilatus.jpg) | ![Dorf mit Kirche](docs/dorf.jpg) |
| **Altdorf am Urnersee** | **Andermatt und die Reuss** |
| ![Geografie-Modus am Sempachersee](docs/geografie.jpg) | ![Geografie-Modus über Luzern](docs/geografie-luzern.jpg) |
| ![Altdorf am Urnersee](docs/altdorf.jpg) | ![Andermatt und die Reuss](docs/andermatt.jpg) |

Änderungen: [CHANGELOG.md](CHANGELOG.md) · Konzept und Meilensteine: [docs/KONZEPT.md](docs/KONZEPT.md)

## Inhalt

- [Das Spiel](#das-spiel)
- [Flugzeuge](#flugzeuge)
- [Steuerung](#steuerung)
- [Mit Docker starten](#mit-docker-starten)
- [Zusammen im Netzwerk](#zusammen-im-netzwerk)
- [Apps für Windows und Android](#apps-für-windows-und-android)
- [Entwicklung](#entwicklung)
- [Daten und Lizenz](#daten-und-lizenz)

## Das Spiel

- **Echtes Gelände**: 164 × 164 km aus den Höhendaten von swisstopo. Wälder, Seen, Strassen, Bahnlinien und rund 228 000 Häuser,
  Hallen und Kirchen stehen dort, wo sie wirklich sind (OpenStreetMap), mit echter Höhe und Dachform (swisstopo).
  Die Luzerner Altstadt, Emmen mit Emmenbrücke und Hochdorf haben echte Gebäudemodelle. Fein gezeichnet sind die Kantone
  Luzern, Schwyz, Uri, Nidwalden, Obwalden und Zug.
- **Elf Plätze**: die Flugplätze Buttwil, Beromünster, Triengen, Emmen, Buochs, Alpnach, Kägiswil und Wangen-Lachen, dazu die
  Heliports Pfaffnau, Schindellegi und Erstfeld. Den Startplatz wählst du auf der Karte.
- **Weitere Karten**: Unter **Karten** im Hauptmenü lädst du Regionen dazu, als erste Bern und Mittelland mit elf Flugplätzen.
  Danach fliegst du ohne Internet über die Grenze. Aufgaben, Rangliste und Netzwerk bleiben in der Innerschweiz.
- **Zwei Steuerungen**: «Einfach» hält sich selbst in der Luft und führt auf Wunsch zur Piste. Bei «Pilot» steuerst du alles
  selbst, mit Strömungsabriss, Landeklappen und «Game Over».
- **Flugschule**: acht kurze Lektionen, von «Geradeaus» bis «Landen bei Seitenwind».
- **Ringe auf Zeit**: drei Parcours mit Sternen, Zwischenzeiten und dem Geist deiner Bestzeit.
- **Air Race** in Emmen: zwölf Tore aus aufblasbaren Pylonen, tief und schnell. Berühren kostet 3 Sekunden, Verfehlen 5.
- **Landewertung** auf acht Flugplätzen: bis zu 100 Punkte für Sinkrate, Mittellinie, Aufsetzpunkt, Schräglage und Hüpfer.
- **Rettungseinsätze**: Mit dem Helikopter holst du Wanderer am Lindenberg und am Pilatus ab, mit der Winde oder durch Landen daneben.
- **Segelflug**: Schleppstart in Buttwil, Steigen im Hangaufwind am Pilatus oder möglichst weit gleiten.
- **Fallschirmspringer**: aus PC-6 oder A400M abspringen lassen, möglichst nahe beim Ziel. Der Wind trägt sie mit.
- **Luftbetankung**: Mit F/A-18 oder F-35A hinter die A400M fliegen, den Tankstutzen in den Korb schieben und volltanken.
- **Rundflug**: Kapellbrücke, Schlösser im Seetal oder die Gipfel am See suchen und fotografieren, ohne Zeitdruck.
- **Zu zweit**: Rennen oder freier Flug im geteilten Bildschirm, jeder mit eigenem Flugzeug und eigener Steuerung.
- **Im Netzwerk**: bis zu acht Flugzeuge im Heimnetz, ein oder zwei Spieler pro Gerät, als Rennen oder zum gemeinsamen Fliegen.
- **Rangliste**: für Parcours, Air Race, Landungen, Rettungen, Absprünge, Luftbetankung und Segelflug, pro Flugzeug und Steuerung. Der Server fliegt jedes Ergebnis nach, bevor es zählt.
  Die Besten kannst du mit ihrem Geist herausfordern.
- **Profile**: Lackierungen, Abzeichen und Flugbuch für jeden Spieler.
- **Geografie-Modus**: Fähnchen zeigen die Namen von Gemeinden und Bergen, Seen und Flüsse sind am Boden angeschrieben wie auf der Landeskarte.
  Ein- und ausschalten mit `L`, im Hauptmenü oder in der Pause.
- **Freier Flug**: am Morgen, Mittag oder Abend, aus der Luft, ab Piste oder mit der Beaver vom See, bei schönem Wetter, Nordwestwind, Föhn oder Hochnebel.

## Flugzeuge

| Flugzeug | Charakter |
| --- | --- |
| Schulflugzeug | gutmütiger Hochdecker mit Bugrad |
| Piper L-4 HB-ODH | Oldtimer mit Spornrad, langsam und leicht |
| PC-6 «Felix» | Turbo Porter der Schweizer Luftwaffe, startet fast aus dem Stand |
| DHC-2 Beaver | Wasserflugzeug mit Sternmotor: startet und landet auf Seen und, mit Rädern in den Schwimmern, auf Pisten |
| Kunstflugzeug | klein, stark und wendig, für Ringe und Rennen |
| Air-Race-Flugzeug | klein und extrem wendig, gebaut für die Pylonen |
| PC-21 | Trainer der Schweizer Luftwaffe, bis 620 km/h, Einziehfahrwerk; ab 850 m Piste |
| Verkehrsflugzeug | Jet mit 150 Plätzen aus Spidi Race, schwer und träge; ab Emmen und Buochs |
| F-5E Tiger | Jet der Patrouille Suisse, klein, leicht und wendig, mit Nachbrenner bis 950 km/h; ab Emmen und Buochs |
| F/A-18 | Jet der Schweizer Luftwaffe ohne Waffen, mit Nachbrenner durch die Schallmauer, auf 12 000 m bis 1900 km/h; ab Emmen und Buochs |
| F-35A | neuer Jet der Schweizer Luftwaffe ohne Waffen, ein Triebwerk mit gewaltigem Schub, auf 12 000 m bis 1700 km/h; ab Emmen und Buochs |
| A400M | Transporter der deutschen Luftwaffe mit vier Propellern und Fallschirmspringern; ab Emmen und Buochs |
| An-225 | das grösste Flugzeug der Welt: sechs Triebwerke, 32 Räder, 88 m Spannweite; nur ab Emmen |
| Rettungshelikopter | schwebt, dreht auf der Stelle und hat eine Winde |
| Segelflugzeug | ohne Motor: hinauf am Schleppseil, oben trägt der Wind am Hang |

| Kunstflugzeug | Fallschirmspringer |
| --- | --- |
| ![Kunstflugzeug](docs/kunstflugzeug.jpg) | ![Absprung über Buttwil](docs/absprung.jpg) |

**Luftbetankung** hinter der A400M über dem Seetal

![F/A-18 am Fangkorb der A400M](docs/luftbetankung.jpg)

## Steuerung

Im Spiel steht diese Übersicht im Hauptmenü und in der Pause unter «Steuerung».

| Aktion | Tastatur | Tastatur, Spieler 2 | PlayStation | Xbox |
| --- | --- | --- | --- | --- |
| Rollen, Nicken | Pfeiltasten | `W` `A` `S` `D` | linker Stick | linker Stick |
| Gas mehr / weniger | `.` / `-` | `R` / `F` | R2 / L2 | RT / LT |
| Boost («Einfach») | `Enter` | `Tab` | ✕ | A |
| Bremse, in der Luft Luftbremse | Leertaste | `C` | ○ | B |
| Seitenruder | `N` / `M` | `Q` / `E` | L1 / R1 | LB / RB |
| Klappen aus / ein | `K` / `J` | `X` / `Y` | □ oder Steuerkreuz | X oder Steuerkreuz |
| Foto (nur Rundflug) | `B` | `G` | □ | X |
| Fallschirmspringer (PC-6, A400M) | `B` halten | `G` halten | □ | X |
| Fahrwerk («Pilot»), Kunstflug («Einfach») | `H` | `T` | L3 | linker Stick gedrückt |
| Kamera (Verfolger, Cockpit, Bug) | `,` | `V` | △ | Y |
| Geografie-Modus ein / aus | `L` | `2` | R3 | rechter Stick gedrückt |
| Umsehen | Maus ziehen | – | rechter Stick | rechter Stick |
| Neustart | Rücktaste | `1` | Select | Back |
| Pause | `Esc` | `Esc` | Start | Start |

**Kunstflug bei «Einfach»**: im freien Flug ab 800 m über Boden `H` (links `T`, L3, auf dem Tablet «Kunstflug») drücken, dann ziehen für einen
Looping oder links / rechts für eine Rolle. Das Flugzeug holt selbst Anlauf und fängt sich danach wieder. Mit allen ausser Helikopter, Verkehrsflugzeug, A400M und An-225.

**Helikopter**: Der Stick (Pfeile, `W` `A` `S` `D`) fliegt vorwärts und dreht, Gas steigt und sinkt, das Seitenruder schiebt seitwärts, die
Bremse hält an. Boost halten lässt das Seil der Winde hinunter, loslassen zieht es ein. Ohne Hände bleibt er bei «Einfach» in der Luft stehen.

**Segelflugzeug**: Gas gibt dem Schleppflugzeug das Zeichen, es klinkt 500 m über Boden aus; die Bremse klinkt früher aus. Danach macht
«schneller» Tempo auf Kosten der Höhe, «langsamer» oder die Bremse fährt die Bremsklappen aus.

Wer allein fliegt, kann beide Tastensätze benutzen. In der Lobby für zwei tritt bei, wer `Enter`, Leertaste oder ✕ / A drückt.
**Grosse Flugzeuge** brauchen Platz: Kurven früh beginnen und lange vor der Piste langsamer werden. Der Nachbrenner des F/A-18 zündet
ganz oben am Gashebel. Auf dem Handy fährt das Fahrwerk auch bei «Pilot» selbst ein, und mit Klappen wieder aus.

Auf **Handy und Tablet** erscheinen ein Stick, ein Gashebel und Tasten für Klappen und Bremse, mit Springern an Bord auch für den Absprung. In den Einstellungen lässt sich
auf Neigen umstellen; dafür verlangen die meisten Browser HTTPS.

## Mit Docker starten

```bash
docker compose up -d --build
# → http://localhost:8093   (anderer Port: SPIDI_FLIGHT_PORT=9000 docker compose up -d)
```

**Nur im Heimnetz:** Der Server antwortet nur Geräten mit privater Adresse. Besucher aus dem Internet bekommen eine Absage (403).
Zur Laufzeit lädt das Spiel nichts aus dem Internet. Die zwei Ausnahmen gibt es nur auf Knopfdruck: Der Update-Knopf fragt bei GitHub nach,
und das Menü «Karten» lädt von dort weitere Regionen.

| Variable | Wirkung |
| --- | --- |
| `SPIDI_FLIGHT_PORT` | Port auf dem Rechner (Standard 8093), auch in `.env` |
| `PROFILES=off` | keine Profile auf dem Server, jedes Gerät behält seine eigenen |
| `SPIDI_HUB_URL`, `SPIDI_HUB_KEY` | Verbindung zum Spidi Hub: Erfolge aus dem Flugbuch geben Belohnungen in den anderen Spidi-Spielen. Leer (Standard): das Spiel läuft für sich allein |
| `TRUST_PROXY` | Adressen des eigenen Reverse Proxy, mit Komma getrennt |
| `UPDATE_PASSWORD` | Passwort für Updates aus den Credits und für das Laden und Löschen von Karten, mindestens 8 Zeichen. Leer: beides ist gesperrt |
| `DATA_DIR` | Ordner für Rangliste, Profile und geladene Karten (im Container `/app/data`, liegt als `./data` auf dem Rechner) |

**Update aus den Credits** (Linux mit systemd, in allen Spidi-Spielen gleich): Der Container darf sich nicht selbst ersetzen und bekommt
keinen Zugriff auf Docker. Das macht ein kleiner Helfer auf dem Host, einmal einrichten:

```bash
scripts/update-docker.sh install   # legt Port und Passwort in .env ab und richtet einen Dienst des Benutzers ein
docker compose up -d --build       # der Server lernt das Passwort (UPDATE_PASSWORD in .env)
```

Danach fragt **Nach Update suchen** nach dem Passwort. Der Helfer holt das neueste Release von GitHub, baut es
samt Tests in einem eigenen Ordner und startet den Server neu.
Startet die neue Version nicht, läuft die alte weiter. Nach zehn falschen Passwörtern ist der Knopf eine Viertelstunde gesperrt.
Ohne Passwort oder ohne Helfer zeigt er nur, ob es eine neue Version gibt. `scripts/update-docker.sh run` aktualisiert von der
Kommandozeile, `… uninstall` entfernt den Helfer. Das Passwort geht im Heimnetz unverschlüsselt über die Leitung, nimm also keines,
das du auch anderswo brauchst. Der Arbeitsordner selbst bleibt auf seinem Stand; vor einem Build von Hand `git pull`.

**Karten**: Im Hauptmenü unter **Karten** lädst du weitere Regionen auf den Server, mit demselben Passwort. Ohne den Helfer genügt dafür
`UPDATE_PASSWORD=…` in `.env`. Die Dateien liegen in `data/maps`, gelten für alle, die den Server benutzen, und bleiben bei einem Update erhalten.

## Zusammen im Netzwerk

1. Alle Geräte öffnen die Adresse des Rechners, zum Beispiel `http://192.168.1.20:8093`.
2. Hauptmenü → **Netzwerk**. Jemand wählt «Neuer Raum», die anderen treten bei und drücken «Bereit».
3. Wer den Raum eröffnet hat, wählt das Rennen oder den freien Flug und startet.

Flugzeug und Steuerung wählt jeder vorher im Hauptmenü. Das Menü (`Esc`) hält ein Netzwerkrennen nicht an.

## Apps für Windows und Android

- **Windows**: Installer mit Spiel und Server in einem. Unter «Netzwerk» steht die Adresse für die anderen Geräte.
- **Android**: APK mit dem ganzen Spiel, fliegt auch ohne Netz. Für Netzwerk und Rangliste unter «Server» die Adresse eintragen.
- **Karten**: Hauptmenü → **Karten** lädt weitere Regionen in den Speicher der App. In der Windows-App geht das nur am Rechner selbst.
- **Update**: Hauptmenü → **Credits und Update → Nach Update suchen**. Die Windows-App lädt den neuen Installer, prüft die Prüfsumme und
  installiert ihn. Auf Android öffnet der Link den Browser: APK herunterladen, öffnen und bestätigen. Profile und Bestzeiten bleiben erhalten.
  Apps bis 1.9.0 haben den Knopf noch nicht, dort die neue Version einmal von Hand darüber installieren.

Windows-Installer und APK gibt es unter [Releases](https://github.com/defendeggu/spidi-flight/releases). Die APK ist mit einem festen
Schlüssel signiert, der nur als Secret im Repo liegt (`ANDROID_KEYSTORE_BASE64`: PKCS12-Datei mit Alias `spidi-flight`,
`ANDROID_KEYSTORE_PASSWORD`). Mit einem anderen Schlüssel lässt sich eine installierte App nicht aktualisieren.

Ein Tag `v1.2.3` erstellt eine Veröffentlichung. Der Workflow baut beide Apps auch bei Pull Requests, die sie betreffen, und auf
Knopfdruck (Actions → Apps → Run workflow); die Dateien hängen dann am Lauf.

Selbst bauen: `npm run build`, dann `cd desktop && npm ci && npm run dist` (Windows) oder `node android/build.mjs --test`
(Android-SDK und JDK nötig).

## Entwicklung

Node 22:

```bash
npm install
npm run dev        # Client http://localhost:5173, Server :8093
npm test
npm run typecheck
npm run build && npm start
```

Gelände und Landnutzung liegen fertig im Repo. Neu erzeugen (nur bei Bedarf, braucht die Rohdaten in `data-src/`):

```bash
node scripts/import-terrain.mjs   # Höhenkacheln, Seen und Flüsse
node scripts/import-buildings.mjs # Gebäude von swisstopo (lädt 3,3 GB)
node scripts/import-landuse.mjs   # Wald, Strassen, Häuser
node scripts/import-names.mjs     # Namen für den Geografie-Modus
```

Ein Kartenmodul entsteht mit denselben Skripten und dem Namen der Region aus `scripts/regions.mjs`:

```bash
for s in terrain buildings landuse names; do node scripts/import-$s.mjs bern; done
node scripts/pack-region.mjs bern   # Datei in data-src/maps/, Eintrag mit Prüfsumme in client/public/maps.json
```

Die Datei gehört zum Release `karten` auf GitHub, das nie als neuestes Release gelten darf.

Hilfen in der Adresszeile:

| Adresse | Wirkung |
| --- | --- |
| `?messflug=1` | feste Strecke durch das Seetal (`2`: durch das Urner Reusstal, `3`: dieselbe mit 1044 km/h), misst Bildrate, längstes Bild, Dreiecke und Speicher; mit `&ansichten=2` oder `4` für mehrere Ansichten |
| `?blick=x,y,z,kurs,neigung` | fester Blickpunkt, um Bilder zu vergleichen |
| `?tempo=8` | Zeitraffer |

`F3` zeigt im Flug Messwerte und Regler für das Fluggefühl.

Die Fluglogik liegt in `shared/` und läuft ohne Browser, mit festen 60 Schritten pro Sekunde. `client/` zeichnet und liest die
Eingaben, `server/` liefert das Spiel aus, führt die Rennen und fliegt Ergebnisse nach. `desktop/` und `android/` packen es als App.

## Daten und Lizenz

- **Höhen**: swissALTIRegio, ©swisstopo, mit Quellen aus den Nachbarländern. **Gebäude**: swissBUILDINGS3D 3.0, ©swisstopo. **Landnutzung, Strassen**:
  © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), ODbL 1.0. Alle Angaben: [CREDITS.md](CREDITS.md).
- **Keine Navigations- oder Schulungshilfe.** Flugplätze und Flugzeuge sind nachempfunden, es gibt keine Verbindung zu Betreibern oder Herstellern.
- **Code**: MIT, siehe [LICENSE](LICENSE). Created by Adrian S. and Anthropic Claude.
