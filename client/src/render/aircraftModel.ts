import * as THREE from 'three';
import { LIVERIES, type AircraftSpec, type FlightState, type Controls } from '@spidi-flight/shared';
import { turnedBody, wing as wingPart, type Rib } from './loft';
import { LOOKS, type Leg, type Look } from './looks';
import { BuiltModel, canvas, keep, type Pt, type Swap } from './skin';
import { buildFin, buildStab, buildWing } from './wings';

/** Colours of these aircraft that a livery replaces: base, stripe, second. The others are painted like the real ones. */
const REPAINT: Record<string, Record<string, 'base' | 'stripe' | 'second'>> = {
  trainer: { '#fbfbf7': 'base', '#ffffff': 'base', '#ff3b3b': 'stripe', '#1b3f86': 'second' },
  glider: { '#fbfbf7': 'base', '#ffffff': 'base', '#ff3b3b': 'stripe', '#1b3f86': 'second' },
  aerobat: { '#ffd21f': 'base', '#ff3b3b': 'stripe', '#123a6b': 'second' },
};
/** Can this aircraft wear a livery? */
export const canRepaint = (id: string) => id in REPAINT;

/** What a picture needs to know of the state. */
export type Shown = Pick<FlightState, 'flaps' | 'crashed' | 'power' | 'gear'>;

/** Twisted propeller blade along x: steep at the hub, flat at the tip; black with a small yellow tip. */
export function propBlade(r: number, wide: number, sweep = 0, color = '#17191d') {
  const ribs: Rib[] = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8, chord = wide * (0.42 + 1.75 * t - 1.6 * t * t) * (t > 0.95 ? 0.55 : 1);
    return { at: r * (0.1 + 0.9 * t), le: -chord * 0.45 + sweep * t * t, chord, thick: 0.18 - 0.11 * t, y: 0 };
  });
  const w = wingPart(ribs, 0, 1, 0.03), dark = new THREE.Color(color), tip = new THREE.Color('#d9b430');
  return [w.upper, w.lower].map((g) => {
    const q = g.attributes.position, col = new Float32Array(q.count * 3);
    for (let v = 0; v < q.count; v++) {
      const x = q.getX(v), a = 1.05 - 0.72 * (x / r), y = q.getY(v), z = q.getZ(v), c = x > r * 0.93 ? tip : dark;
      q.setXYZ(v, x, z * Math.cos(a) - y * Math.sin(a), z * Math.sin(a) + y * Math.cos(a));
      col.set([c.r, c.g, c.b], v * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  });
}
/** The shimmer of a turning propeller or rotor. */
export function blurDisc(r: number, blades: number, hub = 0.1, strength = 1) {
  const map = canvas(256, 256, (c) => {
    const g = c.createRadialGradient(128, 128, 0, 128, 128, 127), a = (v: number) => `rgba(28,31,37,${v * strength})`;
    g.addColorStop(0, a(0.55));
    g.addColorStop(hub, a(0.4));
    g.addColorStop(0.55, a(0.2));
    g.addColorStop(0.92, a(0.12));
    g.addColorStop(0.94, `rgba(205,175,80,${0.16 * strength})`);
    g.addColorStop(0.985, `rgba(205,175,80,${0.1 * strength})`);
    g.addColorStop(1, 'rgba(205,175,80,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
    // soft shadows of the blades standing in the light
    c.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < blades * 2; i++) {
      c.fillStyle = `rgba(18,20,25,${0.12 * strength})`;
      c.beginPath();
      c.moveTo(128, 128);
      c.arc(128, 128, 128, (i / blades) * Math.PI, (i / blades) * Math.PI + 0.32);
      c.fill();
    }
  });
  return new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
}

/** Light aircraft, built from the drawings in looks.ts: lofted fuselage with cut-out windows, wings with moving surfaces, painted textures. */
export class AircraftModel extends BuiltModel {
  private prop = new THREE.Group();
  private disc: THREE.Mesh | null = null;
  private blades = new THREE.Group();
  private ailerons: THREE.Object3D[] = [];
  /** air brakes of a glider, on top of the wings */
  private spoilers: THREE.Object3D[] = [];
  private flaps: THREE.Object3D[] = [];
  private elevator: THREE.Object3D;
  private rudder: THREE.Object3D;
  private legs: Leg[] = [];
  private spin = 0;

  /** `livery`: index in LIVERIES; `parked`: scenery, see Kit */
  constructor(readonly spec: AircraftSpec, livery = 0, parked = false) {
    super(spec.id === 'piper' ? 0.15 : 0.5);
    this.kit.parked = parked;
    const { paint: colours } = LIVERIES[livery] ?? LIVERIES[0], table = REPAINT[spec.id], swap: Swap = colours && table ? (v) => (table[v] ? colours[table[v]] : v) : keep;
    const look = LOOKS[spec.id] ?? LOOKS.trainer, { kit, root } = this;
    kit.shell({ ...look.shell, swap });
    const finish = { shine: look.shell.shine, roughness: look.shell.roughness }, w = look.wing;
    ({ flaps: this.flaps, ailerons: this.ailerons } = buildWing(kit, root, w, swap, finish));
    this.elevator = buildStab(kit, root, look.stab, swap);
    this.rudder = buildFin(kit, root, look.fin, swap, finish);
    if (spec.glider) for (const s of [-1, 1]) {
      const plate = kit.mesh(new THREE.BoxGeometry(1.25, 0.16, 0.018).translate(0, 0.08, 0), new THREE.MeshStandardMaterial({ color: swap('#ffffff'), roughness: 0.5 }));
      plate.position.set(s * 2.7, w.y + 2.7 * w.dihedral + 0.035, 0.08);
      plate.rotation.z = s * w.dihedral;
      this.spoilers.push(plate);
    }
    if (look.prop) this.propeller(look.prop, swap);
    look.parts({
      k: kit, swap,
      leg: (at, axis, to) => {
        const pivot = new THREE.Group();
        pivot.position.set(...at);
        root.add(pivot);
        this.legs.push({ pivot, axis, to });
        return pivot;
      },
    });
    this.lights(0.028, look.lamp, [look.beacon]);
    this.finish();
  }

  private propeller(p: NonNullable<Look['prop']>, swap: Swap) {
    const { kit } = this, [r, len] = p.spinner;
    this.prop.position.set(0, p.y, p.z);
    for (let i = 0; i < p.blades; i++) for (const g of propBlade(p.r, p.chord, 0, this.spec.id === 'piper' ? '#6b4a2b' : undefined)) kit.raw(g.rotateZ((i / p.blades) * Math.PI * 2 + 0.4), 'gloss', this.blades);
    kit.put(turnedBody(Array.from({ length: 12 }, (_, i): Pt => { const t = i / 11; return [r * Math.sqrt(1 - (1 - t) ** 1.9), 0.09 - (len + 0.09) * (1 - t)]; }), 22), swap(p.color), 'gloss', this.prop);
    this.disc = blurDisc(p.r, p.blades);
    this.disc.userData.light = true;
    this.prop.add(this.blades, this.disc);
    this.root.add(this.prop);
  }

  /** Moves propeller and control surfaces. */
  animate(st: Shown, c: Controls, dt: number) {
    const k = Math.min(1, dt * 12), ease = (o: THREE.Object3D, axis: 'x' | 'y', to: number) => (o.rotation[axis] += (to - o.rotation[axis]) * k);
    this.ailerons.forEach((a, i) => ease(a, 'x', (i ? -1 : 1) * c.roll * 0.35));
    this.flaps.forEach((f) => (f.rotation.x = st.flaps * 0.6));
    for (const p of this.spoilers) p.scale.y += ((c.brake && !st.crashed ? 1 : 0.02) - p.scale.y) * Math.min(1, dt * 6);
    ease(this.elevator, 'x', -c.pitch * 0.4);
    ease(this.rudder, 'y', c.yaw * 0.4);
    const out = st.gear ?? 1;
    for (const l of this.legs) {
      l.pivot.visible = out > 0.03;
      l.pivot.rotation[l.axis] = (1 - out) * l.to;
    }
    this.blink(dt);
    if (!this.disc) return;
    const turns = st.crashed ? 0 : 1.2 + st.power * 9;
    this.spin += turns * dt * Math.PI * 2;
    this.prop.rotation.z = this.spin;
    this.blades.visible = turns < 5 || st.crashed;
    this.disc.visible = !this.blades.visible || turns > 2;
  }
}
