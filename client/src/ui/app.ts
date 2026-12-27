import * as THREE from 'three';
import { AIRCRAFT, createTasks, startState, type CrashCause, type FlightMode, type LandingPart, type LandingScore, type Task, type TaskKind } from '@spidi-flight/shared';
import { audio } from '../audio/audio';
import { FreeCamera } from '../camera/freeCamera';
import { Flight, type Crash, type Outcome } from '../game/flight';
import { Results } from '../game/results';
import { Survey } from '../game/survey';
import { AircraftModel } from '../render/aircraftModel';
import { RenderScale } from '../render/renderScale';
import { World } from '../render/world';
import { renderViewports, setRenderScale, targetFps, viewAspect } from '../renderer';
import { html, setHtml, type SafeHtml } from './html';
import { clock, units } from './hud';
import { MenuNav } from './menuNav';
import { MiniMap } from './minimap';
import { loadPrefs, savePrefs, type DayTime, type GraphicsLevel, type Start } from './prefs';

const GRAPHICS: [GraphicsLevel, string][] = [['auto', 'Auto'], ['low', 'Niedrig'], ['medium', 'Mittel'], ['high', 'Hoch']];

type Screen = 'main' | 'settings' | 'pause' | 'credits' | 'report' | 'over' | 'tasks' | 'result' | 'none';

const MODES: [FlightMode, string, string][] = [['easy', 'Einfach', 'Hält sich selbst in der Luft'], ['pilot', 'Pilot', 'Du steuerst alles selbst']];
const STARTS: [Start, string][] = [['air', 'In der Luft, über dem Hallwilersee'], ['buttwil', 'Piste Buttwil'], ['beromuenster', 'Piste Beromünster']];
const TIMES: [DayTime, string][] = [['morning', 'Morgen'], ['noon', 'Mittag'], ['evening', 'Abend']];
const VOLUMES: [number, string][] = [[0, 'Aus'], [0.3, 'Leise'], [0.6, 'Normal'], [1, 'Laut']];
const CAUSES: Record<CrashCause, string> = {
  ground: 'Du bist in den Boden geflogen.', water: 'Du bist im Wasser gelandet.', hard: 'Die Landung war zu hart.',
  trees: 'Die Bäume waren höher als du.', house: 'Da stand ein Haus im Weg.', tower: 'Der Sendeturm stand im Weg.',
};

const KINDS: [TaskKind, string][] = [['lesson', 'Flugschule'], ['rings', 'Ringe auf Zeit'], ['landing', 'Landewertung']];
const PARTS: [LandingPart, string, number][] = [['sink', 'Sinkrate', 40], ['centre', 'Mittellinie', 20], ['point', 'Aufsetzpunkt', 20], ['straight', 'Schräglage und Schieben', 10], ['bounces', 'Hüpfer', 10]];
const stars = (n: number) => html`<span class="stars">${'★'.repeat(n)}<i>${'★'.repeat(3 - n)}</i></span>`;

/** Menus and the main loop. */
export class App {
  private ui = document.getElementById('ui')!;
  private hud = document.getElementById('hud')!;
  private prefs = loadPrefs();
  private camera = new THREE.PerspectiveCamera(55, viewAspect(), 1.5, 160000);
  private world: World | null = null;
  private free: FreeCamera | null = null;
  private flight: Flight | null = null;
  private survey: Survey | null = null;
  private report = '';
  private results = new Results();
  private tasks: Task[] = [];
  /** what is being flown; null: free flight */
  private task: Task | null = null;
  /** computing time of the last picture (ms) */
  private work = 0;
  /** the chosen aircraft, parked on the runway behind the menu */
  private parked: { id: string; model: AircraftModel } | null = null;
  private map: MiniMap | null = null;
  private scale = new RenderScale(targetFps);
  private screen: Screen = 'main';
  private nav: MenuNav;

  constructor() {
    this.nav = new MenuNav(this.ui, () => this.screen !== 'none');
    this.ui.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
      if (b) this.action(b.dataset.a!, b.dataset.id ?? '');
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && (this.free || this.survey)) this.menu();
    });
    setHtml(this.ui, html`<div class="panel"><h2>Spidi Flight</h2><p class="hint" id="load">Gelände wird geladen …</p></div>`);
    World.load((s) => {
      const el = document.getElementById('load');
      if (el) el.textContent = `Gelände wird geladen … ${Math.round(s * 100)} %`;
    }).then((w) => {
      this.world = w;
      this.tasks = createTasks(w.terrain.runways);
      w.setTime(this.prefs.time);
      audio.setVolume(this.prefs.volume);
      this.map = new MiniMap(w.terrain.field);
      const query = new URLSearchParams(location.search), view = query.get('blick')?.split(',').map(Number);
      if (query.get('messflug') === '1') this.measure();
      // fixed viewpoint for comparing pictures: x, y, z, course and tilt in degrees
      else if (view?.length === 5 && view.every(Number.isFinite)) this.look(view[0], view[1], view[2], (-view[3] * Math.PI) / 180, (view[4] * Math.PI) / 180);
      else this.menu();
      let last = performance.now();
      const loop = (now: number) => {
        requestAnimationFrame(loop);
        const start = performance.now();
        // the first picture may have been due before the loop was started: time must not run backwards
        this.frame(Math.max(0, now - last), now / 1000);
        this.work = performance.now() - start;
        last = Math.max(last, now);
      };
      requestAnimationFrame(loop);
    }, (e: unknown) => {
      console.error(e);
      setHtml(this.ui, html`<div class="panel"><h2>Spidi Flight</h2><p class="error">Das Gelände konnte nicht geladen werden. Bitte Seite neu laden.</p></div>`);
    });
  }

  private show(screen: Screen, content: SafeHtml) {
    this.screen = screen;
    this.ui.classList.toggle('hidden', screen === 'none');
    setHtml(this.ui, content);
    if (screen !== 'none') this.nav.focusFirst(screen);
  }

  private menu() {
    this.free?.dispose();
    this.flight?.dispose();
    this.survey?.dispose();
    this.free = this.flight = this.survey = null;
    this.ui.classList.remove('dim');
    this.park();
    setHtml(this.hud, html``);
    this.show('main', html`<div class="menu main">
      <h1 class="logo">Spidi<span>Flight</span></h1>
      <div class="tagline">Über den Lindenberg und das Seetal</div>
      <button class="big" data-a="fly" autofocus>Losfliegen<small>${this.plane().name} · ${MODES.find(([m]) => m === this.prefs.mode)![1]}</small></button>
      <button class="big" data-a="tasks">Aufgaben<small>Flugschule, Ringe auf Zeit, Landewertung</small></button>
      ${this.planes()}
      <div class="hint shade">${this.plane().info}</div>
      ${this.modes()}
      <div class="toggle"><span>Start</span>${STARTS.map(([id, name]) => html`<button data-a="start" data-id="${id}" class="${id === this.prefs.start ? 'on' : ''}">${name}</button>`)}</div>
      <div class="toggle"><span>Tageszeit</span>${TIMES.map(([id, name]) => html`<button data-a="time" data-id="${id}" class="${id === this.prefs.time ? 'on' : ''}">${name}</button>`)}</div>
      <button class="big secondary" data-a="settings">Einstellungen</button>
      <button class="big secondary" data-a="free">Landschaft ansehen</button>
      <button class="big secondary" data-a="credits">Credits</button>
      <div class="hint shade">Version ${__APP_VERSION__}</div>
    </div>`);
  }

  private planes() {
    return html`<div class="toggle"><span>Flugzeug</span>${AIRCRAFT.map((a) => html`<button data-a="aircraft" data-id="${a.id}" class="${a.id === this.prefs.aircraft ? 'on' : ''}">${a.name}</button>`)}</div>`;
  }

  private modes() {
    return html`<div class="toggle"><span>Steuerung</span>${MODES.map(([id, name, info]) => html`<button data-a="mode" data-id="${id}" title="${info}" class="${id === this.prefs.mode ? 'on' : ''}">${name}</button>`)}</div>`;
  }

  private taskList() {
    this.menu();
    const { mode, aircraft } = this.prefs;
    const card = (t: Task) => {
      const best = this.results.best(t.id, mode, aircraft), ok = t.modes.includes(mode);
      const note = !ok ? 'nur mit «Pilot»' : t.kind === 'lesson' || !best ? t.info : t.kind === 'rings' ? `Bestzeit ${clock(best.ticks)}` : `Bestwert ${best.points} Punkte`;
      return html`<button class="card" data-a="task" data-id="${t.id}" ${!ok && 'disabled'}><b>${t.name}</b>${stars(this.results.stars(t.id, mode))}<small>${note}</small></button>`;
    };
    this.show('tasks', html`<div class="panel wide tasks"><h2>Aufgaben</h2>${this.modes()}${this.planes()}
      ${KINDS.map(([kind, name]) => html`<h3>${name}</h3><div class="cards">${this.tasks.filter((t) => t.kind === kind).map(card)}</div>`)}
      <div class="row"><button data-a="back">Zurück</button></div></div>`);
  }

  private finished(o: Outcome) {
    const { task, result: r, before } = o, i = this.tasks.indexOf(task), next = this.tasks[i + 1], follows = task.kind === 'lesson' && next?.kind === 'lesson' && next.modes.includes(this.prefs.mode);
    const praise = ['Noch nicht geschafft', 'Geschafft', 'Gut gemacht', 'Perfekt'][r.stars];
    this.ui.classList.add('dim');
    this.show('result', html`<div class="menu"><div class="panel over"><h2>${praise}</h2><div class="result-stars">${stars(r.stars)}</div>
      <p><b>${task.name}</b>${o.record && before ? ' · neue Bestleistung' : ''}</p>
      ${r.landing ? this.landing(r.landing) : html`<p class="hint">${r.missed ? `${r.missed} Ringe verfehlt` : 'Alle Ringe getroffen'}${task.kind === 'rings' ? ` · Zeit ${clock(r.ticks)}` : ''}</p>`}
      ${task.kind === 'rings' && before && html`<p class="hint">Bisher ${clock(before.ticks)}</p>`}
      <div class="menu">${follows && r.stars > 0 && html`<button class="big" data-a="task" data-id="${next.id}" autofocus>Weiter: ${next.name}</button>`}
        <button class="big ${follows && r.stars > 0 ? 'secondary' : ''}" data-a="fly">Nochmals</button><button class="big secondary" data-a="tasks">Aufgaben</button></div></div></div>`);
  }

  private landing(l: LandingScore) {
    const v = l.values, u = units(this.prefs.units), len = (m: number) => `${u.height(m)} ${u.heightUnit}`;
    const text: Record<LandingPart, string> = { sink: `${u.climb(v.sink)} ${u.climbUnit}`, centre: len(v.centre), point: len(v.point), straight: `${Math.round((v.straight * 180) / Math.PI)}°`, bounces: String(v.bounces) };
    return html`<table class="score">${PARTS.map(([k, name, max]) => html`<tr><td>${name}</td><td>${text[k]}</td><td>${Math.round(l.points[k])} / ${max}</td></tr>`)}
      <tr class="sum"><td>Total</td><td></td><td>${l.total} / 100</td></tr></table>${!l.onRunway && html`<p class="hint">Neben der Piste zählt die Landung nicht.</p>`}`;
  }

  private park() {
    const w = this.world!, spec = this.plane(), id = `${spec.id} ${this.prefs.start}`;
    if (this.parked?.id === id) return;
    this.unpark();
    const model = new AircraftModel(spec), st = startState(spec, 'runway', w.terrain.field, this.home());
    model.root.position.set(st.pos.x, st.pos.y, st.pos.z);
    model.root.quaternion.set(st.q.x, st.q.y, st.q.z, st.q.w);
    w.scene.add(model.root);
    this.parked = { id, model };
  }

  private unpark() {
    this.parked?.model.root.removeFromParent();
    this.parked?.model.dispose();
    this.parked = null;
  }

  /** runway of the chosen start */
  private home() {
    const { runways } = this.world!.terrain;
    return runways.find((r) => r.spec.id === this.prefs.start) ?? runways[0];
  }

  private plane() {
    return AIRCRAFT.find((a) => a.id === this.prefs.aircraft)!;
  }

  private settings() {
    const p = this.prefs, onOff = (key: 'calm' | 'invert' | 'guide') => [[true, 'Ein'], [false, 'Aus']].map(([v, name]) => html`<button data-a="set-${key}" data-id="${String(v)}" class="${p[key] === v ? 'on' : ''}">${name}</button>`);
    this.show('settings', html`<div class="panel"><h2>Einstellungen</h2>
      <div class="toggle"><span>Grafik (lädt neu)</span>${GRAPHICS.map(([id, name]) => html`<button data-a="graphics" data-id="${id}" class="${p.graphics === id ? 'on' : ''}">${name}</button>`)}</div>
      <div class="toggle"><span>Ruhige Kamera</span>${onOff('calm')}</div>
      <div class="toggle"><span>Pilot: Stick hoch = steigen</span>${onOff('invert')}</div>
      <div class="toggle"><span>Einfach: Landehilfe</span>${onOff('guide')}</div>
      <div class="toggle"><span>Einfach: Klappen</span>${([['auto', 'Automatisch'], ['hand', 'Von Hand']] as const).map(([v, name]) => html`<button data-a="flaps" data-id="${v}" class="${p.flaps === v ? 'on' : ''}">${name}</button>`)}</div>
      <div class="toggle"><span>Ton</span>${VOLUMES.map(([v, name]) => html`<button data-a="volume" data-id="${String(v)}" class="${p.volume === v ? 'on' : ''}">${name}</button>`)}</div>
      <div class="toggle"><span>Einheiten</span><button data-a="units" data-id="metric" class="${p.units === 'metric' ? 'on' : ''}">km/h, Meter</button><button data-a="units" data-id="aviation" class="${p.units === 'aviation' ? 'on' : ''}">Knoten, Fuss</button></div>
      <div class="row"><button data-a="back">Zurück</button><button data-a="measure">Messflug (rund 4 Minuten)</button></div></div>`);
  }

  private fly() {
    this.flight?.dispose();
    this.unpark();
    this.show('none', html``);
    this.ui.classList.remove('dim');
    this.flight = new Flight(this.world!, this.camera, this.prefs, this.map!, this.hud, this.task, this.results, { pause: () => this.pause(), crash: (c) => this.over(c), done: (o) => this.finished(o) });
  }

  private over(c: Crash) {
    const km = c.metres / 1000, aviation = this.prefs.units === 'aviation', min = Math.floor(c.seconds / 60), sec = Math.floor(c.seconds % 60);
    this.ui.classList.add('dim');
    this.show('over', html`<div class="menu"><div class="panel over"><h2>Game Over</h2>
      <p>${CAUSES[c.cause]}</p>
      <p class="hint">Flugzeit <b>${min}:${String(sec).padStart(2, '0')}</b> · Strecke <b>${(aviation ? km / 1.852 : km).toFixed(1)} ${aviation ? 'NM' : 'km'}</b></p>
      ${this.task && html`<p class="hint">Der Versuch «${this.task.name}» ist beendet.</p>`}<div class="menu"><button class="big" data-a="fly" autofocus>Nochmals</button>${this.task && html`<button class="big secondary" data-a="tasks">Aufgaben</button>`}<button class="big secondary" data-a="menu">Hauptmenü</button></div></div></div>`);
  }

  private measure() {
    this.survey?.dispose();
    this.unpark();
    this.show('none', html``);
    this.ui.classList.remove('dim');
    setHtml(this.hud, html``);
    setRenderScale(1);
    const start = Number(new URLSearchParams(location.search).get('ab')) || 0;
    this.survey = new Survey(this.world!, this.camera, start, (report) => {
      this.menu();
      this.report = report;
      this.show('report', html`<div class="panel wide"><h2>Messflug</h2><pre class="report">${report}</pre>
        <div class="row"><button data-a="menu">Hauptmenü</button><button data-a="copy">Ergebnis kopieren</button><button data-a="measure">Nochmals</button></div></div>`);
    });
  }

  private pause() {
    this.flight!.paused = true;
    this.ui.classList.add('dim');
    this.show('pause', html`<div class="menu"><div class="panel"><h2>Pause</h2>
      <p class="hint">Kamera: , oder △ (Y) · Neustart: Rücktaste oder Select · Werte einstellen: F3</p>
      <div class="menu"><button class="big" data-a="resume" autofocus>Weiter</button><button class="big secondary" data-a="fly">Neu starten</button>${this.task && html`<button class="big secondary" data-a="tasks">Aufgaben</button>`}<button class="big secondary" data-a="menu">Hauptmenü</button></div></div></div>`);
  }

  private action(a: string, id: string) {
    const change = (what: Partial<typeof this.prefs>, again: () => void) => {
      Object.assign(this.prefs, what);
      savePrefs(this.prefs);
      again();
    };
    // aircraft and controls are chosen in two places
    const here = () => (this.screen === 'tasks' ? this.taskList() : this.menu());
    if (a === 'back' || a === 'menu') this.menu();
    else if (a === 'tasks') this.taskList();
    else if (a === 'task') {
      this.task = this.tasks.find((t) => t.id === id) ?? null;
      this.fly();
    } else if (a === 'fly') {
      if (this.screen === 'main') this.task = null;
      this.fly();
    }
    else if (a === 'resume') {
      this.show('none', html``);
      this.ui.classList.remove('dim');
      this.flight!.resume();
    } else if (a === 'aircraft') change({ aircraft: id }, here);
    else if (a === 'mode') change({ mode: id as FlightMode }, here);
    else if (a === 'start') change({ start: id as Start }, () => this.menu());
    else if (a === 'time') change({ time: id as DayTime }, () => {
      this.world!.setTime(this.prefs.time);
      this.menu();
    });
    else if (a === 'volume') change({ volume: Number(id) }, () => {
      audio.setVolume(this.prefs.volume);
      this.settings();
    });
    else if (a === 'settings') this.settings();
    else if (a === 'measure') this.measure();
    else if (a === 'copy') {
      // the clipboard needs https or localhost
      const ask = () => void window.prompt('Ergebnis', this.report);
      if (navigator.clipboard) navigator.clipboard.writeText(this.report).then(() => (this.ui.querySelector('[data-a=copy]')!.textContent = 'Kopiert'), ask);
      else ask();
    }
    else if (a === 'set-calm') change({ calm: id === 'true' }, () => this.settings());
    else if (a === 'set-invert') change({ invert: id === 'true' }, () => this.settings());
    else if (a === 'flaps') change({ flaps: id === 'hand' ? 'hand' : 'auto' }, () => this.settings());
    else if (a === 'set-guide') change({ guide: id === 'true' }, () => this.settings());
    else if (a === 'units') change({ units: id === 'metric' ? 'metric' : 'aviation' }, () => this.settings());
    else if (a === 'graphics') {
      this.prefs.graphics = id as GraphicsLevel;
      savePrefs(this.prefs);
      // antialiasing is fixed when the WebGL context is created
      location.reload();
    } else if (a === 'free') {
      const { spec } = this.home();
      this.look(spec.x + 1200, 1500, spec.z + 1200, 0.9);
    } else if (a === 'credits') this.show('credits', credits());
  }

  /** Free camera at a place (local m); `yaw` counterclockwise from north. */
  private look(x: number, y: number, z: number, yaw: number, pitch = -0.2) {
    this.unpark();
    this.show('none', html``);
    this.camera.position.set(x, y, z);
    this.free = new FreeCamera(this.camera, this.world!.terrain.field, this.prefs.deadZone);
    [this.free.yaw, this.free.pitch] = [yaw, pitch];
    this.camera.near = 1.5;
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();
    setHtml(this.hud, html`<div class="help">WASD fliegen · Pfeile oder Maus drehen · R/F hoch/runter · Umschalt schneller · Esc Menü</div>`);
  }

  private frame(ms: number, time: number) {
    const w = this.world!, dt = Math.min(0.1, ms / 1000), survey = this.survey?.motion;
    // physics waits for its tiles instead of guessing heights
    const st = survey ?? this.flight?.sim.state, ready = w.stream(st?.pos ?? this.camera.position, st?.vel ?? { x: 0, z: 0 });
    if (this.survey) this.survey.frame(dt, ms, this.work, ready);
    else if (this.flight) this.flight.frame(dt, ready);
    else if (this.free) this.free.update(dt);
    if (!this.survey && !this.flight && !this.free) {
      // menu: slow circle around the parked aircraft, which stands on the right half of the picture
      const spec = this.plane(), at = this.parked!.model.root.position, a = 2.2 + time * 0.12, r = 9 + Math.sqrt(spec.wingArea * spec.aspect) * 0.75;
      this.camera.fov = 42;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(at.x + Math.cos(a) * r, at.y + 2.4, at.z + Math.sin(a) * r);
      this.camera.lookAt(at.x, at.y + 0.3, at.z);
      this.camera.rotateY(viewAspect() > 1.2 ? 0.2 : 0);
    }
    // before drawing: a new size clears the canvas
    const scale = this.flight && !this.flight.paused ? this.scale.frame(dt) : null;
    if (scale !== null) setRenderScale(scale);
    const p = this.camera.position;
    renderViewports(w.scene, [{ camera: this.camera, rect: [0, 0, 1, 1], before: () => w.update(this.camera, this.survey?.focus ?? this.flight?.focus ?? this.parked?.model.root.position ?? p, this.flight?.sim.env.wind) }]);
  }
}

export function credits() {
  return html`<div class="panel wide">
    <h2>Credits</h2>
    <p>Spidi Flight ist ein Arcade-Spiel und <b>keine Navigations- oder Schulungshilfe</b>.</p>
    <p class="hint"><b>Höhendaten:</b> swissALTIRegio, ©swisstopo. Quellen: Bundesamt für Landestopografie swisstopo; Tarquini S., I. Isola, M. Favalli,
      A. Battistini, G. Dotta (2023), TINITALY (doi.org/10.13127/tinitaly/1.1); DGM Österreich (geoland.at); DGM1 Bayern (www.geodaten.bayern.de);
      DGM1 Baden-Württemberg (LGL, www.lgl-bw.de, dl-de/by-2-0); RGEAlti (IGN France, geoservices.ign.fr/rgealti)</p>
    <p class="hint"><b>Pisten, Landnutzung, Strassen, Häuser, Sendeturm:</b> © OpenStreetMap-Mitwirkende, ODbL 1.0 (openstreetmap.org/copyright)</p>
    <p class="hint"><b>Technik:</b> Three.js (MIT). Code: MIT, Adrian S.</p>
    <div class="row"><button data-a="back">Zurück</button></div>
  </div>`;
}
