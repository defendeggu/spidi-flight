import { AIRCRAFT, withEmblem, type Task } from '@spidi-flight/shared';
import type { Profiles } from '../game/profiles';
import { audio } from '../audio/audio';
import type { Player } from '../game/flight';
import { gamepads } from '../input/gamepads';
import { isPlayStation, readPad, type PadState } from '../input/padMapping';
import { availableDevices, deviceKey, deviceLabel, deviceOf, MAX_SEATS, type Device, type Seats } from '../input/seats';
import { emblemOf } from './badges';
import { html, type SafeHtml } from './html';
import { savePrefs, type Prefs } from './prefs';

export const COLOURS = ['#e2352b', '#2468c8', '#e0a410', '#2f9a55'];
/** a second press of the join button continues, but not right after joining */
const AGAIN = 400;
/** keys of the two sides: join or go on, leave is Backspace for the last one; aircraft and controls */
const JOIN = [['Enter', 'NumpadEnter'], ['Space']], CHANGE: Record<string, [side: number, what: 'aircraft' | 'mode', by: number]> = {
  ArrowLeft: [0, 'aircraft', -1], ArrowRight: [0, 'aircraft', 1], ArrowUp: [0, 'mode', 1], ArrowDown: [0, 'mode', 1],
  KeyA: [1, 'aircraft', -1], KeyD: [1, 'aircraft', 1], KeyW: [1, 'mode', 1], KeyS: [1, 'mode', 1],
};

export interface LobbyCalls {
  show: (content: SafeHtml) => void;
  back: () => void;
  start: (players: Player[], task: Task | null) => void;
}

/**
 * Lobby for the splitscreen, after the one of Spidi Ski: every device that presses its button takes the next free
 * seat. It reads the devices itself; the menu navigation is off here.
 */
export class Lobby {
  private joined = new Map<number, number>();
  private held = new Map<string, boolean>();
  private off = new AbortController();
  private raf = 0;
  private pads = '';

  constructor(root: HTMLElement, private prefs: Prefs, private seats: Seats, private courses: Task[], private course: { id: string }, private profiles: Profiles, private calls: LobbyCalls, private net = false) {
    const signal = this.off.signal;
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLSelectElement || e.repeat) return;
      const side = JOIN.findIndex((k) => k.includes(e.code)), c = CHANGE[e.code];
      if (side >= 0) this.press({ kind: 'keys', index: side });
      else if (c) this.change(this.seats.indexOf({ kind: 'keys', index: c[0] }), c[1], c[2]);
      else if (e.code === 'Backspace') this.leave(this.seats.lastKeyboard());
      else if (e.code === 'Escape') this.calls.back();
      else return;
      e.preventDefault();
    }, { signal, capture: true });
    root.addEventListener('change', (e) => {
      const el = e.target as HTMLSelectElement, d = deviceOf(el.value, this.devices());
      if (el.dataset.seat && d && this.seats.assign(Number(el.dataset.seat), d)) this.render();
    }, { signal });
    root.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-l]'), seat = Number(el?.dataset.seat);
      if (!el) return;
      const a = el.dataset.l;
      if (a === 'aircraft' || a === 'mode') this.change(seat, a, 1);
      else if (a === 'profile') this.nextProfile(seat);
      else if (a === 'leave') this.leave(this.seats.seats[seat]);
      else if (a === 'go') this.go();
      else if (a === 'back') this.calls.back();
      else if (a === 'add') {
        const d = this.seats.unused(this.devices());
        if (d) this.press(d);
      } else if (a === 'course') this.pick(el.dataset.id!);
      else if (a === 'split') {
        prefs.split = el.dataset.id === 'side' ? 'side' : 'stacked';
        savePrefs(prefs);
        this.render();
      }
    }, { signal });
    this.poll(true);
    this.render();
  }

  private devices() {
    return availableDevices(gamepads().flatMap((p, i) => (p ? [i] : [])), false);
  }

  private label(d: Device) {
    const pad = d.kind === 'pad' ? gamepads()[d.index] : null;
    return deviceLabel(d, pad && isPlayStation(pad) ? 'PlayStation-Pad' : 'Gamepad');
  }

  private press(d: Device) {
    const seat = this.seats.indexOf(d);
    if (seat >= 0) {
      if (performance.now() - (this.joined.get(seat) ?? -1e9) > AGAIN) this.go();
      return;
    }
    const free = this.seats.join(d);
    if (free < 0) return;
    this.joined.set(free, performance.now());
    audio.ring(free * 4);
    this.render();
  }

  private leave(d: Device | null) {
    if (d && this.seats.leave(d) >= 0) this.render();
  }

  private change(seat: number, what: 'aircraft' | 'mode', by: number) {
    const s = this.prefs.seats[seat];
    if (seat < 0 || !s) return;
    if (what === 'mode') s.mode = s.mode === 'easy' ? 'pilot' : 'easy';
    else s.aircraft = AIRCRAFT[(AIRCRAFT.findIndex((a) => a.id === s.aircraft) + by + AIRCRAFT.length) % AIRCRAFT.length].id;
    savePrefs(this.prefs);
    this.render();
  }

  /** Everybody flies for himself: a profile that sits already is left out. */
  private nextProfile(seat: number) {
    const s = this.prefs.seats[seat], ids = [null, ...this.profiles.all.map((p) => p.id).filter((id) => !this.prefs.seats.some((o, i) => i !== seat && this.seats.seats[i] && o.profile === id))];
    if (!s) return;
    s.profile = ids[(ids.indexOf(s.profile) + 1) % ids.length];
    savePrefs(this.prefs);
    this.render();
  }

  private name(seat: number) {
    return this.profiles.get(this.prefs.seats[seat].profile)?.name ?? `Spieler ${seat + 1}`;
  }

  private pick(id: string) {
    this.course.id = id;
    this.render();
  }

  private go() {
    const { seats, prefs } = this;
    if (seats.count < 2) return;
    const list = seats.players();
    this.calls.start(list.map(({ seat, slot }, nr) => ({ nr, count: list.length, name: this.name(seat), emblem: emblemOf(prefs.seats[seat].profile), colour: COLOURS[seat], slot, ...prefs.seats[seat], livery: this.profiles.get(prefs.seats[seat].profile)?.livery ?? 0 })), this.courses.find((t) => t.id === this.course.id) ?? null);
  }

  private render() {
    const { seats, prefs } = this, devices = this.devices();
    const card = (d: Device | null, i: number) => {
      const c = html`style="--c:${COLOURS[i]}"`;
      if (!d) return html`<div class="seat free" ${c}><b>Frei</b><small>Enter · Leertaste · ✕ / A</small>${seats.unused(devices) ? html`<button data-l="add">+ Spieler</button>` : ''}</div>`;
      const s = prefs.seats[i], gone = !devices.some((x) => deviceKey(x) === deviceKey(d));
      return html`<div class="seat taken" ${c}><b>${withEmblem(this.name(i), emblemOf(s.profile))}</b>
        ${this.profiles.all.length > 0 && html`<button class="seat-help" data-l="profile" data-seat="${i}">Profil wechseln</button>`}
        <button data-l="aircraft" data-seat="${i}">◀ ${AIRCRAFT.find((a) => a.id === s.aircraft)!.name} ▶</button>
        <button data-l="mode" data-seat="${i}">${s.mode === 'easy' ? 'Einfach' : 'Pilot'}</button>
        <select class="seat-device ${gone ? 'gone' : ''}" data-seat="${i}" aria-label="Steuerung Spieler ${i + 1}">${gone && html`<option value="" selected>${this.label(d)} (nicht verbunden)</option>`}
          ${devices.map((x) => html`<option value="${deviceKey(x)}" ${seats.indexOf(x) === i && html`selected`}>${this.label(x)}</option>`)}</select>
        <button class="seat-leave" data-l="leave" data-seat="${i}">✕ Austreten</button></div>`;
    };
    this.calls.show(html`<div class="panel wide lobby"><h2>Zu zweit fliegen</h2>
      <p class="hint">Jeder drückt seine Taste: <kbd>Enter</kbd> (Pfeiltasten), <kbd>Leertaste</kbd> (WASD) oder ✕ / A am Gamepad. Links und rechts wählen das Flugzeug, hoch und runter die Steuerung. Nochmals drücken startet.</p>
      <div class="seats two">${seats.seats.slice(0, MAX_SEATS).map(card)}</div>
      ${!this.net && html`<div class="toggle"><span>Was</span>${[{ id: '', name: 'Freier Flug' }, ...this.courses.map((t) => ({ id: t.id, name: `Rennen ${t.name}` }))].map((t) => html`<button data-l="course" data-id="${t.id}" class="${t.id === this.course.id ? 'on' : ''}">${t.name}</button>`)}</div>
      <div class="hint">Am Gamepad wechseln L1 und R1 das Rennen, □ / X das Profil.</div>`}
      <div class="toggle"><span>Bild</span>${([['stacked', 'Übereinander'], ['side', 'Nebeneinander']] as const).map(([id, name]) => html`<button data-l="split" data-id="${id}" class="${prefs.split === id ? 'on' : ''}">${name}</button>`)}</div>
      <div class="row"><button data-l="back">Zurück</button><button data-l="go" ${seats.count < 2 && 'disabled'}>${this.net ? 'Zu den Räumen' : 'Los'} ▶</button></div></div>`);
  }

  /** Buttons of the gamepads; `sync`: what is held now does not count. */
  private poll(sync = false) {
    this.raf = requestAnimationFrame(() => this.poll());
    const list = gamepads(), here = list.map((p) => (p ? 1 : 0)).join('');
    list.forEach((p, i) => {
      if (!p) return;
      const s = readPad(p, this.prefs.deadZone), d: Device = { kind: 'pad', index: i }, seat = this.seats.indexOf(d);
      const once = (name: string, now: boolean, act: () => void) => {
        const key = `${i}:${name}`, was = this.held.get(key);
        this.held.set(key, now);
        if (now && !was && !sync) act();
      };
      const course = (by: number) => {
        const ids = ['', ...this.courses.map((t) => t.id)];
        this.pick(ids[(ids.indexOf(this.course.id) + by + ids.length) % ids.length]);
      };
      const on = (k: keyof PadState) => !!s[k];
      once('push', on('push') || on('pause'), () => this.press(d));
      once('back', on('back'), () => (seat >= 0 ? this.leave(d) : this.calls.back()));
      once('left', s.dpadX < 0 || s.moveX < -0.6, () => this.change(seat, 'aircraft', -1));
      once('right', s.dpadX > 0 || s.moveX > 0.6, () => this.change(seat, 'aircraft', 1));
      once('mode', !!s.dpadY || Math.abs(s.moveY) > 0.6, () => this.change(seat, 'mode', 1));
      once('west', on('west'), () => this.nextProfile(seat));
      once('l1', on('l1'), () => course(-1));
      once('r1', on('r1'), () => course(1));
    });
    if (here !== this.pads) {
      this.pads = here;
      if (!sync) this.render();
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.off.abort();
  }
}
