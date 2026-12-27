import * as THREE from 'three';
import { graphics, lowGraphics, renderer } from '../renderer';
import { loadTerrain, type Terrain } from './loadTerrain';
import { HAZE, Sky, SUN_DIR } from './sky';
import { TerrainView } from './terrainView';

/** Scene shared by menu, free camera and flight: terrain, sky, sun. */
export class World {
  readonly scene = new THREE.Scene();
  private sun = new THREE.DirectionalLight(0xffeccb, 3.1);
  private sky: Sky;

  private constructor(readonly terrain: Terrain, private view: TerrainView) {
    this.scene.fog = new THREE.Fog(HAZE, 2500, 17000);
    this.scene.background = HAZE;
    this.sky = new Sky(terrain.field.bounds);
    this.scene.environment = this.sky.environment(renderer);
    this.scene.environmentIntensity = 0.55;
    this.scene.add(this.sky.dome, this.sky.clouds, view.group, new THREE.HemisphereLight(0xcfe4ff, 0x66733f, 1.7), this.sun, this.sun.target);
    if (!lowGraphics) {
      this.sun.castShadow = true;
      const s = graphics === 'high' ? 2048 : 1024, cam = this.sun.shadow.camera;
      this.sun.shadow.mapSize.set(s, s);
      this.sun.shadow.bias = -0.0005;
      this.sun.shadow.normalBias = 0.05;
      [cam.left, cam.right, cam.top, cam.bottom, cam.near, cam.far] = graphics === 'high' ? [-60, 60, 60, -60, 1, 700] : [-28, 28, 28, -28, 1, 700];
    }
  }

  static async load(progress: (share: number) => void) {
    const terrain = await loadTerrain((s) => progress(s * 0.4));
    return new World(terrain, await TerrainView.create(terrain.field, terrain.runway, (s) => progress(0.4 + s * 0.6)));
  }

  /** Before each picture: detail for the camera, sky around it, sharp shadow around `focus`. */
  update(view: THREE.Camera, focus: THREE.Vector3) {
    const camera = view.position;
    this.view.update(camera, view.getWorldDirection(new THREE.Vector3()));
    this.sky.update(camera, performance.now() / 1000);
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(SUN_DIR, 350);
  }
}
