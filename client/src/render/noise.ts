import * as THREE from 'three';

/** cheap deterministic random number 0..1 for a cell */
export function hash(x: number, z: number) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const N = 256;
const data = new Uint8Array(N * N * 4);
for (let i = 0; i < N * N; i++) for (let c = 0; c < 4; c++) data[i * 4 + c] = Math.floor(hash(i % N, Math.floor(i / N) + c * 1000) * 256);

/** The same random grid for shaders and for the placing of trees, so that woods and trees agree. */
export const noiseTexture = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
noiseTexture.wrapS = noiseTexture.wrapT = THREE.RepeatWrapping;
noiseTexture.magFilter = THREE.LinearFilter;
noiseTexture.minFilter = THREE.LinearFilter;
noiseTexture.needsUpdate = true;

/** Smooth noise 0..1 with one random value per unit; must match `vnoise` below. */
export function noise(x: number, z: number) {
  const xi = Math.floor(x), zi = Math.floor(z), s = (t: number) => t * t * (3 - 2 * t), u = s(x - xi), v = s(z - zi);
  const at = (a: number, b: number) => data[((b & (N - 1)) * N + (a & (N - 1))) * 4] / 255;
  return (at(xi, zi) * (1 - u) + at(xi + 1, zi) * u) * (1 - v) + (at(xi, zi + 1) * (1 - u) + at(xi + 1, zi + 1) * u) * v;
}

export const NOISE_GLSL = /* glsl */ `
  uniform sampler2D uNoise;
  vec4 vnoise4(vec2 p) { vec2 i = floor(p), f = fract(p); return texture2D(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0); }
  float vnoise(vec2 p) { return vnoise4(p).r; }
  vec4 cell(vec2 p) { return texture2D(uNoise, (floor(p) + 0.5) / 256.0); }
`;
