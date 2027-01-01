/**
 * Regionen, die als Kartenmodul zur Grundkarte dazukommen (Konzept M12). Alle Angaben in LV95, Pisten und Orte wie in
 * import-terrain.mjs. Was die Grundkarte schon hat, gehört nie zu einem Modul.
 */
export const REGIONS = {
  bern: {
    name: 'Bern und Mittelland',
    cantons: ['CH-BE', 'CH-SO'],
    /** hier darf man mit dem Modul fliegen: Ost von, Ost bis, Nord von, Nord bis. Überlappt Grundkarte und Nachbarn um mindestens 20 km */
    area: [2541000, 2680000, 1119000, 1258000],
    /** Kacheln der Stufe 40 m und feiner (Süd, West, Nord, Ost, WGS84) */
    box: [46.2, 6.7, 47.6, 8.55],
    /** Orte in den Bergen, die auch fein sein sollen: Grindelwald, Lauterbrunnen, Mürren, Adelboden, Kandersteg, Gstaad, Lenk */
    places: [[2645800, 1163700], [2635900, 1160400], [2634800, 1156500], [2609300, 1149000], [2617500, 1149600], [2587600, 1147400], [2599500, 1145500]],
    lakes: { Thunersee: [2622500, 1170500], Brienzersee: [2640500, 1175500], Bielersee: [2579500, 1215500], Neuenburgersee: [2555000, 1195000], Murtensee: [2573000, 1198000] },
    runways: [
      { id: 'belp', name: 'Flughafen Bern-Belp', a: [46.9195054, 7.490575], b: [46.9072282, 7.5055416], length: 1730, width: 30, surface: 'asphalt' },
      { id: 'grenchen', name: 'Flughafen Grenchen', a: [47.1797516, 7.4111559], b: [47.1834759, 7.4231985], width: 23, surface: 'asphalt' },
      { id: 'langenthal', name: 'Flugplatz Langenthal', a: [47.1839996, 7.7434801], b: [47.1814689, 7.7386618], width: 18, surface: 'asphalt' },
      { id: 'thun', name: 'Flugplatz Thun', a: [46.7590639, 7.5970836], b: [46.7535293, 7.6037486], width: 30, surface: 'grass' },
      { id: 'biel', name: 'Flugplatz Biel-Kappelen', a: [47.0860934, 7.2858016], b: [47.0903903, 7.2923653], width: 30, surface: 'grass' },
      { id: 'courtelary', name: 'Flugplatz Courtelary', a: [47.1822591, 7.0875479], b: [47.1844881, 7.0941701], width: 30, surface: 'grass' },
      { id: 'olten', name: 'Flugplatz Olten', a: [47.3390317, 7.8802718], b: [47.3436235, 7.8888519], width: 30, surface: 'grass' },
      { id: 'reichenbach', name: 'Flugplatz Reichenbach', a: [46.6106141, 7.6742069], b: [46.6169214, 7.681538], width: 23, surface: 'asphalt' },
      { id: 'zweisimmen', name: 'Flugplatz Zweisimmen', a: [46.5495949, 7.3814418], b: [46.5539295, 7.380631], width: 20, surface: 'asphalt' },
      { id: 'saanen', name: 'Flugplatz Saanen', a: [46.4858543, 7.2433531], b: [46.4871568, 7.2533216], width: 40, surface: 'asphalt' },
      { id: 'meiringen', name: 'Flugplatz Meiringen', a: [46.7413112, 8.1219292], b: [46.7433701, 8.0958909], width: 40, surface: 'asphalt' },
    ],
  },
};

/** Region aus der Befehlszeile oder null für die Grundkarte */
export function regionFromArgs() {
  const id = process.argv.slice(2).find((a) => !a.startsWith('-'));
  if (!id) return null;
  if (!REGIONS[id]) throw new Error(`Unbekannte Region «${id}». Es gibt: ${Object.keys(REGIONS).join(', ')}`);
  return { id, ...REGIONS[id] };
}
