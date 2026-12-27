import { clamp, vec3, type Vec3 } from '../math';
import type { HeightField } from '../terrain/heightField';

/** Weather of a flight (concept 3, M8). `wind`: where the air moves to, high above the ground (m/s). */
export interface Weather {
  id: 'fair' | 'northwest' | 'foehn' | 'fog';
  name: string;
  info: string;
  wind: Vec3;
}
/** `from`: degrees clockwise from north */
const from = (deg: number, speed: number) => vec3(-Math.sin((deg * Math.PI) / 180) * speed, 0, Math.cos((deg * Math.PI) / 180) * speed);

export const WEATHERS: readonly Weather[] = [
  { id: 'fair', name: 'Schön', info: 'Ruhige Luft und weite Sicht', wind: vec3() },
  { id: 'northwest', name: 'Nordwestwind', info: 'Der Pilatus trägt auf seiner Nordseite', wind: from(330, 10) },
  { id: 'foehn', name: 'Föhn', info: 'Kräftiger Südwind, die Alpen zum Greifen nah', wind: from(175, 13) },
  { id: 'fog', name: 'Hochnebel', info: 'Unten grau, darüber Sonne und ein Nebelmeer', wind: from(50, 3) },
];
export const weatherById = (id: string) => WEATHERS.find((w) => w.id === id) ?? WEATHERS[0];

/** top of the sea of fog and its thickness (m) */
export const FOG_TOP = 1050;
export const FOG_DEEP = 160;

/** All values of the moving air. */
export const AIR = {
  /** the slope is measured over this distance to each side (m) */
  reach: 160,
  /** the lift fades with the height above the ground (m) */
  fade: 420,
  /** share of the wind right at the ground, full from this height (m) */
  ground: 0.35,
  full: 150,
  /** greatest lift and sink (m/s) */
  up: 6,
  down: 3,
  /** the lee side sinks less than the windward side lifts */
  lee: 0.55,
} as const;

/** Moving air at a place: the wind follows the ground, up the slope in front of a mountain and down behind it. */
export function airAt(field: HeightField, wind: Vec3, p: Vec3): Vec3 {
  if (!wind.x && !wind.z) return wind;
  const h = Math.max(0, p.y - field.heightAt(p.x, p.z)), d = AIR.reach;
  // half of it from a little further downwind: in front of a ridge the lift leans against the wind
  const speed = Math.hypot(wind.x, wind.z), slope = (x: number, z: number) => (wind.x * (field.heightAt(x + d, z) - field.heightAt(x - d, z)) + wind.z * (field.heightAt(x, z + d) - field.heightAt(x, z - d))) / (2 * d);
  const raw = (slope(p.x, p.z) + slope(p.x + (wind.x / speed) * d, p.z + (wind.z / speed) * d)) / 2;
  const share = AIR.ground + (1 - AIR.ground) * Math.min(1, h / AIR.full), up = (raw < 0 ? raw * AIR.lee : raw) * Math.exp(-h / AIR.fade) * share;
  return vec3(wind.x * share, clamp(up, -AIR.down, AIR.up), wind.z * share);
}
