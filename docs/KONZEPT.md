# Spidi Flight ✈️ – Konzept

Arcade-Flugspiel im Browser. Viertes Spiel nach Spidi Race, Spidi Run und Spidi Ski, gleicher Stil und gleiche Struktur.

| | |
| --- | --- |
| Repo | `defendeggu/spidi-flight` (öffentlich, MIT) |
| Ablage dieser Datei | `docs/KONZEPT.md` |
| Port | 8093 (Race 8090, Run 8091, Ski 8092) |
| Technik | TypeScript, Three.js, Vite, Node/ws, Docker |
| Stand | 27.12.2026, Entwurf vor M0. Codestand der Schwesterspiele: Race 2.8.0, Run 0.9.0, Ski 1.15.0 |

Startwerte sind als solche bezeichnet und werden beim Probefliegen angepasst.

## Inhalt

1. [Vision und Leitlinien](#1-vision-und-leitlinien)
2. [Übernahme aus den Schwesterspielen](#2-übernahme-aus-den-schwesterspielen)
3. [Fliegen](#3-fliegen)
4. [Steuerung und Kamera](#4-steuerung-und-kamera)
5. [Welt Seetal](#5-welt-seetal)
6. [Spielmodi, Splitscreen, Netzwerk](#6-spielmodi-splitscreen-netzwerk)
7. [Technik und Architektur](#7-technik-und-architektur)
8. [Grafik und Ton](#8-grafik-und-ton)
9. [Tests und Qualität](#9-tests-und-qualität)
10. [Docker und Betrieb](#10-docker-und-betrieb)
11. [Meilensteine](#11-meilensteine)
12. [Risiken](#12-risiken)
13. [CLAUDE.md für das neue Repo](#13-claudemd-für-das-neue-repo)
14. [Offene Entscheidungen](#14-offene-entscheidungen)
15. [Quellen](#15-quellen)

---

## 1. Vision und Leitlinien

- **Sofort in der Luft**: Der erste Flug beginnt über dem See, nicht mit einer Checkliste. Starten und Landen kommen danach.
- **Zwei Steuerungen**: «Einfach» für Kinder und Einsteiger, «Pilot» für alle, die es genauer wollen. Wählbar pro Spieler, auch gemischt im gleichen Spiel.
- **Echte Landschaft, Spidi-Look**: Die Höhen stammen von swisstopo, die Farben und Objekte sind stilisiert.
- **Familientauglich**: Kein Schiessen, keine Verletzten. Ein Absturz ist eine Staubwolke, danach heisst es «Game Over» (ab M3), ohne Verletzte zu zeigen.
- **Flüssig vor schön**: 60 Bilder/s auf dem Laptop (Grafik Mittel), 30 auf dem Handy.
- **Arcade statt Simulator**: Physik mit echten Grössen (m, kg, N), aber auf Fluggefühl abgestimmt. Kein Funk, keine Systeme, keine Luftraumregeln.

---

## 2. Übernahme aus den Schwesterspielen

Eigenes Repo. Module werden wie bei Spidi Ski **kopiert und angepasst**, nicht als Abhängigkeit eingebunden. **Basis ist Spidi Ski**, weil dort Splitscreen, Netzwerk, Apps und Höhendaten schon zusammenspielen.

| Quelle | Übernahme | Anpassung |
| --- | --- | --- |
| Ski: `shared/ client/ server/ desktop/ android/`, Docker, CI, Update-Skript | 1:1 | Namen, Port 8093 |
| Ski: `input/padMapping.ts`, `menuNav.ts`, `html.ts`, Menüs, Lobby | 1:1 | Aktionen für das Fliegen |
| Ski: `renderer.ts` (Scissor-Viewports, Grafikstufen), `render/renderScale.ts` | übernehmen | Tiefenpuffer für grosse Weiten (7.4) |
| Ski: `room.ts`, `hub.ts`, `lan.ts`, `protocol.ts`, `net/` | übernehmen | Flugzustand statt Skizustand |
| Ski: `leaderboard.ts`, `replay.ts`, `replayVerify.ts` | übernehmen | Zeiten und Punkte pro Aufgabe |
| Ski: `render/atmosphere.ts`, Himmel aus `landscape.ts` | übernehmen | Himmel für alle Flughöhen, Dunst nach Entfernung |
| Ski: `scripts/import-track.mjs` | nur Teile | LV95-Umrechnung wiederverwenden. Der Punkt-für-Punkt-Abruf ist für Flächen ungeeignet, siehe 5.3 |
| Ski: `render/helicopter.ts`, `game/rescue.ts` | ab M7 | Das Modell wird steuerbar |
| Race: `airportScenery.ts` (`towerGeometry`, `planeGeometries`, Markierungen, Hangars) | teilweise | Die Jets sind 37 m lange Verkehrsflugzeuge und eignen sich als Kulisse, nicht als Schulflugzeug |
| Run: `server/src/profiles.ts`, `ui/profiles.ts` | übernehmen | Abzeichen, Flugbuch, Lackierungen |

**Neu zu bauen**: Flugphysik, Geländekacheln mit Detailstufen, Landnutzung, kleine Flugzeugmodelle, Fluginstrumente, Lande- und Rundenwertung.

**Nicht übernehmen**: Rapier aus Spidi Run. Es löst Kollisionen zwischen Körpern, aber keine Aerodynamik. Für Räder und Boden reicht die Geländehöhe.

---

## 3. Fliegen

### 3.1 Modell

Ein starrer Körper mit 60 festen Schritten pro Sekunde, in `shared/`, ohne DOM und ohne Three.js.

Zustand: Position, Geschwindigkeit, Lage (Quaternion), Drehraten, Gas, Klappen, Bodenkontakt.

Kräfte pro Schritt, mit `v` als Geschwindigkeit **gegenüber der Luft** (Wind abgezogen) und `q = ½ · ρ · v²`:

| Kraft | Formel | Bemerkung |
| --- | --- | --- |
| Auftrieb | `q · S · CL(α)` | linear bis zum Abrisswinkel, danach weicher Abfall |
| Widerstand | `q · S · (CD0 + k · CL² + Klappen + Rad)` | nach dem Abriss stark erhöht |
| Seitenkraft | `q · S · CY · β` | dämpft das Schieben |
| Schub | `min(Smax, P · η / v) · Gas` | Gas reagiert mit rund 0,5 s Verzögerung |
| Gewicht | `m · 9,81` | |
| Fahrwerk | Feder und Dämpfer pro Rad, Rollreibung, Bremse | drei Räder |

Die **Drehung** wird nicht aus Momenten einzelner Flächen berechnet. Der Steuerausschlag gibt eine gewünschte Drehrate vor, die mit dem Staudruck skaliert und gedämpft erreicht wird. Zusätzlich richtet sich die Nase nach der Strömung aus. Das ist stabil und einfach abzustimmen.

**Luftdichte**: `ρ = 1,225 · exp(−h / 8500)`.

**Bodeneffekt**: Unterhalb einer halben Spannweite Höhe sinkt der induzierte Widerstand. Das macht Landungen sanfter.

### 3.2 «Einfach» und «Pilot»

Beide nutzen **dieselbe Physik**. «Einfach» ist ein Regler davor, kein zweites Modell.

| | Einfach | Pilot |
| --- | --- | --- |
| Stick links/rechts | gewünschte Schräglage, höchstens 45° | Rollrate |
| Stick ziehen/drücken | steigen/sinken, höchstens ±15° Nase (ab 1.12.0 ziehen = steigen, umkehrbar) | Nickrate (ziehen = steigen, umkehrbar) |
| Stick loslassen | richtet sich waagrecht aus | hält die Lage |
| Seitenruder | automatisch | selbst |
| Gas | hält die Geschwindigkeit, Boost und Bremse auf Tasten | selbst |
| Klappen | automatisch im Anflug | drei Stufen |
| Kunstflug | Looping und Rolle auf Knopfdruck, ab 800 m über Boden (ab 1.12.0) | selbst |
| Strömungsabriss | verhindert | möglich, mit Warnton und Rütteln |
| Boden und Hindernisse | zieht rechtzeitig hoch, sonst Abpraller | Absturz, ab M3 «Game Over» |
| Wind | schwach | nach Einstellung, auch Seitenwind |
| Landehilfe | führt auf Wunsch auf Piste und Gleitweg | nur Anzeige |
| Ranglisten | eigene Liste | eigene Liste |

### 3.3 Flugzeuge

| Flugzeug | Charakter | Ab |
| --- | --- | --- |
| **Schulflugzeug** | Hochdecker nach Art einer kleinen Cessna, gutmütig, für alles | M1 |
| **Piper L-4 «HB-ODH»** | Oldtimer mit Spornrad, langsam und leicht | M1 |
| **PC-6 «Felix»** | Turbo Porter der Schweizer Luftwaffe, kurze Starts, kräftiges Steigen | M1 |
| **Kunstflugzeug** | wendig, stark, für Ringe und Rennen | M5 |
| **Segelflugzeug** | ohne Motor, sucht Aufwind an Hängen | M8 |
| **Rettungshelikopter** | Schweben, Winde; Modell aus Spidi Ski | M7 |
| **PC-21** | Trainer der Schweizer Luftwaffe, Turboprop, sehr wendig | M10 |
| **Air-Race-Flugzeug** | klein, extrem wendig, für die Strecke in Emmen | M10 |
| **Verkehrsflugzeug** | Jet aus Spidi Race, schwer und träge; Start nur in Emmen und Buochs | M10 |
| **F/A-18** | Jet der Schweizer Luftwaffe, ohne Waffen; Start nur in Emmen und Buochs | M10 |
| **A400M** | Transporter der deutschen Luftwaffe, vier Propeller; Start nur in Emmen und Buochs | M10 |
| **F-5E Tiger** | Jet der Patrouille Suisse, leicht und wendig; Start nur in Emmen und Buochs | 1.5.0 |
| **F-35A** | neuer Jet der Schweizer Luftwaffe, ohne Waffen; Start nur in Emmen und Buochs | 1.5.0 |
| **An-225** | grösstes Flugzeug der Welt, sechs Triebwerke; Start nur in Emmen | 1.5.0 |
| **DHC-2 Beaver** | Wasserflugzeug mit Sternmotor, landet auf Seen und auf Pisten | 1.7.0 |
| **FPV-Drohne** | klein, direkt, Bodennähe | Ausbau |

Eigene Fantasienamen, keine Hersteller und keine echten Kennzeichen. **Ausnahmen auf Wunsch**: Piper L-4 HB-ODH, PC-6 «Felix», ab M10 auch PC-21, F/A-18 und A400M mit den Farben ihrer Luftwaffen, ab 1.5.0 F-5E Tiger (Patrouille Suisse), F-35A (Schweizer Luftwaffe) und An-225, ab 1.7.0 DHC-2 Beaver, alle ohne Kennzeichen. Das Air-Race-Flugzeug bekommt eine eigene Lackierung im Stil dieser Rennen, ohne Logo und Namen des Sponsors. Alle Modelle sind selbst gebaut, Fotos dienen nur als Vorlage. Bevor das Repo öffentlich wird, Namen und Kennzeichen nochmals prüfen.

**Startwerte**, vorab mit den Formeln aus 3.1 auf Meereshöhe nachgerechnet:

| Wert | Schulflugzeug | Kunstflugzeug | Segelflugzeug |
| --- | --- | --- | --- |
| Masse `m` | 1100 kg | 800 kg | 450 kg |
| Flügelfläche `S` | 16,2 m² | 10,5 m² | 10,5 m² |
| Streckung / Oswald-Faktor | 7,4 / 0,75 | 5,5 / 0,78 | 21 / 0,90 |
| `CD0` | 0,032 | 0,030 | 0,011 |
| `CLmax` ohne / mit Klappen | 1,6 / 2,1 | 1,6 / – | 1,4 / 1,5 |
| Leistung / `η` / `Smax` | 134 kW / 0,75 / 2900 N | 235 kW / 0,78 / 4800 N | – |
| *Ergibt:* Abriss ohne / mit Klappen | 94 / 82 km/h | 99 km/h | 80 / 77 km/h |
| *Ergibt:* Höchstgeschwindigkeit | 236 km/h | 349 km/h | – |
| *Ergibt:* bestes Steigen | 6,3 m/s | 19,6 m/s | – |
| *Ergibt:* beste Gleitzahl | 11,7 bei 137 km/h | 10,6 bei 158 km/h | 36,7 bei 105 km/h |
| *Ergibt:* Startrollstrecke | rund 160 m | rund 90 m | – |

Die Rollstrecken sind einfach gerechnet: Hartbelag, kein Wind, Abheben bei 1,15 × Abrissgeschwindigkeit. Auf Gras und 700 m Höhe wird es länger. Die Pisten der Welt (5.2) sind mit über 500 m trotzdem lang genug.

**Grosse Flotte (M10)**, gerechnet auf 800 m ü. M.:

| Wert | Air-Race-Flugzeug | PC-21 | Verkehrsflugzeug | F/A-18 | A400M |
| --- | --- | --- | --- | --- | --- |
| Masse | 700 kg | 3100 kg | 62 000 kg | 16 500 kg | 105 000 kg |
| Antrieb | 255 kW | 1200 kW | 280 kN | 98 kN, mit Nachbrenner 158 kN | 32 800 kW |
| Höchstgeschwindigkeit im Spiel | 407 km/h | 621 km/h | 808 km/h | 1025 km/h | 687 km/h |
| Kürzeste Piste | – | 850 m | 1800 m | 1800 m | 1800 m |

| Wert | F-5E Tiger | F-35A | An-225 |
| --- | --- | --- | --- |
| Masse | 6500 kg | 18 500 kg | 350 000 kg (fast leer) |
| Antrieb | 36 kN, mit Nachbrenner 52 kN | 125 kN, mit Nachbrenner 191 kN | 1377 kN |
| Höchstgeschwindigkeit im Spiel | 955 km/h | 1033 km/h | 762 km/h |
| Kürzeste Piste | 1800 m | 1800 m | 2200 m |

Die Flügel der grossen Flugzeuge tragen mehr als in Wirklichkeit, damit der Anflug von Hand gelingt und auf 1880 m in Buochs endet. Der Widerstand steigt nahe der Höchstgeschwindigkeit steil an.

Kurvenradien zur Planung der Ringe: bei 110 km/h und 30° Schräglage 165 m, bei 200 km/h und 60° Schräglage 182 m.

### 3.4 Landung bewerten

Gemessen wird beim ersten Bodenkontakt und beim Stillstand. Startwerte:

| Kriterium | volle Punkte | null Punkte | Anteil |
| --- | --- | --- | --- |
| Sinkrate beim Aufsetzen | bis 0,5 m/s | ab 3 m/s | 40 % |
| Abstand zur Mittellinie | bis 1 m | ab 10 m | 20 % |
| Abstand zum Aufsetzpunkt | bis 20 m | ab 200 m | 20 % |
| Schräglage und Schieben | bis 2° | ab 10° | 10 % |
| Hüpfer | keiner | drei | 10 % |

Ab 90 Punkten drei Sterne, ab 70 zwei, ab 40 einer. Über 4 m/s Sinkrate gilt die Landung bei «Pilot» als Absturz. Bei «Einfach» federt das Flugzeug und die Landung zählt mit null Punkten für die Sinkrate.

---

## 4. Steuerung und Kamera

### 4.1 Belegung

| Aktion | Gamepad (PlayStation / Xbox) | Tastatur Spieler 1 | Tastatur Spieler 2 |
| --- | --- | --- | --- |
| Rollen, Nicken | linker Stick | Pfeiltasten | `W` `A` `S` `D` |
| Gas mehr / weniger | R2 / L2 (RT / LT) | `.` / `-` | `R` / `F` |
| Seitenruder | L1 / R1 (LB / RB) | `N` / `M` | `Q` / `E` |
| Klappen aus / ein | □ (X) reihum, Steuerkreuz ↓ ↑ | `K` / `J` | `X` / `Y` |
| Fahrwerk («Pilot», ab M10), Kunstflug («Einfach», ab 1.12.0) | L3 | `H` | `T` |
| Fallschirmspringer (ab M10) | □ (X) halten | `B` halten | `G` halten |
| Radbremse, in der Luft Luftbremse | ○ (B) | Leertaste | `C` |
| Boost bei «Einfach», Winde beim Helikopter | ✕ (A) | Enter | Tab |
| Helikopter: steigen / sinken (Stick: vorwärts und drehen) | R2 / L2 | . / - | R / F |
| Kamera wechseln | △ (Y) | `,` | `V` |
| Geografie-Modus (ab 1.9.0) | R3 | `L` | `2` |
| Umsehen | rechter Stick | Maus | – |
| Neustart am letzten Punkt | Select | Backspace | `1` |
| Pause | Start | Esc | Esc |

- Ist nur ein Spieler auf der Tastatur, gelten beide Tastensätze.
- Bei «Pilot» stellen R2 und L2 das Gas schrittweise, es bleibt stehen. Bei «Einfach» wirken sie direkt.
- Stick mit Kennlinie (Startwert: Expo 0,35), Totzone aus Spidi Ski.

### 4.2 Touch

Links ein virtueller Stick, rechts Gasschieber und zwei Tasten, mit Springern an Bord eine dritte für den Absprung (ab 1.8.1). Neigungssteuerung wahlweise, mit Knopf zum Nullstellen. Auf dem Handy ist «Einfach» voreingestellt.

### 4.3 Kameras

| Kamera | Beschreibung |
| --- | --- |
| Verfolger | Standard. Federt nach, rollt nur zu rund 30 % mit, damit der Horizont lesbar bleibt |
| Bug | ohne Flugzeug, volle Sicht |
| Cockpit | einfaches Instrumentenbrett (ab M5) |
| Tower | nur bei Start und Landung |

Der Blickwinkel weitet sich leicht mit der Geschwindigkeit. Ein Schalter «Ruhige Kamera» stellt Rütteln, Mitrollen und Weitung ab.

### 4.4 Anzeige

- **Einfach**: Geschwindigkeit, Höhe über Boden, Pfeil zum nächsten Ziel. Auf Handy und Tablet auch das Gas.
- **Pilot**: zusätzlich künstlicher Horizont, Steigrate, Kurs, Gas, Klappen, Abrisswarnung.
- Einheiten: km/h und Meter, umschaltbar auf Knoten und Fuss.
- Kleine Karte mit Flugplätzen und Aufgaben.

---

## 5. Welt Seetal

### 5.1 Umfang

| Zone | Ausdehnung | Raster | Inhalt |
| --- | --- | --- | --- |
| **Kern** | Seetal, Luzern und Pilatus ganz, dazu Täler, Orte und Umgebung der Plätze in den sechs Kantonen | 10 m | Hier wird tief geflogen: Häuser, Strassen, Wald, Pisten |
| **Kantone** | LU, SZ, UR, NW, OW, ZG | 20 m | Berge zwischen den Tälern |
| **Ring** | 92 × 102 km rund um die Kantone | 40 m, darum herum 80 m | weitere Umgebung |
| **Ferne** | 164 × 164 km | 160 m | Alpenkamm und Jura als Horizont |

Bis M8 war der Kern ein Rechteck von 20,5 × 46 km. Seit M9 folgen die feinen Stufen der Form der Täler und Kantone (5.5). Ausserhalb der Kantone darf man fliegen, es gibt dort aber keine Aufgaben und kaum Objekte. Am Rand der Ferne dreht das Spiel mit einem Hinweis sanft um.

### 5.2 Orte

| Ort | Rolle | Angaben |
| --- | --- | --- |
| **Flugplatz Buttwil** | Startplatz | auf dem Lindenberg, 723 m ü. M., Graspiste 675 m |
| **Flugplatz Beromünster** | zweiter Platz, Ziel der ersten Überlandflüge (ab M3) | 684 m ü. M., Graspiste 510 m |
| **Landessender Beromünster** | markanter Sendeturm, Landmarke für den Anflug, eigenes Modell (ab M3) | Lage und Höhe in M3 aus amtlichen Daten |
| **Hallwilersee, Baldeggersee** | Tiefflug, Ringe, Rennkurs | Seespiegel aus den Höhendaten |
| **Pilatus** | Bergflug, Rettungen, Hangaufwind | im Kern, 10-m-Raster |
| **Luzern** | Sightseeing | vereinfachte Häuser, wenige Wahrzeichen als eigene Modelle |
| **Rigi** | Ausflugsziel | seit M8 mit Sendemast |

Pistenlage und Richtung liest Claude Code in M1 aus OpenStreetMap und prüft sie auf der Landeskarte. Die Platzgebäude sind frei gestaltet. Das Spiel ist ausdrücklich **keine Navigations- oder Schulungshilfe**, das steht auch in den Credits.

Seit M9 kommen Emmen und die übrigen Plätze der Innerschweiz dazu (5.5).

### 5.3 Höhendaten

**Quelle**: swissALTIRegio von swisstopo. Das Modell hat 10 m Maschenweite, reicht mindestens 100 km über die Landesgrenze hinaus und deckt damit alle drei Zonen aus einem Datensatz ab. Es ist kostenlos als GeoTIFF erhältlich.

**Ausnahme**: Die Pisten werden geglättet (Parabel durch das natürliche Gelände) und weich eingeblendet. Damit genügt vorerst das 10-m-Raster. swissALTI3D mit 2 m rund um die Pisten kommt nur, falls es beim Probefliegen stört.

**Ablauf**, einmalig auf dem Entwicklungsrechner:

```text
scripts/import-terrain.mjs
  GeoTIFF (data-src/, nicht im Git)
  → Ausschnitt in LV95, ein gemeinsamer Rasterursprung für alle Stufen
  → Kacheln mit 259 × 259 Punkten: 256 Zellen, gemeinsame Kanten, 1 Punkt Rand für die Normalen
  → Stufen 10, 20, 40, 80, 160 m
  → Uint16 in 0,1-m-Schritten als Differenzen, dazu 1 Bit Wasser pro Punkt, gzip
  → client/public/terrain/<stufe>/<x>_<y>.bin + index.json
```

- **Gemessen in M2**: 241 Kacheln, zusammen 15,1 MB. **Seit M9**: 700 Kacheln, zusammen 47,3 MB, rund 68 KB pro Kachel. Beim Start lädt das Spiel nur einen Teil davon.
- Die Stufen dürfen Lücken haben: Fehlt eine feine Kachel, gilt dort die nächstgröbere.
- An den Rändern der Zonen und an jeder Lücke gleitet das feine Gelände über 24 Zellen in das gröbere, damit keine Stufe entsteht.
- Seen erkennt das Skript selbst an ebenen Flächen in den Höhendaten.
- Der Prozess ist wiederholbar: gleiche Eingabe, gleiche Dateien.
- Das Spiel lädt zur Laufzeit **nichts aus dem Internet**, nur vom eigenen Server. Zwei Ausnahmen, beide nur auf Knopfdruck: Der Update-Knopf fragt bei GitHub nach (seit 1.10.0), und das Menü «Karten» lädt Kartenmodule von dort (seit 1.15.0, siehe M12).
- Die GeoTIFFs sind cloud-optimiert und LZW-komprimiert, die Gesamtdatei von swissALTIRegio ist 10 GB gross. Das Skript lädt deshalb nur die nötigen Ausschnitte (HTTP-Range) und legt sie in `data-src/` ab. Es muss nichts von Hand heruntergeladen werden.

**Koordinaten**: Lokales System in Metern wie in Spidi Ski, x = Ost, z = Süd, y = m ü. M. Ursprung in der Mitte des Kerns. Die Erdkrümmung wird vernachlässigt.

### 5.4 Landnutzung und Objekte

Kein Luftbild, sondern **stilisierte Farben** aus einer Karte der Landnutzung. Das passt zum Look der anderen Spiele, braucht viel weniger Daten und sieht auch im Tiefflug sauber aus.

| Ebene | Quelle | Darstellung |
| --- | --- | --- |
| Wald, Wiese, Acker, Siedlung, Gewerbe | OpenStreetMap | Kern und Ring: eine Klasse pro Höhenpunkt, im Shader mit Rauschen gemischt. Ferne: erfunden, Fels aus der Neigung |
| Schnee | aus Höhe und Neigung | nach Jahreszeit |
| Bäume | aus der Waldklasse, fester Zufallswert | Instanzen nahe, Farbfläche fern |
| Häuser | swissBUILDINGS3D, vereinfacht zu Rechteck, Traufe, First und Dachform; Verwendung aus OpenStreetMap | Instanzen, nur im Kern; in drei Orten echte Modelle |
| Strassen, Bahn | OpenStreetMap | Bänder im Bodenshader, Raster 5 m, nur im Kern |
| Seen | aus den Höhendaten | ebene Fläche mit Wellen und Spiegelung des Himmels |

**Gemessen in M3**: 91 877 Häuser, 19 828 Strassen- und Gleisabschnitte, 20 395 Flächen, zusammen 3,6 MB. Die Hausform ist aus Grundriss, Art und Lage geschätzt, Höhen stehen nur selten in den Daten. **Seit M9**: 208 737 Häuser, 115 348 Strassen- und Gleisabschnitte, 38 050 Flächen, zusammen 9,2 MB. Die Daten kommen aus dem Schweizer Auszug von Geofabrik statt aus einzelnen Abfragen.

**Hindernisse**: Bei «Pilot» zählen Häuser, Wald (bis 11 m über Boden) und der Sendeturm als Hindernis. «Einfach» fliegt über Dächer und Baumkronen und wird um den Turm herumgeführt.

### 5.5 Ausbau: ganze Innerschweiz (M9)

Die Welt umfasst die Kantone **Luzern, Schwyz, Uri, Nidwalden, Obwalden und Zug**. Fein (10 m) sind die Täler und die Umgebung der Plätze, das Hochgebirge bleibt bei 20 m.

Flugplätze nach OpenStreetMap (Stand 27.12.2026), mit der Pistenlänge im Spiel:

| Platz | Kanton | Piste | Im Spiel |
| --- | --- | --- | --- |
| **Beromünster** LSZO | LU | Gras, 510 m | ab M3 |
| **Triengen** LSPN | LU | Asphalt, 420 m | M9 |
| **Emmen** LSME | LU | Asphalt, 2210 m, militärisch | M9 |
| **Buochs** LSZC | NW | Asphalt, 1880 m | M9 |
| **Alpnach** LSMA | OW | Asphalt, 1500 m, militärisch | M9 |
| **Kägiswil** LSPG | OW | Asphalt, 860 m | M9 |
| **Wangen-Lachen** LSPV | SZ | Asphalt, 500 m | M9 |
| **Pfaffnau** | LU | Heliport | M9, für den Helikopter aus M7 |
| **Schindellegi** LSXS | SZ | Heliport | M9, für den Helikopter aus M7 |
| **Erstfeld** LSXE | UR | Heliport | M9, für den Helikopter aus M7 |

- Im Kanton **Zug** ist kein Flugplatz eingetragen, in **Uri** nur der Heliport. Dort gibt es Landschaft und Sehenswürdigkeiten.
- Zwei Pisten ohne Namen (47,2001 / 8,9596 und 47,1903 / 8,0905) sind nur rund 130 und 165 m lang, vermutlich Modellflugplätze. Sie bleiben weg.
- Militärplätze sind normale Pisten zum Starten und Landen, ohne militärische Einrichtungen, Flugzeuge oder Aufgaben.
- Der Startplatz wird im Menü auf einer Karte gewählt. Pisten und Heliports kommen aus `index.json`.
- Die Landerichtung ist die Seite mit dem freieren Anflug. In Alpnach steht ein Hügel davor, die Landewertung beginnt dort erst dahinter.
- Die Datenmenge liegt bei 57 MB. Geladen wird nur, was in der Nähe liegt.

---

## 6. Spielmodi, Splitscreen, Netzwerk

### 6.1 Modi

| Modus | Inhalt | Ab |
| --- | --- | --- |
| **Freier Flug** | Startort, Tageszeit und Wetter wählen, losfliegen | M1 |
| **Flugschule** | acht kurze Lektionen von «Geradeaus» bis «Landen bei Seitenwind» | M4 |
| **Ringe** | Parcours auf Zeit, Geist der Bestzeit | M4 |
| **Landewertung** | Anflug ab 3 km, Punkte nach 3.4 | M4 |
| **Rennen** | Ringe gegen andere, Splitscreen oder Netzwerk | M5, M6 |
| **Rettung** | mit dem Helikopter Wanderer am Berg abholen, ohne Verletzte zu zeigen | M7 |
| **Rundflug** | Sehenswürdigkeiten finden und fotografieren, ohne Zeitdruck | M8 |
| **Segelflug** | mit Hangaufwind möglichst weit kommen | M8 |
| **Air Race** | zwölf Tore aus Pylonen in Emmen, 3 Strafsekunden für Berühren, 5 für Verfehlen | M10 |
| **Fallschirmspringer** | aus PC-6 oder A400M nahe ans Ziel absetzen, Punkte für den Abstand | M10 |
| **Luftbetankung** | mit F/A-18 oder F-35A am Schlauch der A400M volltanken, Punkte für Zeit und ruhiges Fliegen | 1.6.0 |

**Lektionen der Flugschule**: Geradeaus, Kurven, Steigen und Sinken, Ringe, Start, Anflug, Landung, Landen bei Seitenwind. Die ersten sieben gibt es in beiden Steuerungen, die achte nur für «Pilot».

### 6.2 Splitscreen

**Ziel sind zwei Spieler**, geteilt übereinander, weil Fliegen Breite braucht. Nebeneinander ist wählbar. Vier Spieler wären ein Ausbau, die Messung in M5 zeigt dafür aber zu wenig Reserve (Abschnitt 9).

Die Spieler starten nebeneinander und fliegen durcheinander hindurch. Im Rennen zählen die Zeit und 5 Sekunden pro verfehlten Ring. Wer abstürzt, scheidet aus.

Jede Ansicht hat eine eigene Auswahl der Geländekacheln. Der Kachelspeicher ist gemeinsam.

### 6.3 Netzwerk

Wie in Spidi Ski: Lobby mit Host, bis zu acht Spieler, pro Gerät ein bis zwei, nur im Heimnetz.

- Jedes Gerät rechnet seine Flugzeuge selbst und sendet 20-mal pro Sekunde Position, Geschwindigkeit, Lage und Zustand.
- Fremde Flugzeuge werden mit rund 120 ms Verzögerung gezeigt und dazwischen anhand der Geschwindigkeit geglättet.
- Der Server entscheidet über Start, Ringe, Reihenfolge und Zeiten. Unmögliche Sprünge weist er zurück.
- Flugzeuge fliegen durcheinander hindurch und werden dabei halb durchsichtig. Kollisionen gibt es nicht.
- Gemeinsame Uhr wie bei NTP: fünf Pings beim Verbinden, danach regelmässig, die schnellsten zählen. Gestartet wird nebeneinander mit 28 m Abstand.
- Im freien Flug gibt es nichts zu gewinnen. Dort sind Sprünge erlaubt, weil ein Neustart nach dem Absturz einer ist.
- Wer den Raum verlässt oder abstürzt, scheidet aus. Nach dem ersten Zieleinlauf haben die anderen begrenzt Zeit.

### 6.4 Rangliste und Profile

- Bestenliste pro Aufgabe, Flugzeug und Steuerung.
- Der Server prüft Bestzeiten durch Nachrechnen der Eingaben, wie `replayVerify.ts` in Spidi Ski. Dafür rundet die Simulation die Eingaben selbst auf ganze Stufen, so ist jeder Nachflug bis aufs Bit gleich.
- `PHYSICS` in `shared/src/ranking.ts` nummeriert Physik, Gelände und Aufgaben. Ändert sich etwas davon, schlägt der Test mit dem Referenz-Hash an: Dann `PHYSICS` erhöhen und den Hash erneuern. Alte Einträge zählen nicht mehr.
- In die Rangliste kommen die drei Parcours und die beiden Landewertungen. Die Flugschule zählt nur für Sterne und Abzeichen.
- Profile mit Farbe, Abzeichen und Flugbuch (Flugzeit, Landungen, besuchte Orte).
- Alle Flugzeuge aus Kapitel 3.3 sind von Anfang an wählbar. Freigeschaltet werden nur Lackierungen.

---

## 7. Technik und Architektur

### 7.1 Stack

| Bereich | Wahl |
| --- | --- |
| Sprache | TypeScript (strict) |
| Rendering | Three.js 0.188 oder neuer, `WebGLRenderer` |
| Build, Tests | Vite, Vitest |
| Server | Node + `ws`, gleiche Version wie Spidi Ski |
| Physik | eigener Code in `shared/` |
| Ton | WebAudio-Synth |

Keine neuen Laufzeit-Abhängigkeiten gegenüber Spidi Ski.

### 7.2 Ordner

```text
shared/src/
  flight/     model.ts  aero.ts  gear.ts  assist.ts  tuning.ts
  aircraft/   trainer.ts  aerobatic.ts  glider.ts  helicopter.ts
  terrain/    heightField.ts  tiles.ts  runway.ts
  tasks/      rings.ts  landing.ts  lessons.ts  rescue.ts
  sim/        sim.ts  bot.ts
  weather.ts  replay.ts  protocol.ts  leaderboard.ts
client/src/
  render/terrain/   quadtree.ts  tileCache.ts  terrainMaterial.ts  water.ts
  render/           sky.ts  aircraftModel.ts  trees.ts  houses.ts  airfield.ts
  camera/  input/  audio/  game/  net/  ui/
server/src/   wie Spidi Ski
scripts/      import-terrain.mjs  import-buildings.mjs  import-landuse.mjs  import-names.mjs
data-src/     Rohdaten, in .gitignore
```

### 7.3 Simulation

- `step(state, input, dt)` mit festen 60 Hz. Das Bild interpoliert zwischen zwei Schritten.
- Kein `Date.now()` und kein `Math.random()` in der Logik. Böen kommen aus einem festen Zufallswert.
- `heightAt(x, z)` liest für die Physik **immer die feinste Stufe**, nie das gezeichnete Netz. Sonst hinge die Landung von der Grafikstufe ab.
- Kacheln rund um jedes Flugzeug sind für die Physik fest geladen. Fehlt eine, wartet das Spiel, statt eine falsche Höhe anzunehmen.
- Der Server braucht dieselben Kacheln für die Prüfung der Bestzeiten.
- Winkelfunktionen können sich zwischen Browsern in den letzten Stellen unterscheiden. Die Prüfung vergleicht deshalb Ergebnis und Ringzeiten mit kleiner Toleranz, nicht Bit für Bit.

### 7.4 Gelände zeichnen

Das ist der technisch schwierigste Teil und wird deshalb **vor** dem Ausbau der Spielinhalte gelöst.

| Thema | Lösung |
| --- | --- |
| Detailstufen | Quadtree. Pro Knoten ein Gitter mit 17 × 17 Punkten, alle in einem Zeichenaufruf, Höhen aus der Kachel als Textur |
| Übergänge | Höhen gleiten zwischen den Stufen, Schürzen am Rand verhindern Ritzen |
| Auswahl | nach Entfernung, nur sichtbare Knoten |
| Nachladen | in Flugrichtung voraus. Die grobe Stufe bleibt, bis die feine bereit ist |
| Entpacken | im Web Worker, höchstens zwei Kacheln pro Bild auf die Grafikkarte |
| Speicher | begrenzter Zwischenspeicher, die am längsten unbenutzten Kacheln fallen weg |
| Weite Sicht | gewöhnlicher Tiefenpuffer mit 24 Bit, nahe Ebene bei 1,5 m (Bugkamera 0,5 m), ferne bei 160 km. `reversedDepthBuffer` brächte ohne Tiefenpuffer in Gleitkommazahlen keinen Gewinn |
| Zittern | Szene relativ zur Kamera zeichnen, Positionen in der Logik mit doppelter Genauigkeit |
| Dunst | verdeckt den Übergang zur Ferne, Stärke nach Wetter |

**Budget pro Ansicht** (Startwerte, Grafik Mittel): 400 000 Dreiecke, 200 Zeichenaufrufe, 150 MB Texturen und Netze. Das Debug-Overlay zeigt alle drei Werte.

### 7.5 Wetter

Wind mit Richtung und Stärke, nach oben zunehmend. Dazu Böen und Hangaufwind: Der Aufwind ergibt sich aus Windrichtung und Hangneigung und nimmt mit der Höhe über Boden ab. Der Windsack am Platz zeigt den echten Wert der Simulation.

Voreinstellungen: ruhig, sommerlich, windig, Föhn, Hochnebel. Der Hochnebel über dem Seetal mit freien Berggipfeln ist ein eigener Stimmungsflug.

---

## 8. Grafik und Ton

- **Flugzeuge** prozedural wie die Fahrzeuge in Spidi Race: sichtbare Ruder, Klappen, Propeller und Fahrwerk. Lackierung in Spielerfarbe, Maskottchen Spidi im Cockpit.
- **Flugplatz**: Hangar, kleiner Tower, Windsack, abgestellte Flugzeuge, Zuschauer.
- **Geschwindigkeitsgefühl** in Bodennähe durch Bäume, Schatten des Flugzeugs und Windgeräusch. Der Schatten hilft auch beim Landen.
- **Ton**: Motor nach Drehzahl und Last, Wind nach Geschwindigkeit, Abrisswarnung, Reifen, Kuhglocken in Bodennähe.
- **Assets**: nur eigene oder CC0. Keine Marken, Logos oder echten Personen. Quellen in `CREDITS.md` und im Spiel.

---

## 9. Tests und Qualität

| Test | Prüft |
| --- | --- |
| Physik | Abriss, Höchstgeschwindigkeit, Steigen und Gleitzahl liegen höchstens 5 % neben den Werten aus 3.3 |
| Energie | ohne Motor nimmt die Gesamtenergie bei Windstille nie zu |
| «Einfach» | Zufallseingaben über 10 Minuten führen nie zu Absturz oder ungültigen Zahlen |
| Gelände | Kachelkanten stimmen überein, bekannte Höhenpunkte liegen im erlaubten Fehler |
| Bot | fliegt jeden Parcours fehlerfrei, startet und landet auf beiden Plätzen |
| Ringe | jeder Abstand und Winkel ist mit dem Kurvenradius des Flugzeugs fliegbar |
| Replay | gleiche Eingaben ergeben gleichen Verlauf, Referenz-Hash wie in Spidi Ski |
| Netzwerk | ungültige und unmögliche Nachrichten werden abgewiesen |
| Bild | Screenshots fester Standorte im Headless-Browser |

**Messflug**: `?messflug=2` fliegt die zweite Strecke, durch das Urner Reusstal, `?messflug=3` dieselbe mit dem Tempo der Jets. `?messflug=1` (oder über die Einstellungen) fliegt in rund vier Minuten eine feste Strecke von Buttwil über die Seen und Luzern zum Pilatus, dreimal so schnell wie ein echtes Flugzeug und ohne dynamische Auflösung. Er schreibt Bildrate, längste Bildzeit, Dreiecke und Speicher ins Overlay. Die Bildrate muss auf echten Geräten gemessen werden. Der Headless-Browser rechnet ohne Grafikkarte und taugt dafür nicht.

**Gemessen am 27.12.2026** (Version 0.3.0, Laptop, Grafik Mittel, 1536 × 701): 53,6 Bilder/s, langsamstes 1 % 25,6, längstes Bild 117 ms, 18 von 14 614 Bildern über 50 ms, 690 000 Dreiecke. Das Ziel aus M2 war damit knapp verfehlt.

**Mit 0.4.0** auf demselben Laptop: 59,8 Bilder/s, langsamstes 1 % 47,0, längstes Bild 50 ms, 1 von 16 324 Bildern über 50 ms, 529 000 Dreiecke, 198 Zeichenaufrufe, 113 MB. Die Bildrate stimmt, die Dreiecke liegen noch über dem Budget aus 7.4. Handy noch offen.

**Mit 1.1.0** auf demselben Laptop in einem grösseren Fenster (1920 × 917, 64 % mehr Bildpunkte): 55,7 Bilder/s, langsamstes 1 % 23,7, längstes Bild 50 ms, 18 von 15 226 Bildern über 50 ms, 521 000 Dreiecke, 199 Zeichenaufrufe, 113 MB, Rechenzeit 3,4 ms (vorher 5,8 ms). Die Grenze ist hier die Grafikkarte, nicht das Spiel. Der Messflug rechnet ohne dynamische Auflösung, im Spiel gleicht sie das aus.

**Mit 1.12.0** auf demselben Laptop im kleineren Fenster (1536 × 701), Strecke Uri: 55,8 Bilder/s, langsamstes 1 % 29,9, längstes Bild 34 ms, 0 von 18 375 Bildern über 50 ms, 555 000 Dreiecke, 107 Zeichenaufrufe, 113 MB, Rechenzeit 4,9 ms, nie fehlendes Gelände. Mit 1.4.0 waren es dort 49,0 Bilder/s, aber mit 64 % mehr Bildpunkten, also nicht direkt vergleichbar.

**Mit 1.13.0** (M11) im gleichen Fenster, Strecke Seetal: 58,0 Bilder/s, langsamstes 1 % 29,4, längstes Bild 100 ms, 2 von 15 829 Bildern über 50 ms, höchstens 737 000 Dreiecke, 123 Zeichenaufrufe, 113 MB, Rechenzeit 5,8 ms, nie fehlendes Gelände. Auf dieser Strecke fehlt ein Messflug mit 1.12.0 im gleichen Fenster.

**Mehrere Ansichten in 0.6.0** (gezählt im Headless-Browser, Grafik Mittel, 1280 × 720, Strecke ab 0 % und ab 35 % für jeweils knapp eine Minute). Dreiecke und Aufrufe hängen nicht von der Grafikkarte ab, die Bildrate schon:

| Ansichten | Dreiecke, höchstens | Zeichenaufrufe, höchstens |
| --- | --- | --- |
| 1 | 386 000 | 194 |
| 2 | 936 000 | 299 |
| 4 | 1 690 000 | 524 |

Zwei Ansichten liegen etwas über dem doppelten Budget aus 7.4, dafür hat jede nur die halbe Fläche, und die dynamische Auflösung gleicht aus. Vier Ansichten brauchen mehr als das Vierfache von einer. **Entscheid: Es bleibt bei zwei Spielern pro Gerät.** Die Bildrate auf dem Laptop misst `?messflug=1&ansichten=2` (oder `4`), noch offen.

---

## 10. Docker und Betrieb

```bash
docker compose up -d --build
# → http://localhost:8093   (anderer Port: SPIDI_FLIGHT_PORT=9000)
```

- Zweistufiges Image, Benutzer `node`, Dateisystem nur lesbar, Volume für `data/`, wie in Spidi Ski.
- Geländekacheln liegen im Image und werden mit langem Cache ausgeliefert, Dateinamen mit Prüfsumme.
- Windows- und Android-App nach dem Muster von Spidi Ski, ab M6.
- Nur im Heimnetz.

---

## 11. Meilensteine

Jeder Meilenstein ist ein eigener Pull Request mit Tests und Eintrag im `CHANGELOG.md`.

| Meilenstein | Version | Inhalt |
| --- | --- | --- |
| M0 | 0.1.0 | Gerüst und Geländeprobe |
| M1 | 0.2.0 | **Prototyp**: ein Flugzeug, eine Piste, das Seetal |
| M2 | 0.3.0 | Grosses Gelände |
| M3 | 0.4.0 | Landschaft und Ton |
| M4 | 0.5.0 | Flugschule, Ringe, Landewertung |
| M5 | 0.6.0 | Splitscreen, Kunstflugzeug |
| M6 | 1.0.0 | Netzwerk, Rangliste, Profile, Apps |
| M7 | 1.1.0 | Rettungshelikopter |
| M8 | 1.2.0 | Segelflug, Rundflug, Wetter |
| M9 | 1.3.0 | Innerschweiz: sechs Kantone mit allen Flugplätzen |
| M10 | 1.4.0 | Grosse Flotte: Jets, A400M, PC-21, Air Race in Emmen, Fallschirmspringer |
| M11 | 1.13.0 | Echte Gebäude aus swissBUILDINGS3D, echte Modelle für Luzerner Altstadt, Emmen/Emmenbrücke und Hochdorf |
| M12 | Etappe 1: 1.15.0 | Ganze Schweiz: Kartenmodule zum Nachladen, Standard bleibt die heutige Karte |

### M0 – Gerüst und Geländeprobe (0.1.0)
Struktur aus Spidi Ski kopiert und umbenannt. Netzwerk, Rangliste, Profile und Apps kommen erst in M5/M6 dazu. `import-terrain.mjs` für ein Gebiet von 15 × 15 km (LV95 E 2657,0–2672,4, N 1225,9–1241,2). Darin liegen Buttwil, Beromünster, der Hallwilersee und fast der ganze Baldeggersee. Einfache Ansicht mit freier Kamera.
**Abnahme**: `docker compose up -d --build` zeigt das Menü auf :8093. Das Gelände ist erkennbar der Lindenberg mit dem Hallwilersee. Stichproben stimmen mit der Landeskarte überein. Grösse der Kacheln ist gemessen und in 5.3 nachgetragen. CI grün.

### M1 – Prototyp (0.2.0)
Schulflugzeug, beide Steuerungen, Verfolgerkamera, Tastatur und Gamepad, Start und Landung in Buttwil, Debug-Overlay mit Reglern für alle Startwerte. Gelände noch ohne Detailstufen: gezeichnet mit 20 m, die Physik rechnet mit 10 m, die Piste hat ein eigenes Netz. Grafik einfach.
**Abnahme**: Ein Kind fliegt mit «Einfach» ohne Erklärung eine Runde. «Pilot» kann starten, eine Platzrunde fliegen und landen. Physik-Tests grün.

> **Entscheidungspunkt.** Nach M1 selbst probefliegen. Erst wenn das Fliegen Spass macht, geht es weiter. Wenn nicht, zuerst Startwerte und Kamera verbessern und keine Inhalte bauen.

### M2 – Grosses Gelände (0.3.0)
Alle drei Zonen, Quadtree, Nachladen, weite Sicht, Dunst, Wasser, Messflug.
**Abnahme**: Messflug auf dem Laptop mit 60 Bildern/s (Mittel), kein Bild über 50 ms, keine sichtbaren Ritzen oder Sprünge. Handy 30 Bilder/s (Niedrig). Pilatus ist von Buttwil aus bei klarem Wetter zu sehen.

> **Entscheidungspunkt.** Wird das Ziel verfehlt, schrumpft zuerst der Kern (ohne Luzern und Pilatus), nicht die Bildrate.

### M3 – Landschaft und Ton (0.4.0)
Landnutzung, Bäume, Strassen und Bahn wie in Wirklichkeit, Dörfer, Häuser, Industrie und Kirchen an den echten Standorten, beide Flugplätze, Landessender Beromünster, Himmel und Tageszeiten, Motor und Wind.

**Absturz und «Game Over»**: Wer bei «Pilot» in Boden, Wasser, Bäume, Häuser oder den Sendeturm fliegt oder zu hart aufsetzt, stürzt ab. Das Flugzeug verschwindet in einer Staubwolke, die Kamera bleibt kurz stehen, dann erscheint «Game Over» mit Ursache, Flugzeit und Strecke sowie «Nochmals» und «Hauptmenü». Der heutige automatische Neustart nach gut zwei Sekunden entfällt. In der Flugschule und den Aufgaben (M4) beendet ein Absturz den Versuch.

**Abnahme**: Ein Absturz führt bei «Pilot» immer zu «Game Over», und von dort geht es ohne Neuladen weiter. Hochdorf und die Seen sind aus der Luft wiederzuerkennen. Budget aus 7.4 eingehalten.

### M4 – Flugschule, Ringe, Landewertung (0.5.0)
Acht Lektionen, drei Parcours, Landewertung auf beiden Plätzen, Geist der Bestzeit.
**Landeklappen**: heute bei «Pilot» in drei Stufen (K oder □), bei «Einfach» automatisch. Neu mit eigenen Tasten für ein- und ausfahren, deutlicher Anzeige, Geräusch und auf Wunsch auch bei «Einfach» von Hand.
**Sterne**: In den Lektionen zählen die Ringe, bei den Parcours die Zeit (ein verfehlter Ring kostet 5 Sekunden), bei Landungen die Punkte. Der Aufsetzpunkt liegt 160 m hinter dem Pistenanfang.
**Abnahme**: Bot schafft alle Aufgaben. Jede Lektion ist mit «Einfach» in unter drei Minuten lösbar, ausser der achten.

### M5 – Splitscreen und Kunstflugzeug (0.6.0)
Zwei Ansichten, Lobby mit Gerätezuweisung, Rennen, Cockpitansicht, Touch.
**Abnahme**: Zwei Gamepads gleichzeitig, 60 Bilder/s auf dem Laptop (Mittel, dynamische Auflösung erlaubt). Messung für vier Spieler dokumentiert.

### M6 – Netzwerk, Rangliste, Profile, Apps (1.0.0)
**Abnahme**: Rennen mit drei Geräten im Heimnetz. Manipulierte Bestzeit wird abgewiesen. Windows- und Android-App starten.

### M7 – Rettungshelikopter (1.1.0)
Der Helikopter aus Spidi Ski (`render/helicopter.ts`) wird steuerbar. Eigenes Flugmodell mit Schweben, bei «Einfach» mit gehaltener Höhe. Winde, fünf Einsätze an Pilatus und Lindenberg.
**Einsätze**: «Müde Beine» und «Lichtung im Wald» am Lindenberg, «Letzte Bahn verpasst» (Esel), «Nebel am Grat» (Tomlishorn und Widderfeld) und «Gewitter im Anzug» (drei Alpen) am Pilatus. Niemand ist verletzt. Aufnehmen geht mit der Winde (45 m Seil, höchstens 5 m daneben) oder durch Landen im Umkreis von 30 m, wo es flach genug ist. Sterne gibt es nach der Zeit.
**Flugmodell** (`shared/src/flight/heli.ts`): Der Stick stellt die Neigung, der Hebel den Auftrieb des Rotors. «Einfach» ist auch hier ein Regler davor und keine zweite Physik.
**Abnahme**: Ein Einsatz ist mit «Einfach» in unter fünf Minuten zu schaffen. *Erfüllt: Der Bot schafft im Test alle fünf in dieser Zeit, von Hand über die Tasten dauerte «Müde Beine» 3:06 Minuten.*

### M8 – Segelflug, Rundflug, Wetter (1.2.0)
Segelflugzeug mit Schleppstart, Hangaufwind, Fotoaufgaben, Föhn und Hochnebel.
**Sehenswürdigkeiten in Luzern**, als eigene Modelle am echten Ort: Kapellbrücke mit Wasserturm und Museggmauer mit ihren Türmen. Auf dem Vierwaldstättersee fährt ein Raddampfer nach Art der SGV auf einer festen Route. Seit 1.8.0 stehen vor dem Verkehrshaus drei Flugzeuge am Platz und in der Richtung der echten (nach Luftbild), dargestellt mit Modellen aus dem Spiel: Verkehrsflugzeug für die Convair Coronado, DHC-2 Beaver für die DC-3, F-5E Tiger für den Rega-Jet.

**Easteregg (1.8.0)**: Im Auslauf des Bauernhofs Rottertswil beim Flugplatz Emmen rennt ein beiges Pferd herum, trabt und grast (`render/paddock.ts`). Reine Kulisse, Lage nach Luftbild und OpenStreetMap.
**Hangaufwind** (`shared/src/flight/weather.ts`): Der Wind folgt dem Gelände. Er steigt vor dem Hang, sinkt dahinter und verliert sich mit der Höhe über Boden. Gerechnet wird das nur mit gewähltem Wetter oder in Segelflugaufgaben, die übrigen Aufgaben und ihre Ranglisten bleiben gleich.
**Flüsse** kommen neu als Flächen aus OpenStreetMap ins Gelände, sonst stünde die Kapellbrücke auf einer Wiese.
**Abnahme**: Bei Wind lässt sich am Pilatus ohne Motor Höhe gewinnen. *Erfüllt: Der Bot steigt im Test mit «Einfach» in rund 270 Sekunden vom Nordhang auf 2300 m.*

### M9 – Innerschweiz (1.3.0)
Welt auf die Kantone LU, SZ, UR, NW, OW und ZG erweitern, mit allen Flugplätzen und Heliports aus 5.5, Platzwahl im Menü und Karte mit allen Plätzen.
**Abnahme**: Der Bot startet und landet auf jedem Platz mit einem passenden Flugzeug. *Erfüllt im Test, auf den Heliports mit dem Helikopter.* Der Messflug erreicht auch auf einer zweiten Strecke durch das Urner Reusstal die Werte aus M2. *Offen: Messung auf einem echten Gerät.*

### M10 – Grosse Flotte (1.4.0)
Baut auf M9 auf, weil Emmen und Buochs dort erst als Flugplätze dazukommen.
- **Flugzeuge**: Verkehrsflugzeug (Modell aus Spidi Race), F/A-18, PC-21, A400M und Air-Race-Flugzeug. Fotos sucht Claude Code selbst, sie dienen nur als Vorlage und kommen nicht ins Repo.
- **Flugzeugmodelle**: alle elf aus Code nach Risszeichnungen und Fotos, in Metern (`render/looks.ts` für die leichten, `fleetModel.ts` und `helicopter.ts` für die übrigen). Gemeinsame Bausteine: `loft.ts` (Rumpf, Profile), `wings.ts` (Flügel und Leitwerke mit Rudern), `skin.ts` (Lack, Fenster, Zusammenfassen zu wenigen Meshes). Die Aufsetzpunkte in `shared/src/aircraft/` und die Räder der Modelle müssen zusammenpassen.
- **Parkierte Flugzeuge**: `render/parked.ts` fasst die gleichen Modelle zu je drei Meshes mit einem gemeinsamen Bild zusammen. Ab 130 bis 420 m (je nach Grafikstufe) zeichnet das Spiel für die ganze Reihe eine grobe Fassung aus `cluster.ts`. HB-ODH und «Felix» gibt es nur einmal, sie stehen darum nicht herum.
- **Menü «Steuerung»**: `ui/controls.ts` liest die Tasten aus `input/input.ts`, ein Test verlangt jede Taste in der Tabelle.
- **Startplätze**: Verkehrsflugzeug, F/A-18 und A400M starten nur in Emmen und Buochs. Im Menü sind für sie nur diese Plätze wählbar, dazu der Start in der Luft. PC-21 und Air-Race-Flugzeug haben keine Einschränkung, solange die Piste reicht.
- **Physik**: Schub von Strahltriebwerken, einziehbares Fahrwerk, Nachbrenner beim F/A-18. Keine Waffen.
- **Air Race**: Strecke mit aufblasbaren Pylonen auf dem Flugplatz Emmen, Zeitmessung mit Strafsekunden, Geist der Bestzeit, Rangliste.
- **Fallschirmspringer**: springen auf Knopfdruck aus PC-6 oder A400M, fallen, öffnen den Schirm und landen. Punkte für die Nähe zum Ziel.
**Abnahme**: Der Bot startet und landet mit jedem Flugzeug auf den erlaubten Plätzen und fliegt die Air-Race-Strecke fehlerfrei. Bei der Höchstgeschwindigkeit der Jets fehlt nie Gelände: Der Messflug wird dafür auf ihr Tempo erhöht oder das Tempo begrenzt.
**Ergebnis**: Der Bot startet und landet mit allen fünf auf den erlaubten Plätzen und fliegt das Air Race ohne Fehler. Das Tempo bleibt unter 290 m/s, `?messflug=3` fliegt das Reusstal so schnell. In zwei Abschnitten im Headless-Browser (vom eigenen Rechner geladen, 320 × 180): 0 von 5280 Bildern ohne feinsten Boden. Die Bildrate auf echten Geräten ist noch offen.

### Luftbetankung (1.6.0)
Eine A400M fliegt auf 2000 m mit 450 km/h ein Oval über dem Seetal (Geraden 14 km, Kurven mit 3,5 km Radius, linksherum). Der Schlauch mit Fangkorb kommt aus dem Behälter am rechten Flügel. F/A-18 und F-35A fliegen von hinten heran.
- **Bahn**: `shared/src/tasks/refuel.ts` rechnet den Ort des Tankers nur aus der Zahl der Schritte seit dem Start. Der Server fliegt darum jede Betankung genau gleich nach.
- **Kontakt**: höchstens 7 m/s schneller als der Korb und nahe seiner Mitte. Danach gibt der Schlauch 9 m nach hinten, 12 m nach vorne und 7 m zur Seite nach, sonst reisst die Verbindung ab. Von 20 % bis voll dauert es 35 Sekunden.
- **«Einfach»**: Der Assistent hält das Tempo des Tankers, nahe dahinter verschiebt der Stick das Flugzeug seitlich und in der Höhe, die letzten Meter zieht es zum Korb. Die Physik bleibt dieselbe.
- **Punkte**: 100, minus 8 pro Abriss und 1 pro 3 Sekunden über 2:30. Drei Sterne ab 80, zwei ab 50.
- **Abweichung vom Vorbild**: Die echte F-35A tankt über einen Ausleger auf dem Rücken. Im Spiel hat sie wie die F/A-18 einen Tankstutzen rechts am Bug, damit beide an den Schlauch passen.

### Überschall (1.6.0)
- **Tempo**: F/A-18 bodennah Mach 1,06, auf 12 000 m Mach 1,8; F-35A Mach 1,06 und 1,6. Die Schallgeschwindigkeit sinkt mit der Temperatur bis 11 000 m. An der Schallmauer steigt der Widerstand, in Bodennähe reicht der Schub nur mit Nachbrenner (`jet.mach` in `shared/src/aircraft/`, `waveDrag` in `flight/model.ts`).
- **Effekt**: `render/sonicView.ts` zeichnet bei Mach 0,97 bis 1,03 einen Nebelkegel und beim Durchbruch einen Ring, dazu Knall und Ruck.
- **Gelände**: Der Messflug durchs Reusstal mit 540 m/s im Headless-Browser (vom eigenen Rechner geladen, 320 × 180): 0 Bilder ohne feinsten Boden. `?messflug=3` fliegt jetzt mit 360 m/s, dem Höchsttempo in Bodennähe.
- `PHYSICS` ist 3, der Referenz-Hash bleibt gleich, weil er nur Propellerflugzeuge fliegt.

### Wasserflugzeug (1.7.0)
Die DHC-2 Beaver hat Schwimmer mit einziehbaren Rädern. Werte: 2300 kg, 336 kW, Abriss 111 km/h ohne und 93 km/h mit Klappen, Höchstgeschwindigkeit 245 km/h.
- **Physik**: sechs Punkte unter den Kielen (`floats` in `shared/src/aircraft/`) federn auf dem Wasser wie Räder auf dem Boden. Der Wasserwiderstand ist bei rund 30 km/h am grössten und sinkt, sobald die Schwimmer gleiten. Vom See hebt sie nach 17 Sekunden und rund 290 m ab, von der Piste nach 13 Sekunden und 230 m.
- **Räder**: «Einfach» fährt sie nur für Land und Pisten aus. Bei «Pilot» endet die Wasserlandung mit ausgefahrenen Rädern im Absturz, die Pistenlandung mit eingezogenen auf dem Bauch.
- **Bild**: `render/wakeView.ts` zeichnet Kielwasser und Gischt.
- **Abweichung vom Vorbild**: Seen sind im Spiel flach, Wellen und Wind bewegen ein ruhendes Flugzeug nicht.
- `PHYSICS` bleibt 3, die anderen Flugzeuge fliegen unverändert.

### Geografie-Modus (1.9.0)
Zeigt, was man überfliegt. Ein- und ausschaltbar im Hauptmenü, in der Pause und im Flug, ausgeschaltet als Vorgabe. Im Splitscreen schaltet jeder für sich.
- **Fähnchen**: 653 Gemeinden (weiss, am Dorfkern) und 783 Berge (gelb, mit Höhe), immer gleich gross auf dem Bildschirm. Grosse Orte und markante Berge sieht man von weiter weg. Fähnchen verdecken sich nicht, und hinter einem Berg erscheinen sie nicht.
- **Markant** heisst: Schartenhöhe ab 90 m, berechnet aus dem Geländemodell (80 m), mit Wikipedia-Artikel ab 25 m. Der Tomlishorn-Gipfel heisst im Spiel «Pilatus».
- **Seen und Flüsse** sind am Boden angeschrieben wie auf der Landeskarte: kursiv, gesperrt, der Form des Sees und dem Lauf des Flusses nach, lange Gewässer mehrmals. Die Schrift dreht sich so, dass sie vom Flugzeug aus nie auf dem Kopf steht.
- **Daten**: OpenStreetMap, aufbereitet von `scripts/import-names.mjs` in `client/public/names.json` (0,4 MB). Das Spiel lädt sie erst beim ersten Einschalten.
- **Bild**: `render/names.ts`, Anordnung in `render/nameLayout.ts`. Alle Buchstaben stammen aus einem Bild, die Fähnchen einer Ansicht sind ein Zeichenaufruf.
- Fotos im Rundflug, Menü und Messflug zeigen keine Namen. Physik und Gelände sind unverändert.

### Update-Knopf (1.10.0)
Im Hauptmenü unter «Credits und Update», übernommen aus Spidi Ski. Er fragt GitHub nach dem neuesten Release, nur auf Knopfdruck.
- Seit 1.11.0 kommt der ganze Ablauf als Kopie aus dem Spidi Kit (`kit/` in client, server, desktop und scripts) und ist in allen Spidi-Spielen gleich.
- **Regeln** (`updateRules.ts`): nur fertige Releases, nur Dateien aus dem eigenen Repo mit Prüfsumme.
- **Windows** (`updater.ts`): Die App sucht selbst nach, prüft Grösse und SHA-256, installiert still und startet neu. Die Seite kann das Update nur anstossen.
- **Android**: Link auf die APK im Browser. Android verlangt die Bestätigung und denselben Signaturschlüssel.
- **Docker** (seit 1.11.0): Mit Passwort legt der Server eine leere Anfrage ab. Der Helfer auf dem Rechner (`scripts/update-docker.sh`) baut das neueste Release, startet neu und geht bei einem Fehler zurück. Ohne Helfer zeigt der Knopf nur, dass es eine neue Version gibt.
- Profile und Bestzeiten bleiben bei einem Update erhalten.

### Rückmeldungen von Spielern (1.12.0)
- **Stick bei «Einfach»**: ziehen steigt, drücken sinkt, wie bei «Pilot». Die Einstellung «Stick hoch = steigen» kehrt beides um. Der Helikopter bleibt: bei «Einfach» fliegt Stick hoch vorwärts.
- **Kunstflug bei «Einfach»** (`shared/src/flight/aerobatics.ts`): Taste drücken, dann ziehen für einen Looping oder zur Seite für eine Rolle. Der Regler holt Anlauf, fliegt die Figur mit denselben Rudern wie ein Pilot und übergibt wieder an den Assistenten. Ab 800 m über Boden, nur im freien Flug, nicht mit Helikopter, Verkehrsflugzeug, A400M und An-225.
- **Gas auf Handy und Tablet**: steht neben dem Tempo, und der Hebel zeigt auch das Gas eines Gamepads.

### M11 – Echte Gebäude (1.13.0)
Grundlage ist **swissBUILDINGS3D 3.0** von swisstopo: Gebäude mit echten Dachformen, auf 30 bis 50 cm genau, ohne Texturen. Nutzung frei, Quellenangabe Pflicht.
- **Alle Häuser der sechs Kantone**: Höhe, Dachform (flach, Sattel, Walm, Pult) und Firstrichtung kommen aus den Daten. Gezeichnet werden weiterhin die einfachen Häuser als Instanzen. Wo swisstopo kein Gebäude hat, bleibt die Schätzung aus OpenStreetMap.
- **Echte Modelle** für die **Luzerner Altstadt**, **Emmen und Emmenbrücke** und **Hochdorf**: eigene Netze pro Kachel mit echten Dächern und Dachüberständen, Farben wie bei den übrigen Häusern. In der Ferne steht dort die einfache Fassung. Die eigenen Modelle der Luzerner Wahrzeichen bleiben, die Daten sparen sie aus.
- **Import**: `import-buildings.mjs` läuft vor `import-landuse.mjs`. Alle 275 nötigen Kacheln gibt es als CityGML (3,3 GB, Jahrgänge in `scripts/buildings-tiles.json`), das lässt sich ohne Zusatzprogramm lesen. Rohdaten nur in `data-src/`.
- **Hindernisse**: Die Physik rechnet mit den neuen Höhen und Umrissen. Referenz-Hash und `PHYSICS` bewusst erneuern, alte Geister gelten dann nicht mehr.
- **Vorher**: ein Messflug mit der aktuellen Version als Vergleich. Die vertagte Performance (siehe Ausbau) am besten zuerst angehen, denn echte Dächer kosten Dreiecke.

**Abnahme**: Stichproben an bekannten Häusern in allen drei Orten stimmen in Höhe, Dachform und Firstrichtung mit dem 3D-Viewer von swisstopo überein. Messflug über Luzern und Emmen auf dem Laptop höchstens 5 % langsamer als vorher. Datenmenge gemessen und hier nachgetragen. swisstopo als Quelle der Gebäude in `CREDITS.md` und im Spiel.

**Ergebnis**: 220 650 Häuser und 373 Kirchtürme von swisstopo, dazu 6631 Häuser aus OpenStreetMap, die swisstopo fehlen. Echte Modelle für rund 8600 Gebäude mit 575 000 Dreiecken. Landnutzung und Häuser zusammen 13,5 MB statt 9,2 MB, davon 4 MB für die Modelle. Firsthöhen in Hochdorf: 96 % von 1398 geneigten Dächern höchstens 14 cm neben dem Wert in den Rohdaten. Gezeichnete Dreiecke bei Grafik «Mittel»: über Luzern 263 000 statt 199 000, über Emmen 202 000 statt 176 000, auf dem Land gleich viele. Messflug über Hochdorf, Emmen und Luzern: 58,0 Bilder/s (Abschnitt 9). Offen: Vergleich mit dem 3D-Viewer.

### M12 – Ganze Schweiz als Kartenmodule (Etappe 1: 1.15.0)
Die **heutige Karte bleibt der Standard** und ist immer dabei. Weitere Regionen lädt man bei Bedarf nach.
- **Module** (Vorschlag): Bern und Mittelland, Nordwestschweiz, Zürich und Ostschweiz, Graubünden, Tessin, Wallis, Westschweiz. Ein Modul enthält Gelände, Landnutzung, Strassen, Häuser wie in M11, Namen und Flugplätze. Echte Gebäudemodelle gibt es dort vorerst nicht.
- **Menü «Karten»**: zeigt Regionen mit Grösse und Stand, mit Laden, Aktualisieren und Löschen. Ohne Modul fliegt man dort wie heute über das grobe Gelände.
- **Herkunft**: Die Module liegen als Dateien bei einem Release auf GitHub. Geladen wird nur auf Knopfdruck und nur mit passender Prüfsumme, wie beim Update-Knopf. Das ist eine zweite Ausnahme von der Regel «nichts aus dem Internet», `CLAUDE.md`, README und 5.3 werden in M12 angepasst.
- **Ablage**: Docker im Datenordner des Servers, Laden mit Passwort wie beim Update. Windows und Android im Speicher der App. Module überstehen ein Update.
- **Technik**: gleiche Kacheln und Stufen wie heute, der Index wird aus Grundkarte und Modulen zusammengesetzt. Zeichnen relativ zur Kamera, damit weit vom Ursprung nichts zittert. Übergänge zwischen Modulen ohne Stufe.
- **Flugplätze**: Pisten aus OpenStreetMap, An- und Abflug prüft der Bot auf jedem Platz. Startplatzwahl nach Regionen und mit Suche.
- **Zu zweit und im Netzwerk**: Gemeinsame Flüge nutzen nur Regionen, die alle haben. Aufgaben und Ranglisten bleiben auf der Grundkarte, ihre Kacheln ändern sich nicht.
- **Umfang** (geschätzt): heute 5600 km² mit 20-m-Gelände und 57 MB, die ganze Schweiz hat 41 000 km² und dürfte 350 bis 450 MB brauchen.

**Etappen**, je ein Pull Request: 1. Modulsystem mit **einer** Region als Probe, 2. alle übrigen Regionen mit ihren Flugplätzen, 3. Feinschliff nach dem Probefliegen.

**Stand Etappe 1** (Region «Bern und Mittelland», Kantone Bern und Solothurn):
- Ein Modul hat denselben Aufbau wie die Grundkarte: dieselben Stufen, derselbe Rasterursprung. Beim Start setzt `joinMaps` (`shared/src/terrain/maps.ts`) beides zu einem Index zusammen. Wo beide eine Kachel haben, gilt die der Grundkarte, sie bleibt Byte für Byte gleich.
- An jeder Grenze gleitet das feine Gelände in die nächstgröbere Stufe, auf beiden Seiten gleich. Deshalb gibt es keine Stufe, und die Module brauchen einander nicht zu kennen.
- `field.basic` schaltet auf die Grundkarte allein. Das gilt für Aufgaben, Ranglisten und **vorerst auch für alle Netzwerkflüge**. Gemeinsame Flüge über Regionen, die alle haben, kommen mit Etappe 2.
- Ein Modul ist eine einzige Datei mit eigenem, einfachem Aufbau (`scripts/spidimap.mjs`). Grösse und SHA-256 stehen in `client/public/maps.json` und sind damit Teil des Spiels. Entpackt wird in einen Nebenordner, erst am Schluss wird umbenannt.
- Docker und Windows: `server/src/maps.ts`. Bei Docker braucht es das Passwort des Update-Knopfs, in der Windows-App geht es nur am Rechner selbst. Android: `Maps.java` mit denselben Regeln. Die App beantwortet `/api/maps` selbst, das Menü ist überall dasselbe.
- **Gemessen**: 863 Kacheln (458 davon mit 10 m), 384 071 Häuser, 690 Gemeinden, 376 Berge und elf Flugplätze (Bern-Belp, Grenchen, Langenthal, Thun, Biel-Kappelen, Courtelary, Olten, Reichenbach, Zweisimmen, Saanen, Meiringen) ergeben 70 MB. Das ist etwas mehr als die Grundkarte.
- **Geprüft** (`shared/src/sim/regions.test.ts`, läuft nur auf dem Rechner mit den Daten): Jedes Flugzeug, für das die Piste reicht, startet bei «Einfach» auf jedem der elf Plätze und landet dort mit der Landehilfe. An keiner Kachelgrenze ist die Stufe grösser als 0,5 m.
- Die Dateien liegen beim Release `karten` auf GitHub. Es darf nie als «latest» gelten, sonst findet der Update-Knopf keine neue Version mehr.

**Abnahme**: Ohne Module verhält sich das Spiel wie vorher, und die Apps werden nicht grösser. Ein Modul lässt sich auf Docker, Windows und Android laden, benutzen und löschen, ein abgebrochener Download hinterlässt nichts Halbes. Ein Flug quer durch die Schweiz zeigt nie fehlendes Gelände. Der Bot startet und landet auf allen Plätzen.

### Ausbau (später)
**Ideen von Adrian (1.1.2027)**, noch ohne Meilenstein:
- **Heliport Haltikon** (SZ) als weiterer Platz. Er gehört zur Grundkarte und ändert dort Kacheln, also mit der nächsten Erneuerung von `PHYSICS` zusammenlegen.
- **Neue Flugzeuge und Helikopter**: Super Puma im Farbschema von Heliswiss International, Antonov An-2 mit Fallschirmspringern, PC-12, PC-24 und EC-635 der Schweizer Luftwaffe. Die Liste der Ausnahmen in `CLAUDE.md` (Marken, Vorbilder) wird dabei erweitert.
- **Aufgabe Formationsflug**: mit dem F-5E Tiger in der Patrouille Suisse mitfliegen und die Position halten.

FPV-Drohne mit Hindernisparcours, vier Spieler, Nachtflug, Flugtag mit Formationen, zweite Welt in den Alpen, Fantasiewelt im Stil von Spidi Run.

**Performance (vertagt am 27.12.2026)**: Version 1.4.0 schafft auf dem Laptop im Seetal 48 Bilder/s statt 56 wie 1.1.0, Ziel sind 60 ohne Bild über 50 ms.
- Zuerst 1.1.0 und die aktuelle Version direkt nacheinander messen, um Spiel und Gerät zu trennen.
- Ansätze: weniger Dreiecke in der Ferne (der Boden hat seit M9 im Schnitt rund 50 % mehr), Kacheln in kleineren Portionen auf die Grafikkarte laden, seltener neu auswählen.

**Echter Flugfunk (ATC)**: Funksprüche zwischen Lotsen und Flugzeugen, die während des Flugs zufällig eingespielt werden.
- Die Aufnahmen liefert Adrian später aus einer laufenden Instanz des Projekts «Radio-Monitoring».
- Vorgesehen: kurze Clips als eigene Dateien, zufällige Abstände, leiser als Motor und Hinweise, eigener Schalter «Funk» in den Einstellungen. Das Spiel lädt sie vom eigenen Server, nichts aus dem Internet.
- Vorher zu klären: ob solche Aufnahmen weitergegeben werden dürfen (Fernmelderecht, Stimmen und Rufzeichen echter Personen). Bis dahin gehören sie nicht ins Repo und nicht in ein Release, sondern nur in den lokalen Datenordner.

---

## 12. Risiken

| Risiko | Folge | Gegenmassnahme |
| --- | --- | --- |
| Gelände ruckelt beim Nachladen | Spiel wirkt unfertig | M2 vor den Inhalten, Messflug, Kern verkleinern |
| Fliegen fühlt sich träge oder nervös an | kein Spass | Entscheidungspunkt nach M1, Regler im Overlay |
| Zwei Ansichten zu langsam | kein Splitscreen | dynamische Auflösung, geringere Sichtweite pro Ansicht |
| Flimmern in der Ferne | unruhiges Bild | nahe Ebene weit vorne, Muster am Boden in der Ferne ausblenden |
| Landung zu schwierig | Frust | Landehilfe, Schatten, breite Toleranz bei «Einfach» |
| Übelkeit | Abbruch | ruhige Kamera, wenig Mitrollen |
| Umfang wächst | wird nie fertig | 1.0 endet bei M6, alles andere später |

---

## 13. CLAUDE.md für das neue Repo

```markdown
# Spidi Flight – Hinweise für Claude Code

## Projekt
Arcade-Flugspiel im Browser (Three.js, TypeScript, Vite, Node/ws). Schwesterprojekt von
Spidi Race, Spidi Run und Spidi Ski (github.com/defendeggu/). Konzept: docs/KONZEPT.md.

## Befehle
- npm run dev        # Client :5173 + Server :8093
- npm test           # Vitest
- npm run typecheck
- npm run build
- node scripts/import-terrain.mjs   # Geländekacheln aus data-src/ (nicht von Hand ändern)
- node scripts/import-buildings.mjs # Gebäude aus swissBUILDINGS3D
- node scripts/import-landuse.mjs   # Landnutzung aus OpenStreetMap, Häuser

## Regeln
- Fluglogik gehört nach shared/, ohne DOM- oder Three.js-Import. Feste 60 Hz.
- Kein Math.random() und kein Date.now() in shared/. Zufall nur mit festem Startwert.
- Flugwerte nur in shared/src/flight/tuning.ts und shared/src/aircraft/. Einheiten SI, Winkel in Radiant.
- «Einfach» ist ein Regler vor der gleichen Physik (assist.ts), kein zweites Flugmodell.
- Die Physik liest Höhen immer aus der feinsten Kachel, nie aus dem gezeichneten Netz.
- Koordinaten: x = Ost, z = Süd, y = m ü. M., Ursprung siehe terrain/index.json.
- Bei Änderungen an Physik oder Gelände: Referenz-Hash bewusst erneuern und PHYSICS erhöhen.
- Splitscreen: ein Renderer, Scissor-Viewports. Keine zweite WebGL-Instanz.
- Zur Laufzeit nichts aus dem Internet laden (Ausnahmen: Update-Knopf und Kartenmodule). Rohdaten (data-src/) nicht committen.
- Keine neuen Laufzeit-Abhängigkeiten ohne Rückfrage.
- Nur eigene oder CC0-Assets. Keine Marken, Kennzeichen oder echten Personen (Ausnahmen: Piper L-4 HB-ODH, PC-6 «Felix»).
- Quellen in CREDITS.md und im Spiel: swisstopo und OpenStreetMap.
- UI-Texte auf Deutsch, Schweizer Schreibweise («ss»). HTML nur über html.ts (Escaping).
- Netzwerknachrichten immer validieren. Der Server entscheidet über Ringe und Zeiten.
- Nach Änderungen am Gelände: Messflug auf echtem Gerät, Ergebnis im Pull Request nennen.
- Vor jedem Commit: typecheck + test grün. CHANGELOG.md pflegen (SemVer).
- Pro Meilenstein ein Pull Request. Nach M1 und M2 auf Freigabe warten.
```

**Erster Auftrag an Claude Code**:

```text
Lies docs/KONZEPT.md. Setze M0 um: Struktur aus github.com/defendeggu/spidi-ski übernehmen,
umbenennen, Port 8093. Danach import-terrain.mjs für 10 × 10 km um Buttwil.
Sag mir vorher, welche GeoTIFFs ich nach data-src/ legen muss, falls du sie nicht selbst laden kannst.
```

---

## 14. Offene Entscheidungen

Ohne andere Ansage gilt die Annahme.

| Frage | Annahme |
| --- | --- |
| Echte Ortsnamen im Spiel? | Ja, für Orte und Flugplätze |
| Stilisierte Farben oder Luftbild? | Stilisiert |
| Vier Spieler im Splitscreen? | Nein, zwei pro Gerät (Messung in Abschnitt 9) |
| Absturz auch bei «Einfach»? | Nein, «Einfach» fängt sich weiterhin selbst ab. «Game Over» gilt bei «Pilot» |
| Jahreszeit | Sommer, Winter später |
| Repo öffentlich? | Ja, wie die Schwesterspiele (seit Dezember 2026) |
| Zuerst Helikopter oder Netzwerk? | Netzwerk (M6), dann Helikopter (M7) |

---

## 15. Quellen

**Daten und Lizenzen**

- swissALTIRegio (10 m, kostenlos): <https://www.swisstopo.admin.ch/en/height-model-swissaltiregio-20240405>. Die verlangte Quellenangabe weicht von den übrigen swisstopo-Daten ab und steht in der Produktdokumentation. **Vor M0 nachlesen** und in `CREDITS.md` übernehmen.
- swissBUILDINGS3D 3.0 Beta (für M11): <https://www.swisstopo.admin.ch/de/landschaftmodell-swissbuildings3d-3-0-beta>, Nutzungsbedingungen: <https://www.swisstopo.admin.ch/de/nutzungsbedingungen-kostenlose-geodaten-und-geodienste>
- swissALTI3D (Raster 0,5 bis 10 m): <https://www.swisstopo.admin.ch/dam/de/sd-web/F0vPpwM1b1Ax/swissALTI3D-release-2025_1_de_bf.pdf>
- Nutzungsbedingungen swisstopo: Bearbeiten, Weitergeben und kommerzielle Nutzung erlaubt, Quellenangabe Pflicht, etwa «©swisstopo»: <https://www.swisstopo.admin.ch/de/nutzungsbedingungen-kostenlose-geodaten-und-geodienste>
- OpenStreetMap: ODbL 1.0, Angabe «© OpenStreetMap-Mitwirkende». Eine daraus abgeleitete Datenbank, also auch die Landnutzungskacheln, steht bei Weitergabe ebenfalls unter ODbL.

**Flugplätze**

- Buttwil, Höhe: <https://www.shv-fsvl.ch/fileadmin/files/redakteure/Allgemein/Sicherheit/SHVInfotafeln/Sonderregelung_Buttwil_LSZU.pdf>
- Buttwil, Pistenlänge: <https://airfield.directory/airfield/LSZU>
- Beromünster, Höhe: <https://flightplandatabase.com/airport/LSZO>
- Beromünster, Pistenlänge (Stand 2020): <https://www.bazl.admin.ch/dam/bazl/de/dokumente/Sicherheit/Infrastruktur/Verfuegungen/2020-09-25-flugfeld-luzern-beromuenster-pistenbefestigung-verfuegung-anonymisiert.pdf.download.pdf/2020-09-25-flugfeld-luzern-beromuenster-pistenbefestigung-verfuegung-anonymisiert.pdf>

**Code**: Spidi Race `179ae78`, Spidi Run `f40c674`, Spidi Ski `822cd75`.
