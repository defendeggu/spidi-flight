import { clamp, type PlayerInput } from '@spidi-flight/shared';
import type { Prefs } from '../ui/prefs';
import { gamepads } from './gamepads';
import { rampSteer } from './keyRamp';
import { readPad, type PadState } from './padMapping';

/** Keyboard (concept 4.1), by position of the key. One player: both sets work. Slash is «-» on Swiss keyboards. */
export const KEYS = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
  more: ['Period', 'KeyR', 'PageUp'], less: ['Slash', 'KeyF', 'PageDown'],
  yawLeft: ['KeyN', 'KeyQ'], yawRight: ['KeyM', 'KeyE'],
  boost: ['Enter', 'NumpadEnter', 'Tab'], brake: ['Space', 'KeyC'],
} as const;
/** single presses */
export const ACTIONS = { flapsOut: ['KeyK', 'KeyX'], flapsIn: ['KeyJ', 'KeyZ'], camera: ['Comma', 'KeyV'], restart: ['Backspace', 'Digit1'], pause: ['Escape', 'KeyP'], debug: ['F3'] } as const;
export type Action = keyof typeof ACTIONS;

/** fine around the middle, full at the end */
export const expo = (v: number, k = 0.35) => v * (1 - k) + v * v * v * k;

export class FlightInput {
  /** camera look from the right stick or the mouse */
  look = { x: 0, y: 0 };
  flaps = 0;
  /** «slower» is held */
  slow = false;
  /** off while a menu is open */
  enabled = true;
  /** last used device, for the hints */
  device: 'keys' | 'pad' = 'keys';
  private keys = new Set<string>();
  private fired = new Set<Action>();
  private held = new Set<string>();
  private roll = 0;
  private pitch = 0;
  private yaw = 0;
  private off = new AbortController();

  constructor(private prefs: Prefs) {
    const signal = this.off.signal;
    window.addEventListener('keydown', (e) => {
      // the menu in front gets the keys, also the one that closes it
      if (!this.enabled || e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
      const all = [...Object.values(KEYS), ...Object.values(ACTIONS)].flat() as string[];
      if (!all.includes(e.code)) return;
      e.preventDefault();
      this.device = 'keys';
      if (e.repeat) return;
      this.keys.add(e.code);
      for (const [a, codes] of Object.entries(ACTIONS)) if ((codes as readonly string[]).includes(e.code)) this.fired.add(a as Action);
    }, { signal });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code), { signal });
    window.addEventListener('blur', () => this.keys.clear(), { signal });
    window.addEventListener('pointermove', (e) => {
      if (e.buttons && e.target instanceof HTMLCanvasElement) {
        this.look.x = clamp(this.look.x + e.movementX * 0.006, -1, 1);
        this.look.y = clamp(this.look.y - e.movementY * 0.006, -1, 1);
      }
    }, { signal });
    window.addEventListener('pointerup', () => (this.look = { x: 0, y: 0 }), { signal });
    this.syncPads();
  }

  private down(k: keyof typeof KEYS) {
    return KEYS[k].some((c) => this.keys.has(c)) ? 1 : 0;
  }

  private pads() {
    return gamepads().flatMap((p) => (p ? [readPad(p, this.prefs.deadZone)] : []));
  }

  /** Buttons still held from the menu do not count. */
  syncPads() {
    for (const p of this.pads()) this.press(p);
    this.fired.clear();
  }

  private press(p: PadState) {
    const map: [string, boolean, Action | null, number?][] = [
      ['west', p.west, null, 3], ['north', p.camera, 'camera'], ['select', p.select, 'restart'], ['start', p.pause, 'pause'],
      ['up', p.dpadY > 0, null, -1], ['down', p.dpadY < 0, null, 1],
    ];
    for (const [name, now, action, step] of map) {
      const key = `${p.index}:${name}`;
      if (now && !this.held.has(key)) {
        if (action) this.fired.add(action);
        else this.flaps = step === 3 ? (this.flaps + 1) % 3 : clamp(this.flaps + step!, 0, 2);
      }
      if (now) this.held.add(key);
      else this.held.delete(key);
    }
  }

  take(a: Action) {
    return this.fired.delete(a);
  }

  /** Reads all devices; call once per picture. */
  read(dt: number, pilot: boolean): PlayerInput {
    this.roll = rampSteer(this.roll, this.down('right') - this.down('left'), dt);
    this.pitch = rampSteer(this.pitch, this.down('up') - this.down('down'), dt);
    this.yaw = rampSteer(this.yaw, this.down('yawRight') - this.down('yawLeft'), dt);
    let { roll, pitch, yaw } = this, gas = this.down('more') - this.down('less'), boost = !!this.down('boost'), brake = !!this.down('brake');
    for (const p of this.pads()) {
      this.press(p);
      if (p.moveX || p.moveY || p.gas || p.slow || p.push) this.device = 'pad';
      roll += expo(p.moveX);
      pitch += expo(p.moveY);
      yaw += (p.r1 ? 1 : 0) - (p.l1 ? 1 : 0);
      gas += p.gas - p.slow;
      boost ||= p.push;
      brake ||= p.back;
      if (p.camX || p.camY) this.look = { x: p.camX, y: p.camY };
      else if (this.device === 'pad') this.look = { x: 0, y: 0 };
    }
    if (this.fired.delete('flapsOut')) this.flaps = Math.min(2, this.flaps + 1);
    if (this.fired.delete('flapsIn')) this.flaps = Math.max(0, this.flaps - 1);
    // «Pilot»: pulling the stick (down) raises the nose, unless reversed in the settings
    if (pilot && !this.prefs.invert) pitch = -pitch;
    const c = (v: number) => clamp(v, -1, 1);
    this.slow = gas < -0.3 || brake;
    return { roll: c(roll), pitch: c(pitch), yaw: c(yaw), gas: c(gas), boost, brake, flaps: this.flaps, manual: this.prefs.flaps === 'hand', guide: this.prefs.guide };
  }

  dispose() {
    this.off.abort();
  }
}
