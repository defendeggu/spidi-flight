import * as THREE from 'three';
import { TRAINER } from '@spidi-flight/shared';
import { FlightCamera } from '../camera/flightCamera';
import { AircraftModel } from '../render/aircraftModel';
import type { World } from '../render/world';
import { graphics, renderer } from '../renderer';
import type { SurveyRoute } from './surveyRoute';
import { SurveyStats } from './surveyStats';

const UP = new THREE.Vector3(0, 1, 0);
/** the first seconds do not count: shaders are still being compiled */
const WARM = 2;
/** distance between the views (m) */
const GAP = 250;

/** Survey flight (?messflug=1): always the same route at full resolution, shows what the device manages. */
export class Survey {
  readonly el = document.createElement('div');
  readonly stats = new SurveyStats();
  private model = new AircraftModel(TRAINER);
  /** one per view (?ansichten=2 or 4): the same route, one behind the other */
  readonly views: { camera: THREE.PerspectiveCamera; focus: THREE.Vector3; wind: undefined }[];
  private cameras: FlightCamera[];
  private length: number;
  private way: number;
  private time = 0;
  private shown = -1;
  private skip = true;
  private device: string;
  private hidden = () => (this.skip = true);

  /** `start`: share of the route to begin at */
  constructor(private world: World, private route: SurveyRoute, count: number, start: number, private done: (report: string) => void) {
    this.length = route.curve.getLength();
    this.views = Array.from({ length: count }, () => ({ camera: new THREE.PerspectiveCamera(55, 1, 1.5, 160000), focus: new THREE.Vector3(), wind: undefined }));
    this.cameras = this.views.map((v) => new FlightCamera(v.camera, TRAINER, world.terrain.field));
    this.way = Math.max(0, Math.min(0.999, start)) * this.length;
    // only once: this question waits for the graphics card and would spoil the measurement
    const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    this.device = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) as string;
    this.el.className = 'debug survey';
    this.el.append(document.createElement('pre'));
    document.getElementById('app')!.append(this.el);
    document.addEventListener('visibilitychange', this.hidden);
    world.scene.add(this.model.root);
  }

  /** for loading ahead */
  get motions() {
    const v = this.route.curve.getTangentAt(this.way / this.length).multiplyScalar(this.route.speed);
    return this.views.map((_, i) => ({ pos: this.route.curve.getPointAt(Math.max(0, this.way - i * GAP) / this.length), vel: v }));
  }

  /** `ms`: true time since the last picture; `work`: computing time of the last picture */
  frame(dt: number, ms: number, work: number, ready: boolean) {
    const { cache } = this.world.terrain, { render } = renderer.info;
    // a hidden tab gets no pictures, that is not the fault of the game
    if (this.time > WARM && !this.skip) this.stats.add(ms, work, render.triangles, render.calls, cache.waiting, ready);
    this.skip = false;
    this.time += dt;
    this.way += this.route.speed * dt;
    if (this.way >= this.length) return this.done(this.report());
    const u = this.way / this.length, pos = this.route.curve.getPointAt(u), dir = this.route.curve.getTangentAt(u), next = this.route.curve.getTangentAt(Math.min(1, u + 200 / this.length));
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, pos.clone().add(dir), UP));
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.max(-0.9, Math.min(0.9, (dir.x * next.z - dir.z * next.x) * -3))));
    this.model.root.position.copy(pos);
    this.model.root.quaternion.copy(q);
    this.views.forEach((v, i) => {
      // the others look at the same landscape from a little further back
      const back = i ? this.route.curve.getPointAt(Math.max(0, u - (i * GAP) / this.length)) : pos;
      v.focus.copy(back);
      this.cameras[i].update(back, q, dir.clone().multiplyScalar(60), 'chase', { x: 0, y: 0 }, false, dt);
    });
    if (this.time - this.shown > 0.5) {
      this.shown = this.time;
      this.el.firstElementChild!.textContent = `Messflug ${this.route.name} ${Math.round(u * 100)} %\n${this.report()}`;
    }
  }

  report() {
    const r = this.stats.result(), s = this.stats, size = renderer.getDrawingBufferSize(new THREE.Vector2()), { cache } = this.world.terrain;
    // Chrome only
    const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize, mb = (v: number) => `${Math.round(v / 1048576)} MB`;
    return [
      `Strecke      ${this.route.name} (${Math.round(this.route.speed * 3.6)} km/h)`,
      `Bildrate     ${r.fps.toFixed(1)} Bilder/s (langsamstes 1 %: ${r.low.toFixed(1)})`,
      `Längstes     ${r.longest.toFixed(0)} ms, ${r.over50} von ${r.frames} Bildern über 50 ms`,
      `Rechenzeit   ${r.work.toFixed(1)} ms pro Bild, höchstens ${s.peak.toFixed(0)} ms`,
      `Höchstwerte  ${(s.triangles / 1000).toFixed(0)}k Dreiecke, ${s.calls} Aufrufe`,
      `Kacheln      ${cache.loaded} geladen, höchstens ${s.waiting} unterwegs, ${s.missing} Bilder ohne feinsten Boden`,
      `Speicher     ${mb(cache.bytes)} Kacheln auf der Grafikkarte${heap ? `, ${mb(heap)} JavaScript` : ''}`,
      `Grafik       ${{ low: 'Niedrig', medium: 'Mittel', high: 'Hoch' }[graphics]}, ${size.x} × ${size.y}${this.views.length > 1 ? `, ${this.views.length} Ansichten` : ''}`,
      `Gerät        ${this.device}`,
      `Version      ${__APP_VERSION__}`,
    ].join('\n');
  }

  dispose() {
    document.removeEventListener('visibilitychange', this.hidden);
    this.el.remove();
    this.model.root.removeFromParent();
    this.model.dispose();
  }
}
