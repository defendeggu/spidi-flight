import { attitude, TUNING, type FlightSim } from '@spidi-flight/shared';
import type { units } from './hud';

const TAU = Math.PI * 2;
/** share of the picture taken by the panel */
const HIGH = 0.36;

/** Simple instrument panel (concept 4.3): drawn over the picture, the window frame above it. */
export class Cockpit {
  readonly canvas = document.createElement('canvas');

  constructor(private u: ReturnType<typeof units>) {
    this.canvas.className = 'cockpit';
  }

  draw(sim: FlightSim, look: { x: number; y: number }) {
    const el = this.canvas, w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    if (el.width !== w || el.height !== h) [el.width, el.height] = [w, h];
    const g = el.getContext('2d')!, st = sim.state, a = attitude(st.q), { speed } = sim.info(), { u } = this;
    g.clearRect(0, 0, w, h);
    g.save();
    // looking around moves the panel out of sight
    g.translate(-look.x * w * 0.9, look.y * h * 0.6);
    const top = h * (1 - HIGH), r = Math.min(h * 0.115, w * 0.062);
    // window frame
    g.strokeStyle = '#20242c';
    g.lineWidth = Math.max(10, w * 0.018);
    g.beginPath();
    g.moveTo(w * 0.08, top + 20);
    g.quadraticCurveTo(w * 0.13, h * 0.1, w * 0.24, -20);
    g.moveTo(w * 0.92, top + 20);
    g.quadraticCurveTo(w * 0.87, h * 0.1, w * 0.76, -20);
    g.stroke();
    // panel with a soft upper edge
    const back = g.createLinearGradient(0, top, 0, h);
    back.addColorStop(0, '#15181e');
    back.addColorStop(0.12, '#343a45');
    back.addColorStop(1, '#1d2128');
    g.fillStyle = back;
    g.beginPath();
    g.moveTo(-w, h + 10);
    g.lineTo(-w, top + h * 0.14);
    g.lineTo(w * 0.06, top + h * 0.09);
    g.bezierCurveTo(w * 0.2, top - h * 0.01, w * 0.8, top - h * 0.01, w * 0.94, top + h * 0.09);
    g.lineTo(w * 2, top + h * 0.14);
    g.lineTo(w * 2, h + 10);
    g.fill();

    const x = (i: number) => w / 2 + (i - 2.5) * r * 2.35, y = top + h * 0.06 + r;
    const fast = sim.spec.needs !== undefined, sonic = !!sim.spec.jet?.mach, speeds = u.speed(100) > 250 ? (sonic ? 2000 : fast ? 1200 : 420) : sonic ? 1100 : fast ? 650 : 230, heights = u.height(1) > 1 ? 1000 : 100;
    const shown = u.speed(speed), high = u.height(st.pos.y);
    this.dial(g, x(0), y, r, u.speedUnit, String(shown), (shown / speeds) * 300 - 150, 9);
    this.horizon(g, x(1), y, r, a.bank, a.pitch);
    this.dial(g, x(2), y, r, u.heightUnit, String(high), (high / (heights * 10)) * 360, 10);
    this.dial(g, x(3), y, r, `Steigen ${u.climbUnit}`, u.climb(st.vel.y), Math.max(-150, Math.min(150, st.vel.y * 15)) - 90, 10);
    this.compass(g, x(4), y, r, a.heading);
    this.dial(g, x(5), y, r, sim.spec.jet && st.power > TUNING.burner + 0.01 ? 'Nachbrenner' : 'Motor', `${Math.round(st.power * 100)} %`, st.power * 300 - 150, 10);
    g.restore();
  }

  private face(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
    g.fillStyle = '#0a0c10';
    g.strokeStyle = '#5b6472';
    g.lineWidth = r * 0.09;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    g.stroke();
  }

  /** `angle`: needle, clockwise from the top (degrees) */
  private dial(g: CanvasRenderingContext2D, x: number, y: number, r: number, name: string, value: string, angle: number, ticks: number) {
    this.face(g, x, y, r);
    g.save();
    g.translate(x, y);
    g.strokeStyle = '#e8edf5';
    g.lineWidth = r * 0.04;
    for (let i = 0; i < ticks; i++) {
      g.rotate(TAU / ticks);
      g.beginPath();
      g.moveTo(0, -r * 0.88);
      g.lineTo(0, -r * 0.72);
      g.stroke();
    }
    g.fillStyle = '#e8edf5';
    g.textAlign = 'center';
    g.font = `bold ${r * 0.36}px Verdana, sans-serif`;
    g.fillText(value, 0, r * 0.5);
    g.font = `${r * 0.19}px Verdana, sans-serif`;
    g.fillStyle = '#a9bad8';
    g.fillText(name, 0, -r * 0.34);
    g.rotate((angle * Math.PI) / 180);
    g.fillStyle = '#ffb21a';
    g.beginPath();
    g.moveTo(-r * 0.05, r * 0.12);
    g.lineTo(0, -r * 0.8);
    g.lineTo(r * 0.05, r * 0.12);
    g.fill();
    g.restore();
  }

  private horizon(g: CanvasRenderingContext2D, x: number, y: number, r: number, bank: number, pitch: number) {
    this.face(g, x, y, r);
    g.save();
    g.beginPath();
    g.arc(x, y, r * 0.92, 0, TAU);
    g.clip();
    g.translate(x, y);
    g.rotate(-bank);
    g.translate(0, pitch * r * 1.6);
    g.fillStyle = '#3d86d0';
    g.fillRect(-2 * r, -6 * r, 4 * r, 6 * r);
    g.fillStyle = '#8a5a2c';
    g.fillRect(-2 * r, 0, 4 * r, 6 * r);
    g.fillStyle = '#fff';
    g.fillRect(-2 * r, -r * 0.03, 4 * r, r * 0.06);
    for (const p of [-20, -10, 10, 20]) g.fillRect(-r * 0.22, (-p * Math.PI * r * 1.6) / 180, r * 0.44, r * 0.03);
    g.restore();
    g.fillStyle = '#ffb21a';
    g.fillRect(x - r * 0.6, y - r * 0.03, r * 0.4, r * 0.07);
    g.fillRect(x + r * 0.2, y - r * 0.03, r * 0.4, r * 0.07);
  }

  private compass(g: CanvasRenderingContext2D, x: number, y: number, r: number, heading: number) {
    this.face(g, x, y, r);
    g.save();
    g.translate(x, y);
    g.textAlign = 'center';
    g.font = `bold ${r * 0.3}px Verdana, sans-serif`;
    g.rotate(-heading);
    ['N', '3', '6', 'O', '12', '15', 'S', '21', '24', 'W', '30', '33'].forEach((t) => {
      g.fillStyle = /\d/.test(t) ? '#c5cedd' : '#fff';
      g.fillText(t, 0, -r * 0.58);
      g.rotate(TAU / 12);
    });
    g.restore();
    g.fillStyle = '#ffb21a';
    g.beginPath();
    g.moveTo(x, y - r * 0.45);
    g.lineTo(x + r * 0.16, y + r * 0.3);
    g.lineTo(x - r * 0.16, y + r * 0.3);
    g.fill();
  }
}
