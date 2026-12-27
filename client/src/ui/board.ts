import { AIRCRAFT, fits, ranked, timed, type BoardEntry, type FlightMode } from '@spidi-flight/shared';
import { fetchGhost, fetchRanking } from '../net/api';
import type { App } from './app';
import { html } from './html';
import { clock, scoreText } from './hud';

const swiss = (iso: string) => iso.split('-').reverse().join('.');

/** Ranking of the server: the best 50 per task, aircraft and way of flying, the first ones with a ghost. */
export function showBoard(app: App, taskId = 'lake', aircraft = app.prefs.aircraft, mode: FlightMode = app.prefs.mode, touched = 'which') {
  const tasks = app.tasks.filter(ranked), task = tasks.find((t) => t.id === taskId) ?? tasks[0], rings = timed(task), planes = AIRCRAFT.filter((a) => fits(task, a));
  if (!planes.some((a) => a.id === aircraft)) aircraft = planes[0].id;
  const go = (row: string, t = task.id, a = aircraft, m = mode) => showBoard(app, t, a, m, row);
  /** the keyboard stays in the row where something was chosen */
  const on = (row: string, chosen: boolean) => html`class="${chosen ? 'on' : ''}" ${chosen && row === touched && html`autofocus`}`;
  const render = (list: BoardEntry[] | null, error = '') => app.show('board', html`<div class="panel wide"><h2>Rangliste</h2>
    <div class="toggle"><span>Aufgabe</span>${tasks.map((t) => html`<button data-a="which" data-id="${t.id}" ${on('which', t === task)}>${t.kind === 'landing' ? 'Landung ' : t.rescue ? 'Rettung ' : t.soar ? 'Segelflug ' : ''}${t.name}</button>`)}</div>
    <div class="toggle"><span>Flugzeug</span>${planes.map((a) => html`<button data-a="plane" data-id="${a.id}" ${on('plane', a.id === aircraft)}>${a.name}</button>`)}</div>
    <div class="toggle"><span>Steuerung</span>${([['easy', 'Einfach'], ['pilot', 'Pilot']] as const).map(([m, name]) => html`<button data-a="how" data-id="${m}" ${on('how', m === mode)}>${name}</button>`)}</div>
    ${error && html`<p class="error">${error}</p>`}
    <div class="board">${!list ? !error && html`<p class="hint">Lade …</p>` : !list.length ? html`<p>Noch keine Einträge. Flieg die Aufgabe mit einem Profil!</p>`
      : html`<table class="score">${list.map((e, i) => html`<tr><td>${i + 1}. ${e.name}</td><td>${rings ? clock(e.ticks) : scoreText(task, e.points)}</td><td>${e.missed ? `${e.missed} verfehlt` : ''}</td><td>${swiss(e.date)}</td><td>${rings && e.ghost && html`<button data-a="ghost" data-id="${e.id}">Herausfordern</button>`}</td></tr>`)}</table>`}</div>
    <div class="row"><button data-a="back">Zurück</button><span class="hint">Jedes Ergebnis hat der Server nachgeflogen.</span></div></div>`, {
    which: (id) => go('which', id),
    plane: (id) => go('plane', task.id, id),
    how: (id) => go('how', task.id, aircraft, id as FlightMode),
    ghost: (id) => fetchGhost(id).then((g) => app.screen === 'board' && app.challenge(task, aircraft, mode, g.name, { ticks: g.ticks, stars: 0, points: 0, splits: g.splits, ghost: g.flight }), (e: Error) => app.screen === 'board' && render(list, e.message)),
  });
  render(null);
  // another list may have been chosen in the meantime
  const { ui } = app, shown = ui.firstElementChild;
  fetchRanking(task.id, aircraft, mode).then((l) => ui.firstElementChild === shown && render(l), (e: Error) => ui.firstElementChild === shown && render(null, e.message));
}
