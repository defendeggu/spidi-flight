import type { HeightField, Runway } from '@spidi-flight/shared';

const SIZE = 150;

/** Small map: shaded relief, lakes, airfield and the own aircraft; north is up. */
export class MiniMap {
  readonly canvas = document.createElement('canvas');
  private back = document.createElement('canvas');

  constructor(private field: HeightField, private runway: Runway) {
    this.canvas.className = 'minimap';
    for (const c of [this.canvas, this.back]) c.width = c.height = SIZE;
    const g = this.back.getContext('2d')!, img = g.createImageData(SIZE, SIZE), b = field.bounds, step = (b.x1 - b.x0) / SIZE;
    for (let j = 0, i = 0; j < SIZE; j++)
      for (let k = 0; k < SIZE; k++, i += 4) {
        const x = b.x0 + (k + 0.5) * step, z = b.z0 + (j + 0.5) * step, water = field.isWater(x, z), n = field.normalAt(x, z, 60);
        const light = 0.62 + 0.5 * (n.y * 0.7 - n.x * 1.6 - n.z * 1.6), h = (field.groundAt(x, z) - 400) / 500;
        const c = water ? [58, 140, 200] : [(110 + 70 * h) * light, (165 + 20 * h) * light, 90 * light];
        img.data.set([...c, 255], i);
      }
    g.putImageData(img, 0, 0);
  }

  private at(x: number, z: number): [number, number] {
    const b = this.field.bounds;
    return [((x - b.x0) / (b.x1 - b.x0)) * SIZE, ((z - b.z0) / (b.z1 - b.z0)) * SIZE];
  }

  draw(x: number, z: number, heading: number) {
    const g = this.canvas.getContext('2d')!, { runway } = this;
    g.drawImage(this.back, 0, 0);
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(...this.at(runway.world(-450).x, runway.world(-450).z));
    g.lineTo(...this.at(runway.world(450).x, runway.world(450).z));
    g.stroke();
    g.save();
    g.translate(...this.at(x, z));
    g.rotate(heading);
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
