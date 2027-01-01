import { HOUSE } from '@spidi-flight/shared';
import { hash } from './noise';

/** Colours and patterns shared by the simple houses and the real models, so that one can take the place of the other. */
const WALLS = [0xf1ead8, 0xe9dfc4, 0xf6f2e8, 0xe5d3b0, 0xd9cdb8, 0xefe0d0, 0xdfe2dc, 0xe8c9a0], ROOFS = [0x855243, 0x74483a, 0x8f6250, 0x6a4f45, 0x5b5350, 0x7a4d3f, 0x866455, 0x66605c], WOOD = [0x6f4f36, 0x7d5a3c, 0x5d4430], METAL = [0xb9c0c4, 0xa9b3b9, 0xc9cbc6];

/** the walls go this far into the ground, for slopes */
export const DEEP = 3;

/** House `i` of a tile: colours, brightness, and whether it has windows. */
export function houseLook(kind: number, height: number, i: number, tile: number) {
  const pick = (list: number[], seed: number) => list[Math.floor(hash(i, tile + seed) * list.length)];
  return {
    wall: kind === HOUSE.barn ? pick(WOOD, 91) : kind === HOUSE.hangar || kind === HOUSE.flat ? pick(METAL, 91) : kind === HOUSE.church ? 0xf4f0e6 : pick(WALLS, 91),
    roof: kind === HOUSE.hangar ? 0x8d989e : kind === HOUSE.block ? 0x6b5a50 : pick(ROOFS, 5),
    light: 0.9 + 0.2 * hash(i, tile + 17),
    windows: kind !== HOUSE.barn && kind !== HOUSE.hangar && kind !== HOUSE.church && height >= 3.5,
  };
}

/** Rows of windows with shutters: `u` from the middle of a wall, `wide` its half width, `y` above the ground (m). */
export const WINDOWS = /* glsl */ `
  vec3 windows(vec3 wall, float u, float y, float wide, float high, float fine) {
    float w = 2.0 * wide / max(1.0, floor(2.0 * wide / 3.2)), f = (fract((u + wide) / w) - 0.5) * w, g = fract(y / 2.8) * 2.8;
    float row = step(0.9, g) * step(g, 2.2) * step(0.0, y) * step(floor(y / 2.8) * 2.8 + 2.4, high);
    wall = mix(wall, vec3(0.05, 0.07, 0.09), step(abs(f), 0.55) * row * fine);
    return mix(wall, vec3(0.12, 0.22, 0.13), step(abs(abs(f) - 0.8), 0.22) * row * fine * 0.8);
  }`;
