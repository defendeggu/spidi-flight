import * as THREE from 'three';
import type { Runway } from '@spidi-flight/shared';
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
  private trees: Trees;
  private houses: Houses;
  readonly airfields: Airfield[];

  constructor(private terrain: Terrain) {
    const { field, runways, cache } = terrain;
    this.tree = new Quadtree(field, cache);
    this.ground = new THREE.Mesh(this.tree.geometry, terrainMaterial(runways, cache, this.tree.origin));
    this.ground.frustumCulled = false;
    this.ground.receiveShadow = true;
    // the ground is the most expensive per pixel: last, so that trees, houses and hills hide what they cover
    this.ground.renderOrder = 1;
    this.trees = new Trees(field);
    this.houses = new Houses(field);
    this.airfields = runways.map((r, i) => new Airfield(field, r, i));
    this.group.add(this.ground, this.trees.group, this.houses.group, transmitter(field), ...this.airfields.map((a) => a.group), ...runways.map((r) => this.markers(r)));
  }

  /** White markers beside the grass runway (its mown stripes are part of the ground, see terrainMaterial.ts). */
  private markers(runway: Runway) {
    const { field } = this.terrain, { length, width } = runway.spec, marks: [number, number, number, number][] = [];
    for (let a = -length / 2; a <= length / 2 + 1; a += length / 12) for (const s of [-1, 1]) marks.push([a, (s * width) / 2, 6, 0.9]);
    for (const s of [-1, 1]) for (let k = -3; k <= 3; k++) marks.push([s * (length / 2 - 8), k * 5, 12, 1.8]);
    const box = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.12, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), marks.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -runway.spec.heading);
    marks.forEach(([a, c, l, w], i) => {
      const p = runway.world(a, c);
      box.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, field.heightAt(p.x, p.z) + 0.08, p.z), q, new THREE.Vector3(w, 1, l)));
    });
    box.receiveShadow = true;
    return box;
  }

  /** Before each picture (and each viewport): the pieces of ground for this camera. */
  update(camera: THREE.Camera, forward: THREE.Vector3) {
    this.tree.update(camera);
    this.ground.position.copy(this.tree.origin);
    this.trees.update(camera.position, forward);
    this.houses.update(camera.position, forward);
  }
}
