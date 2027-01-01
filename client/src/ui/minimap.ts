import { TOWER, type HeightField, type TaskRun } from '@spidi-flight/shared';

const SIZE = 150;
/** width of the shown part, in a task, and size of a point of the relief (m) */
const VIEW = 22000;
const NEAR = 9000;
const POINT = 110;

/** Small map: shaded relief with lakes and airfield, moves along with the aircraft; north is up. */
export class MiniMap {
  readonly canvas = document.createElement('canvas');
  readonly size = POINT;
  back = document.createElement('canvas');
  /** other players */
  others: { x: number; z: number; colour: string }[] = [];
  x0: number;
  z0: number;

  /** `other`: takes over its finished background */
  constructor(private field: HeightField, other?: MiniMap) {
    this.canvas.className = 'minimap';
    this.canvas.width = this.canvas.height = SIZE * 2;
    if (other) {
      this.back = other.back;
      [this.x0, this.z0] = [other.x0, other.z0];
      return;
    }
    const b = field.bounds, w = (this.back.width = Math.ceil((b.x1 - b.x0) / POINT)), h = (this.back.height = Math.ceil((b.z1 - b.z0) / POINT));
    this.x0 = b.x0;
    this.z0 = b.z0;
    const g = this.back.getContext('2d')!, img = g.createImageData(w, h), clamp = (v: number) => Math.max(0, Math.min(1, v));
    for (let j = 0, i = 0; j < h; j++)
      for (let k = 0; k < w; k++, i += 4) {
        const x = b.x0 + (k + 0.5) * POINT, z = b.z0 + (j + 0.5) * POINT;
        // no map there
        if (field.edge(x, z) < 0) continue;
        if (field.isWater(x, z)) {
          img.data.set([58, 140, 200, 255], i);
          continue;
        }
        const h0 = field.groundAt(x, z), nx = (h0 - field.groundAt(x + POINT, z)) / POINT, nz = (h0 - field.groundAt(x, z + POINT)) / POINT;
        const light = Math.max(0.35, 1 - (nx + nz) * 0.9), t = clamp((h0 - 400) / 900), s = clamp((h0 - 1500) / 1300);
        const mix = (a: number, m: number, c: number) => (a + (m - a) * t + (c - m) * s) * light;
        img.data.set([mix(112, 176, 235), mix(168, 178, 238), mix(86, 110, 242), 255], i);
      }
    g.putImageData(img, 0, 0);
  }

  draw(x: number, z: number, heading: number, run: TaskRun | null = null) {
    const g = this.canvas.getContext('2d')!, S = SIZE * 2, view = run ? NEAR : VIEW, k = S / view, half = view / 2, at = (px: number, pz: number): [number, number] => [(px - x + half) * k, (pz - z + half) * k];
    g.fillStyle = '#c3d9ea';
    g.fillRect(0, 0, S, S);
    g.drawImage(this.back, (x - half - this.x0) / POINT, (z - half - this.z0) / POINT, view / POINT, view / POINT, 0, 0, S, S);
    g.lineCap = 'round';
    for (const runway of this.field.runways) for (const [w, c] of [[9, '#1b3f86'], [5, '#fff']] as const) {
      const half = runway.pad ? 0 : Math.max(600, runway.spec.length / 2), a = runway.world(-half), b = runway.world(half);
      g.strokeStyle = c;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(...at(a.x, a.z));
      g.lineTo(...at(b.x, b.z));
      g.stroke();
    }
    run?.task.rings.forEach((r, i) => {
      if (i < run.next) return;
      g.fillStyle = i === run.next ? '#ffc21a' : '#fff';
      g.strokeStyle = '#12305f';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(...at(r.x, r.z), i === run.next ? 8 : 5, 0, 7);
      g.fill();
      g.stroke();
    });
    run?.tour?.sights.forEach((_, i) => {
      const p = run.tour!.place(i, run.seconds);
      g.fillStyle = run.tour!.taken[i] === null ? '#ffc21a' : '#62e08c';
      g.strokeStyle = '#12305f';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(...at(p.x, p.z), 7, 0, 7);
      g.fill();
      g.stroke();
    });
    if (run?.refuel) {
      // the oval of the tanker and where it is now
      const { oval, now } = run.refuel, { round } = oval, p = oval.pose(now).pos;
      g.strokeStyle = 'rgba(255,255,255,0.65)';
      g.lineWidth = 2;
      g.beginPath();
      for (let i = 0; i <= 60; i++) {
        const o = oval.pose((i / 60) * round).pos;
        g.lineTo(...at(o.x, o.z));
      }
      g.stroke();
      g.fillStyle = '#ffc21a';
      g.strokeStyle = '#12305f';
      g.beginPath();
      g.arc(...at(p.x, p.z), 7, 0, 7);
      g.fill();
      g.stroke();
    }
    if (run?.rescue) {
      const { rescue } = run, { pad, people } = rescue.plan;
      for (const [p, colour] of [[pad, '#fff'], ...people.flatMap((p, i) => (rescue.where[i] === 'waiting' ? [[p, '#ffc21a'] as const] : []))] as const) {
        g.fillStyle = colour;
        g.strokeStyle = '#12305f';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(...at(p.x, p.z), 8, 0, 7);
        g.fill();
        g.stroke();
      }
    }
    const [tx, tz] = at(TOWER.x, TOWER.z);
    g.fillStyle = '#c23127';
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(tx, tz - 16);
    g.lineTo(tx + 6, tz + 6);
    g.lineTo(tx - 6, tz + 6);
    g.closePath();
    g.fill();
    g.stroke();
    for (const o of this.others) {
      const [ox, oz] = at(o.x, o.z), edge = (v: number) => Math.max(8, Math.min(S - 8, v));
      g.fillStyle = o.colour;
      g.beginPath();
      g.arc(edge(ox), edge(oz), 8, 0, 7);
      g.fill();
      g.stroke();
    }
    g.save();
    g.translate(S / 2, S / 2);
    g.rotate(heading);
    g.scale(2, 2);
    g.fillStyle = '#ff3b3b';
    g.strokeStyle = '#fff';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, -8);
    g.lineTo(6, 6);
    g.lineTo(0, 3);
    g.lineTo(-6, 6);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
}
