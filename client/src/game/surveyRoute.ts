import * as THREE from 'three';

/** Fixed route of the survey flight (concept 9): Buttwil, the lakes, Luzern, Pilatus. x, height above sea level, z. */
const POINTS: [number, number, number][] = [
  [3380, 860, -14740], [900, 820, -18600], [-2600, 580, -18200], [-3000, 540, -15400], [-1300, 640, -11200], [285, 540, -7455],
  [2300, 640, -2600], [3300, 640, 3000], [4600, 640, 8300], [5400, 760, 11200], [3600, 1500, 14300], [1000, 2250, 15600], [-1700, 2350, 17800],
];
/** About three times as fast as the real aircraft, so that loading is tested harder than in play. */
export const SURVEY_SPEED = 180;

export const surveyRoute = new THREE.CatmullRomCurve3(POINTS.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
surveyRoute.arcLengthDivisions = 800;
