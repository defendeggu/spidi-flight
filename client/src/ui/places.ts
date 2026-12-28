import { usable, type Runway } from '@spidi-flight/shared';
import type { App } from './app';
import { html } from './html';

/** shown part of the world (local m): the six cantons and Buttwil */
const VIEW = { x0: -33000, z0: -24500, x1: 63000, z1: 70500 };
const share = (v: number, a: number, b: number) => `${(((v - a) / (b - a)) * 100).toFixed(2)}%`;

/** Choice of the airfield on a map. */
export function showPlaces(app: App, runways: readonly Runway[]) {
  const plane = app.plane(), rotor = !!plane.rotor, open = (r: Runway) => usable(r, plane), home = app.prefs.start === 'air' || app.prefs.start === 'water' ? null : app.home(), order = [...runways].sort((a, b) => Number(a.pad) - Number(b.pad) || a.spec.name.localeCompare(b.spec.name, 'de'));
  const short = (r: Runway) => r.spec.name.replace(/^(Flugplatz|Heliport) /, ''), kind = (r: Runway) => (r.pad ? 'Heliport' : `${r.spec.length} m ${r.spec.surface === 'grass' ? 'Gras' : 'Asphalt'}`);
  app.show('places', html`<div class="panel wide places"><h2>Startplatz</h2>
    <div class="places-grid"><div class="places-map" aria-hidden="true">${runways.map((r) => html`<i class="${r.pad ? 'pad' : ''} ${(r.spec.x - VIEW.x0) / (VIEW.x1 - VIEW.x0) > 0.75 ? 'left' : ''} ${r === home ? 'on' : ''}" style="left:${share(r.spec.x, VIEW.x0, VIEW.x1)};top:${share(r.spec.z, VIEW.z0, VIEW.z1)}"><b>${short(r)}</b></i>`)}</div>
    <div class="places-list">${order.map((r) => html`<button data-a="start" data-id="${r.spec.id}" class="${r === home ? 'on' : ''}" ${!open(r) && 'disabled'} ${r === (home ?? app.home()) && 'autofocus'}><b>${short(r)}</b><small>${!r.pad && !open(r) ? `zu kurz: ${r.spec.length} m` : kind(r)}</small></button>`)}
      ${!rotor && html`<p class="hint">${plane.needs ? `«${plane.name}» braucht ${plane.needs} m Piste. ` : ''}Heliports gibt es nur mit dem Rettungshelikopter.</p>`}</div></div>
    <div class="row"><button data-a="back">Zurück</button></div></div>`);
  const { map } = app, box = app.ui.querySelector('.places-map');
  if (!map || !box) return;
  const c = document.createElement('canvas'), { x0, z0, x1, z1 } = VIEW;
  c.width = Math.round((x1 - x0) / map.size);
  c.height = Math.round((z1 - z0) / map.size);
  c.getContext('2d')!.drawImage(map.back, (map.x0 - x0) / map.size, (map.z0 - z0) / map.size);
  box.prepend(c);
}
