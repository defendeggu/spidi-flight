import * as THREE from 'three';
import { graphics, lowGraphics } from '../renderer';
import { WINDOWS } from './houseLook';
import { fileUrl } from './tileCache';
import type { ModelJob, ModelResult } from './realHouses.worker';

/** the real models are shown this near (m, to the middle of a patch); further away the simple houses do */
export const MODEL_REACH = graphics === 'high' ? 1700 : lowGraphics ? 650 : 1200;

export interface Model {
  geometry: THREE.BufferGeometry;
  x: number;
  z: number;
}

/** Real models (swissBUILDINGS3D) of the towns that have them, per tile and patch; shared by all views. */
export class RealHouses {
  readonly material = facades();
  private tiles = new Map<number, Map<string, Model> | 'loading' | 'failed'>();
  private worker: Worker | null = null;

  /** `files`: tile → file */
  constructor(private files: Record<number, string>) {}

  has(tile: number) {
    return !!this.files[tile];
  }

  /** The models of a tile; orders them if they are missing. `x`, `z`: corner of the tile. */
  get(tile: number, x: number, z: number, patch: number): Map<string, Model> | null {
    const t = this.tiles.get(tile);
    if (t instanceof Map) return t;
    if (t || !this.files[tile]) return null;
    this.tiles.set(tile, 'loading');
    if (!this.worker) {
      this.worker = new Worker(new URL('./realHouses.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<ModelResult>) => this.store(e.data);
    }
    this.worker.postMessage({ tile, x, z, patch, url: fileUrl('landuse', this.files[tile]) } satisfies ModelJob);
    return null;
  }

  private store({ tile, patches, error }: ModelResult) {
    // dropped while it was loading
    if (!this.tiles.has(tile)) return;
    if (error) {
      // the simple houses stay
      console.warn(`Gebäudemodelle: ${error}`);
      this.tiles.set(tile, 'failed');
      return;
    }
    this.tiles.set(tile, new Map(patches.map((p) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p.position, 3));
      g.setAttribute('color', new THREE.BufferAttribute(p.colour, 4, true));
      g.setAttribute('aWall', new THREE.BufferAttribute(p.wall, 4));
      g.computeBoundingSphere();
      return [p.key, { geometry: g, x: p.x, z: p.z }];
    })));
  }

  /** Forgets the tiles nobody needs. */
  keep(needed: (tile: number) => boolean) {
    for (const [tile, t] of this.tiles) {
      if (needed(tile)) continue;
      if (t instanceof Map) for (const m of t.values()) m.geometry.dispose();
      this.tiles.delete(tile);
    }
  }
}

function facades() {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aWall; varying vec4 vWall;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = aWall;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vWall;${WINDOWS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float fine = 1.0 - smoothstep(0.25, 0.9, fwidth(vWall.x));
        if (vWall.y > 0.5) diffuseColor.rgb = windows(diffuseColor.rgb, vWall.x, vWall.z, vWall.y, vWall.w, fine);`);
  };
  return mat;
}
