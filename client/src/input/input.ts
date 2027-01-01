import { clamp, type PlayerInput } from '@spidi-flight/shared';
import type { Prefs } from '../ui/prefs';
import { gamepads } from './gamepads';
import { rampSteer } from './keyRamp';
import { readPad, type PadState } from './padMapping';
import type { TouchControls } from './touch';

/**
 * Keyboard (concept 4.1), by position of the key: right side for player 1, left side for player 2. Alone both sides work.
 * Slash is «-» on Swiss keyboards.
 */
export const KEYS = {
  left: [['ArrowLeft'], ['KeyA']], right: [['ArrowRight'], ['KeyD']], up: [['ArrowUp'], ['KeyW']], down: [['ArrowDown'], ['KeyS']],
  more: [['Period', 'PageUp'], ['KeyR']], less: [['Slash', 'PageDown'], ['KeyF']],
  yawLeft: [['KeyN'], ['KeyQ']], yawRight: [['KeyM'], ['KeyE']],
  boost: [['Enter', 'NumpadEnter'], ['Tab']], brake: [['Space'], ['KeyC']],
} as const;
/** single presses; Escape pauses for everybody */
export const ACTIONS = { flapsOut: [['KeyK'], ['KeyX']], flapsIn: [['KeyJ'], ['KeyZ']], camera: [['Comma'], ['KeyV']], photo: [['KeyB'], ['KeyG']], gear: [['KeyH'], ['KeyT']], names: [['KeyL'], ['Digit2']], restart: [['Backspace'], ['Digit1']], pause: [['Escape', 'KeyP'], ['Escape', 'KeyP']], debug: [['F3'], ['F3']] } as const;
export type Action = keyof typeof ACTIONS;

/** Which devices steer an aircraft: a side of the keyboard, a gamepad (its place), touch. Alone: all of them. */
export interface DeviceSlot {
  keys: number | null;
  allKeys?: boolean;
  pad: number | null;
  touch?: boolean;
}
export const ALL_DEVICES: DeviceSlot = { keys: 0, allKeys: true, pad: 0, touch: true };

/** fine around the middle, full at the end */
export const expo = (v: number, k = 0.35) => v * (1 - k) + v * v * v * k;

/** the keys of a player for one thing */
export function codesFor({ keys, allKeys }: DeviceSlot, k: readonly (readonly string[])[]): readonly string[] {
  // Escape is for everybody, also if all of them fly with gamepads
  if (allKeys || k === ACTIONS.pause) return k.flat();
  return keys === null ? [] : k[keys];
}

export class FlightInput {
  /** camera look from the right stick or the mouse */
  look = { x: 0, y: 0 };
  flaps = 0;
  /** a helicopter: boost is the winch, on the screen the button of the flaps */
  winch = false;
  /** a tour: the button of the flaps takes pictures */
  shutter = false;
  /** there are parachutists on board: the key of the pictures sends them out … */
  jumpers = false;
  /** … and so does the button of the flaps on a gamepad; the screen has a button of its own */
  jumpButton = false;
  /** «Einfach»: the key of the wheels announces a loop or a roll */
  figures = false;
  /** lever of the retractable wheels («Pilot») */
  gearUp = false;
  /** on the screen there is no lever: what it would be */
  gearAuto = false;
  /** «slower» is held */
  slow = false;
  /** off while a menu is open */
  enabled = true;
  /** last used device, for the hints */
  device: 'keys' | 'pad' | 'touch' = 'keys';
  private keys = new Set<string>();
  private fired = new Set<Action>();
  private held = new Set<string>();
  private roll = 0;
  private pitch = 0;
  private yaw = 0;
  private off = new AbortController();

  constructor(private prefs: Prefs, readonly slot: DeviceSlot = ALL_DEVICES, private touch: TouchControls | null = null) {
    const signal = this.off.signal;
    window.addEventListener('keydown', (e) => {
      // the menu in front gets the keys, also the one that closes it
      if (!this.enabled || e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
      const all = [...Object.values(KEYS), ...Object.values(ACTIONS)].flatMap((k) => this.codes(k));
      if (!all.includes(e.code)) return;
      e.preventDefault();
      if (this.slot.allKeys || this.slot.keys !== null) this.device = 'keys';
      if (e.repeat) return;
      this.keys.add(e.code);
      for (const [a, codes] of Object.entries(ACTIONS)) if (this.codes(codes).includes(e.code)) this.fired.add(a as Action);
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
    // on a tablet the first hints are not about keys
    if (touch) this.device = 'touch';
    this.syncPads();
  }

  /** the keys of this player */
  private codes(k: readonly (readonly string[])[]): readonly string[] {
    return codesFor(this.slot, k);
  }

  private down(k: keyof typeof KEYS) {
    return this.codes(KEYS[k]).some((c) => this.keys.has(c)) ? 1 : 0;
  }

  private pads() {
    const { allKeys, pad } = this.slot;
    return gamepads().flatMap((p, i) => (p && (allKeys || i === pad) ? [readPad(p, this.prefs.deadZone)] : []));
  }

  /** Buttons still held from the menu do not count. */
  syncPads() {
    for (const p of this.pads()) this.press(p);
    this.fired.clear();
  }

  private press(p: PadState) {
    const map: [string, boolean, Action | null, number?][] = [
      ['west', p.west, this.shutter ? 'photo' : null, this.jumpButton ? 0 : 3], ['l3', p.l3, 'gear'], ['r3', p.r3, 'names'], ['north', p.camera, 'camera'], ['select', p.select, 'restart'], ['start', p.pause, 'pause'],
      ['up', p.dpadY > 0, null, -1], ['down', p.dpadY < 0, null, 1],
    ];
    for (const [name, now, action, step] of map) {
      const key = `${p.index}:${name}`;
      if (now && !this.held.has(key)) {
        if (action) this.fired.add(action);
        else this.flaps = step === 3 ? (this.flaps + 1) % 3 : clamp(this.flaps + (step ?? 0), 0, 2);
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
    let { roll, pitch, yaw } = this, gas = this.down('more') - this.down('less'), boost = !!this.down('boost'), brake = !!this.down('brake'), drop = this.jumpers && this.codes(ACTIONS.photo).some((c) => this.keys.has(c));
    for (const p of this.pads()) {
      this.press(p);
      if (p.moveX || p.moveY || p.gas || p.slow || p.push) this.device = 'pad';
      roll += expo(p.moveX);
      pitch += expo(p.moveY);
      yaw += (p.r1 ? 1 : 0) - (p.l1 ? 1 : 0);
      gas += p.gas - p.slow;
      boost ||= p.push;
      brake ||= p.back;
      drop ||= this.jumpButton && p.west;
      if (p.camX || p.camY) this.look = { x: p.camX, y: p.camY };
      else if (this.device === 'pad') this.look = { x: 0, y: 0 };
    }
    const t = this.touch;
    if (t) {
      const s = t.state;
      if (s.x || s.y || s.gas) this.device = 'touch';
      roll += expo(s.x);
      pitch += expo(s.y);
      gas += s.gas;
      boost ||= this.winch ? s.flaps : s.gas > 0.95 && !pilot;
      brake ||= s.brake;
      drop ||= this.jumpers && s.jump;
      if (t.take('flaps')) {
        if (this.shutter) this.fired.add('photo');
        else this.flaps = (this.flaps + 1) % 3;
      }
      for (const a of ['camera', 'names', 'pause'] as const) if (t.take(a)) this.fired.add(a);
      if (t.take('figure')) this.fired.add('gear');
    }
    if (this.fired.delete('flapsOut')) this.flaps = Math.min(2, this.flaps + 1);
    if (this.fired.delete('flapsIn')) this.flaps = Math.max(0, this.flaps - 1);
    // the lever on the screen shows the power of the other devices too
    t?.follow(clamp(gas, -1, 1));
    if (!this.figures && this.fired.delete('gear')) this.gearUp = !this.gearUp;
    if (this.device === 'touch') this.gearUp = this.gearAuto;
    // pulling the stick (down) raises the nose, unless reversed in the settings; up flies a helicopter with «Einfach» ahead
    if ((pilot || !this.winch) && !this.prefs.invert) pitch = -pitch;
    const c = (v: number) => clamp(v, -1, 1);
    this.slow = gas < -0.3 || brake;
    return { roll: c(roll), pitch: c(pitch), yaw: c(yaw), gas: c(gas), boost, brake, flaps: this.flaps, manual: this.prefs.flaps === 'hand', guide: this.prefs.guide, ...(pilot && this.gearUp && { gearUp: true }), ...(drop && { drop: true }) };
  }

  dispose() {
    this.off.abort();
  }
}
