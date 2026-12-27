import * as THREE from 'three';
import { AIRCRAFT, startState, type FlightMode, type StartPlace } from '@spidi-flight/shared';
import { FreeCamera } from '../camera/freeCamera';
import { Flight } from '../game/flight';
import { Survey } from '../game/survey';
import { AircraftModel } from '../render/aircraftModel';
import { RenderScale } from '../render/renderScale';
import { World } from '../render/world';
import { renderViewports, setRenderScale, targetFps, viewAspect } from '../renderer';
import { html, setHtml, type SafeHtml } from './html';
import { MenuNav } from './menuNav';
import { MiniMap } from './minimap';
import { loadPrefs, savePrefs, type GraphicsLevel } from './prefs';

const GRAPHICS: [GraphicsLevel, string][] = [['auto', 'Auto'], ['low', 'Niedrig'], ['medium', 'Mittel'], ['high', 'Hoch']];

type Screen = 'main' | 'settings' | 'pause' | 'credits' | 'report' | 'none';

const MODES: [FlightMode, string, string][] = [['easy', 'Einfach', 'Hält sich selbst in der Luft'], ['pilot', 'Pilot', 'Du steuerst alles selbst']];
const STARTS: [StartPlace, string][] = [['air', 'In der Luft, über dem Hallwilersee'], ['runway', 'Auf der Piste in Buttwil']];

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
      this.map = new MiniMap(w.terrain.field, w.terrain.runway);
      if (new URLSearchParams(location.search).get('messflug') === '1') this.measure();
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
      <div class="toggle"><span>Flugzeug</span>${AIRCRAFT.map((a) => html`<button data-a="aircraft" data-id="${a.id}" class="${a.id === this.prefs.aircraft ? 'on' : ''}">${a.name}</button>`)}</div>
      <div class="hint shade">${this.plane().info}</div>
      <div class="toggle"><span>Steuerung</span>${MODES.map(([id, name, info]) => html`<button data-a="mode" data-id="${id}" title="${info}" class="${id === this.prefs.mode ? 'on' : ''}">${name}</button>`)}</div>
      <div class="toggle"><span>Start</span>${STARTS.map(([id, name]) => html`<button data-a="start" data-id="${id}" class="${id === this.prefs.start ? 'on' : ''}">${name}</button>`)}</div>
      <button class="big secondary" data-a="settings">Einstellungen</button>
      <button class="big secondary" data-a="free">Landschaft ansehen</button>
      <button class="big secondary" data-a="credits">Credits</button>
      <div class="hint shade">Version ${__APP_VERSION__}</div>
    </div>`);
  }

  private park() {
    const w = this.world!, spec = this.plane();
    if (this.parked?.id === spec.id) return;
    this.unpark();
    const model = new AircraftModel(spec), st = startState(spec, 'runway', w.terrain.field, w.terrain.runway);
    model.root.position.set(st.pos.x, st.pos.y, st.pos.z);
    model.root.quaternion.set(st.q.x, st.q.y, st.q.z, st.q.w);
    w.scene.add(model.root);
    this.parked = { id: spec.id, model };
  }

  private unpark() {
    this.parked?.model.root.removeFromParent();
    this.parked?.model.dispose();
    this.parked = null;
  }

  private plane() {
    return AIRCRAFT.find((a) => a.id === this.prefs.aircraft)!;
  }

  private settings() {
    const p = this.prefs, onOff = (key: 'calm' | 'invert') => [[true, 'Ein'], [false, 'Aus']].map(([v, name]) => html`<button data-a="set-${key}" data-id="${String(v)}" class="${p[key] === v ? 'on' : ''}">${name}</button>`);
    this.show('settings', html`<div class="panel"><h2>Einstellungen</h2>
      <div class="toggle"><span>Grafik (lädt neu)</span>${GRAPHICS.map(([id, name]) => html`<button data-a="graphics" data-id="${id}" class="${p.graphics === id ? 'on' : ''}">${name}</button>`)}</div>
      <div class="toggle"><span>Ruhige Kamera</span>${onOff('calm')}</div>
      <div class="toggle"><span>Pilot: Stick hoch = steigen</span>${onOff('invert')}</div>
      <div class="toggle"><span>Einheiten</span><button data-a="units" data-id="metric" class="${p.units === 'metric' ? 'on' : ''}">km/h, Meter</button><button data-a="units" data-id="aviation" class="${p.units === 'aviation' ? 'on' : ''}">Knoten, Fuss</button></div>
      <div class="row"><button data-a="back">Zurück</button><button data-a="measure">Messflug (rund 4 Minuten)</button></div></div>`);
  }

  private fly() {
    this.flight?.dispose();
    this.unpark();
    this.show('none', html``);
    this.ui.classList.remove('dim');
    this.flight = new Flight(this.world!, this.camera, this.prefs, this.map!, this.hud, () => this.pause());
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
      <div class="menu"><button class="big" data-a="resume" autofocus>Weiter</button><button class="big secondary" data-a="fly">Neu starten</button><button class="big secondary" data-a="menu">Hauptmenü</button></div></div></div>`);
  }

  private action(a: string, id: string) {
    const change = (what: Partial<typeof this.prefs>, again: () => void) => {
      Object.assign(this.prefs, what);
      savePrefs(this.prefs);
      again();
    };
    if (a === 'back' || a === 'menu') this.menu();
    else if (a === 'fly') this.fly();
    else if (a === 'resume') {
      this.show('none', html``);
      this.ui.classList.remove('dim');
      this.flight!.resume();
    } else if (a === 'aircraft') change({ aircraft: id }, () => this.menu());
    else if (a === 'mode') change({ mode: id as FlightMode }, () => this.menu());
    else if (a === 'start') change({ start: id as StartPlace }, () => this.menu());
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
    else if (a === 'units') change({ units: id === 'metric' ? 'metric' : 'aviation' }, () => this.settings());
    else if (a === 'graphics') {
      this.prefs.graphics = id as GraphicsLevel;
      savePrefs(this.prefs);
      // antialiasing is fixed when the WebGL context is created
      location.reload();
    } else if (a === 'free') {
      this.unpark();
      this.show('none', html``);
      const { spec } = this.world!.terrain.runway;
      this.camera.position.set(spec.x + 1200, 1500, spec.z + 1200);
      this.free = new FreeCamera(this.camera, this.world!.terrain.field, this.prefs.deadZone);
      this.free.yaw = 0.9;
      this.camera.fov = 55;
      this.camera.updateProjectionMatrix();
      setHtml(this.hud, html`<div class="help">WASD fliegen · Pfeile oder Maus drehen · R/F hoch/runter · Umschalt schneller · Esc Menü</div>`);
    } else if (a === 'credits') this.show('credits', credits());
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
    renderViewports(w.scene, [{ camera: this.camera, rect: [0, 0, 1, 1], before: () => w.update(this.camera, this.survey?.focus ?? this.flight?.focus ?? this.parked?.model.root.position ?? p) }]);
  }
}

export function credits() {
  return html`<div class="panel wide">
    <h2>Credits</h2>
    <p>Spidi Flight ist ein Arcade-Spiel und <b>keine Navigations- oder Schulungshilfe</b>.</p>
    <p class="hint"><b>Höhendaten:</b> swissALTIRegio, ©swisstopo. Quellen: Bundesamt für Landestopografie swisstopo; Tarquini S., I. Isola, M. Favalli,
      A. Battistini, G. Dotta (2023), TINITALY (doi.org/10.13127/tinitaly/1.1); DGM Österreich (geoland.at); DGM1 Bayern (www.geodaten.bayern.de);
      DGM1 Baden-Württemberg (LGL, www.lgl-bw.de, dl-de/by-2-0); RGEAlti (IGN France, geoservices.ign.fr/rgealti)</p>
    <p class="hint"><b>Pistenlage:</b> © OpenStreetMap-Mitwirkende, ODbL 1.0 (openstreetmap.org/copyright)</p>
    <p class="hint"><b>Technik:</b> Three.js (MIT). Code: MIT, Adrian S.</p>
    <div class="row"><button data-a="back">Zurück</button></div>
  </div>`;
}
