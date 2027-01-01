import { clamp } from '@spidi-flight/shared';
import { androidVersion } from '../android';
import { html, setHtml } from '../ui/html';

export type TouchAction = 'flaps' | 'figure' | 'camera' | 'names' | 'pause';

/** Phones and tablets; a laptop with a touchscreen keeps its keyboard and the splitscreen. */
export function isTouchDevice() {
  return window.matchMedia?.('(pointer: coarse)').matches || (androidVersion() !== null && navigator.maxTouchPoints > 0);
}

/** Full stick at this tilt of the device; smaller tilts than the dead zone are ignored (degrees). */
export const TILT_FULL = 28;
export const TILT_DEAD = 3;

/** Tilt since the zero position as a stick, −1..1. */
export function tiltStick(degrees: number) {
  return (Math.sign(degrees) * Math.min(TILT_FULL - TILT_DEAD, Math.max(0, Math.abs(degrees) - TILT_DEAD))) / (TILT_FULL - TILT_DEAD);
}

/** iOS asks for permission before it reports the tilt; must run in a tap. Resolves true if allowed. */
export async function requestTilt(): Promise<boolean> {
  const ev = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
  if (!ev?.requestPermission) return true;
  try {
    return (await ev.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

/**
 * On-screen controls (concept 4.2): stick on the left (or tilting the device), power lever and two buttons on the
 * right. The lever springs back: up = more, down = less, as with R2 and L2. After the touch controls of Spidi Ski.
 */
export class TouchControls {
  /** stick: x right, y up; gas −1..1 */
  readonly state = { x: 0, y: 0, gas: 0, brake: false, flaps: false, jump: false };
  private pressed = new Set<TouchAction>();
  /** moves the lever to this power */
  private grip: (gas: number) => void;
  private shown = 0;
  private root = document.createElement('div');
  /** tilt that counts as «stick released» */
  private zero: { beta: number; gamma: number } | null = null;
  private onTilt = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return;
    this.zero ??= { beta: e.beta, gamma: e.gamma };
    // held sideways: beta is the bank, gamma the pitch; both change sign with the side it was turned to
    const side = (screen.orientation?.angle ?? 90) === 270 ? -1 : 1;
    this.state.x = tiltStick((e.beta - this.zero.beta) * side);
    this.state.y = tiltStick((e.gamma - this.zero.gamma) * side);
  };

  constructor(parent: HTMLElement, tilt: boolean) {
    this.root.className = 'touch';
    setHtml(this.root, html`
      ${tilt ? html`<button class="touch-mini touch-zero" data-t="zero">Nullstellen</button>` : html`<div class="touch-stick" data-t="stick"><i data-t="knob"></i></div>`}
      <div class="touch-right">
        <div class="touch-pair"><button class="touch-btn hidden" data-t="jump">Absprung</button><button class="touch-btn hidden" data-t="figure">Kunstflug</button><button class="touch-btn" data-t="flaps">Klappen</button><button class="touch-btn" data-t="brake">Bremse</button></div>
        <div class="touch-lever" data-t="lever"><small>schneller</small><i data-t="grip"></i><small>langsamer</small></div>
      </div>
      <div class="touch-top"><button class="touch-mini" data-t="camera">📷</button><button class="touch-mini" data-t="names" aria-label="Geografie-Modus">🚩</button><button class="touch-mini" data-t="pause">⏸</button></div>
      <div class="touch-rotate">Bitte das Gerät quer halten 🔄</div>`);
    parent.append(this.root);
    const q = (k: string) => this.root.querySelector<HTMLElement>(`[data-t="${k}"]`)!;

    /** follows one finger inside an element: offset from its middle, −1..1 */
    const drag = (el: HTMLElement, move: (x: number, y: number) => void) => {
      let id: number | null = null;
      const at = (e: PointerEvent) => {
        const r = el.getBoundingClientRect(), half = Math.min(r.width, r.height) / 2;
        move((e.clientX - r.left - r.width / 2) / half, -(e.clientY - r.top - r.height / 2) / (el === lever ? r.height / 2 : half));
      };
      el.addEventListener('pointerdown', (e) => {
        if (id !== null) return;
        id = e.pointerId;
        el.setPointerCapture(id);
        e.preventDefault();
        at(e);
      });
      el.addEventListener('pointermove', (e) => e.pointerId === id && at(e));
      for (const end of ['pointerup', 'pointercancel'] as const) el.addEventListener(end, (e) => {
        if (e.pointerId !== id) return;
        id = null;
        move(0, 0);
      });
    };
    const lever = q('lever'), grip = q('grip');
    this.grip = (gas) => (grip.style.transform = `translateY(${-gas * 60}px)`);
    drag(lever, (_, y) => {
      this.state.gas = clamp(y * 1.25, -1, 1);
      this.follow(this.state.gas);
    });
    if (tilt) {
      window.addEventListener('deviceorientation', this.onTilt);
      q('zero').addEventListener('pointerdown', () => (this.zero = null));
    } else {
      const knob = q('knob');
      drag(q('stick'), (x, y) => {
        const l = Math.max(1, Math.hypot(x, y));
        [this.state.x, this.state.y] = [x / l, y / l];
        knob.style.transform = `translate(${this.state.x * 48}px, ${-this.state.y * 48}px)`;
      });
    }
    for (const k of ['brake', 'flaps', 'jump'] as const) {
      const button = q(k), hold = (down: boolean) => {
        this.state[k] = down;
        button.classList.toggle('on', down);
      };
      button.addEventListener('pointerdown', (e) => {
        button.setPointerCapture(e.pointerId);
        hold(true);
      });
      for (const end of ['pointerup', 'pointercancel']) button.addEventListener(end, () => hold(false));
    }
    for (const a of ['flaps', 'figure', 'camera', 'names', 'pause'] as const) q(a).addEventListener('pointerdown', () => this.pressed.add(a));
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    document.body.classList.add('touch-on');
  }

  /** Names of the buttons for a helicopter. */
  helicopter() {
    this.root.querySelector('[data-t="flaps"]')!.textContent = 'Winde';
    this.root.querySelectorAll('.touch-lever small').forEach((e, i) => (e.textContent = i ? 'sinken' : 'steigen'));
  }

  /** Parachutists on board: a button of their own, so that the flaps keep theirs. */
  jumpers() {
    this.root.querySelector('[data-t="jump"]')!.classList.remove('hidden');
  }

  /** Loops and rolls with «Einfach»; `flaps`: the flaps work by themselves and need no button. */
  figures(flaps: boolean) {
    this.root.querySelector('[data-t="figure"]')!.classList.remove('hidden');
    if (flaps) this.root.querySelector('[data-t="flaps"]')!.classList.add('hidden');
  }

  /** Shows the power −1..1, also that of a gamepad. */
  follow(gas: number) {
    if (Math.abs(gas - this.shown) < 0.01) return;
    this.shown = gas;
    this.grip(gas);
  }

  /** The button of the flaps does something else. */
  rename(text: string) {
    this.root.querySelector('[data-t="flaps"]')!.textContent = text;
  }

  /** True once per tap. */
  take(a: TouchAction) {
    return this.pressed.delete(a);
  }

  dispose() {
    window.removeEventListener('deviceorientation', this.onTilt);
    document.body.classList.remove('touch-on');
    this.root.remove();
  }
}
