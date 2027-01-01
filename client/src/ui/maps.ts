import type { MapsInfo, MapState } from '@spidi-flight/shared';
import { androidVersion, isBundled } from '../android';
import { changeMap, mapsInfo } from '../maps';
import type { App } from './app';
import { html, setHtml, type SafeHtml } from './html';

const mb = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;

/** Map modules (concept M12): what there is, load, update and delete. Changes count from the next start of the page. */
export function showMaps(app: App, used: readonly { id: string; folder: string }[]) {
  let info: MapsInfo | null = null, error = '', busy = false, timer = 0, password = '';
  const inUse = (m: MapState) => used.some((u) => u.id === m.id && u.folder === `/maps/${m.folder}`);
  /** something was loaded or deleted that the running game does not know yet */
  const changed = () => !!info && (info.maps.some((m) => m.folder && !inUse(m)) || used.some((u) => !info!.maps.some((m) => u.folder === `/maps/${m.folder}`)));
  const state = (m: MapState) => (m.loading !== null ? `wird geladen … ${Math.round(m.loading * 100)} %` : m.folder ? (inUse(m) ? 'geladen' : 'geladen, noch nicht im Spiel') : m.old ? 'ältere Fassung, passt nicht mehr' : 'nicht geladen');
  const row = (m: MapState): SafeHtml => {
    const any = info!.maps.some((o) => o.loading !== null) || busy;
    return html`<div class="map"><div><b>${m.name}</b><small data-map="${m.id}">${mb(m.size)} · ${state(m)}</small>${m.error && html`<small class="error">${m.error}</small>`}
      ${m.loading !== null && html`<div class="bar"><i style="width:${(m.loading * 100).toFixed(1)}%"></i></div>`}</div>
      ${info!.change !== 'no' && html`${!m.folder && m.loading === null && html`<button data-a="map-load" data-id="${m.id}" ${any && 'disabled'}>${m.old ? 'Aktualisieren' : 'Laden'}</button>`}
      ${(m.folder || m.old) && m.loading === null && html`<button data-a="map-remove" data-id="${m.id}" ${any && 'disabled'}>Löschen</button>`}`}</div>`;
  };
  const body = () => {
    if (!info) return error ? html`<p class="error">${error}</p>` : html`<p class="hint">Einen Moment …</p>`;
    return html`<div class="maps-list">${info.maps.map(row)}${!info.maps.length && html`<p class="hint">Für diese Version gibt es noch keine weiteren Karten.</p>`}</div>
      ${error && html`<p class="error">${error}</p>`}
      ${info.change === 'password' && info.maps.length > 0 && html`<label class="opts">Passwort <input class="name" id="maps-password" type="password" autocomplete="current-password" maxlength="200" value="${password}" /></label><p class="hint">Es ist das Passwort, mit dem auch aktualisiert wird. Die Karten gelten für alle, die diesen Server benutzen.</p>`}
      ${info.change === 'no' && info.maps.length > 0 && html`<p class="hint">Karten lädt, wer den Server betreibt: in der Windows-App am Rechner selbst, bei Docker mit gesetztem UPDATE_PASSWORD.</p>`}
      ${changed() && html`<div class="notice">Die geänderten Karten gelten nach einem Neustart des Spiels. <button data-a="map-use">Jetzt neu starten</button></div>`}`;
  };
  const draw = () => {
    const box = app.screen === 'maps' ? app.ui.querySelector('#maps') : null, focus = (document.activeElement as HTMLElement | null)?.dataset;
    if (!box) return;
    password = box.querySelector<HTMLInputElement>('#maps-password')?.value ?? password;
    const typing = document.activeElement?.id === 'maps-password';
    setHtml(box, body());
    if (typing) box.querySelector<HTMLInputElement>('#maps-password')?.focus();
    else if (focus?.a?.startsWith('map-')) (box.querySelector<HTMLElement>(`[data-a="${focus.a}"][data-id="${focus.id}"]:not(:disabled)`) ?? app.ui.querySelector<HTMLElement>('.maps [data-a=back]'))?.focus();
  };
  /** Asks again while something is loading and the menu is open. */
  const follow = () => {
    clearTimeout(timer);
    if (!info?.maps.some((m) => m.loading !== null)) return;
    timer = window.setTimeout(() => {
      if (app.screen !== 'maps' || !app.ui.querySelector('#maps')) return;
      mapsInfo().then((i) => take(i), () => follow());
    }, 700);
  };
  const take = (i: MapsInfo) => {
    info = i;
    draw();
    follow();
  };
  const change = async (id: string, action: 'load' | 'remove') => {
    password = app.ui.querySelector<HTMLInputElement>('#maps-password')?.value ?? '';
    [busy, error] = [true, ''];
    draw();
    try {
      info = await changeMap(id, action, info?.change === 'password' ? password : undefined);
    } catch (e) {
      error = (e as Error).message;
    }
    busy = false;
    draw();
    follow();
  };
  app.show('maps', html`<div class="panel wide maps"><h2>Karten</h2>
    <p>Zur Innerschweiz lassen sich weitere Regionen dazuladen: einmal herunterladen, danach fliegt man ohne Internet über die Grenze. Aufgaben und Rangliste bleiben in der Innerschweiz.</p>
    <div id="maps">${body()}</div>
    <div class="row"><button data-a="back" autofocus>Zurück</button></div></div>`, {
    back: () => app.menu(),
    'map-load': (id) => void change(id, 'load'),
    'map-remove': (id) => void change(id, 'remove'),
    'map-use': () => location.assign('/'),
  });
  mapsInfo().then(take, () => {
    error = androidVersion() && !isBundled() ? 'Der Server kennt noch keine Karten. Er braucht ein Update.' : 'Die Karten lassen sich gerade nicht abfragen.';
    draw();
  });
}
