import { AIRCRAFT, airData, attitude, TUNING, type AircraftSpec, type FlightSim } from '@spidi-flight/shared';
import { renderer } from '../renderer';
import { html, setHtml } from './html';

const SPEC_KEYS = ['mass', 'wingArea', 'cd0', 'clMax', 'clMaxFlaps', 'cdFlaps', 'power', 'eta', 'thrustMax', 'rollRate', 'pitchRate', 'yawRate'] as const;
const original = { tuning: { ...TUNING }, specs: new Map(AIRCRAFT.map((a) => [a.id, { ...a }])) };

/** Debug overlay (F3 or ?debug=1): measured values and sliders for all start values (concept, M1). */
export class Debug {
  readonly el = document.createElement('div');
  private stats: HTMLElement;
  private frames = 0;
  private since = performance.now();
  private worst = 0;

  constructor(private spec: AircraftSpec, private tiles: () => string) {
    this.el.className = 'debug';
    const row = (group: string, key: string, value: number, start: number) => {
      const top = start === 0 ? 1 : Math.abs(start) * 3;
      return html`<label><span>${key}</span><input type="range" data-g="${group}" data-k="${key}" min="0" max="${top}" step="${top / 300}" value="${value}"><b>${short(value)}</b></label>`;
    };
    const first = original.specs.get(spec.id)!;
    setHtml(this.el, html`<pre></pre><div class="row"><button data-d="copy">Werte kopieren</button><button data-d="reset">Zurücksetzen</button></div>
      <h4>${spec.name}</h4>${SPEC_KEYS.map((k) => row('spec', k, spec[k], first[k]))}
      <h4>Fluggefühl</h4>${Object.entries(TUNING).map(([k, v]) => row('tuning', k, v, original.tuning[k as keyof typeof TUNING]))}`);
    this.stats = this.el.querySelector('pre')!;
    this.el.addEventListener('input', (e) => {
      const i = e.target as HTMLInputElement, target = (i.dataset.g === 'spec' ? this.spec : TUNING) as unknown as Record<string, number>;
      target[i.dataset.k!] = Number(i.value);
      i.nextElementSibling!.textContent = short(Number(i.value));
    });
    // back to flying: a focused slider would swallow the arrow keys
    this.el.addEventListener('change', (e) => (e.target as HTMLElement).blur());
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-d]');
      if (b?.dataset.d === 'copy') this.copy(b);
      if (b?.dataset.d === 'reset') {
        Object.assign(TUNING, original.tuning);
        Object.assign(this.spec, original.specs.get(this.spec.id));
        this.el.querySelectorAll<HTMLInputElement>('input').forEach((i) => {
          const v = ((i.dataset.g === 'spec' ? this.spec : TUNING) as unknown as Record<string, number>)[i.dataset.k!];
          i.value = String(v);
          i.nextElementSibling!.textContent = short(v);
        });
      }
    });
  }

  /** Only what was changed, ready for tuning.ts and aircraft/index.ts. */
  private copy(button: HTMLElement) {
    const changed = (now: object, was: object) => Object.fromEntries(Object.entries(now).filter(([k, v]) => typeof v === 'number' && v !== (was as Record<string, unknown>)[k]));
    const text = JSON.stringify({ [this.spec.id]: changed(this.spec, original.specs.get(this.spec.id)!), tuning: changed(TUNING, original.tuning) }, null, 1);
    // the clipboard needs https or localhost
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => (button.textContent = 'Kopiert'), () => window.prompt('Werte', text));
    else window.prompt('Werte', text);
  }

  /** `info`: draw calls and triangles of the last picture */
  update(sim: FlightSim, dt: number) {
    this.frames++;
    this.worst = Math.max(this.worst, dt);
    const now = performance.now(), span = now - this.since;
    if (span < 500) return;
    const st = sim.state, a = attitude(st.q), air = airData(st, sim.env.wind), deg = (r: number) => ((r * 180) / Math.PI).toFixed(1);
    const { render, memory } = renderer.info;
    this.stats.textContent = [
      `${((this.frames * 1000) / span).toFixed(0)} Bilder/s, längstes ${(this.worst * 1000).toFixed(0)} ms`,
      `${(render.triangles / 1000).toFixed(0)}k Dreiecke, ${render.calls} Aufrufe, ${memory.geometries} Netze`,
      this.tiles(),
      `v ${(air.speed * 3.6).toFixed(0)} km/h  α ${deg(air.alpha)}°  β ${deg(air.beta)}°`,
      `Nase ${deg(a.pitch)}°  Quer ${deg(a.bank)}°  Gas ${(st.power * 100).toFixed(0)} %`,
      `Steigen ${st.vel.y.toFixed(1)} m/s  Aufsetzen ${st.touchdown.toFixed(1)} m/s`,
      `Ort ${(st.pos.x + 2662000).toFixed(0)} / ${(1220500 - st.pos.z).toFixed(0)}, ${st.pos.y.toFixed(0)} m`,
    ].join('\n');
    [this.frames, this.since, this.worst] = [0, now, 0];
  }
}

const short = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(3));
