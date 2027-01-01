# Spidi Flight – Hinweise für Claude Code

## Projekt
Arcade-Flugspiel im Browser (Three.js, TypeScript, Vite, Node/ws). Schwesterprojekt von
Spidi Race, Spidi Run und Spidi Ski (github.com/defendeggu/). Konzept: docs/KONZEPT.md.

## Befehle
- npm run dev        # Client :5173 + Server :8093
- npm test           # Vitest
- npm run typecheck
- npm run build
- docker compose up -d --build   # Port über SPIDI_FLIGHT_PORT (.env); auf dem Entwicklungsrechner 18093, 8093 ist dort belegt
- node scripts/import-terrain.mjs   # Geländekacheln aus data-src/ (nicht von Hand ändern)
- node scripts/import-buildings.mjs # Gebäude aus swissBUILDINGS3D in data-src/swissbuildings3d/ vereinfachen (nach import-terrain, vor import-landuse; lädt 3,3 GB)
- node scripts/import-landuse.mjs   # Landnutzung, Strassen und Häuser aus dem Geofabrik-Auszug in data-src/osm/ (nach import-terrain)
- node scripts/import-names.mjs     # Namen für den Geografie-Modus (nach import-landuse; Höhen aus den Geländekacheln)
- Kartenmodul bauen: dieselben vier Skripte mit Region (`bern`, siehe scripts/regions.mjs), dann node scripts/pack-region.mjs bern. Ausgabe in data-src/maps/, Eintrag mit Prüfsumme in client/public/maps.json
- node desktop/scripts/smoke.mjs <electron> <ordner>   # Probelauf der Windows-App; beide Apps prüft der Workflow «Apps»

## Regeln
- Fluglogik gehört nach shared/, ohne DOM- oder Three.js-Import. Feste 60 Hz.
- Kein Math.random() und kein Date.now() in shared/. Zufall nur mit festem Startwert.
- Flugwerte nur in shared/src/flight/tuning.ts und shared/src/aircraft/. Einheiten SI, Winkel in Radiant.
- «Einfach» ist ein Regler vor der gleichen Physik (assist.ts), kein zweites Flugmodell.
- Die Physik liest Höhen immer aus der feinsten Kachel, nie aus dem gezeichneten Netz.
- Koordinaten: x = Ost, z = Süd, y = m ü. M., Ursprung siehe terrain/index.json.
- Kartenmodule ändern die Grundkarte nie: ihre Kacheln gelten zuerst, Aufgaben, Ranglisten und Netzwerk fliegen mit `field.basic` nur auf ihr.
- Ab M6 (Rangliste) bei Änderungen an Physik oder Gelände: Referenz-Hash bewusst erneuern und PHYSICS erhöhen.
- Splitscreen: ein Renderer, Scissor-Viewports. Keine zweite WebGL-Instanz.
- Zur Laufzeit nichts aus dem Internet laden (zwei Ausnahmen, beide nur auf Druck: der Update-Knopf fragt bei GitHub nach, das Menü «Karten» lädt Kartenmodule von dort). Rohdaten (data-src/) nicht committen.
- Keine neuen Laufzeit-Abhängigkeiten ohne Rückfrage.
- Nur eigene oder CC0-Assets. Keine Marken, Kennzeichen oder echten Personen (Ausnahmen: Piper L-4 HB-ODH, PC-6 «Felix», PC-21, F/A-18, A400M, F-5E Tiger der Patrouille Suisse, F-35A, An-225, DHC-2 Beaver).
- Quellen in CREDITS.md und im Spiel: swisstopo und OpenStreetMap.
- UI-Texte auf Deutsch, Schweizer Schreibweise («ss»). HTML nur über html.ts (Escaping).
- Netzwerknachrichten immer validieren. Der Server entscheidet über Ringe und Zeiten.
- Nach Änderungen am Gelände: Messflug auf echtem Gerät, Ergebnis im Pull Request nennen.
- Vor jedem Commit: typecheck + test grün. CHANGELOG.md pflegen (SemVer).
- Pro Meilenstein ein Pull Request. Nach M1 und M2 auf Freigabe warten.
