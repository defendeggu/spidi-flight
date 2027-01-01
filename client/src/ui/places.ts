import { usable, type Runway } from '@spidi-flight/shared';
import type { App } from './app';
import { html, setHtml } from './html';

/** shown part of the world (local m): the six cantons and Buttwil */
const VIEW = { x0: -33000, z0: -24500, x1: 63000, z1: 70500 };
const share = (v: number, a: number, b: number) => `${(((v - a) / (b - a)) * 100).toFixed(2)}%`;
/** «Zürich» is found by «zurich» too */
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const short = (r: Runway) => r.spec.name.replace(/^(Flugplatz|Flughafen|Heliport) /, '');

/** Square around the airfields of a module. */
function around(runways: readonly Runway[]): typeof VIEW {
  const xs = runways.map((r) => r.spec.x), zs = runways.map((r) => r.spec.z), x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2;
  const half = Math.max(20000, (Math.max(...xs) - Math.min(...xs)) / 2 + 10000, (Math.max(...zs) - Math.min(...zs)) / 2 + 10000);
  return { x0: x - half, z0: z - half, x1: x + half, z1: z + half };
}

/** Choice of the airfield on a map, by region and with a search over all of them. */
export function showPlaces(app: App, runways: readonly Runway[], modules: readonly { id: string; name: string }[]) {
  const plane = app.plane(), rotor = !!plane.rotor, open = (r: Runway) => usable(r, plane), home = app.prefs.start === 'air' || app.prefs.start === 'water' ? null : app.home();
  const kind = (r: Runway) => (r.pad ? 'Heliport' : `${r.spec.length} m ${r.spec.surface === 'grass' ? 'Gras' : 'Asphalt'}`);
  const regions = [{ id: '', name: 'Innerschweiz' }, ...modules.filter((m) => runways.some((r) => r.spec.map === m.id))];
  let region = (home ?? app.home()).spec.map ?? '', search = '';
  const list = (rs: readonly Runway[]) => [...rs].sort((a, b) => Number(a.pad) - Number(b.pad) || short(a).localeCompare(short(b), 'de'));
  const button = (r: Runway) => html`<button data-a="start" data-id="${r.spec.id}" class="${r === home ? 'on' : ''}" ${!open(r) && 'disabled'} ${r === (home ?? app.home()) && 'autofocus'}><b>${short(r)}</b><small>${!r.pad && !open(r) ? `zu kurz: ${r.spec.length} m` : kind(r)}</small></button>`;
  const choices = () => {
    const words = plain(search).split(/\s+/).filter(Boolean), found = words.length ? runways.filter((r) => words.every((w) => plain(r.spec.name).includes(w))) : runways.filter((r) => (r.spec.map ?? '') === region);
    return html`${list(found).map(button)}${!found.length && html`<p class="hint">Kein Flugplatz heisst so.</p>`}
      ${!rotor && html`<p class="hint">${plane.needs ? `«${plane.name}» braucht ${plane.needs} m Piste. ` : ''}Heliports gibt es nur mit dem Rettungshelikopter.</p>`}`;
  };
  const draw = () => {
    const here = runways.filter((r) => (r.spec.map ?? '') === region), view = region ? around(here) : VIEW, { x0, z0, x1, z1 } = view;
    const inside = runways.filter((r) => r.spec.x > x0 && r.spec.x < x1 && r.spec.z > z0 && r.spec.z < z1 && (region || !r.spec.map));
    app.show('places', html`<div class="panel wide places"><h2>Startplatz</h2>
      ${regions.length > 1 && html`<div class="toggle">${regions.map((m) => html`<button data-a="region" data-id="${m.id}" class="${m.id === region ? 'on' : ''}">${m.name}</button>`)}<input class="name" id="places-search" type="search" placeholder="Suchen" aria-label="Flugplatz suchen" maxlength="40" autocomplete="off" value="${search}" /></div>`}
      <div class="places-grid"><div class="places-map" aria-hidden="true">${inside.map((r) => html`<i class="${r.pad ? 'pad' : ''} ${(r.spec.x - x0) / (x1 - x0) > 0.75 ? 'left' : ''} ${r === home ? 'on' : ''}" style="left:${share(r.spec.x, x0, x1)};top:${share(r.spec.z, z0, z1)}"><b>${short(r)}</b></i>`)}</div>
      <div class="places-list">${choices()}</div></div>
      <div class="row"><button data-a="back">Zurück</button></div></div>`, {
      region: (id) => {
        [region, search] = [id, ''];
        draw();
        app.ui.querySelector<HTMLElement>(`[data-a="region"][data-id="${id}"]`)?.focus();
      },
    });
    app.ui.querySelector<HTMLInputElement>('#places-search')?.addEventListener('input', (e) => {
      search = (e.target as HTMLInputElement).value;
      setHtml(app.ui.querySelector('.places-list')!, choices());
    });
    const { map } = app, box = app.ui.querySelector('.places-map');
    if (!map || !box) return;
    const c = document.createElement('canvas');
    c.width = Math.round((x1 - x0) / map.size);
    c.height = Math.round((z1 - z0) / map.size);
    c.getContext('2d')!.drawImage(map.back, (map.x0 - x0) / map.size, (map.z0 - z0) / map.size);
    box.prepend(c);
  };
  draw();
}
