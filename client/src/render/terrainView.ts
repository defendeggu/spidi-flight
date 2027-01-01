import * as THREE from 'three';
import { TOWER, type Runway } from '@spidi-flight/shared';
import type { Terrain } from './loadTerrain';
import { Houses } from './houses';
import { Airfield, transmitter } from './landmarks';
import { Quadtree } from './quadtree';
import { terrainMaterial } from './terrainMaterial';
import { Trees } from './trees';

/** Ground, trees and runway markers, following the camera. */
export class TerrainView {
  readonly group = new THREE.Group();
  readonly tree: Quadtree;
  private ground: THREE.Mesh;
  /** trees and houses per view of a splitscreen */
  private views: { trees: Trees; houses: Houses }[] = [];
  /** null: not built yet, its ground was never near */
  private fields: (Airfield | null)[];
  private tower = false;
  private paint: ReturnType<typeof terrainMaterial>;

  constructor(private terrain: Terrain) {
    const { field, runways, cache } = terrain;
    this.tree = new Quadtree(field, cache);
    this.paint = terrainMaterial(cache, this.tree.origin);
    this.ground = new THREE.Mesh(this.tree.geometry, this.paint.mat);
    this.ground.frustumCulled = false;
    this.ground.receiveShadow = true;
    // the ground is the most expensive per pixel: last, so that trees, houses and hills hide what they cover
    this.ground.renderOrder = 1;
    this.fields = runways.map(() => null);
    this.group.add(this.ground, ...runways.filter((r) => !r.pad).map((r) => this.markers(r)));
  }

  /** Buildings stand on the finest ground: they are made once it is there. */
  private build(camera: THREE.Vector3) {
    const { field, runways } = this.terrain, near = (p: { x: number; z: number }, r: number) => Math.hypot(p.x - camera.x, p.z - camera.z) < 12000 && field.ready(p.x, p.z, r);
    if (!this.tower && near(TOWER, 20)) {
      this.tower = true;
      this.group.add(transmitter(field));
    }
    runways.forEach((r, i) => {
      if (this.fields[i] || !near(r.spec, r.reach + 60)) return;
      this.fields[i] = new Airfield(field, r, i);
      this.group.add(this.fields[i]!.group);
    });
  }

  get airfields() {
    return this.fields.filter((a) => a !== null);
  }

  /** White markers beside a grass runway, lamps beside asphalt (the runway itself is part of the ground, see terrainMaterial.ts). */
  private markers(runway: Runway) {
    const { field } = this.terrain, { length, width, surface } = runway.spec, hard = surface === 'asphalt', marks: [number, number, number, number][] = [];
    for (let a = -length / 2; a <= length / 2 + 1; a += hard ? length / Math.round(length / 60) : length / 12) for (const s of [-1, 1]) marks.push(hard ? [a, s * (width / 2 + 1.5), 0.4, 0.4] : [a, (s * width) / 2, 6, 0.9]);
    if (!hard) for (const s of [-1, 1]) for (let k = -3; k <= 3; k++) marks.push([s * (length / 2 - 8), k * 5, 12, 1.8]);
    const box = new THREE.InstancedMesh(new THREE.BoxGeometry(1, hard ? 0.5 : 0.12, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), marks.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -runway.spec.heading);
    marks.forEach(([a, c, l, w], i) => {
      const p = runway.world(a, c);
      box.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, field.heightAt(p.x, p.z) + 0.08, p.z), q, new THREE.Vector3(w, 1, l)));
    });
    box.receiveShadow = true;
    return box;
  }

  /** Number of views from now on: the others give their trees and houses back. */
  only(n: number) {
    this.views.forEach((v, i) => {
      if (i < n) return;
      v.trees.forget();
      v.houses.forget();
    });
  }

  /** Before each picture (and each viewport): the pieces of ground for this camera. */
  update(camera: THREE.Camera, forward: THREE.Vector3, view = 0) {
    const { field } = this.terrain, first = this.views[0];
    if (!this.views[view]) {
      this.views[view] = { trees: new Trees(field, first?.trees), houses: new Houses(field, this.terrain.real, first?.houses) };
      this.group.add(this.views[view].trees.group, this.views[view].houses.group);
    }
    this.views.forEach((v, i) => (v.trees.group.visible = v.houses.group.visible = i === view));
    const { trees, houses } = this.views[view];
    this.build(camera.position);
    this.paint.near(this.terrain.runways, camera.position);
    this.tree.update(camera);
    this.ground.position.copy(this.tree.origin);
    trees.update(camera.position, forward);
    houses.update(camera.position, forward);
  }
}
