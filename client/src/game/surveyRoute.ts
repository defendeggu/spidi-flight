import * as THREE from 'three';

/** Fixed routes of the survey flight (concept 9). x, height above sea level, z. Buttwil, the lakes, Luzern, Pilatus: */
const SEETAL: [number, number, number][] = [
  [3380, 860, -14740], [900, 820, -18600], [-2600, 580, -18200], [-3000, 540, -15400], [-1300, 640, -11200], [285, 540, -7455],
  [2300, 640, -2600], [3300, 640, 3000], [4600, 640, 8300], [5400, 760, 11200], [3600, 1500, 14300], [1000, 2250, 15600], [-1700, 2350, 17800],
];
/** … and Buochs, Brunnen, the Urnersee, up the valley of the Reuss to Andermatt: */
const URI: [number, number, number][] = [
  [8800, 700, 18800], [12500, 620, 17000], [17500, 640, 16300], [22500, 640, 15600], [25600, 640, 15000], [26900, 620, 17300], [27200, 620, 20500], [27700, 620, 24800], [29200, 700, 28500],
  [29900, 800, 32500], [31300, 950, 37500], [31000, 1150, 40700], [28800, 1300, 44200], [26900, 1450, 47300], [26000, 1650, 51200], [26400, 1800, 54800],
];
/** Faster than the propeller aircraft, so that loading is tested harder than in play; the last route has the speed of the F/A-18 with afterburner. */
const SPEED = 180, JET = 290;

const curve = (points: [number, number, number][]) => {
  const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  c.arcLengthDivisions = 800;
  return c;
};
export interface SurveyRoute {
  name: string;
  /** m/s */
  speed: number;
  curve: THREE.CatmullRomCurve3;
}
export const SURVEY_ROUTES: readonly SurveyRoute[] = [{ name: 'Seetal', speed: SPEED, curve: curve(SEETAL) }, { name: 'Uri', speed: SPEED, curve: curve(URI) }, { name: 'Uri mit Jet-Tempo', speed: JET, curve: curve(URI) }];
