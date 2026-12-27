import * as THREE from 'three';
import { graphics, lowGraphics, renderer } from '../renderer';
import { startState, TRAINER, vec3, type Vec3 } from '@spidi-flight/shared';
import { loadAround, loadTerrain, PHYSICS_REACH, type Terrain } from './loadTerrain';
import { DAY_TIMES, HAZE, setLight, Sky, SUN_DIR } from './sky';
import type { DayTime } from '../ui/prefs';
import { TerrainView } from './terrainView';

const CALM = vec3();

/** Scene shared by menu, free camera and flight: terrain, sky, sun. */
export class World {
  readonly scene = new THREE.Scene();
  private sun = new THREE.DirectionalLight(0xffeccb, 3.1);
  private sky: Sky;
  private ambient = new THREE.HemisphereLight(0xcfe4ff, 0x66733f, 1.7);
  private day: DayTime | null = null;

  private constructor(readonly terrain: Terrain, readonly view: TerrainView) {
    this.scene.fog = new THREE.FogExp2(HAZE, 1 / 46000);
    this.scene.background = HAZE;
    this.sky = new Sky();
    this.scene.environmentIntensity = 0.55;
    this.scene.add(this.sky.dome, this.sky.clouds, view.group, this.ambient, this.sun, this.sun.target);
    if (!lowGraphics) {
      this.sun.castShadow = true;
      const s = graphics === 'high' ? 2048 : 1024, cam = this.sun.shadow.camera;
      this.sun.shadow.mapSize.set(s, s);
      this.sun.shadow.bias = -0.0005;
      this.sun.shadow.normalBias = 0.05;
      [cam.left, cam.right, cam.top, cam.bottom, cam.near, cam.far] = graphics === 'high' ? [-60, 60, 60, -60, 1, 700] : [-28, 28, 28, -28, 1, 700];
    }
  }

  setTime(day: DayTime) {
    if (this.day === day) return;
    this.day = day;
    const l = DAY_TIMES[day];
    setLight(l);
    this.sun.color.setHex(l.colour);
    this.sun.intensity = l.strength;
    this.ambient.intensity = l.sky;
    (this.scene.fog as THREE.FogExp2).color.copy(HAZE);
    this.sky.tint(l.cloud);
    this.scene.environment?.dispose();
    this.scene.environment = this.sky.environment(renderer);
  }

  static async load(progress: (share: number) => void) {
    const terrain = await loadTerrain(), { field, runways } = terrain, lake = startState(TRAINER, 'air', field, runways[0]).pos;
    await loadAround(terrain, [runways[0].spec, lake], progress);
    return new World(terrain, new TerrainView(terrain));
  }

  /** Once per picture: loads tiles, ahead of the aircraft too. True when the physics has all it needs. */
  stream(places: { pos: { x: number; z: number }; vel: { x: number; z: number } }[]) {
    const { field, cache } = this.terrain;
    for (const { pos, vel } of places) for (const t of [0, 5, 10, 16]) for (const [k, i] of field.finest(pos.x + vel.x * t, pos.z + vel.z * t, PHYSICS_REACH)) cache.want(k, i, t ? 0.3 + t * 0.05 : -1);
    cache.update();
    return places.every(({ pos }) => field.ready(pos.x, pos.z, PHYSICS_REACH));
  }

  /** Before each picture: detail for the camera, sky around it, sharp shadow around `focus`. */
  update(view: THREE.Camera, focus: THREE.Vector3, wind: Vec3 = CALM, nr = 0) {
    const camera = view.position;
    this.view.update(view, view.getWorldDirection(new THREE.Vector3()), nr);
    const time = performance.now() / 1000;
    this.sky.update(camera, time);
    for (const a of this.view.airfields) a.update(wind, time);
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(SUN_DIR, 350);
  }
}
