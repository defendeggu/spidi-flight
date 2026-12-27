# Spidi Flight ✈️

Arcade-Flugspiel im Browser über dem echten Gelände des Seetals, mit Luzern, Pilatus und den Alpen am Horizont. Schwesterprojekt von Spidi Race, Spidi Run und Spidi Ski.

```bash
docker compose up -d --build
# → http://localhost:8093   (anderer Port: SPIDI_FLIGHT_PORT=9000)
```

Entwicklung (Node 22): `npm install`, `npm run dev` (Client :5173, Server :8093), `npm test`, `npm run typecheck`.

Messflug: `http://localhost:8093/?messflug=1` fliegt eine feste Strecke und zeigt Bildrate, längstes Bild, Dreiecke und Speicher.

Das Spiel läuft nur im Heimnetz. Konzept: [docs/KONZEPT.md](docs/KONZEPT.md), Quellen: [CREDITS.md](CREDITS.md). Keine Navigations- oder Schulungshilfe.
