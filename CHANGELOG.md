# Changelog

## 1.15.0 – 1.1.2027

- Weitere Karten: Unter «Karten» im Hauptmenü lässt sich die Region Bern und Mittelland dazuladen, mit Gelände, Seen, Strassen, Häusern, Namen und elf Flugplätzen, von Grenchen bis Saanen. Man fliegt ohne Übergang über die Grenze. Ohne diese Karte bleibt alles wie bisher, und die Apps werden nicht grösser
- Karten lädt das Spiel nur auf Knopfdruck von GitHub, prüft sie und behält sie bei einem Update. Mit Docker braucht es das Passwort des Update-Knopfs (`UPDATE_PASSWORD`), in der Windows-App geht es am Rechner selbst, auf Android in der App
- Startplatz: Wahl nach Regionen und mit Suche
- Aufgaben, Ranglisten und Netzwerk bleiben in der Innerschweiz

## 1.14.0 – 1.1.2027

- Spidi-Badges: Was man in mehreren Spidi-Spielen schafft, gibt Badges in Bronze, Silber und Gold. Sie stehen im Profil, neue meldet das Hauptmenü. Der Lieblings-Badge, gewählt auf der Startseite des Spidi-Hubs, steht neben dem Namen: im Menü, zu zweit, im Netzwerk und über den Flugzeugen. Nur mit Docker und verbundenem Hub, in den Apps bleibt alles wie bisher

## 1.13.0 – 1.1.2027

- Echte Gebäude: Alle rund 228 000 Häuser der sechs Kantone haben jetzt ihre wirkliche Höhe, Dachform (flach, Sattel, Walm, Pult) und Firstrichtung. Grundlage ist swissBUILDINGS3D 3.0 von swisstopo. Kirchtürme stehen dort, wo sie wirklich sind, und sind so hoch wie in Wirklichkeit
- Luzerner Altstadt, Emmen mit Emmenbrücke und Hochdorf: Aus der Nähe siehst du echte Gebäudemodelle, zum Beispiel Jesuitenkirche, Hofkirche, Bahnhof und KKL
- Hindernisse richten sich nach den neuen Häusern. Ranglisten und Geister aus früheren Versionen gelten deshalb nicht mehr

## 1.12.0 – 1.1.2027

- Steuerung bei «Einfach» wie bei «Pilot»: Ziehen (Stick oder Pfeil nach unten) steigt, drücken sinkt. Wer es umgekehrt mag, stellt in den Einstellungen «Stick hoch = steigen» ein, das gilt jetzt für beide. Beim Helikopter fliegt Stick hoch bei «Einfach» weiterhin vorwärts
- Kunstflug bei «Einfach»: im freien Flug ab 800 m über Boden `H` (links `T`, am Gamepad L3, auf Handy und Tablet «Kunstflug») drücken, dann ziehen für einen Looping oder links / rechts für eine Rolle. Das Flugzeug holt selbst Anlauf und fängt sich danach wieder. Nicht mit Helikopter, Verkehrsflugzeug, A400M und An-225
- Handy und Tablet: Das Gas steht neben dem Tempo, und der Gashebel bewegt sich auch mit einem verbundenen Gamepad. Die Hilfe für das Gamepad verdeckt Tempo und Höhe nicht mehr

## 1.11.0 – 1.1.2027

- Verbindung zum Spidi Hub, freiwillig und nur mit Docker: Der Server meldet Landungen, Plätze, Rennen und Abzeichen aus dem Flugbuch. Drei Landungen geben so in Spidi Ski den Anzug «Flieger». Ohne Hub ändert sich nichts
- Update-Knopf: Mit Docker lässt sich jetzt auch der Server aus den Credits aktualisieren, geschützt mit einem Passwort. Einmal einrichten mit `scripts/update-docker.sh install`. Der Ablauf ist jetzt in allen Spidi-Spielen gleich und kommt als Kopie aus dem Spidi Kit
- Spidi sitzt jetzt als rote Kugel mit Antenne und Kopfhörer im Cockpit, wie in allen Spidi-Spielen
- Helikopter: Die Heckflosse wird richtig beleuchtet, und im Stillstand verschwimmt der Rotor nicht mehr
- Intern: Rumpf, Aussenhaut und Helikopter kommen als Kopie aus dem Spidi Kit (`client/src/kit/`), der Sammlung der gemeinsamen Modelle aller Spidi-Spiele. `npm run kit:check` prüft die Kopien, auch in der CI

## 1.10.1 – 1.1.2027

- Zu zweit mit zwei Gamepads öffnen `Esc` und `P` jetzt das Pausenmenü mit dem Weg ins Hauptmenü. Bisher ging das nur mit Start am Gamepad
- Zu zweit wählt `Enter` in den Menüs immer den markierten Knopf. Bisher fing je nach Platz das Flugzeug des zweiten Spielers die Taste ab

## 1.10.0 – 31.12.2026

- Update-Knopf im Hauptmenü unter «Credits und Update»: sucht bei GitHub nach der neuesten Version, aber nur auf Knopfdruck
  - Windows: lädt den Installer, prüft die Prüfsumme, installiert und startet neu
  - Android: bietet die neue APK zum Herunterladen an, die Installation bestätigst du selbst
  - Im Browser: zeigt, ob es für den Server eine neue Version gibt

## 1.9.0 – 31.12.2026

- Geografie-Modus: Fähnchen zeigen die Namen von 653 Gemeinden und 783 Bergen mit ihrer Höhe. Seen und Flüsse sind am Boden angeschrieben wie auf der Landeskarte, der Form des Gewässers nach und immer so, dass man sie vom Flugzeug aus lesen kann
- Ein- und ausschalten im Hauptmenü, in der Pause oder im Flug mit `L` (links `2`, am Gamepad R3, auf Handy und Tablet 🚩). Im Splitscreen schaltet jeder für sich

## 1.8.1 – 31.12.2026

- Handy und Tablet: Der Knopf «Absprung» fehlte bei der PC-6 und der A400M mit «Pilot» oder Klappen von Hand. Er ist jetzt ein eigener Knopf über den Klappen und immer da, wenn Springer an Bord sind
- Handy und Tablet: Die Tastaturhilfe liegt beim Start nicht mehr über den Anzeigen
- Flugbuch: Jede geglückte Landung im freien Flug zählt, auch im Gelände und auf dem Wasser. Der Eintrag wird sofort gespeichert und geht nicht mehr verloren, wenn man die App verlässt. Die Meldung nach der Landung sagt, ob sie im Flugbuch steht; ohne Profil gibt es keinen Eintrag

## 1.8.0 – 30.12.2026

- Vor dem Verkehrshaus in Luzern stehen drei Flugzeuge, am Platz und in der Richtung der echten: das Verkehrsflugzeug für die Coronado, die Beaver für die DC-3 und der Tiger für den Ambulanzjet
- Auf einem Bauernhof beim Flugplatz Emmen gibt es etwas zu entdecken

## 1.7.0 – 28.12.2026

- Neues Flugzeug: DHC-2 Beaver, nach Risszeichnung und Fotos gebaut, mit Sternmotor und Schwimmern. Sie startet und landet auf jedem See und dank Rädern in den Schwimmern auch auf Pisten
- «Einfach» fährt die Räder selbst aus und ein. Bei «Pilot» die Taste `H` (links `T`, am Gamepad L3): auf dem Wasser müssen sie eingezogen sein, sonst endet der Flug, auf der Piste ausgefahren. Vor dem Aufsetzen warnt die Anzeige
- Neuer Startplatz «Auf dem Hallwilersee» für die Beaver
- Gischt und Kielwasser hinter den Schwimmern, Platschen beim Aufsetzen

## 1.6.0 – 28.12.2026

- Neue Aufgabe «Luftbetankung» für F/A-18 und F-35A: Eine A400M fliegt auf 2000 m ein grosses Oval über dem Seetal und zieht am rechten Flügel einen Schlauch mit Fangkorb nach. Von hinten heranfliegen, den Tankstutzen in den Korb schieben und dahinter bleiben, bis der Tank voll ist, auch durch die Kurve
- «Einfach» passt das Tempo dem Tanker an und hilft auf den letzten Metern, bei «Pilot» fliegst du alles selbst. Wer dort den Tanker berührt, stürzt ab
- Anzeige für Tank, Abstand, Höhe, Seite und Annäherung zum Korb, der Tanker mit seinem Oval auf der Karte
- Bis zu 100 Punkte und drei Sterne, Rangliste und neues Abzeichen «Vollgetankt»
- F/A-18 und F-35A fliegen so schnell wie die echten: in Bodennähe rund 1300 km/h (Mach 1,06), auf 12 000 m die F/A-18 bis 1900 km/h (Mach 1,8) und die F-35A bis 1700 km/h (Mach 1,6). Für den Überschall braucht es in Bodennähe den Nachbrenner
- Schallmauer: Nebelkegel um das Flugzeug, ein Ring, der nach hinten läuft, Doppelknall und ein Ruck im Bild (nicht mit «ruhige Kamera»). Unter dem Tempo steht die Mach-Zahl
- Die Physik hat sich geändert: Geister aus früheren Versionen lassen sich nicht mehr herausfordern, die Einträge der Rangliste bleiben
- Kompassrose unter der Karte, und unter der Höhe über Boden steht klein die Höhe über Meer

## 1.5.0 – 28.12.2026

- Drei neue Flugzeuge, nach Risszeichnungen und Fotos gebaut: F-5E Tiger in den Farben der Patrouille Suisse, F-35A mit den Hoheitszeichen der Schweizer Luftwaffe und die An-225, das grösste Flugzeug der Welt
- Tiger und F-35A haben einen Nachbrenner und starten in Emmen und Buochs oder in der Luft. Die An-225 braucht 2200 m Piste und startet nur in Emmen oder in der Luft
- Beim Start zu mehreren richtet sich der Abstand der grossen Flugzeuge nach ihrer Spannweite

## 1.4.1 – 27.12.2026

- Die parkierten Flugzeuge auf den Flugplätzen sind jetzt die gleichen Modelle wie die zum Fliegen: Schulflugzeuge in zwei Lackierungen, Kunstflugzeug, Air-Race-Flugzeug und auf jedem zweiten Platz ein Segelflugzeug, das auf einem Flügel liegt. Von weitem erscheint eine grobe Fassung
- Three.js 0.188

## 1.4.0 – 27.12.2026 (M10, grosse Flotte)

- Fünf neue Flugzeuge: Air-Race-Flugzeug, PC-21, Verkehrsflugzeug, F/A-18 und A400M. Die drei grossen starten nur in Emmen und Buochs oder in der Luft, der PC-21 überall, wo die Piste mindestens 850 m lang ist
- Strahltriebwerke, Nachbrenner beim F/A-18 (ganz oben am Gashebel) und einziehbares Fahrwerk. «Einfach» bedient das Fahrwerk selbst, bei «Pilot» die Taste `H` (links `T`, am Gamepad L3). Mit eingezogenem Fahrwerk endet die Landung auf dem Bauch
- Air Race in Emmen: zwölf Tore aus aufblasbaren Pylonen. Berühren kostet 3 Sekunden, Verfehlen 5. Mit Geist der Bestzeit, Rangliste, zu zweit und im Netzwerk
- Fallschirmspringer aus PC-6 und A400M (`B` halten, links `G`, am Gamepad □ / X): zwei Aufgaben mit Punkten für die Nähe zum Ziel, im freien Flug zum Spass
- Aufgaben, für die das gewählte Flugzeug nicht passt, starten mit einem passenden
- Neue Abzeichen «Pylonenjäger» und «Absetzer»
- Alle elf Flugzeuge neu gebaut, nach Risszeichnungen und Fotos: echte Umrisse von Rumpf, Flügel und Leitwerk, ausgeschnittene Fenster mit Kabine dahinter, Fahrwerke, Blechstösse, Türen, Triebwerke und Lackierungen
- Neuer Menüpunkt «Steuerung» im Hauptmenü und in der Pause: Belegung von Tastatur, PlayStation- und Xbox-Controller. Die Spalte des angeschlossenen Controllers ist hervorgehoben
- Messflug mit dem Tempo der Jets (`?messflug=3`)

## 1.3.0 – 27.12.2026 (M9, ganze Innerschweiz)

- Die Welt reicht über die Kantone Luzern, Schwyz, Uri, Nidwalden, Obwalden und Zug, von Pfaffnau bis Andermatt und Lachen. Täler, Orte und Flugplätze sind im 10-m-Raster, die Berge dazwischen im 20-m-Raster
- Sechs neue Flugplätze: Triengen, Emmen, Buochs, Alpnach, Kägiswil und Wangen-Lachen, mit Asphaltpiste, Markierungen und Lampen. Dazu die Heliports Pfaffnau, Schindellegi und Erstfeld für den Rettungshelikopter
- Startplatz auf einer Karte wählen
- Landewertung auf allen acht Flugplätzen, mit Rangliste; neues Abzeichen «Innerschweizer»
- Wälder, Dörfer, Strassen und Bahnlinien im ganzen Gebiet
- Zweiter Messflug durch das Urner Reusstal (`?messflug=2`)
- «Einfach» führt auch dann zur Piste, wenn der Anflug über einen See geht (Buochs, Wangen)
- Gelände und Anflug haben sich geändert: Geister aus früheren Versionen lassen sich nicht mehr herausfordern, die Einträge der Rangliste bleiben

## 1.2.0 – 27.12.2026 (M8, Segelflug, Rundflug, Wetter)

- Segelflugzeug: Schleppstart am Seil hinter der Piper, danach ohne Motor. Wo der Wind auf einen Hang trifft, trägt er; dahinter sinkt die Luft. Anzeige für Steigen und Sinken, Bremsklappen zum Landen
- Drei Aufgaben im Segelflug: Schleppstart, Hangaufwind am Pilatus und «Weit hinaus», mit Sternen und Rangliste
- Drei Rundflüge ohne Uhr: Sehenswürdigkeiten suchen und fotografieren (`B`, links `G`, am Gamepad □ / X). Die Fotos erscheinen als Album
- Wetter für den freien Flug: Schön, Nordwestwind, Föhn und Hochnebel mit Nebelmeer auf 1050 m
- Luzern mit Kapellbrücke, Wasserturm und Museggmauer; auf dem Vierwaldstättersee fährt ein Raddampfer, auf der Rigi steht der Sendemast
- Flüsse wie die Reuss sind jetzt Wasser, Strassen und Bahnlinien führen darüber
- Neue Abzeichen «Aufwind» und «Fotoalbum»

## 1.1.0 – 27.12.2026 (M7, Rettungshelikopter)

- Rettungshelikopter aus Spidi Ski zum Selberfliegen, mit eigenem Flugmodell: schweben, auf der Stelle drehen, seitwärts und rückwärts fliegen
- «Einfach» hält Ort und Höhe, sobald du loslässt, weicht Hängen, Bäumen und Häusern aus und setzt knapp über dem Boden von selbst auf. Bei «Pilot» treibt der Helikopter weiter und kann abstürzen
- Winde mit Seil: Boost-Taste halten lässt es hinunter, loslassen zieht es ein. Die Kamera schaut dabei von oben zu
- Fünf Rettungseinsätze an Lindenberg und Pilatus, mit Sternen, Geist der Bestzeit und Rangliste; neues Abzeichen «Bergretter»
- Der Helikopter fliegt auch die Parcours, zu zweit und im Netzwerk

## 1.0.0 – 27.12.2026 (M6, Netzwerk, Rangliste, Profile und Apps)

- Netzwerk im Heimnetz: Räume mit bis zu acht Flugzeugen, ein oder zwei Spieler pro Gerät, Rennen oder freier Flug, mit gemeinsamem Countdown, Plätzen während des Rennens und Rangliste im Ziel
- Der Server entscheidet über Start, Ringe, Zeiten und Reihenfolge; Sprünge, unmögliches Tempo und langsam gestellte Uhren bringen nichts
- Fremde Flugzeuge erscheinen weich bewegt mit Namensschild, auf der Karte in ihrer Farbe und von nahem halb durchsichtig
- Rangliste für die drei Parcours und beide Landewertungen, getrennt nach Flugzeug und Steuerung. Der Server fliegt jedes Ergebnis nach; die Besten lassen sich mit ihrem Geist herausfordern
- Profile: Name, sieben Lackierungen, zehn Abzeichen und Flugbuch, auf allen Geräten im Heimnetz gleich
- Windows-App mit eingebautem Server und Android-App mit eingebautem Spiel, dazu ein Workflow, der beide baut, installiert und startet
- Hauptmenü kompakter, eigenes Symbol

## 0.6.0 – 27.12.2026 (M5, Splitscreen und Kunstflugzeug)

- Zu zweit auf einem Bildschirm, übereinander oder nebeneinander: Rennen durch die Ringe oder freier Flug
- Lobby mit Gerätezuweisung: Wer seine Taste drückt, ist dabei; zwei Gamepads, zwei Tastaturhälften oder gemischt. Jeder wählt Flugzeug und Steuerung
- Rennen mit Countdown, Namensschildern, Rangliste im Ziel und Revanche
- Kunstflugzeug: klein, stark und wendig
- Cockpitansicht mit sechs Instrumenten (Kamera wechseln: `,` oder △ / Y)
- Touch-Steuerung für Handy und Tablet: Stick oder Neigen, Gashebel, Klappen und Bremse
- Logo wie bei den anderen Spidi-Spielen, auch beim Laden, mit Ladebalken
- README mit Bildern
- Messflug mit zwei oder vier Ansichten (`?messflug=1&ansichten=2`)

## 0.5.0 – 27.12.2026 (M4, Flugschule, Ringe, Landewertung)

- Flugschule mit acht Lektionen, von «Geradeaus» bis «Landen bei Seitenwind» (nur «Pilot»)
- Drei Parcours auf Zeit: Hallwilersee, Lindenberg und Landessender, mit Sternen, Zwischenzeiten und dem Geist der Bestzeit
- Landewertung in Buttwil und Beromünster: Sinkrate, Mittellinie, Aufsetzpunkt, Schräglage und Hüpfer, höchstens 100 Punkte
- Lichter für den Gleitweg, Pfeil zum nächsten Ring, Ringe auf der Karte, weisse Marke am Aufsetzpunkt
- Landehilfe bei «Einfach»: Wer langsamer hält, wird zur Piste geführt (abschaltbar)
- Landeklappen mit eigenen Tasten (K oder X ausfahren, J oder Y einfahren), Anzeige und Motorgeräusch; auf Wunsch auch bei «Einfach» von Hand
- Bäume in der Nähe nach den Modellen aus Spidi Race, Kirchen mit Turmuhr und hohen Fenstern, Kamine auf den Häusern
- Weniger Dreiecke: nur noch die nächsten Bäume sind fein gezeichnet

## 0.4.0 – 27.12.2026 (M3, Landschaft und Ton)

- Wald, Äcker, Dörfer, Industrie, Strassen und Bahnlinien am echten Ort, dazu rund 92 000 Häuser, Hallen und Kirchen (OpenStreetMap)
- Zweiter Flugplatz Beromünster, Start wählbar; beide Plätze mit Hangars, Büro, Windsack, abgestellten Flugzeugen und Zuschauern
- Landessender Beromünster: 217 m hoher Gitterturm mit Kabine
- Absturz bei «Pilot» führt zu «Game Over» mit Ursache, Flugzeit und Strecke. Auch Bäume, Häuser und der Turm sind Hindernisse. «Einfach» weicht aus
- Tageszeiten Morgen, Mittag und Abend
- Ton: Motor, Wind, Rollen, Aufsetzen, Abrisswarnung, Kuhglocken und Absturz; Lautstärke in den Einstellungen
- Schneller: verdeckter Boden wird nicht mehr berechnet, Bäume und Häuser entstehen in kleinen Portionen. Der Messflug zeigt auch die längste Rechenzeit
- Behoben: Seen in der Ferne flimmerten
- Roadmap: M10 «Grosse Flotte» mit Jets, A400M, PC-21, Air Race und Fallschirmspringern; Sehenswürdigkeiten von Luzern in M8

## 0.3.0 – 27.12.2026 (M2, Grosses Gelände)

- Welt von 123 × 123 km: Seetal, Luzern und Pilatus fein, Rigi und Zugersee mittel, Alpen und Jura bis zum Horizont
- Gelände lädt im Flug nach, Detailstufen gleiten ohne Sprünge und Ritzen ineinander
- 55 Seen, aus den Höhendaten erkannt; Alpweiden, Fels und Schnee in den Bergen
- Karte wandert mit dem Flugzeug mit
- Messflug (`?messflug=1` oder in den Einstellungen): feste Strecke, misst Bildrate, längstes Bild, Dreiecke und Speicher
- Ferne Felder und Wälder flimmern weniger
- Konzept: neuer Meilenstein M9 «Innerschweiz» mit allen Flugplätzen der sechs Kantone, Absturz mit «Game Over» in M3

## 0.2.1 – 27.12.2026 (Grafik)

- Flugzeuge neu gebaut: runde Rümpfe, echte Flügelprofile, Lack mit Spiegelung, Blechstösse, Cockpit mit Spidi, Positionslichter
- Boden pro Pixel gemalt: weiche Feldgrenzen, Mähstreifen, Wege, Waldränder, abgenutzte Graspiste
- Seen mit Wellen, Himmelsspiegelung und Schilfufer
- Himmel mit Sonne, Schleier- und Quellwolken
- Dichter Wald aus Tannen und Laubbäumen rund um die Kamera

## 0.2.0 – 27.12.2026 (M1, Prototyp)

- Flugphysik mit 60 festen Schritten, geprüft gegen die Werte im Konzept
- Drei Flugzeuge: Schulflugzeug, Piper L-4 HB-ODH mit Regenbogen, PC-6 «Felix» in Rot-Weiss
- Zwei Steuerungen: «Einfach» (fängt sich selbst ab, landet mit gehaltener L2/F-Taste) und «Pilot»
- Start über dem Hallwilersee oder auf der Piste in Buttwil
- Verfolger- und Bugkamera, Anzeige, kleine Karte, Tastatur und Gamepad
- Debug-Overlay (F3) mit Reglern für alle Startwerte

## 0.1.0 – 27.12.2026 (M0)

- Gerüst aus Spidi Ski: Client, Server, geteilter Code, Docker, CI, Port 8093
- `scripts/import-terrain.mjs`: Geländekacheln aus swissALTIRegio, 15 × 15 km Seetal mit Lindenberg, Hallwilersee, Baldeggersee, Buttwil und Beromünster
- Freie Kamera über der Landschaft
