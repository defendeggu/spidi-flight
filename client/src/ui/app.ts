import * as THREE from 'three';
import { FreeCamera } from '../camera/freeCamera';
import { World } from '../render/world';
import { renderViewports, viewAspect } from '../renderer';
import { html, setHtml, type SafeHtml } from './html';
import { MenuNav } from './menuNav';
import { loadPrefs, savePrefs, type GraphicsLevel } from './prefs';

const GRAPHICS: [GraphicsLevel, string][] = [['auto', 'Auto'], ['low', 'Niedrig'], ['medium', 'Mittel'], ['high', 'Hoch']];

type Screen = 'main' | 'credits' | 'none';

/** Menus and the main loop. */
export class App {
  private ui = document.getElementById('ui')!;
  private hud = document.getElementById('hud')!;
  private prefs = loadPrefs();
  private camera = new THREE.PerspectiveCamera(55, viewAspect(), 1, 24000);
  private world: World | null = null;
  private free: FreeCamera | null = null;
  private screen: Screen = 'main';
  private nav: MenuNav;

  constructor() {
    this.nav = new MenuNav(this.ui, () => this.screen !== 'none');
    this.ui.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
      if (b) this.action(b.dataset.a!, b.dataset.id ?? '');
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.free) this.menu();
    });
    setHtml(this.ui, html`<div class="panel"><h2>Spidi Flight</h2><p class="hint" id="load">Gelände wird geladen …</p></div>`);
    World.load((s) => {
      const el = document.getElementById('load');
      if (el) el.textContent = `Gelände wird geladen … ${Math.round(s * 100)} %`;
    }).then((w) => {
      this.world = w;
      this.menu();
      let last = performance.now();
      const loop = (now: number) => {
        requestAnimationFrame(loop);
        this.frame(Math.min(0.1, (now - last) / 1000), now / 1000);
        last = now;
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
    this.free = null;
    setHtml(this.hud, html``);
    this.show('main', html`<div class="menu main">
      <h1 class="logo">Spidi<span>Flight</span></h1>
      <div class="tagline">Über den Lindenberg und das Seetal</div>
      <button class="big" data-a="free">Landschaft ansehen<small>Freie Kamera über dem Seetal</small></button>
      <button class="big secondary" data-a="credits">Credits<small>Quellen und Lizenzen</small></button>
      <div class="toggle graphics"><span>Grafik</span>${GRAPHICS.map(([id, name]) => html`<button data-a="graphics" data-id="${id}" class="${this.prefs.graphics === id ? 'on' : ''}">${name}</button>`)}</div>
      <div class="hint">Version ${__APP_VERSION__}</div>
    </div>`);
  }

  private action(a: string, id: string) {
    if (a === 'back') this.menu();
    else if (a === 'graphics') {
      this.prefs.graphics = id as GraphicsLevel;
      savePrefs(this.prefs);
      // antialiasing is fixed when the WebGL context is created
      location.reload();
    } else if (a === 'free') {
      this.show('none', html``);
      const { spec } = this.world!.terrain.runway;
      this.camera.position.set(spec.x + 1200, 1500, spec.z + 1200);
      this.free = new FreeCamera(this.camera, this.world!.terrain.field, this.prefs.deadZone);
      this.free.yaw = 0.9;
      setHtml(this.hud, html`<div class="help">WASD fliegen · Pfeile oder Maus drehen · R/F hoch/runter · Umschalt schneller · Esc Menü</div>`);
    } else if (a === 'credits') this.show('credits', credits());
  }

  private frame(dt: number, time: number) {
    const w = this.world!;
    if (this.free) this.free.update(dt);
    else {
      // menu: slow circle over the airfield, lake in the background
      const { spec } = w.terrain.runway, a = time * 0.03;
      this.camera.position.set(spec.x + Math.cos(a) * 900, 1130, spec.z + Math.sin(a) * 900);
      this.camera.lookAt(spec.x - 1200, 720, spec.z);
    }
    const p = this.camera.position;
    renderViewports(w.scene, [{ camera: this.camera, rect: [0, 0, 1, 1], before: () => w.update(p, p) }]);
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
