import * as THREE from 'three';
import { graphics, lowGraphics, renderer } from '../renderer';
import { FOG_DEEP, FOG_TOP, startState, TRAINER, vec3, type Vec3, type Weather } from '@spidi-flight/shared';
import { keepAround, loadAround, loadTerrain, PHYSICS_REACH, type Terrain } from './loadTerrain';
import { Sights } from './lucerne';
import { Names } from './names';
import { Paddock } from './paddock';
import { DAY_TIMES, FogSea, HAZE, LOOKS, setGloom, setLight, Sky, SUN_DIR } from './sky';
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
  private weather: Weather['id'] = 'fair';
  private sea = new FogSea();
  private sights: Sights;
  private paddock: Paddock;
  private names: Names;

  private constructor(readonly terrain: Terrain, readonly view: TerrainView) {
    this.scene.fog = new THREE.FogExp2(HAZE, 1 / 46000);
    this.scene.background = HAZE;
    this.sky = new Sky();
    this.scene.environmentIntensity = 0.55;
    this.sights = new Sights(terrain.field);
    this.paddock = new Paddock(terrain.field);
    this.names = new Names(terrain.field, terrain.modules.map((m) => m.folder));
    this.scene.add(this.names.group, this.sea.group, this.sights.group, this.paddock.group, this.sky.dome, this.sky.clouds, view.group, this.ambient, this.sun, this.sun.target);
    if (!lowGraphics) {
      this.sun.castShadow = true;
      const s = graphics === 'high' ? 2048 : 1024, cam = this.sun.shadow.camera;
      this.sun.shadow.mapSize.set(s, s);
      this.sun.shadow.bias = -0.0005;
      this.sun.shadow.normalBias = 0.05;
      [cam.left, cam.right, cam.top, cam.bottom, cam.near, cam.far] = graphics === 'high' ? [-60, 60, 60, -60, 1, 700] : [-28, 28, 28, -28, 1, 700];
    }
  }

  setTime(day: DayTime, weather: Weather['id'] = 'fair') {
    if (this.day === day && this.weather === weather) return;
    this.day = day;
    this.weather = weather;
    const l = DAY_TIMES[day];
    setLight(l, weather);
    this.sky.weather(weather);
    this.sea.group.visible = weather === 'fog';
    this.sun.color.setHex(l.colour);
    this.sun.intensity = l.strength;
    this.ambient.intensity = l.sky;
    this.air(FOG_TOP + 500);
    this.sky.tint(l.cloud);
    this.scene.environment?.dispose();
    this.scene.environment = this.sky.environment(renderer);
  }

  /** Sight and light at the height of a camera: bright above the sea of fog, white inside, grey below. */
  private air(height: number) {
    const l = DAY_TIMES[this.day ?? 'noon'], fog = this.scene.fog as THREE.FogExp2, smooth = (a: number, b: number) => THREE.MathUtils.smoothstep(height, a, b);
    const low = this.weather === 'fog' ? 1 - smooth(FOG_TOP - FOG_DEEP * 0.6, FOG_TOP + 25) : 0, inside = low * smooth(FOG_TOP - FOG_DEEP, FOG_TOP - FOG_DEEP + 50);
    setGloom(low);
    // blended by the distance one can see, which is what the eye notices
    const far = 1 / LOOKS[this.weather].density, below = 5200;
    fog.density = 1 / (Math.exp(Math.log(far) * (1 - low) + Math.log(below) * low) * (1 - inside) + 130 * inside);
    fog.color.copy(HAZE);
    this.sun.intensity = l.strength * (1 - 0.85 * low);
    this.ambient.intensity = l.sky * (1 + 0.35 * low);
  }

  /** `home`: runway of the first flight */
  static async load(progress: (share: number) => void, home: string) {
    const terrain = await loadTerrain(), { field, runways } = terrain, lake = startState(TRAINER, 'air', field, runways[0]).pos;
    await loadAround(terrain, [(runways.find((r) => r.spec.id === home) ?? runways[0]).spec, ...(home === 'air' || home === 'water' ? [lake] : [])], progress);
    return new World(terrain, new TerrainView(terrain));
  }

  /** Once per picture: loads tiles, ahead of the aircraft too. True when the physics has all it needs. */
  stream(places: { pos: { x: number; z: number }; vel: { x: number; z: number } }[]) {
    const { field, cache } = this.terrain;
    for (const { pos, vel } of places) for (const t of [0, 5, 10, 16]) for (const [k, i] of field.finest(pos.x + vel.x * t, pos.z + vel.z * t, PHYSICS_REACH)) cache.want(k, i, t ? 0.3 + t * 0.05 : -1);
    keepAround(this.terrain, places.map((p) => p.pos));
    cache.update();
    return places.every(({ pos }) => field.ready(pos.x, pos.z, PHYSICS_REACH));
  }

  /** Before each picture: detail for the camera, sky around it, sharp shadow around `focus`. `names`: size of the view (px) if it shows the names of the geography mode. */
  update(view: THREE.PerspectiveCamera, focus: THREE.Vector3, wind: Vec3 = CALM, nr = 0, seconds = performance.now() / 1000, names: { w: number; h: number } | null = null) {
    const camera = view.position;
    this.view.update(view, view.getWorldDirection(new THREE.Vector3()), nr);
    const time = performance.now() / 1000;
    this.sky.update(camera, time);
    this.air(camera.y);
    if (this.weather === 'fog') this.sea.update(camera);
    this.sights.update(camera, seconds);
    this.paddock.update(camera, time);
    this.names.update(view, names, nr, time, (this.scene.fog as THREE.FogExp2).density);
    for (const a of this.view.airfields) a.update(wind, time);
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(SUN_DIR, 350);
  }
}
