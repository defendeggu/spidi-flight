import { attitude, EDGE_WARN, type FlightSim, type Runway } from '@spidi-flight/shared';
import type { FlightInput } from '../input/input';
import { html, setHtml } from './html';
import type { MiniMap } from './minimap';
import type { Prefs } from './prefs';

/** Speed, height and climb in the chosen units. */
export function units(kind: Prefs['units']) {
  return kind === 'metric'
    ? { speed: (v: number) => Math.round(v * 3.6), speedUnit: 'km/h', height: (h: number) => Math.round(h), heightUnit: 'm', climb: (v: number) => v.toFixed(1), climbUnit: 'm/s' }
    : { speed: (v: number) => Math.round(v * 1.94384), speedUnit: 'kt', height: (h: number) => Math.round((h * 3.28084) / 10) * 10, heightUnit: 'ft', climb: (v: number) => String(Math.round((v * 196.85) / 10) * 10), climbUnit: 'ft/min' };
}

const pad3 = (n: number) => String(n).padStart(3, '0');

export class Hud {
  private el: Record<string, HTMLElement> = {};
  private message = { text: '', until: 0 };

  constructor(root: HTMLElement, private prefs: Prefs, private map: MiniMap) {
    const u = units(prefs.units), pilot = prefs.mode === 'pilot';
    setHtml(root, html`<div class="flight">
      <div class="gauge speed"><b data-h="speed">0</b><small>${u.speedUnit}</small></div>
      <div class="gauge height"><b data-h="height">0</b><small>${u.heightUnit} über Boden</small></div>
      ${pilot && html`<div class="horizon"><div class="ball" data-h="ball"></div><i></i></div>
        <div class="panelbar"><span>Kurs <b data-h="course"></b>°</span><span>Steigen <b data-h="climb"></b> ${u.climbUnit}</span>
          <span>Höhe <b data-h="alt"></b> ${u.heightUnit}</span><span>Klappen <b data-h="flaps"></b></span></div>
        <div class="gas"><i data-h="gas"></i><small>Gas</small></div>`}
      <div class="target"><i data-h="arrow">➤</i><span data-h="target"></span></div>
      <div class="warn" data-h="warn"></div>
      <div class="msg" data-h="msg"></div>
      <div class="help" data-h="help"></div>
    </div>`);
    root.querySelectorAll<HTMLElement>('[data-h]').forEach((e) => (this.el[e.dataset.h!] = e));
    root.querySelector('.flight')!.append(map.canvas);
  }

  private set(k: string, text: string) {
    const e = this.el[k];
    if (e && e.textContent !== text) e.textContent = text;
  }

  say(text: string, seconds = 4) {
    this.message = { text, until: performance.now() + seconds * 1000 };
  }

  update(sim: FlightSim, input: FlightInput, seconds: number) {
    const u = units(this.prefs.units), st = sim.state, info = sim.info(), a = attitude(st.q);
    const ground = sim.field.heightAt(st.pos.x, st.pos.z), pilot = sim.mode === 'pilot';
    this.set('speed', String(u.speed(info.speed)));
    this.set('height', String(Math.max(0, u.height(st.pos.y + sim.spec.wheels[0].y - ground))));
    if (pilot) {
      this.set('course', pad3(Math.round((a.heading * 180) / Math.PI) % 360));
      this.set('climb', u.climb(st.vel.y));
      this.set('alt', String(u.height(st.pos.y)));
      this.set('flaps', ['0', '1', '2'][input.flaps]);
      this.el.gas.style.height = `${sim.throttle * 100}%`;
      this.el.ball.style.transform = `rotate(${-a.bank}rad) translateY(${(a.pitch * 180) / Math.PI * 1.6}px)`;
    }
    // arrow to the nearest airfield, relative to the view
    const way = (r: Runway) => Math.hypot(r.spec.x - st.pos.x, r.spec.z - st.pos.z), runway = sim.field.runways.reduce((a, b) => (way(b) < way(a) ? b : a));
    const dx = runway.spec.x - st.pos.x, dz = runway.spec.z - st.pos.z, far = Math.hypot(dx, dz);
    this.el.arrow.style.transform = `rotate(${Math.atan2(dx, -dz) - a.heading - Math.PI / 2}rad)`;
    this.set('target', `${runway.spec.name} · ${this.prefs.units === 'metric' ? `${(far / 1000).toFixed(1)} km` : `${(far / 1852).toFixed(1)} NM`}`);
    this.set('warn', st.crashed ? '' : info.warning && pilot ? 'ABRISS – Nase runter, Gas geben!' : info.edge < EDGE_WARN && sim.turned > 300 ? 'Rand der Welt – bitte umkehren' : '');
    this.set('msg', performance.now() < this.message.until ? this.message.text : '');
    this.set('help', seconds < 22 || (st.onGround && !pilot) ? help(sim, input.device) : '');
    this.map.draw(st.pos.x, st.pos.z, a.heading);
  }
}

function help(sim: FlightSim, device: 'keys' | 'pad') {
  const pad = device === 'pad', ground = sim.state.onGround;
  if (sim.mode === 'easy') {
    if (ground) return pad ? 'R2 halten: losrollen und abheben' : 'Enter halten: losrollen und abheben';
    return pad ? 'Linker Stick: fliegen · R2 schneller · L2 langsamer und landen' : 'Pfeiltasten: fliegen · Enter schneller · F oder - langsamer und landen';
  }
  if (ground) return pad ? 'R2 Vollgas, dann Stick sanft ziehen · L1/R1 lenken' : 'R oder . halten für Gas, dann sanft ziehen (Pfeil ↓) · N/M lenken';
  return pad ? 'Stick · R2/L2 Gas · L1/R1 Seitenruder · □ Klappen · ○ Bremse' : 'Pfeile · R/F Gas · N/M Seitenruder · K Klappen · Leertaste Bremse · , Kamera';
}
