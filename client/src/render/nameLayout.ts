/** Where the names of the geography mode go. Pure (no DOM, no Three.js), so that it can be tested. */

export type Town = [name: string, x: number, z: number, ground: number, people: number];
export type Peak = [name: string, x: number, z: number, ground: number, height: number, prominence: number];
/** kind 0 = lake, 1 = river; base line as x, z and the ground on its left and right side */
export type WaterName = [name: string, kind: 0 | 1, size: number, line: number[]];
export interface NameData {
  towns: Town[];
  peaks: Peak[];
  waters: WaterName[];
}

/** font size over the height of the lettering in the data */
const EM = 1.25;
/** widest gap between two letters, in heights: names on a map are spread along the water */
const SPREAD = 1.2;

/** Four corners (top left, top right, bottom left, bottom right) as x, y, z. */
export type Corners = number[];

/**
 * Letters along the base line, spread over its length; `back`: for readers on the other side. `width` of a letter
 * in font sizes, `cell`: size of its picture (width beyond the letter on both sides, height) in font sizes.
 */
export function letters([name, , size, line]: WaterName, width: (c: string) => number, cell: { pad: number; height: number }, back: boolean): { char: string; corners: Corners }[] {
  const n = line.length / 4, at: number[] = [0];
  for (let i = 1; i < n; i++) at.push(at[i - 1] + Math.hypot(line[i * 4] - line[i * 4 - 4], line[i * 4 + 1] - line[i * 4 - 3]));
  const length = at[n - 1], chars = [...name], own = chars.reduce((s, c) => s + width(c), 0) * EM * size;
  // too long for the water: smaller letters
  const k = Math.min(1, length / own), em = size * EM * k, gap = chars.length > 1 ? Math.min(SPREAD * size, (length - own * k) / (chars.length - 1)) : 0;
  let s = (length - own * k - gap * (chars.length - 1)) / 2, i = 1;
  const out: { char: string; corners: Corners }[] = [];
  for (const char of chars) {
    const w = width(char) * em, mid = back ? length - s - w / 2 : s + w / 2;
    s += w + gap;
    i = 1;
    while (i < n - 1 && at[i] < mid) i++;
    const a = i * 4 - 4, b = i * 4, d = at[i] - at[i - 1] || 1, t = (mid - at[i - 1]) / d, mix = (o: number) => line[a + o] + (line[b + o] - line[a + o]) * t;
    if (char === ' ') continue;
    const sign = back ? -1 : 1, dx = ((line[b] - line[a]) / d) * sign, dz = ((line[b + 1] - line[a + 1]) / d) * sign, x = mix(0), z = mix(1);
    // the two heights belong to half a lettering beside the line; beyond that the slope goes on
    const up = back ? mix(3) : mix(2), down = back ? mix(2) : mix(3), half = (cell.height * em) / 2, slope = (up - down) / size, y = (up + down) / 2;
    const along = (((line[b + 2] + line[b + 3] - line[a + 2] - line[a + 3]) / 2) / d) * sign, reach = w / 2 + cell.pad * em, corners: Corners = [];
    for (const v of [1, -1]) for (const u of [-1, 1]) corners.push(x + dx * u * reach + dz * v * half, y + along * u * reach + slope * v * half, z + dz * u * reach - dx * v * half);
    out.push({ char, corners });
  }
  return out;
}

/** How far away a name is shown (m): the cities and the great mountains from afar. */
export const townReach = (people: number) => Math.min(42000, 9500 + Math.sqrt(people) * 110);
export const peakReach = (prominence: number) => Math.min(48000, 7000 + prominence * 32);

export interface Flag {
  /** middle of its foot on the screen (px, y down) */
  x: number;
  y: number;
  /** size of the plate (px) */
  width: number;
  score: number;
}

/** The most important flags that do not cover each other; `free`: is it hidden behind a mountain? Asked last. */
export function choose<T extends Flag>(flags: T[], most: number, height: number, free: (f: T) => boolean): T[] {
  const out: T[] = [];
  for (const f of flags.sort((a, b) => b.score - a.score)) {
    if (out.length >= most) break;
    if (out.some((o) => f.x < o.x + o.width + 8 && o.x < f.x + f.width + 8 && Math.abs(f.y - o.y) < height + 6)) continue;
    if (free(f)) out.push(f);
  }
  return out;
}
