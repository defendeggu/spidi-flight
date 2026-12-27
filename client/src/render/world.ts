import * as THREE from 'three';
import { graphics, lowGraphics } from '../renderer';
import { loadTerrain, type Terrain } from './loadTerrain';
import { TerrainView } from './terrainView';

const HAZE = 0xbcd8ee;

/** Scene shared by menu, free camera and flight: terrain, sky, sun. */
export class World {
  readonly scene = new THREE.Scene();
  private sun = new THREE.DirectionalLight(0xfff1d8, 2.6);
  private sky: THREE.Mesh;

  private constructor(readonly terrain: Terrain, private view: TerrainView) {
    this.scene.fog = new THREE.Fog(HAZE, 3500, 15000);
    this.scene.background = new THREE.Color(HAZE);
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(10000, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        uniforms: { low: { value: new THREE.Color(HAZE) }, high: { value: new THREE.Color(0x3d86d0) } },
        vertexShader: 'varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 low; uniform vec3 high; varying float h;
          void main() {
            gl_FragColor = vec4(mix(low, high, smoothstep(0.0, 0.55, h)), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky, view.group, new THREE.HemisphereLight(0xd8ecff, 0x6f7f55, 1.5), this.sun, this.sun.target);
    if (!lowGraphics) {
      this.sun.castShadow = true;
      const s = graphics === 'high' ? 2048 : 1024, cam = this.sun.shadow.camera;
      this.sun.shadow.mapSize.set(s, s);
      this.sun.shadow.bias = -0.0005;
      this.sun.shadow.normalBias = 0.05;
      [cam.left, cam.right, cam.top, cam.bottom, cam.near, cam.far] = [-16, 16, 16, -16, 1, 700];
    }
  }

  static async load(progress: (share: number) => void) {
    const terrain = await loadTerrain((s) => progress(s * 0.4));
    return new World(terrain, await TerrainView.create(terrain.field, terrain.runway, (s) => progress(0.4 + s * 0.6)));
  }

  /** Before each picture: detail for the camera, sky around it, sharp shadow around `focus`. */
  update(camera: THREE.Vector3, focus: THREE.Vector3) {
    this.view.update(camera);
    this.sky.position.copy(camera);
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).add(new THREE.Vector3(150, 300, 170));
  }
}
