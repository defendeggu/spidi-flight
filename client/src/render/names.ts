import * as THREE from 'three';
import type { HeightField } from '@spidi-flight/shared';
import { choose, letters, peakReach, townReach, type Flag, type NameData } from './nameLayout';

/**
 * Geography mode: little flags with the names of communities and mountains, always the same size on the screen, and
 * names of lakes and rivers written on the ground like on a map. The data comes from scripts/import-names.mjs.
 */

/** pixels of a font size in the picture of the letters, and of a cell of it */
const FONT = 52, CELL = 80, PAD = 13, COLS = 25;
const SHEET = 2048;
/** flags: font size, height of the plate, of the pole and margin beside the text (px) */
const TEXT = 13, PLATE = 19, POLE = 26, SIDE = 6;
/** how often the flags are chosen anew (s) and how fast they appear */
const RETHINK = 0.2, FADE = 5;
/** names on the ground are drawn in squares of this size (m) */
const BLOCK = 24000;

type Style = 'flag' | 'map';
const FONTS: Record<Style, string> = { flag: `bold ${FONT}px Verdana, Arial, sans-serif`, map: `italic bold ${FONT}px Georgia, "Times New Roman", serif` };

/** All letters in one picture: green the letter, red the letter with a seam around it. */
class Letters {
  readonly texture: THREE.CanvasTexture;
  private cells = new Map<string, { nr: number; width: number }>();
  private rows: number;

  constructor(texts: Record<Style, Iterable<string>>) {
    const el = document.createElement('canvas'), g = el.getContext('2d')!, all: [Style, string][] = [];
    for (const style of ['flag', 'map'] as const) for (const c of [...new Set([...texts[style]].join(''))].sort()) if (c !== ' ') all.push([style, c]);
    this.rows = Math.ceil(all.length / COLS);
    el.width = SHEET;
    el.height = this.rows * CELL;
    g.fillStyle = '#000';
    g.fillRect(0, 0, el.width, el.height);
    g.textBaseline = 'alphabetic';
    g.lineJoin = 'round';
    all.forEach(([style, c], nr) => {
      g.font = FONTS[style];
      const width = g.measureText(c).width, x = (nr % COLS) * CELL + (CELL - width) / 2, y = Math.floor(nr / COLS) * CELL + CELL * 0.69;
      g.save();
      g.beginPath();
      g.rect((nr % COLS) * CELL + 1, Math.floor(nr / COLS) * CELL + 1, CELL - 2, CELL - 2);
      g.clip();
      g.strokeStyle = '#f00';
      g.lineWidth = 7;
      if (style === 'map') g.strokeText(c, x, y);
      g.fillStyle = '#ff0';
      g.fillText(c, x, y);
      g.restore();
      this.cells.set(style + c, { nr, width: width / FONT });
    });
    for (const style of ['flag', 'map'] as const) {
      g.font = FONTS[style];
      this.cells.set(`${style} `, { nr: -1, width: g.measureText(' ').width / FONT });
    }
    this.texture = new THREE.CanvasTexture(el);
    this.texture.colorSpace = THREE.NoColorSpace;
    this.texture.anisotropy = 8;
    this.texture.flipY = false;
  }

  /** in font sizes */
  width = (style: Style, c: string) => this.cells.get(style + c)?.width ?? 0;

  /** Part of the picture: left, top, right, bottom; as wide as the letter and `PAD` on both sides. */
  uv(style: Style, c: string): [number, number, number, number] {
    const { nr, width } = this.cells.get(style + c)!, half = Math.min(CELL / 2, (width * FONT) / 2 + PAD), mid = (nr % COLS) * CELL + CELL / 2, y = Math.floor(nr / COLS) * CELL;
    return [(mid - half) / SHEET, y / (this.rows * CELL), (mid + half) / SHEET, (y + CELL) / (this.rows * CELL)];
  }
}

/** Draws in front of the ground and houses right beside it, but behind mountains and aircraft. */
const PULL = /* glsl */ `
  vec4 pulled(vec3 at, float share, float least) {
    vec3 way = cameraPosition - at;
    float far = length(way);
    vec4 p = projectionMatrix * viewMatrix * vec4(at, 1.0), q = projectionMatrix * viewMatrix * vec4(at + way * min(0.6, max(share, least / max(far, 1.0))), 1.0);
    p.z = q.z / q.w * p.w;
    return p;
  }`;

interface Mark extends Flag {
  text: string;
  at: THREE.Vector3;
  reach: number;
  peak: boolean;
  /** 0..1 */
  shown: number;
  wanted: boolean;
}
/** Per view of a splitscreen: which flags are up. */
interface View {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  up: Map<number, Mark>;
  next: number;
  last: number;
}
/** poles, plates and letters of all flags of a view */
const MOST = 1400;

export class Names {
  readonly group = new THREE.Group();
  private data: NameData | null = null;
  private asked = false;
  private letters: Letters | null = null;
  private views: View[] = [];
  private marks: Omit<Mark, 'x' | 'y' | 'score' | 'shown' | 'wanted'>[] = [];
  private fog = { value: 0 };

  /** `folders`: map modules, each with its own names */
  constructor(private field: HeightField, private folders: string[] = []) {
    this.group.visible = false;
  }

  /** The names are only loaded by those who want to see them. */
  private load() {
    if (this.asked) return;
    this.asked = true;
    const get = async (folder: string) => {
      const res = await fetch(`${folder}/names.json`);
      if (!res.ok) throw new Error(`Namen: HTTP ${res.status}`);
      return (await res.json()) as NameData;
    };
    // a module without names must not take those of the others away
    Promise.all([get(''), ...this.folders.map((f) => get(f).catch((): NameData => ({ towns: [], peaks: [], waters: [] })))]).then((all) => this.build({ towns: all.flatMap((d) => d.towns), peaks: all.flatMap((d) => d.peaks), waters: all.flatMap((d) => d.waters) }), (e: unknown) => {
      console.warn(e);
      // try again later
      setTimeout(() => (this.asked = false), 10_000);
    });
  }

  private build(data: NameData) {
    const text = (p: NameData['peaks'][number]) => `${p[0]} ${p[4]}`;
    const l = (this.letters = new Letters({ flag: [...data.towns.map((t) => t[0]), ...data.peaks.map(text)], map: data.waters.map((w) => w[0]) }));
    const width = (s: string) => Math.ceil([...s].reduce((w, c) => w + l.width('flag', c), 0) * TEXT) + SIDE * 2 + PLATE * 0.35;
    this.marks = [
      ...data.towns.map((t) => ({ text: t[0], at: new THREE.Vector3(t[1], t[3] + 12, t[2]), reach: townReach(t[4]), peak: false, width: width(t[0]) })),
      ...data.peaks.map((p) => ({ text: text(p), at: new THREE.Vector3(p[1], p[3] + 4, p[2]), reach: peakReach(p[5]), peak: true, width: width(text(p)) })),
    ];
    this.data = data;
    this.group.add(...this.ground(data));
  }

  /** Lakes and rivers: every name twice, for readers on both sides; the shader shows the one that is not upside down. */
  private ground({ waters }: NameData) {
    const l = this.letters!, blocks = new Map<string, { pos: number[]; uv: number[]; dir: number[]; mid: number[]; kind: number[]; index: number[] }>();
    for (const w of waters) {
      const line = w[3], n = line.length / 4, m = Math.floor(n / 2) * 4, key = `${Math.floor(line[m] / BLOCK)}:${Math.floor(line[m + 1] / BLOCK)}`;
      if (!blocks.has(key)) blocks.set(key, { pos: [], uv: [], dir: [], mid: [], kind: [], index: [] });
      const b = blocks.get(key)!, dx = line[n * 4 - 4] - line[0], dz = line[n * 4 - 3] - line[1], d = Math.hypot(dx, dz) || 1;
      for (const back of [false, true]) for (const { char, corners } of letters(w, (c) => l.width('map', c), { pad: PAD / FONT, height: CELL / FONT }, back)) {
        const [u0, v0, u1, v1] = l.uv('map', char), i = b.pos.length / 3, s = back ? -1 : 1;
        b.pos.push(...corners);
        b.uv.push(u0, v0, u1, v0, u0, v1, u1, v1);
        for (let k = 0; k < 4; k++) {
          b.dir.push((dx / d) * s, (dz / d) * s);
          b.mid.push(line[m], (line[m + 2] + line[m + 3]) / 2, line[m + 1], w[2]);
          b.kind.push(w[1]);
        }
        b.index.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
      }
    }
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uSheet: { value: l.texture }, uFog: this.fog },
      vertexShader: /* glsl */ `
        attribute vec2 aDir; attribute vec4 aMid; attribute float aKind;
        uniform float uFog; varying vec2 vUv; varying float vSee; varying float vKind;
        ${PULL}
        void main() {
          vec3 way = aMid.xyz - cameraPosition;
          float far = length(way), side = dot(aDir, normalize(vec2(-way.z, way.x) + 1e-5));
          // apparent height of the letters: lying flat they get narrow long before they get small
          float high = aMid.w / far, flat_ = high * max(0.0, -way.y) / far;
          vSee = smoothstep(0.03, 0.2, side) * smoothstep(0.007, 0.012, high) * smoothstep(0.0016, 0.0036, flat_) * exp(-uFog * uFog * far * far);
          vUv = uv; vKind = aKind;
          gl_Position = vSee > 0.004 ? pulled(position, 0.025, 5.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uSheet; varying vec2 vUv; varying float vSee; varying float vKind;
        void main() {
          vec2 t = texture2D(uSheet, vUv).rg;
          float ink = smoothstep(0.35, 0.65, t.g), seam = smoothstep(0.2, 0.7, t.r);
          // on dark water light letters, on land the blue of the map with a light seam
          vec3 c = vKind < 0.5 ? mix(vec3(0.02, 0.13, 0.30), vec3(0.80, 0.93, 1.0), ink) : mix(vec3(0.93, 0.97, 1.0), vec3(0.02, 0.27, 0.62), ink);
          float a = max(ink, seam * (vKind < 0.5 ? 0.35 : 0.7)) * vSee;
          if (a < 0.01) discard;
          gl_FragColor = vec4(c, a);
        }`,
    });
    return [...blocks.values()].map((b) => {
      const g = new THREE.BufferGeometry(), set = (name: string, list: number[], size: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
      set('position', b.pos, 3);
      set('uv', b.uv, 2);
      set('aDir', b.dir, 2);
      set('aMid', b.mid, 4);
      set('aKind', b.kind, 1);
      g.setIndex(b.index);
      const mesh = new THREE.Mesh(g, material);
      mesh.renderOrder = 4;
      return mesh;
    });
  }

  private view(nr: number): View {
    if (this.views[nr]) return this.views[nr];
    const g = new THREE.InstancedBufferGeometry(), own = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(MOST * size), size).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    g.setAttribute('aAt', own(3));
    g.setAttribute('aBox', own(4));
    g.setAttribute('aUv', own(4));
    g.setAttribute('aLook', own(2));
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uSheet: { value: this.letters!.texture }, uSize: { value: new THREE.Vector2(1, 1) } },
      vertexShader: /* glsl */ `
        attribute vec3 aAt; attribute vec4 aBox; attribute vec4 aUv; attribute vec2 aLook;
        uniform vec2 uSize; varying vec2 vUv; varying vec2 vIn; varying vec2 vBox; varying vec2 vLook;
        ${PULL}
        void main() {
          vIn = position.xy; vBox = aBox.zw; vLook = aLook;
          vUv = vec2(mix(aUv.x, aUv.z, position.x), mix(aUv.w, aUv.y, position.y));
          vec4 p = pulled(aAt, 0.08, 40.0);
          // whole pixels keep the letters sharp
          vec2 foot = floor((p.xy / p.w * 0.5 + 0.5) * uSize + 0.5) + aBox.xy + position.xy * aBox.zw;
          gl_Position = vec4((foot / uSize * 2.0 - 1.0) * p.w, p.zw);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uSheet; varying vec2 vUv; varying vec2 vIn; varying vec2 vBox; varying vec2 vLook;
        void main() {
          // 0, 1: plate of a community, of a mountain · 2: pole · 3: letter
          vec4 c = vec4(0.07, 0.10, 0.18, 1.0);
          if (vLook.x < 1.5) {
            vec2 p = vIn * vBox;
            // swallowtail at the free end
            float in_ = min(min(p.y, vBox.y - p.y), vBox.x - p.x - (0.5 - abs(vIn.y - 0.5)) * vBox.y * 0.6);
            if (in_ < 0.0) discard;
            c.rgb = in_ < 1.2 ? c.rgb : vLook.x < 0.5 ? vec3(0.98, 0.99, 1.0) : vec3(1.0, 0.80, 0.10);
          } else if (vLook.x > 2.5) c.a = smoothstep(0.25, 0.7, texture2D(uSheet, vUv).g);
          c.a *= vLook.y;
          if (c.a < 0.02) discard;
          gl_FragColor = c;
        }`,
    });
    const mesh = new THREE.Mesh(g, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    this.group.add(mesh);
    return (this.views[nr] = { mesh, up: new Map(), next: 0, last: 0 });
  }

  /** Is the way from the camera to a place free of mountains? */
  private free(from: THREE.Vector3, to: THREE.Vector3) {
    const far = from.distanceTo(to), n = Math.min(60, Math.ceil(far / 250));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (t * far > far - 150) break;
      if (this.field.groundAt(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t) > from.y + (to.y - from.y) * t + 8) return false;
    }
    return true;
  }

  private think(v: View, camera: THREE.PerspectiveCamera, width: number, height: number) {
    const eye = camera.position, p = new THREE.Vector3(), list: (Mark & { nr: number })[] = [];
    this.marks.forEach((m, nr) => {
      const far = eye.distanceTo(m.at);
      if (far > m.reach || far < 120) return;
      p.copy(m.at).applyMatrix4(camera.matrixWorldInverse);
      if (p.z > -1) return;
      p.applyMatrix4(camera.projectionMatrix);
      if (p.x < -1.15 || p.x > 1.02 || p.y < -1 || p.y > 1.02) return;
      // what is up stays up, unless something clearly more important comes
      list.push({ ...m, nr, x: (p.x * 0.5 + 0.5) * width, y: (0.5 - p.y * 0.5) * height, score: (m.reach / far) * (v.up.get(nr)?.wanted ? 1.5 : 1), shown: 0, wanted: true });
    });
    v.up.forEach((m) => (m.wanted = false));
    for (const m of choose(list, Math.round(Math.min(36, 6 + (width * height) / 22000)), PLATE, (f) => this.free(eye, f.at))) {
      const old = v.up.get(m.nr);
      if (old) old.wanted = true;
      else v.up.set(m.nr, m);
    }
  }

  private draw({ mesh, up }: View) {
    const l = this.letters!, a = mesh.geometry.attributes as Record<string, THREE.InstancedBufferAttribute>, still = Math.ceil(POLE);
    let n = 0;
    const put = (m: Mark, look: number, x: number, y: number, w: number, h: number, uv: number[] = [0, 0, 0, 0]) => {
      if (n >= MOST) return;
      a.aAt.setXYZ(n, m.at.x, m.at.y, m.at.z);
      a.aBox.setXYZW(n, x, y, w, h);
      a.aUv.setXYZW(n, uv[0], uv[1], uv[2], uv[3]);
      a.aLook.setXY(n++, look, m.shown);
    };
    // the least important first, so that the others lie on top
    for (const m of [...up.values()].sort((p, q) => p.score - q.score)) {
      put(m, 2, -1, 0, 2, still + PLATE);
      put(m, m.peak ? 1 : 0, 0, still, m.width, PLATE);
      let x = SIDE;
      const k = TEXT / FONT, h = CELL * k;
      for (const c of m.text) {
        const w = l.width('flag', c) * TEXT;
        // the base line lies at 69 % of a cell
        if (c !== ' ') {
          const uv = l.uv('flag', c), wide = (uv[2] - uv[0]) * SHEET * k;
          put(m, 3, x + w / 2 - wide / 2, still + 5 - h * 0.31, wide, h, uv);
        }
        x += w;
      }
    }
    mesh.geometry.instanceCount = n;
    for (const k of ['aAt', 'aBox', 'aUv', 'aLook']) {
      a[k].clearUpdateRanges();
      a[k].addUpdateRange(0, n * a[k].itemSize);
      a[k].needsUpdate = true;
    }
  }

  /** Before each view; `size` of the view (px), null: no names here. */
  update(camera: THREE.PerspectiveCamera, size: { w: number; h: number } | null, nr: number, seconds: number, fog: number) {
    this.group.visible = size !== null;
    if (!size) return;
    this.load();
    if (!this.data) return;
    this.fog.value = fog;
    const v = this.view(nr), dt = Math.min(0.1, Math.max(0, seconds - v.last));
    v.last = seconds;
    this.views.forEach((o) => (o.mesh.visible = o === v));
    v.mesh.material.uniforms.uSize.value.set(size.w, size.h);
    camera.updateMatrixWorld();
    if (seconds >= v.next || seconds < v.next - 5) {
      v.next = seconds + RETHINK;
      this.think(v, camera, size.w, size.h);
    }
    let moved = false;
    v.up.forEach((m, k) => {
      const to = THREE.MathUtils.clamp(m.shown + (m.wanted ? dt : -dt) * FADE, 0, 1);
      if (to !== m.shown || m.shown === 0) moved = true;
      m.shown = to;
      if (!m.wanted && to === 0) v.up.delete(k);
    });
    if (moved) this.draw(v);
  }
}
