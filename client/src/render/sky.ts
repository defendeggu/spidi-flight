import * as THREE from 'three';
import type { DayTime } from '../ui/prefs';
import { lowGraphics } from '../renderer';
import { hash, NOISE_GLSL, noiseTexture } from './noise';

export const SUN_DIR = new THREE.Vector3(0.42, 0.72, 0.5).normalize();
export const HAZE = new THREE.Color(0xc3d9ea);
const ZENITH = new THREE.Color(0x2f74c4);

interface Light {
  /** towards the sun: east, up, south */
  sun: [number, number, number];
  colour: number;
  strength: number;
  haze: number;
  zenith: number;
  /** light from the whole sky */
  sky: number;
  cloud: number;
}
export const DAY_TIMES: Record<DayTime, Light> = {
  morning: { sun: [0.86, 0.4, 0.18], colour: 0xffd6a4, strength: 3, haze: 0xe6d8cd, zenith: 0x4c86c6, sky: 1.35, cloud: 0xfff0e2 },
  noon: { sun: [0.42, 0.72, 0.5], colour: 0xffeccb, strength: 3.1, haze: 0xc3d9ea, zenith: 0x2f74c4, sky: 1.7, cloud: 0xffffff },
  evening: { sun: [-0.88, 0.27, 0.2], colour: 0xffb070, strength: 3.1, haze: 0xeec09a, zenith: 0x4a6eae, sky: 1.15, cloud: 0xffdcc0 },
};

/** Changes sun, haze and sky for everything that shares these colours. */
export function setLight(l: Light) {
  SUN_DIR.set(...l.sun).normalize();
  HAZE.setHex(l.haze);
  ZENITH.setHex(l.zenith);
}

/** Colour of the sky in a direction, shared by dome and water. */
export const SKY_GLSL = /* glsl */ `
  uniform vec3 uSun; uniform vec3 uLow; uniform vec3 uHigh;
  vec3 skyColor(vec3 d) {
    float up = max(d.y, 0.0), s = max(dot(d, uSun), 0.0);
    vec3 c = mix(uLow, uHigh, 1.0 - exp(-up * 3.4));
    return c + vec3(1.0, 0.86, 0.62) * (0.10 * pow(s, 6.0) + 0.22 * pow(s, 60.0));
  }
`;
export const skyUniforms = { uSun: { value: SUN_DIR }, uLow: { value: HAZE }, uHigh: { value: ZENITH }, uNoise: { value: noiseTexture }, uTime: { value: 0 } };

/** The clouds repeat after this distance (m) and move along with the camera. */
const FIELD = 32000;
const wrap = (v: number, at: number) => v - FIELD * Math.round((v - at) / FIELD);

/** Dome with sun and thin high clouds, and white cumulus clouds in the scene. */
export class Sky {
  readonly dome: THREE.Mesh;
  readonly clouds = new THREE.Group();
  private puffs: THREE.InstancedMesh;
  private centers: { p: THREE.Vector3; size: number; tone: number }[] = [];
  private lastTurn = new THREE.Vector3(1e9, 0, 0);

  constructor() {
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(1000, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: skyUniforms,
        vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `${NOISE_GLSL} ${SKY_GLSL} uniform float uTime; varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir), c = skyColor(d);
            float s = max(dot(d, uSun), 0.0);
            // thin streaks high up
            if (d.y > 0.02) {
              vec2 p = d.xz / (d.y + 0.12) * 2.2 + uTime * 0.002;
              float n = vnoise(p * vec2(1.0, 2.6)) * 0.55 + vnoise(p * vec2(2.3, 6.1)) * 0.3 + vnoise(p * vec2(5.0, 14.0)) * 0.15;
              c = mix(c, vec3(1.0), smoothstep(0.55, 0.95, n) * 0.55 * smoothstep(0.03, 0.3, d.y));
            }
            c += vec3(1.0, 0.95, 0.8) * smoothstep(0.99955, 0.9998, s) * 6.0;
            gl_FragColor = vec4(c, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;

    // cumulus: soft balls of light, flat below, turned towards the camera
    const count = lowGraphics ? 40 : 95;
    for (let i = 0; i < count; i++) {
      const x = hash(i, 71) * FIELD, z = hash(i, 72) * FIELD, y = 2650 + hash(i, 73) * 450, big = 0.6 + hash(i, 74) * 0.9;
      const n = lowGraphics ? 7 : 12;
      for (let k = 0; k < n; k++) {
        const a = hash(i, 100 + k) * 6.28, r = Math.sqrt(hash(i, 130 + k)), size = (260 - 120 * r) * big;
        this.centers.push({ p: new THREE.Vector3(x + Math.cos(a) * r * 420 * big, y + (1 - r) * 110 * big * hash(i, 160 + k), z + Math.sin(a) * r * 240 * big), size, tone: 0.86 + 0.14 * (1 - r) });
      }
    }
    const el = document.createElement('canvas');
    el.width = el.height = 128;
    const c = el.getContext('2d')!;
    for (let k = 0; k < 26; k++) {
      const a = hash(k, 1) * 6.28, r = hash(k, 2) * 26, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r * 0.75, s = 18 + hash(k, 3) * 18, g = c.createRadialGradient(x, y, 0, x, y, s);
      g.addColorStop(0, 'rgba(255,255,255,0.32)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    }
    const map = new THREE.CanvasTexture(el);
    map.colorSpace = THREE.SRGBColorSpace;
    this.puffs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.85 }), this.centers.length);
    // darker underneath
    const uv = this.puffs.geometry.attributes.uv, col = new Float32Array(uv.count * 3);
    for (let i = 0; i < uv.count; i++) col.set(uv.getY(i) > 0.5 ? [1, 1, 1] : [0.72, 0.77, 0.85], i * 3);
    this.puffs.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
    (this.puffs.material as THREE.MeshBasicMaterial).vertexColors = true;
    this.puffs.frustumCulled = false;
    this.puffs.renderOrder = 5;
    this.clouds.add(this.puffs);
  }

  tint(cloud: number) {
    (this.puffs.material as THREE.MeshBasicMaterial).color.setHex(cloud);
  }

  update(camera: THREE.Vector3, time: number) {
    this.dome.position.copy(camera);
    skyUniforms.uTime.value = time;
    // the balls hardly turn: now and then is enough
    if (this.lastTurn.distanceToSquared(camera) < 60 * 60) return;
    this.lastTurn.copy(camera);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), look = new THREE.Matrix4(), tone = new THREE.Color();
    for (const c of this.centers) {
      c.p.x = wrap(c.p.x, camera.x);
      c.p.z = wrap(c.p.z, camera.z);
    }
    // far ones first
    this.centers.sort((a, b) => b.p.distanceToSquared(camera) - a.p.distanceToSquared(camera));
    this.centers.forEach(({ p, size, tone: t }, i) => {
      q.setFromRotationMatrix(look.lookAt(camera, p, up));
      // fade near ones out instead of flying through a sheet of paper
      const d = p.distanceTo(camera), near = Math.min(1, Math.max(0.001, (d - 150) / 350), Math.max(0.001, (FIELD / 2 - d) / 2500));
      this.puffs.setMatrixAt(i, m.compose(p, q, new THREE.Vector3(size * 1.9 * near, size * 1.25 * near, 1)));
      this.puffs.setColorAt(i, tone.setScalar(t));
    });
    this.puffs.instanceMatrix.needsUpdate = true;
    if (this.puffs.instanceColor) this.puffs.instanceColor.needsUpdate = true;
  }

  /** Small picture of the sky for reflections on lacquer and glass. */
  environment(renderer: THREE.WebGLRenderer) {
    const scene = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 24).rotateX(-Math.PI / 2).translate(0, -60, 0), new THREE.MeshBasicMaterial({ color: 0x5f7f42 }));
    const dome = new THREE.Mesh(this.dome.geometry, this.dome.material);
    dome.frustumCulled = false;
    dome.renderOrder = -10;
    scene.add(dome, ground);
    const texture = pmrem.fromScene(scene, 0.02, 1, 3000).texture;
    pmrem.dispose();
    ground.geometry.dispose();
    ground.material.dispose();
    return texture;
  }
}
