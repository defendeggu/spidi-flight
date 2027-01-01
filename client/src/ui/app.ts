import * as THREE from 'three';
import { AIRCRAFT, aircraftFor, badgesOf, createTasks, encodeInputs, fits, jumpPoints, ownAircraft, PHYSICS, ranked, runwayFor, startState, timed, WEATHERS, weatherById, withEmblem, type CrashCause, type FlightMode, type LandingPart, type LandingScore, type Task, type TaskKind, type TaskRun, type Weather } from '@spidi-flight/shared';
import { audio } from '../audio/audio';
import { FreeCamera } from '../camera/freeCamera';
import { Flight, type Crash, type Outcome, type Player } from '../game/flight';
import { Countdown, ranking, type Finish } from '../game/race';
import { Profiles } from '../game/profiles';
import { RemoteFlight } from '../game/remote';
import { Results, type Best } from '../game/results';
import { Survey } from '../game/survey';
import { SURVEY_ROUTES } from '../game/surveyRoute';
import { submitFlight } from '../net/api';
import { NetRace } from '../net/netRace';
import { Seats } from '../input/seats';
import { ALL_DEVICES } from '../input/input';
import { isTouchDevice, requestTilt, TouchControls } from '../input/touch';
import { createModel, type Model } from '../render/model';
import { RenderScale } from '../render/renderScale';
import { World } from '../render/world';
import { layout, renderer, renderViewports, setRenderScale, targetFps, viewAspect } from '../renderer';
import { html, setHtml, type SafeHtml } from './html';
import { clock, polaroid, scoreText, units } from './hud';
import { COLOURS, Lobby } from './lobby';
import { MenuNav } from './menuNav';
import { MiniMap } from './minimap';
import { emblemOf, newBadges, refreshBadges } from './badges';
import { showBoard } from './board';
import { showControls } from './controls';
import { showMaps } from './maps';
import { showPlaces } from './places';
import { showProfiles } from './profiles';
import { NetworkSession } from './network';
import { showServer } from './server';
import { bindUpdate } from './update';
import { androidVersion, serverFailed } from '../android';
import { loadPrefs, savePrefs, type DayTime, type GraphicsLevel } from './prefs';

const LOGO = html`<h1 class="logo">SPIDI<span>FLIGHT</span></h1>`;
const GRAPHICS: [GraphicsLevel, string][] = [['auto', 'Auto'], ['low', 'Niedrig'], ['medium', 'Mittel'], ['high', 'Hoch']];

export type Screen = 'main' | 'settings' | 'controls' | 'pause' | 'credits' | 'report' | 'over' | 'tasks' | 'result' | 'lobby' | 'none' | 'profiles' | 'profile' | 'board' | 'net' | 'net-rooms' | 'net-room' | 'net-menu' | 'net-results' | 'server' | 'places' | 'maps';
/** Buttons of a screen: data-a → what happens. */
export type Actions = Record<string, (id: string, el: HTMLElement) => void>;

const MODES: [FlightMode, string, string][] = [['easy', 'Einfach', 'Hält sich selbst in der Luft'], ['pilot', 'Pilot', 'Du steuerst alles selbst']];
const TIMES: [DayTime, string][] = [['morning', 'Morgen'], ['noon', 'Mittag'], ['evening', 'Abend']];
const VOLUMES: [number, string][] = [[0, 'Aus'], [0.3, 'Leise'], [0.6, 'Normal'], [1, 'Laut']];
const CAUSES: Record<CrashCause, string> = {
  ground: 'Du bist in den Boden geflogen.', water: 'Du bist im Wasser gelandet.', hard: 'Die Landung war zu hart.',
  trees: 'Die Bäume waren höher als du.', house: 'Da stand ein Haus im Weg.', tower: 'Der Sendeturm stand im Weg.',
  gear: 'Das Fahrwerk war noch eingezogen.', wheels: 'Auf dem Wasser müssen die Räder eingezogen sein.', tanker: 'Du bist mit dem Tankflugzeug zusammengestossen.',
};

const KINDS: [TaskKind, string][] = [['lesson', 'Flugschule'], ['rings', 'Ringe und Air Race'], ['landing', 'Landewertung'], ['rescue', 'Rettungseinsätze mit dem Helikopter'], ['soar', 'Segelflug'], ['tour', 'Rundflug mit Fotos'], ['drop', 'Fallschirmspringer'], ['refuel', 'Luftbetankung']];
const PARTS: [LandingPart, string, number][] = [['sink', 'Sinkrate', 40], ['centre', 'Mittellinie', 20], ['point', 'Aufsetzpunkt', 20], ['straight', 'Schräglage und Schieben', 10], ['bounces', 'Hüpfer', 10]];
const stars = (n: number) => html`<span class="stars">${'★'.repeat(n)}<i>${'★'.repeat(3 - n)}</i></span>`;

/** Menus and the main loop. */
export class App {
  readonly ui = document.getElementById('ui')!;
  private hud = document.getElementById('hud')!;
  readonly prefs = loadPrefs();
  readonly profiles = new Profiles();
  private actions: Actions = {};
  private session: NetworkSession | null = null;
  /** the running network race, its other aircraft and the start signal */
  private net: NetRace | null = null;
  private remotes = new Map<number, RemoteFlight>();
  private counted = 4;
  private rival: { task: string; best: Best; name: string } | null = null;
  private camera = new THREE.PerspectiveCamera(55, viewAspect(), 1.5, 160000);
  private world: World | null = null;
  private free: FreeCamera | null = null;
  /** one per player */
  private flights: Flight[] = [];
  private touch: TouchControls | null = null;
  private lobby: Lobby | null = null;
  readonly seats = new Seats();
  private course = { id: 'lake' };
  private players: Player[] = [];
  private countdown: Countdown | null = null;
  /** results of a race so far, by player; `raceEnd`: seconds since the last one */
  private finished: (Finish | null)[] = [];
  private raceEnd = 0;
  private survey: Survey | null = null;
  private report = '';
  private route = 0;
  private results = new Results(this.profiles.active?.id);
  tasks: Task[] = [];
  /** what is being flown; null: free flight */
  private task: Task | null = null;
  /** computing time of the last picture (ms) */
  private work = 0;
  /** the chosen aircraft, parked on the runway behind the menu */
  private parked: { id: string; model: Model } | null = null;
  map: MiniMap | null = null;
  private scale = new RenderScale(targetFps);
  screen: Screen = 'main';
  /** new badges, shown in the main menu */
  private news = '';
  private nav: MenuNav;

  constructor() {
    this.nav = new MenuNav(this.ui, () => this.screen !== 'none' && this.screen !== 'lobby');
    this.ui.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
      if (!b) return;
      const own = this.actions[b.dataset.a!];
      if (own) own(b.dataset.id ?? '', b);
      else this.action(b.dataset.a!, b.dataset.id ?? '');
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && (this.free || this.survey)) this.menu();
      if (e.code === 'KeyL' && this.free && !e.repeat) {
        this.prefs.names = !this.prefs.names;
        savePrefs(this.prefs);
      }
    });
    // leaving the game in flight, the usual way on a phone, must not cost the flight time
    document.addEventListener('visibilitychange', () => document.hidden && this.flights.length && this.keepLog());
    setHtml(this.ui, html`<div class="menu loading">${LOGO}<div class="hint shade" id="load">Gelände wird geladen …</div><div class="bar"><i></i></div></div>`);
    World.load((s) => {
      const el = document.getElementById('load');
      if (el) el.textContent = `Gelände wird geladen … ${Math.round(s * 100)} %`;
      this.ui.querySelector<HTMLElement>('.loading .bar i')?.style.setProperty('width', `${s * 100}%`);
    }, this.prefs.start).then((w) => {
      this.world = w;
      this.tasks = createTasks(w.terrain.runways.filter((r) => !r.spec.map));
      void this.profiles.sync().then((news) => news && this.screen === 'main' && this.menu());
      this.light();
      audio.setVolume(this.prefs.volume);
      this.map = new MiniMap(w.terrain.field);
      const query = new URLSearchParams(location.search), view = query.get('blick')?.split(',').map(Number);
      if (['1', '2', '3'].includes(query.get('messflug') ?? '')) this.measure(Number(query.get('messflug')) - 1);
      // fixed viewpoint for comparing pictures: x, y, z, course and tilt in degrees
      else if (view?.length === 5 && view.every(Number.isFinite)) this.look(view[0], view[1], view[2], (-view[3] * Math.PI) / 180, (view[4] * Math.PI) / 180);
      else this.menu();
      if (serverFailed()) showServer(this, 'Der Server antwortet nicht. Stimmt die Adresse und läuft er?');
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
      setHtml(this.ui, html`<div class="menu loading">${LOGO}<p class="error shade">Das Gelände konnte nicht geladen werden. Bitte Seite neu laden.</p></div>`);
    });
  }

  /** Time of day and weather: of the task, or as chosen for free flights and the menu. */
  private light(weather: Weather['id'] = this.prefs.weather) {
    this.world!.setTime(this.prefs.time, weather);
  }

  /** Weather of the next flight; a common free flight in the network is always fair. */
  private get air(): Weather['id'] {
    return this.task ? this.task.weather ?? 'fair' : this.net ? 'fair' : this.prefs.weather;
  }

  /** `actions`: buttons only this screen has; they come before the common ones */
  show(screen: Screen, content: SafeHtml, actions: Actions = {}) {
    this.screen = screen;
    this.actions = actions;
    this.ui.classList.toggle('hidden', screen === 'none');
    setHtml(this.ui, content);
    if (screen !== 'none') this.nav.focusFirst(screen);
  }

  /** Badges from the server, in the background; new ones are announced in the main menu, never in flight. */
  private async badges() {
    const changed = await refreshBadges();
    if (this.screen !== 'main') return;
    const news = newBadges(this.profiles.all);
    if (news.length) this.news = news.join(' ');
    if (changed || news.length) this.menu();
  }

  menu() {
    // read once the menu is left
    if (this.screen !== 'main') this.news = '';
    void this.badges();
    this.free?.dispose();
    this.session?.dispose();
    this.session = null;
    this.land();
    this.lobby?.dispose();
    this.survey?.dispose();
    this.free = this.survey = this.lobby = null;
    this.ui.classList.remove('dim');
    this.light();
    this.park();
    setHtml(this.hud, html``);
    this.show('main', html`<div class="menu main">
      ${LOGO}
      <div class="tagline">Über der ganzen Innerschweiz</div>
      ${this.news && html`<div class="notice">${this.news}</div>`}
      <button class="big" data-a="fly" autofocus>Losfliegen<small>${this.plane().name} · ${MODES.find(([m]) => m === this.prefs.mode)![1]}</small></button>
      <button class="big" data-a="tasks">Aufgaben<small>Flugschule, Air Race, Rettung, Fallschirmspringer</small></button>
      <div class="pair">${!isTouchDevice() && html`<button class="big" data-a="lobby">Zu zweit<small>Geteilter Bildschirm</small></button>`}
        <button class="big" data-a="network">Netzwerk<small>Bis zu acht Flugzeuge im Heimnetz</small></button></div>
      <div class="toggle"><span>Spieler</span><button data-a="profiles" class="who">${this.profiles.active ? html`<b>${withEmblem(this.profiles.active.name, emblemOf(this.profiles.active.id))}</b> · ${badgesOf(this.profiles.active.log).length} Abzeichen` : 'Profil wählen'}</button><button data-a="board">Rangliste</button></div>
      ${this.planes()}
      <div class="hint shade">${this.plane().info}</div>
      ${this.modes()}
      <div class="toggle"><span>Start</span><button data-a="start" data-id="air" class="${this.prefs.start === 'air' || (this.prefs.start === 'water' && !this.plane().floats) ? 'on' : ''}">In der Luft, über dem Hallwilersee</button>
        ${this.plane().floats && html`<button data-a="start" data-id="water" class="${this.prefs.start === 'water' ? 'on' : ''}">Auf dem Hallwilersee</button>`}
        <button data-a="start" data-id="${this.home().spec.id}" class="${this.prefs.start === 'air' || this.prefs.start === 'water' ? '' : 'on'}">${this.home().spec.name}</button><button data-a="places">Karte …</button></div>
      <div class="toggle"><span>Tageszeit</span>${TIMES.map(([id, name]) => html`<button data-a="time" data-id="${id}" class="${id === this.prefs.time ? 'on' : ''}">${name}</button>`)}</div>
      <div class="toggle"><span>Wetter</span>${WEATHERS.map((w) => html`<button data-a="weather" data-id="${w.id}" class="${w.id === this.prefs.weather ? 'on' : ''}">${w.name}</button>`)}</div>
      <div class="hint shade">${weatherById(this.prefs.weather).info}</div>
      <div class="toggle"><span>Geografie-Modus</span>${this.names()}</div>
      <div class="hint shade">Schreibt Gemeinden, Berge, Seen und Flüsse an. Im Flug: Taste L</div>
      <div class="pair"><button class="big secondary" data-a="settings">Einstellungen</button>
        <button class="big secondary" data-a="controls">Steuerung</button>
        <button class="big secondary" data-a="free">Landschaft ansehen</button>
        <button class="big secondary" data-a="maps">Karten</button>
        <button class="big secondary" data-a="credits">Credits und Update</button>
        ${androidVersion() && html`<button class="big secondary" data-a="server">Server</button>`}</div>
      <div class="hint shade">Version ${__APP_VERSION__}</div>
    </div>`);
  }

  private names() {
    return ([[false, 'Aus'], [true, 'Ein']] as const).map(([v, name]) => html`<button data-a="names" data-id="${String(v)}" class="${this.prefs.names === v ? 'on' : ''}">${name}</button>`);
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
      const best = this.results.best(t.id, mode, aircraftFor(t, aircraft).id), other = !fits(t, this.plane()) && !ownAircraft(t), ok = t.modes.includes(mode);
      const note = !ok ? 'nur mit «Pilot»' : other && !best ? `${t.info} · mit «${aircraftFor(t, aircraft).name}»` : t.kind === 'lesson' || t.kind === 'tour' || !best || (!timed(t) && !best.points) ? t.info : timed(t) ? `Bestzeit ${clock(best.ticks)}` : `Bestwert ${scoreText(t, best.points)}`;
      return html`<button class="card" data-a="task" data-id="${t.id}" ${!ok && 'disabled'}><b>${t.name}</b>${stars(this.earned(t.id))}<small>${note}</small></button>`;
    };
    this.show('tasks', html`<div class="panel wide tasks"><h2>Aufgaben</h2>${this.modes()}${this.planes()}
      ${KINDS.map(([kind, name]) => html`<h3>${name}</h3><div class="cards">${this.tasks.filter((t) => t.kind === kind).map(card)}</div>`)}
      <div class="row"><button data-a="back">Zurück</button></div></div>`);
  }

  private earned(task: string) {
    return Math.max(this.results.stars(task, this.prefs.mode), this.profiles.active?.log.stars[`${task}:${this.prefs.mode}`] ?? 0);
  }

  /** Sends a finished flight to the ranking of the server; the answer appears in `#rank`, if it is still there. */
  private submit(run: TaskRun, name: string | undefined, show = true) {
    const { task, sim, result } = run, say = (text: string) => { const el = document.getElementById('rank'); if (el && show) el.textContent = text; };
    if (!ranked(task) || !result?.stars) return;
    if (!name) return say('Mit einem Profil kommt dein Ergebnis in die Rangliste.');
    say('Rangliste: Der Server prüft den Flug …');
    submitFlight({ physics: PHYSICS, name, task: task.id, aircraft: sim.spec.id, mode: sim.mode, nr: sim.nr, ticks: result.ticks, points: result.points, inputs: encodeInputs(sim.log.slice(0, run.ticks)) })
      .then((r) => say(r.rank ? `Rangliste: Platz ${r.rank}` : r.error ?? ''), (e: Error) => say(`Rangliste: ${e.message}`));
  }

  /** A ghost from the ranking: the same task, aircraft and controls. */
  challenge(task: Task, aircraft: string, mode: FlightMode, name: string, best: Best) {
    Object.assign(this.prefs, ownAircraft(task) ? { mode } : { aircraft, mode });
    savePrefs(this.prefs);
    this.players = [];
    this.task = task;
    this.rival = { task: task.id, best, name };
    this.fly();
  }

  private showResult(o: Outcome) {
    const { task, result: r, before } = o, i = this.tasks.indexOf(task), next = this.tasks[i + 1], follows = task.kind === 'lesson' && next?.kind === 'lesson' && next.modes.includes(this.prefs.mode);
    const praise = ['Noch nicht geschafft', 'Geschafft', 'Gut gemacht', 'Perfekt'][r.stars];
    this.ui.classList.add('dim');
    this.show('result', html`<div class="menu"><div class="panel over"><h2>${praise}</h2><div class="result-stars">${stars(r.stars)}</div>
      <p><b>${task.name}</b>${o.record && before ? ' · neue Bestleistung' : ''}</p>
      ${r.landing ? this.landing(r.landing) : task.drop ? this.jumps(o) : task.refuel ? this.filled(o) : task.rescue ? html`<p class="hint">Alle in Sicherheit · Zeit ${clock(r.ticks)}</p>` : o.shots.length ? html`<div class="album">${o.shots.map(polaroid)}</div>` : task.soar ? html`<p class="hint">${task.soar.climb ? `Höhe erreicht · Zeit ${clock(r.ticks)}` : `${scoreText(task, r.points)} weit gekommen`}</p>`
        : html`<p class="hint">${r.missed ? `${r.missed} ${task.pylons ? 'Tore' : 'Ringe'} verfehlt` : task.pylons ? 'Alle Tore getroffen' : 'Alle Ringe getroffen'}${r.pylons ? ` · ${r.pylons} Pylonen berührt` : ''}${task.kind === 'rings' ? ` · Zeit ${clock(r.ticks)}` : ''}</p>`}
      ${timed(task) && before && html`<p class="hint">${this.rival ? this.rival.name : 'Bisher'} ${clock(before.ticks)}</p>`}
      ${ranked(task) && html`<p class="hint" id="rank"></p>`}
      <div class="menu">${follows && r.stars > 0 && html`<button class="big" data-a="task" data-id="${next.id}" autofocus>Weiter: ${next.name}</button>`}
        <button class="big ${follows && r.stars > 0 ? 'secondary' : ''}" data-a="fly">Nochmals</button><button class="big secondary" data-a="tasks">Aufgaben</button></div></div></div>`);
    if (this.flights[0]?.run) this.submit(this.flights[0].run, this.profiles.active?.name);
    this.keepLog();
  }

  /** Flight time, landings and stars of the ones who fly here. */
  private keepLog() {
    const all = this.players.length ? this.players.map((p) => this.profiles.get(p.profile)) : [this.profiles.active];
    for (const p of all) if (p) this.profiles.save(p);
  }

  private landing(l: LandingScore) {
    const v = l.values, u = units(this.prefs.units), len = (m: number) => `${u.height(m)} ${u.heightUnit}`;
    const text: Record<LandingPart, string> = { sink: `${u.climb(v.sink)} ${u.climbUnit}`, centre: len(v.centre), point: len(v.point), straight: `${Math.round((v.straight * 180) / Math.PI)}°`, bounces: String(v.bounces) };
    return html`<table class="score">${PARTS.map(([k, name, max]) => html`<tr><td>${name}</td><td>${text[k]}</td><td>${Math.round(l.points[k])} / ${max}</td></tr>`)}
      <tr class="sum"><td>Total</td><td></td><td>${l.total} / 100</td></tr></table>${!l.onRunway && html`<p class="hint">Neben der Piste zählt die Landung nicht.</p>`}`;
  }

  private filled(o: Outcome) {
    const lost = this.flights[0]?.run?.refuel?.lost ?? 0;
    return html`<p class="hint">Vollgetankt in ${clock(o.result.ticks)} · ${lost ? `${lost}-mal abgerissen` : 'nie abgerissen'} · ${o.result.points} Punkte</p>`;
  }

  private jumps(o: Outcome) {
    const u = units(this.prefs.units), all = this.flights[0]?.run?.drop?.jumpers ?? [];
    return html`<table class="score">${all.map((j, i) => html`<tr><td>Springer ${i + 1}</td><td>${u.height(j.far)} ${u.heightUnit} vom Ziel</td><td>${Math.round(jumpPoints(j.far) * 100)} / 100</td></tr>`)}
      <tr class="sum"><td>Schnitt</td><td></td><td>${o.result.points} / 100</td></tr></table>`;
  }

  private park() {
    const w = this.world!, spec = this.plane(), id = `${spec.id} ${this.home().spec.id} ${this.profiles.active?.livery ?? 0}`;
    if (this.parked?.id === id) return;
    this.unpark();
    const model = createModel(spec, this.profiles.active?.livery), st = startState(spec, 'runway', w.terrain.field, this.home());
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
  home() {
    return runwayFor(this.world!.terrain.runways, this.prefs.start, this.plane());
  }

  /** Another player on this device: his own best results. */
  usePlayer() {
    this.results = new Results(this.profiles.active?.id);
  }

  plane() {
    return AIRCRAFT.find((a) => a.id === this.prefs.aircraft)!;
  }

  private settings() {
    const p = this.prefs, onOff = (key: 'calm' | 'invert' | 'guide') => [[true, 'Ein'], [false, 'Aus']].map(([v, name]) => html`<button data-a="set-${key}" data-id="${String(v)}" class="${p[key] === v ? 'on' : ''}">${name}</button>`);
    this.show('settings', html`<div class="panel"><h2>Einstellungen</h2>
      <div class="toggle"><span>Grafik (lädt neu)</span>${GRAPHICS.map(([id, name]) => html`<button data-a="graphics" data-id="${id}" class="${p.graphics === id ? 'on' : ''}">${name}</button>`)}</div>
      <div class="toggle"><span>Ruhige Kamera</span>${onOff('calm')}</div>
      <div class="toggle"><span>Stick hoch = steigen</span>${onOff('invert')}</div>
      <div class="toggle"><span>Einfach: Landehilfe</span>${onOff('guide')}</div>
      <div class="toggle"><span>Einfach: Klappen</span>${([['auto', 'Automatisch'], ['hand', 'Von Hand']] as const).map(([v, name]) => html`<button data-a="flaps" data-id="${v}" class="${p.flaps === v ? 'on' : ''}">${name}</button>`)}</div>
      ${isTouchDevice() && html`<div class="toggle"><span>Lenken auf dem Handy</span>${([[false, 'Stick'], [true, 'Neigen']] as const).map(([v, name]) => html`<button data-a="tilt" data-id="${String(v)}" class="${p.tilt === v ? 'on' : ''}">${name}</button>`)}</div>`}
      <div class="toggle"><span>Ton</span>${VOLUMES.map(([v, name]) => html`<button data-a="volume" data-id="${String(v)}" class="${p.volume === v ? 'on' : ''}">${name}</button>`)}</div>
      <div class="toggle"><span>Einheiten</span><button data-a="units" data-id="metric" class="${p.units === 'metric' ? 'on' : ''}">km/h, Meter</button><button data-a="units" data-id="aviation" class="${p.units === 'aviation' ? 'on' : ''}">Knoten, Fuss</button></div>
      <div class="row"><button data-a="back">Zurück</button><button data-a="measure" data-id="0">Messflug Seetal (4 Minuten)</button><button data-a="measure" data-id="1">Messflug Uri (5 Minuten)</button><button data-a="measure" data-id="2">Messflug Jet-Tempo (3 Minuten)</button></div></div>`);
  }

  /** Ends all flights. */
  private land() {
    if (this.flights.length) this.keepLog();
    this.net?.dispose();
    this.net = null;
    this.remotes.forEach((r) => r.dispose());
    this.remotes.clear();
    this.flights.forEach((f) => f.dispose());
    this.flights = [];
    this.world!.terrain.field.basic = false;
    this.touch?.dispose();
    this.touch = this.countdown = null;
    audio.reset();
    setHtml(this.hud, html``);
  }

  private openLobby() {
    this.menu();
    this.lobby = new Lobby(this.ui, this.prefs, this.seats, this.tasks.filter((t) => t.kind === 'rings'), this.course, this.profiles, {
      show: (content) => this.show('lobby', content),
      back: () => this.menu(),
      start: (players, task) => {
        this.lobby?.dispose();
        this.lobby = null;
        this.players = players;
        this.task = task;
        this.together();
      },
    });
  }

  /** Several players on this device: a race through the rings, or flying around freely. */
  private together(net: NetRace | null = null) {
    const { players, task } = this;
    this.land();
    this.unpark();
    // tasks and network flights are the same for everybody, with or without modules
    this.world!.terrain.field.basic = !!task || !!net;
    this.show('none', html``);
    this.ui.classList.remove('dim');
    this.net = net;
    this.light(this.air);
    this.counted = 4;
    this.finished = players.map(() => null);
    this.raceEnd = 0;
    const rects = layout(players.length, this.prefs.split === 'side');
    if (net && isTouchDevice()) this.touch = new TouchControls(document.getElementById('app')!, this.prefs.tilt);
    this.flights = players.map((player, i) => {
      const root = document.createElement('div'), [x, y, w, h] = rects[i];
      root.className = players.length > 1 ? 'hud-part' : 'hud-part whole';
      Object.assign(root.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });
      this.hud.append(root);
      const flight: Flight = new Flight({
        world: this.world!, prefs: this.prefs, map: new MiniMap(this.world!.terrain.field, this.map!), root, task, weather: this.air, results: null, player, touch: this.touch, log: this.profiles.get(player.profile)?.log, logged: () => this.keepLog(),
        clock: net ? () => net.tick() : undefined,
        ticked: net ? (n) => net.report(i, flight.sim, flight.run, n) : undefined,
        calls: {
          pause: () => (net ? this.session?.showMenu() : this.pause()),
          crash: () => {
            if (!task) return flight.restart();
            if (net) return flight.say('Ausgeschieden', 1e6);
            this.finished[i] = { name: withEmblem(player.name, player.emblem), ticks: null, missed: flight.run!.missed };
            flight.say('Ausgeschieden', 1e6);
          },
          done: () => {
            const own = this.profiles.get(player.profile);
            if (own) own.log.races++;
            if (flight.run) this.submit(flight.run, own?.name, false);
          },
        },
      });
      flight.hold = task !== null && !net;
      return flight;
    });
    this.countdown = task && !net ? new Countdown() : null;
    if (!net) return;
    for (const s of net.others) this.remotes.set(s.idx, new RemoteFlight({ ...s, aircraft: aircraftFor(task, s.aircraft).id }, pilotColour(s.idx), this.world!.scene, this.world!.terrain.field));
    net.onRow = (idx, row) => this.remotes.get(idx)?.push(row);
    net.onFinish = (f) => {
      const own = net.own.findIndex((s) => s.idx === f.idx);
      if (own >= 0) this.flights[own]?.say(f.out ? 'Ausgeschieden' : `Im Ziel: ${clock(f.ticks)}`, 1e6);
      else this.flights.forEach((v) => !v.run?.over && v.say(f.out ? `${f.name} ist ausgeschieden` : `${f.name} ist im Ziel`, 3));
    };
  }

  /** The players of this device for a network race: those of the lobby for two, or the one of the main menu. */
  netPlayers(two: boolean): Player[] {
    if (two && this.players.length) return this.players;
    const p = this.profiles.active;
    return [{ nr: 0, count: 1, name: p?.name ?? (this.prefs.name || 'Gast'), emblem: emblemOf(p?.id), colour: COLOURS[0], aircraft: this.prefs.aircraft, mode: this.prefs.mode, slot: ALL_DEVICES, livery: p?.livery ?? 0, profile: p?.id ?? null }];
  }

  startNet(net: NetRace, players: Player[]) {
    this.players = net.own.map((s) => ({ ...players[s.k], place: s.idx, colour: pilotColour(s.idx), count: net.own.length, nr: s.k }));
    this.task = this.tasks.find((t) => t.id === net.course) ?? null;
    this.together(net);
  }

  /** Lobby for two in front of the rooms of the network. */
  netLobby(done: (players: Player[] | null) => void) {
    this.lobby = new Lobby(this.ui, this.prefs, this.seats, [], { id: '' }, this.profiles, {
      show: (content) => this.show('lobby', content),
      back: () => this.closeLobby(() => done(null)),
      start: (players) => this.closeLobby(() => done((this.players = players))),
    }, true);
  }

  private closeLobby(then: () => void) {
    this.lobby?.dispose();
    this.lobby = null;
    then();
  }

  /** Back to the room after a network race. */
  leaveNet() {
    this.land();
    this.park();
    this.ui.classList.remove('dim');
  }

  resumeNet() {
    this.show('none', html``);
    this.ui.classList.remove('dim');
    this.flights.forEach((f) => f.resume());
  }

  /** Common clock, countdown, the others and the places. */
  private network(dt: number) {
    const net = this.net!;
    net.adjust();
    const tick = net.tick(), n = Math.max(0, Math.ceil(-tick / 60));
    if (n < this.counted) {
      this.counted = n;
      audio.beep(n === 0);
      this.flights.forEach((f) => f.say(n ? String(n) : this.task ? 'Los!' : 'Guten Flug!', 1.2));
    }
    this.remotes.forEach((r) => r.update(tick, dt, this.flights.map((f) => f.focus)));
    this.flights.forEach((f, i) => {
      const dots = [...this.remotes.values()].flatMap((r) => (r.place ? [{ x: r.place.x, z: r.place.z, colour: r.colour }] : []));
      f.map.others = [...dots, ...this.flights.flatMap((o) => (o === f ? [] : [{ x: o.focus.x, z: o.focus.z, colour: o.player!.colour }]))];
      const place = net.places[net.own[i].idx];
      f.place(this.task && place && tick > 0 ? `Platz ${place} von ${net.own.length + net.others.length}` : '');
    });
  }

  /** Countdown, places at the finish and the end of a race. */
  private race(dt: number, ready: boolean) {
    const paused = this.flights.some((f) => f.paused);
    if (!ready || paused || !this.task) return;
    const c = this.countdown?.step(dt);
    if (c) {
      audio.beep(c === 'go');
      this.flights.forEach((f) => {
        f.say(c === 'go' ? 'Los!' : String(c), 1.2);
        f.hold = c !== 'go';
      });
    }
    this.flights.forEach((f, i) => {
      const r = f.run?.result;
      if (!r || this.finished[i]) return;
      this.finished[i] = { name: withEmblem(f.player!.name, f.player!.emblem), ticks: r.ticks, missed: r.missed };
      f.say(`Im Ziel: ${clock(r.ticks)}`, 1e6);
    });
    if (this.finished.some((f) => !f)) return;
    this.raceEnd += dt;
    if (this.raceEnd < 2.5) return;
    this.flights.forEach((f) => f.halt());
    const list = ranking(this.finished as Finish[]);
    this.ui.classList.add('dim');
    this.show('result', html`<div class="menu"><div class="panel over"><h2>${list[0].ticks === null ? 'Niemand im Ziel' : `${list[0].name} gewinnt`}</h2>
      <p><b>${this.task.name}</b></p>
      <table class="score">${list.map((f, i) => html`<tr><td>${i + 1}. ${f.name}</td><td>${f.missed ? `${f.missed} verfehlt` : ''}</td><td>${f.ticks === null ? 'abgestürzt' : clock(f.ticks)}</td></tr>`)}</table>
      <div class="menu"><button class="big" data-a="fly" autofocus>Revanche</button><button class="big secondary" data-a="lobby">Andere Wahl</button><button class="big secondary" data-a="menu">Hauptmenü</button></div></div></div>`);
  }

  private fly() {
    if (this.players.length) return this.together();
    if (this.rival && this.rival.task !== this.task?.id) this.rival = null;
    this.land();
    this.unpark();
    this.world!.terrain.field.basic = !!this.task;
    this.light(this.air);
    this.show('none', html``);
    this.ui.classList.remove('dim');
    const root = document.createElement('div');
    root.className = 'hud-part whole';
    this.hud.append(root);
    if (isTouchDevice()) this.touch = new TouchControls(document.getElementById('app')!, this.prefs.tilt);
    this.flights = [new Flight({
      world: this.world!, prefs: this.prefs, map: this.map!, root, task: this.task, weather: this.air, results: this.results, touch: this.touch, livery: this.profiles.active?.livery, log: this.profiles.active?.log, logged: () => this.keepLog(), rival: this.rival?.best,
      calls: { pause: () => this.pause(), crash: (c) => this.over(c), done: (o) => this.showResult(o) },
    })];
  }

  private over(c: Crash) {
    const km = c.metres / 1000, aviation = this.prefs.units === 'aviation', min = Math.floor(c.seconds / 60), sec = Math.floor(c.seconds % 60);
    this.ui.classList.add('dim');
    this.show('over', html`<div class="menu"><div class="panel over"><h2>Game Over</h2>
      <p>${CAUSES[c.cause]}</p>
      <p class="hint">Flugzeit <b>${min}:${String(sec).padStart(2, '0')}</b> · Strecke <b>${(aviation ? km / 1.852 : km).toFixed(1)} ${aviation ? 'NM' : 'km'}</b></p>
      ${this.task && html`<p class="hint">Der Versuch «${this.task.name}» ist beendet.</p>`}<div class="menu"><button class="big" data-a="fly" autofocus>Nochmals</button>${this.task && html`<button class="big secondary" data-a="tasks">Aufgaben</button>`}<button class="big secondary" data-a="menu">Hauptmenü</button></div></div></div>`);
  }

  /** `route`: 0 = Seetal to the Pilatus, 1 = through the Reuss valley of Uri, 2 = the same as fast as the F/A-18 */
  private measure(route: number) {
    this.route = route;
    this.survey?.dispose();
    this.unpark();
    // every measurement under the same sky
    this.light('fair');
    this.show('none', html``);
    this.ui.classList.remove('dim');
    setHtml(this.hud, html``);
    setRenderScale(1);
    const start = Number(new URLSearchParams(location.search).get('ab')) || 0;
    this.survey = new Survey(this.world!, SURVEY_ROUTES[route], Math.min(4, Math.max(1, Math.round(Number(new URLSearchParams(location.search).get('ansichten'))) || 1)), start, (report) => {
      this.menu();
      this.report = report;
      this.show('report', html`<div class="panel wide"><h2>Messflug</h2><pre class="report">${report}</pre>
        <div class="row"><button data-a="menu">Hauptmenü</button><button data-a="copy">Ergebnis kopieren</button><button data-a="measure">Nochmals</button></div></div>`);
    });
  }

  private pause() {
    this.flights.forEach((f) => f.halt());
    this.ui.classList.add('dim');
    this.show('pause', html`<div class="menu"><div class="panel"><h2>Pause</h2>
      <div class="toggle"><span>Geografie-Modus</span>${this.names()}</div>
      <div class="menu"><button class="big" data-a="resume" autofocus>Weiter</button><button class="big secondary" data-a="fly">Neu starten</button>${this.players.length ? html`<button class="big secondary" data-a="lobby">Andere Wahl</button>` : this.task && html`<button class="big secondary" data-a="tasks">Aufgaben</button>`}<button class="big secondary" data-a="controls">Steuerung</button><button class="big secondary" data-a="menu">Hauptmenü</button></div></div></div>`);
  }

  private startNetwork() {
    this.menu();
    this.session = new NetworkSession(this);
  }

  action(a: string, id: string) {
    const change = (what: Partial<typeof this.prefs>, again: () => void) => {
      Object.assign(this.prefs, what);
      savePrefs(this.prefs);
      again();
    };
    // aircraft and controls are chosen in two places
    const here = () => (this.screen === 'tasks' ? this.taskList() : this.menu());
    if (a === 'back' || a === 'menu') this.menu();
    else if (a === 'tasks') this.taskList();
    else if (a === 'lobby') this.openLobby();
    else if (a === 'network') this.startNetwork();
    else if (a === 'server') showServer(this);
    else if (a === 'controls') showControls(this, this.screen === 'pause' ? () => this.pause() : () => this.menu());
    else if (a === 'profiles') showProfiles(this);
    else if (a === 'board') showBoard(this, this.task && ranked(this.task) ? this.task.id : undefined);
    else if (a === 'tilt') {
      if (id === 'true') void requestTilt();
      change({ tilt: id === 'true' }, () => this.settings());
    }
    else if (a === 'task') {
      this.players = [];
      this.rival = null;
      this.task = this.tasks.find((t) => t.id === id) ?? null;
      this.fly();
    } else if (a === 'fly') {
      if (this.screen === 'main') {
        this.task = this.rival = null;
        this.players = [];
      }
      this.fly();
    }
    else if (a === 'resume') {
      this.show('none', html``);
      this.ui.classList.remove('dim');
      this.flights.forEach((f) => f.resume());
    } else if (a === 'aircraft') change({ aircraft: id }, here);
    else if (a === 'mode') change({ mode: id as FlightMode }, here);
    else if (a === 'start') change({ start: id }, () => this.menu());
    else if (a === 'places') showPlaces(this, this.world!.terrain.runways, this.world!.terrain.modules);
    else if (a === 'maps') showMaps(this, this.world!.terrain.modules);
    else if (a === 'time') change({ time: id as DayTime }, () => {
      this.menu();
    });
    else if (a === 'names') change({ names: id === 'true' }, () => {
      this.flights.forEach((f) => (f.names = this.prefs.names));
      if (this.screen === 'pause') this.pause();
      else this.menu();
    });
    else if (a === 'weather') change({ weather: id as Weather['id'] }, () => this.menu());
    else if (a === 'volume') change({ volume: Number(id) }, () => {
      audio.setVolume(this.prefs.volume);
      this.settings();
    });
    else if (a === 'settings') this.settings();
    else if (a === 'measure') this.measure(id ? Number(id) : this.route);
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
    } else if (a === 'credits') {
      this.show('credits', credits());
      bindUpdate(this.ui.querySelector<HTMLElement>('#update')!);
    }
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
    setHtml(this.hud, html`<div class="help">WASD fliegen · Pfeile oder Maus drehen · R/F hoch/runter · Umschalt schneller · L Namen · Esc Menü</div>`);
  }

  private frame(ms: number, time: number) {
    const w = this.world!, dt = Math.min(0.1, ms / 1000), { flights, survey } = this;
    // physics waits for its tiles instead of guessing heights
    const places = survey ? survey.motions : flights.length ? flights.map((f) => f.sim.state) : [{ pos: this.camera.position, vel: { x: 0, z: 0 } }], ready = w.stream(places);
    if (survey) survey.frame(dt, ms, this.work, ready);
    else if (flights.length) {
      if (this.net) this.network(dt);
      else if (this.players.length) this.race(dt, ready);
      flights.forEach((f) => f.frame(dt, ready));
    } else if (this.free) this.free.update(dt);
    if (!this.survey && !flights.length && !this.free) {
      // menu: slow circle around the parked aircraft, which stands on the right half of the picture
      const spec = this.plane(), at = this.parked!.model.root.position, a = 2.2 + time * 0.12, span = Math.sqrt(spec.wingArea * spec.aspect), r = spec.needs ? 14 + span * 1.15 : 9 + span * 0.75;
      this.camera.fov = 42;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(at.x + Math.cos(a) * r, at.y + 2.4 + (spec.needs ? r * 0.06 : 0), at.z + Math.sin(a) * r);
      this.camera.lookAt(at.x, at.y + 0.3, at.z);
      this.camera.rotateY(viewAspect() > 1.2 ? 0.2 : 0);
    }
    // before drawing: a new size clears the canvas
    const scale = flights.length && !flights[0].paused ? this.scale.frame(dt) : null;
    if (scale !== null) setRenderScale(scale);
    const views = survey ? survey.views.map((v) => ({ ...v, seconds: undefined })) : flights.length ? flights.map((f) => ({ camera: f.view, focus: f.focus, wind: f.sim.env.wind, seconds: f.run?.seconds })) : [{ camera: this.camera, focus: this.parked?.model.root.position ?? this.camera.position, wind: undefined, seconds: undefined }];
    const rects = layout(views.length, this.prefs.split === 'side'), full = renderer.getSize(new THREE.Vector2());
    w.view.only(views.length);
    flights.forEach((f) => f.develop());
    renderViewports(w.scene, views.map((v, i) => ({
      camera: v.camera, rect: rects[i],
      before: () => {
        flights.forEach((f, k) => f.show(k === i));
        const names = flights.length ? flights[i].names : !!this.free && this.prefs.names;
        w.update(v.camera, v.focus, v.wind, i, v.seconds, names ? { w: rects[i][2] * full.x, h: rects[i][3] * full.y } : null);
      },
    })));
  }
}

/** Eight colours that can be told apart in the sky. */
const PILOTS = [...COLOURS, '#8e44c9', '#e2711d', '#0f9aa8', '#d6336c'];
export const pilotColour = (idx: number) => PILOTS[idx % PILOTS.length];

export function credits() {
  return html`<div class="panel wide">
    <h2>Credits</h2>
    <p>Spidi Flight ist ein Arcade-Spiel und <b>keine Navigations- oder Schulungshilfe</b>.</p>
    <p class="hint"><b>Höhendaten:</b> swissALTIRegio, ©swisstopo. Quellen: Bundesamt für Landestopografie swisstopo; Tarquini S., I. Isola, M. Favalli,
      A. Battistini, G. Dotta (2023), TINITALY (doi.org/10.13127/tinitaly/1.1); DGM Österreich (geoland.at); DGM1 Bayern (www.geodaten.bayern.de);
      DGM1 Baden-Württemberg (LGL, www.lgl-bw.de, dl-de/by-2-0); RGEAlti (IGN France, geoservices.ign.fr/rgealti)</p>
    <p class="hint"><b>Gebäude:</b> swissBUILDINGS3D 3.0, ©swisstopo</p>
    <p class="hint"><b>Pisten, Landnutzung, Flüsse, Strassen, Art der Häuser, Sendeturm, Bauwerke von Luzern, Namen:</b> © OpenStreetMap-Mitwirkende, ODbL 1.0 (openstreetmap.org/copyright)</p>
    <p class="hint"><b>Technik:</b> Three.js, ws, in der Windows-App Electron (alle MIT). Code: MIT, Adrian S.</p>
    <div id="update"></div>
    <div class="row"><button data-a="back" autofocus>Zurück</button></div>
  </div>`;
}
