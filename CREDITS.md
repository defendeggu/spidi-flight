# Quellen

Spidi Flight ist ein Arcade-Spiel und **keine Navigations- oder Schulungshilfe**.

- **Höhendaten**: swissALTIRegio, ©swisstopo. Verlangte Quellenangabe (Ausgabe 2025 und neuer, <https://www.swisstopo.admin.ch/en/height-model-swissaltiregio>):
  Bundesamt für Landestopografie swisstopo; Tarquini S., I. Isola, M. Favalli, A. Battistini, G. Dotta (2023), TINITALY, <https://doi.org/10.13127/tinitaly/1.1>;
  DGM Österreich, geoland.at; DGM1 Bayern, www.geodaten.bayern.de; DGM1 Baden-Württemberg, LGL, www.lgl-bw.de, dl-de/by-2-0; RGEAlti, IGN France, geoservices.ign.fr/rgealti
- **Gebäude** (Umriss, Höhe, Dachform, Modelle der Luzerner Altstadt, von Emmen und Hochdorf): swissBUILDINGS3D 3.0, ©swisstopo, <https://www.swisstopo.admin.ch/de/landschaftmodell-swissbuildings3d-3-0-beta>. Vereinfacht, Kacheln und Jahrgänge in `scripts/buildings-tiles.json`, für Kartenmodule in `scripts/buildings-tiles-<region>.json`
- **Pisten, Landnutzung, Flüsse, Strassen, Art der Häuser und Gebäude, die swisstopo fehlen, Sendeturm, Bauwerke von Luzern, Namen**: © OpenStreetMap-Mitwirkende, ODbL 1.0, <https://www.openstreetmap.org/copyright>. Auszug der Schweiz von Geofabrik, Stand 26.12.2026. Die daraus abgeleiteten Dateien in `client/public/landuse/`, die Namen in `client/public/names.json` und die Flussflächen in `client/public/terrain/` stehen ebenfalls unter der ODbL 1.0
- **Code**: MIT, Teile übernommen aus Spidi Ski, Spidi Run und Spidi Race
- **Three.js**: MIT
- **ws** (Netzwerk): MIT
- **Electron** (nur Windows-App): MIT
