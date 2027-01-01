import { attitude, usable, TUNING, type DropRun, type RefuelRun, EDGE_WARN, GLIDE_END, ROPE, runwayAhead, timed, type FlightSim, type Runway, type Task, type TaskRun, type Vec3 } from '@spidi-flight/shared';
import type { FlightInput } from '../input/input';
import { Cockpit } from './cockpit';
import { html, setHtml } from './html';
import type { MiniMap } from './minimap';
import type { Prefs } from './prefs';
import type { Shot } from '../game/flight';
import type { Best } from '../game/results';

/** Speed, height and climb in the chosen units. */
export function units(kind: Prefs['units']) {
  return kind === 'metric'
    ? { speed: (v: number) => Math.round(v * 3.6), speedUnit: 'km/h', height: (h: number) => Math.round(h), heightUnit: 'm', climb: (v: number) => v.toFixed(1), climbUnit: 'm/s' }
    : { speed: (v: number) => Math.round(v * 1.94384), speedUnit: 'kt', height: (h: number) => Math.round((h * 3.28084) / 10) * 10, heightUnit: 'ft', climb: (v: number) => String(Math.round((v * 196.85) / 10) * 10), climbUnit: 'ft/min' };
}

/** 83.4 s → 1:23.4 */
export const clock = (ticks: number) => `${Math.floor(ticks / 3600)}:${((ticks % 3600) / 60).toFixed(1).padStart(4, '0')}`;
/** Points of a landing, or how far a glider got. */
export const scoreText = (t: Task, points: number) => (t.soar ? `${(points / 10).toFixed(1)} km` : `${points} Punkte`);
/** A picture with its white frame. */
export const polaroid = (s: Shot) => html`<figure><img src="${s.url}" alt="" /><figcaption>${s.name} <span>${'★'.repeat(s.stars)}</span></figcaption></figure>`;
/** white lights of the glide path above these angles (rad) */
const PAPI = [3.1, 3.7, 4.3, 5].map((d) => (d * Math.PI) / 180);

const pad3 = (n: number) => String(n).padStart(3, '0');

/** Compass rose: turns under a fixed mark, the course stands in the middle. */
const ROSE = html`<div class="rose"><svg viewBox="-50 -50 100 100"><g data-h="rose"><circle r="46" />
  ${Array.from({ length: 24 }, (_, i) => html`<path d="M0 -46V${i % 6 ? (i % 2 ? -42 : -39) : -36}" transform="rotate(${i * 15})" />`)}
  ${['N', 'O', 'S', 'W'].map((c, i) => html`<text y="-23" class="${i ? '' : 'north'}" transform="rotate(${i * 90})">${c}</text>`)}</g>
  <path class="mark" d="M0 -38L-5 -49H5Z" /><text class="now" y="5" data-h="heading"></text></svg></div>`;

export class Hud {
  private el: Record<string, HTMLElement> = {};
  private shown = 0;
  private message = { text: '', until: 0 };
  /** the next jumper would hit the target */
  now = false;
  private cockpit: Cockpit;
  private root: HTMLElement;

  constructor(root: HTMLElement, private prefs: Prefs, private map: MiniMap, sim: FlightSim, private run: TaskRun | null, private best: Best | null, small = false, public jump: DropRun | null = null) {
    const u = units(prefs.units), pilot = prefs.mode === 'pilot', glider = !!sim.spec.glider;
    setHtml(root, html`<div class="flight ${small ? 'small' : ''}">
      <div class="gauge speed"><b data-h="speed">0</b><small>${u.speedUnit}</small>${sim.spec.jet?.mach && html`<small class="msl">Mach <span data-h="mach"></span></small>`}</div>
      <div class="gauge height"><b data-h="height">0</b><small>${u.heightUnit} über Boden</small><small class="msl"><span data-h="msl"></span> ${u.heightUnit} ü. M.</small></div>
      ${ROSE}
      ${pilot && html`<div class="horizon"><div class="ball" data-h="ball"></div><i></i></div>`}
      ${(pilot || glider) && html`<div class="panelbar"><span>Kurs <b data-h="course"></b>°</span><span>Steigen <b data-h="climb"></b> ${u.climbUnit}</span>
          <span>Höhe <b data-h="alt"></b> ${u.heightUnit}</span></div>`}
      ${!glider && html`<div class="gas ${pilot ? '' : 'auto'}"><i data-h="gas"></i><small data-h="burner">Gas</small></div>`}
      ${pilot && sim.spec.gearDrag !== undefined && html`<div class="wheels" data-h="wheels"><i></i><i></i><i></i><small>Fahrwerk <b data-h="gear"></b></small></div>`}
      ${!run && jump && html`<div class="task"><b>Fallschirmspringer</b><span data-h="rings"></span></div>`}
      ${sim.spec.cdFlaps > 0 && (pilot || prefs.flaps === 'hand') && html`<div class="flaps ${pilot ? 'pilot' : ''}" data-h="flapbox"><i></i><i></i><i></i><small>Klappen <b data-h="flaps"></b></small></div>`}
      ${run && html`<div class="task"><b>${run.task.name}</b><span data-h="rings"></span><span data-h="time"></span><span data-h="place"></span><span data-h="delta"></span></div>`}
      ${sim.spec.rotor && html`<div class="rope" data-h="rope"></div>`}
      <div class="papi" data-h="papi"><i></i><i></i><i></i><i></i></div>
      <div class="target"><i data-h="arrow">➤</i><span data-h="target"></span></div>
      <div class="warn" data-h="warn"></div>
      <div class="msg" data-h="msg"></div>
      <div class="polaroid" data-h="photo"></div>
      <div class="help" data-h="help"></div>
    </div>`);
    root.querySelectorAll<HTMLElement>('[data-h]').forEach((e) => (this.el[e.dataset.h!] = e));
    this.root = root.querySelector('.flight')!;
    this.root.append(map.canvas);
    this.cockpit = new Cockpit(u);
    this.root.prepend(this.cockpit.canvas);
  }

  private set(k: string, text: string) {
    const e = this.el[k];
    if (e && e.textContent !== text) e.textContent = text;
  }

  /** e.g. «Platz 2 von 4» in a network race */
  place(text: string) {
    this.set('place', text);
  }

  say(text: string, seconds = 4) {
    this.message = { text, until: performance.now() + seconds * 1000 };
  }

  /** The picture just taken, for a few seconds. */
  polaroid(s: Shot) {
    setHtml(this.el.photo, polaroid(s));
    this.shown = performance.now() + 5000;
  }

  update(sim: FlightSim, input: FlightInput, seconds: number, inside = false) {
    this.root.classList.toggle('inside', inside);
    if (inside) this.cockpit.draw(sim, input.look);
    const u = units(this.prefs.units), st = sim.state, info = sim.info(), a = attitude(st.q);
    const ground = sim.field.heightAt(st.pos.x, st.pos.z), pilot = sim.mode === 'pilot';
    this.set('speed', String(u.speed(info.speed)));
    this.set('height', String(Math.max(0, u.height(st.pos.y + sim.spec.wheels[0].y - ground))));
    this.set('mach', info.mach.toFixed(2).replace('.', ','));
    this.set('msl', String(u.height(st.pos.y)));
    this.set('heading', `${pad3(Math.round((a.heading * 180) / Math.PI + 360) % 360)}°`);
    this.el.rose.setAttribute('transform', `rotate(${((-a.heading * 180) / Math.PI).toFixed(1)})`);
    if (this.shown && performance.now() > this.shown) {
      this.shown = 0;
      this.el.photo.replaceChildren();
    }
    if (this.el.course) {
      this.set('course', pad3(Math.round((a.heading * 180) / Math.PI) % 360));
      this.set('climb', `${st.vel.y >= 0.05 ? '+' : ''}${u.climb(st.vel.y)}`);
      this.el.climb.className = sim.spec.glider ? (st.vel.y > 0.2 ? 'good' : st.vel.y < -1.5 ? 'late' : '') : '';
      this.set('alt', String(u.height(st.pos.y)));
    }
    if (this.el.gas) {
      const burn = !!sim.spec.jet && sim.spec.jet.full > sim.spec.jet.dry && st.power > TUNING.burner + 0.01;
      this.el.gas.style.height = `${(pilot ? sim.throttle : sim.controls.throttle) * 100}%`;
      this.el.gas.classList.toggle('burn', burn);
      this.set('burner', burn ? 'Nachbrenner' : 'Gas');
    }
    if (this.el.wheels) {
      const gear = st.gear ?? 1;
      this.set('gear', gear > 0.95 ? 'aus' : gear < 0.05 ? 'ein' : 'fährt …');
      this.el.wheels.dataset.state = gear > 0.95 ? 'out' : gear < 0.05 ? 'in' : 'moving';
    }
    if (!this.run && this.jump) this.set('rings', this.jumpers(this.jump));
    if (this.el.ball) {
      this.el.ball.style.transform = `rotate(${-a.bank}rad) translateY(${(a.pitch * 180) / Math.PI * 1.6}px)`;
    }
    if (this.el.flapbox) {
      this.set('flaps', ['ein', 'halb', 'voll'][input.flaps]);
      const box = this.el.flapbox;
      box.dataset.step = String(input.flaps);
      box.classList.toggle('moving', Math.abs(st.flaps - input.flaps / 2) > 0.02);
    }
    this.task(u, st.pos.y);
    // arrow to the next ring or the nearest airfield, relative to the view
    const way = (r: Runway) => Math.hypot(r.spec.x - st.pos.x, r.spec.z - st.pos.z), runway = sim.field.runways.filter((r) => usable(r, sim.spec)).reduce((a, b) => (way(b) < way(a) ? b : a));
    const { run } = this, people = run?.rescue?.where.includes('waiting'), goal: { x: number; z: number } = run ? run.target() : runway.spec, dx = goal.x - st.pos.x, dz = goal.z - st.pos.z, far = Math.hypot(dx, dz);
    const led = !pilot && this.prefs.guide && !st.onGround && input.slow && runwayAhead(st, sim.field.runways.filter((r) => usable(r, sim.spec))), ring = run?.task.rings[run.next], tour = run?.tour, sight = tour ? tour.nearest(st.pos, run!.seconds) : -1;
    const name = tour ? (tour.sights[sight]?.name ?? 'Alle Motive') : run?.rescue ? (people ? 'Person' : 'Landeplatz') : run?.drop ? 'Ziel' : run?.refuel ? 'Tankkorb' : ring ? `${ring.gate ? 'Tor' : 'Ring'} ${run!.next + 1}` : led ? `Landehilfe · ${led.spec.name}` : (run?.runway ?? runway).spec.name;
    this.el.arrow.style.transform = `rotate(${Math.atan2(dx, -dz) - a.heading - Math.PI / 2}rad)`;
    const framed = !!tour && !run!.over && tour.look(st.pos, st.q, run!.seconds) !== null;
    this.el.target.parentElement!.classList.toggle('framed', framed);
    this.set('target', `${framed ? '📷 ' : ''}${name} · ${ring || ((run?.rescue || run?.drop || tour) && far < 1500) ? `${Math.round((far * (this.prefs.units === 'metric' ? 1 : 3.28084)) / (far < 60 ? 1 : 10)) * (far < 60 ? 1 : 10)} ${u.heightUnit}` : this.prefs.units === 'metric' ? `${(far / 1000).toFixed(1)} km` : `${(far / 1852).toFixed(1)} NM`}`);
    if (run?.refuel) this.set('target', this.basket(run.refuel, u));
    // on the slope the way home does not matter yet
    this.el.target.parentElement!.classList.toggle('off', !!run?.soar);
    const swims = !!sim.spec.floats && (sim.field.isWater(st.pos.x, st.pos.z) || sim.field.isWater(st.pos.x + st.vel.x * 4, st.pos.z + st.vel.z * 4)), wet = swims && st.gear! > 0.05 && !input.gearUp && !st.onGround && st.vel.y < -0.5 && st.pos.y - ground < 100;
    const low = !swims && st.gear !== undefined && st.gear < 0.95 && input.gearUp && !st.onGround && st.vel.y < -1 && sim.throttle < 0.6 && st.pos.y - ground < 150;
    this.set('warn', st.crashed ? '' : this.now ? 'Jetzt springen!' : pilot && low ? 'Fahrwerk ausfahren!' : pilot && wet ? 'Fahrwerk einziehen!' : info.warning && pilot ? 'ABRISS – Nase runter, Gas geben!' : info.edge < Math.max(EDGE_WARN, info.speed * 4) && sim.turned > 300 ? 'Rand der Welt – bitte umkehren' : '');
    this.set('msg', performance.now() < this.message.until ? this.message.text : '');
    if (run?.refuel && !pilot && !run.over && input.device !== 'touch') this.set('help', refuelHelp(input));
    else this.set('help', seconds < 22 || (st.onGround && !pilot) ? help(sim, input, this.prefs) + (input.jumpers && input.device !== 'touch' && !st.onGround ? ` · ${input.device === 'pad' && input.jumpButton ? '□' : input.slot.keys === 1 && !input.slot.allKeys ? 'G' : 'B'} Absprung` : '') + (tour && input.device !== 'touch' ? ` · ${input.device === 'pad' ? '□' : input.slot.keys === 1 && !input.slot.allKeys ? 'G' : 'B'} Foto` : '') : '');
    if (this.el.rope) this.set('rope', st.flaps > 0.01 ? `Seil ${u.height(st.flaps * ROPE)} ${u.heightUnit}` : '');
    this.papi(sim, sim.spec.rotor ? null : run && !run.task.land && run.task.id !== 'approach' && !run.drop ? null : run?.runway ?? (far < 5000 ? runway : null));
    this.map.draw(st.pos.x, st.pos.z, a.heading, run);
  }

  private jumpers = (j: DropRun) => `${j.jumpers.length} von ${j.seats} gesprungen`;

  /** Where the basket is, seen from the probe, and how fast it comes closer. */
  private basket(r: RefuelRun, u: ReturnType<typeof units>) {
    if (r.full) return 'Tank voll';
    if (r.contact) return 'Verbunden';
    const g = r.gap(), feet = this.prefs.units === 'metric' ? 1 : 3.28084, len = (m: number) => `${Math.round(Math.abs(m) * feet)} ${u.heightUnit}`;
    if (g.far > 1000) return `Tankkorb · ${this.prefs.units === 'metric' ? `${(g.far / 1000).toFixed(1)} km` : `${(g.far / 1852).toFixed(1)} NM`}`;
    const way = [Math.abs(g.up) > 0.8 && `${g.up < 0 ? '↑' : '↓'} ${len(g.up)}`, Math.abs(g.right) > 0.8 && `${g.right < 0 ? '→' : '←'} ${len(g.right)}`].filter(Boolean).join(' '), fast = u.speed(g.closing);
    return `Tankkorb · ${g.ahead > 0 ? 'hinter dir' : len(g.ahead)}${way && ` · ${way}`} · ${fast > 0 ? '+' : fast < 0 ? '−' : ''}${Math.abs(fast)} ${u.speedUnit}`;
  }

  /** e.g. «300 m» or «980 ft» */
  length(metres: number) {
    const u = units(this.prefs.units);
    return `${u.height(metres)} ${u.heightUnit}`;
  }

  /** Rings and time of the task, and how far ahead of the best attempt. */
  private task(u: ReturnType<typeof units>, height: number) {
    const { run, best } = this;
    if (!run) return;
    const all = run.task.rings.length, n = run.splits.length;
    this.set('rings', all ? `${run.next} von ${all} ${run.task.pylons ? 'Toren' : 'Ringen'}${run.missed ? ` · ${run.missed} verfehlt` : ''}` : '');
    if (run.drop) this.set('rings', `${this.jumpers(run.drop)}${run.drop.jumpers.some((j) => j.phase === 'down') ? ` · ${run.drop.points} Punkte` : ''}`);
    if (run.refuel) this.set('rings', `Tank ${Math.floor(run.refuel.fuel * 100)} %${run.refuel.lost ? ` · ${run.refuel.lost}-mal abgerissen` : ''}`);
    if (run.rescue) this.set('rings', `${run.rescue.aboard} von ${run.rescue.where.length} an Bord`);
    if (run.tour) this.set('rings', `${run.tour.taken.filter((t) => t !== null).length} von ${run.tour.taken.length} Motiven`);
    if (run.soar) {
      const { climb } = run.soar.plan;
      this.set('rings', climb !== undefined ? `noch ${Math.max(0, u.height(climb) - u.height(height))} ${u.heightUnit} bis ${u.height(climb)} ${u.heightUnit}` : `${scoreText(run.task, run.soar.points)} weit`);
    }
    this.set('time', run.soar && !timed(run.task) ? clock(run.soar.left) : timed(run.task) || run.refuel ? clock(run.result?.ticks ?? run.time) : '');
    const d = best && n && best.splits[n - 1] !== undefined && timed(run.task) ? (run.splits[n - 1] - best.splits[n - 1]) / 60 : null;
    this.set('delta', d === null ? '' : `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(1)} s`);
    this.el.delta.className = d !== null && d <= 0 ? 'good' : 'late';
  }

  /** Four lights beside the runway: two white and two red on the glide path, more white when too high. */
  private papi(sim: FlightSim, runway: Runway | null) {
    const { pos, onGround, vel } = sim.state, box = this.el.papi;
    let angle: number | null = null;
    if (runway && !onGround) {
      const aim = -runway.spec.length / 2 + GLIDE_END, { along, across } = runway.local(pos.x, pos.z), far = aim - along, ahead = (vel as Vec3).x * runway.dx + vel.z * runway.dz > 0;
      if (far > 60 && far < 5000 && Math.abs(across) < far * 0.35 + 40 && ahead) angle = Math.atan2(pos.y + sim.spec.wheels[0].y - runway.surface(aim), far);
    }
    box.classList.toggle('on', angle !== null);
    if (angle !== null) [...box.children].forEach((e, i) => e.classList.toggle('white', angle! > PAPI[3 - i]));
  }
}

function help(sim: FlightSim, { device, slot, figures }: FlightInput, prefs: Prefs) {
  if (device === 'touch') return '';
  if (sim.spec.glider) return gliderHelp(sim, device === 'pad', slot.keys === 1 && !slot.allKeys);
  if (sim.spec.rotor) return heliHelp(sim, device === 'pad', slot.keys === 1 && !slot.allKeys);
  // player 2 on the left side of the keyboard
  if (slot.keys === 1 && !slot.allKeys && device === 'keys')
    return sim.mode === 'easy' ? (sim.state.onGround ? 'Tabulator halten: losrollen und abheben' : `WASD: fliegen · Tabulator schneller · F langsamer und landen${figures ? ' · T Kunstflug' : ''}`) : `WASD · R/F Gas · Q/E Seitenruder · X/Y Klappen${sim.spec.gearDrag === undefined ? '' : ' · T Fahrwerk'} · C Bremse · V Kamera`;
  const pad = device === 'pad', ground = sim.state.onGround, flaps = !sim.spec.cdFlaps ? '' : pad ? ' · □ Klappen' : ' · K/J Klappen aus/ein';
  const gear = sim.spec.gearDrag === undefined ? '' : pad ? ' · L3 Fahrwerk' : ' · H Fahrwerk';
  if (sim.mode === 'easy') {
    if (ground) return pad ? 'R2 halten: losrollen und abheben' : 'Enter halten: losrollen und abheben';
    return (pad ? 'Linker Stick: fliegen · R2 schneller · L2 langsamer und landen' : 'Pfeiltasten: fliegen · Enter schneller · F oder - langsamer und landen') + (prefs.flaps === 'hand' ? flaps : '') + (figures ? ` · ${pad ? 'L3' : 'H'} Kunstflug` : '');
  }
  if (ground) return pad ? 'R2 Vollgas, dann Stick sanft ziehen · L1/R1 lenken' : 'R oder . halten für Gas, dann sanft ziehen (Pfeil ↓) · N/M lenken';
  return pad ? `Stick · R2/L2 Gas · L1/R1 Seitenruder${flaps}${gear} · ○ Bremse` : `Pfeile · R/F Gas · N/M Seitenruder${flaps}${gear} · Leertaste Bremse · , Kamera`;
}

/** Behind the tanker the sticks move the aircraft sideways and up and down. */
function refuelHelp({ device, slot }: FlightInput) {
  const pad = device === 'pad', left = slot.keys === 1 && !slot.allKeys;
  return `${pad ? 'Linker Stick' : left ? 'WASD' : 'Pfeiltasten'}: zum Korb rücken · ${pad ? 'R2' : left ? 'Tabulator' : 'Enter'} näher heran · ${pad ? 'L2' : 'F'} zurückfallen`;
}

function gliderHelp({ state, mode }: FlightSim, pad: boolean, left: boolean) {
  const go = pad ? 'R2' : left ? 'Tabulator' : 'Enter', stick = pad ? 'Stick' : left ? 'WASD' : 'Pfeile', brake = pad ? '○' : left ? 'C' : 'Leertaste';
  if (state.onGround) return state.tow ? `${go} halten: Das Schleppflugzeug zieht an` : 'Auf der Piste hängt dich das Schleppflugzeug wieder an';
  if (state.tow) return `${stick}: dem Schleppflugzeug folgen · ${brake} klinkt aus`;
  return mode === 'easy' ? `${stick}: fliegen · ${pad ? 'R2' : go} schneller · ${pad ? 'L2' : 'F'} Bremsklappen und landen` : `${stick} · ${pad ? 'L1/R1' : left ? 'Q/E' : 'N/M'} Seitenruder · ${brake} Bremsklappen · Nase runter macht schneller`;
}

function heliHelp(sim: FlightSim, pad: boolean, left: boolean) {
  const lever = pad ? 'R2/L2' : left ? 'R/F' : 'R/F oder . und -', winch = pad ? '✕' : left ? 'Tabulator' : 'Enter', brake = pad ? '○' : left ? 'C' : 'Leertaste';
  if (sim.state.onGround) return `${pad ? 'R2' : 'R'} halten: abheben`;
  return sim.mode === 'easy' ? `${pad ? 'Stick' : left ? 'WASD' : 'Pfeile'}: vorwärts und drehen · ${lever} steigen und sinken · ${brake} anhalten · ${winch} Winde`
    : `${pad ? 'Stick' : left ? 'WASD' : 'Pfeile'}: neigen · ${lever} Rotor · ${pad ? 'L1/R1' : left ? 'Q/E' : 'N/M'} drehen · ${winch} Winde`;
}
