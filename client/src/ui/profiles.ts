import { AIRCRAFT, BADGES, badgesOf, cleanName, LIVERIES, MAX_PROFILES, NAME_LENGTH, withEmblem, type Profile } from '@spidi-flight/shared';
import { Results } from '../game/results';
import { canRepaint } from '../render/aircraftModel';
import type { App } from './app';
import { badgeRow, emblemOf } from './badges';
import { html } from './html';

const dot = (p: Profile) => html`<i class="dot" style="background:${LIVERIES[p.livery].paint?.stripe ?? '#ff3b3b'}"></i>`;
const hours = (s: number) => (s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`);

/** Who flies? Name, livery, badges and logbook of every player (concept 6.4). */
export function showProfiles(app: App) {
  const { all, active } = app.profiles, back = () => {
    app.usePlayer();
    app.menu();
  };
  app.show('profiles', html`<div class="panel wide"><h2>Wer fliegt?</h2>
    <p class="hint">Jeder Spieler hat eigene Bestzeiten, Abzeichen und ein Flugbuch. Profile stehen auf allen Geräten im Heimnetz zur Wahl.</p>
    <div class="cards">${all.map((p) => html`<button class="card" data-a="pick" data-id="${p.id}" ${p === active && html`autofocus`}><b>${dot(p)} ${withEmblem(p.name, emblemOf(p.id))}</b><span>${p === active && '✔'}</span><small>${badgesOf(p.log).length} Abzeichen · ${hours(p.log.seconds)} Flugzeit</small></button>`)}
      ${all.length < MAX_PROFILES && html`<button class="card" data-a="new"><b>+ Neues Profil</b><span></span><small>Für jedes Familienmitglied eines</small></button>`}</div>
    <div class="row"><button data-a="back">Zurück</button>${active && html`<button data-a="edit">${active.name}: Flugbuch und Lackierung</button><button data-a="none">Ohne Profil fliegen</button>`}</div></div>`, {
    back,
    pick: (id) => {
      app.profiles.choose(id);
      back();
    },
    none: () => {
      app.profiles.choose(null);
      back();
    },
    edit: () => showProfile(app, active!),
    new: () => {
      const first = !all.length, p = app.profiles.create(`Spieler ${all.length + 1}`);
      if (first) p.log.stars = Results.adopt(p.id);
      app.profiles.save(p);
      showProfile(app, p);
    },
  });
}

function showProfile(app: App, p: Profile, sure = false) {
  const badges = badgesOf(p.log), { log } = p, again = () => showProfile(app, p);
  app.show('profile', html`<div class="panel wide"><h2>${p.name}</h2>
    <label class="opts">Name <input class="name" maxlength="${NAME_LENGTH}" value="${p.name}" /></label>
    <h3>Lackierung</h3><div class="liveries">${LIVERIES.map((l, i) => {
      const locked = l.need > badges.length, c = l.paint ?? { base: '#fbfbf7', stripe: '#ff3b3b', second: '#1b3f86' };
      return html`<button data-a="livery" data-id="${i}" class="${i === p.livery ? 'on' : ''}" ${locked && 'disabled'} style="--a:${c.base};--b:${c.stripe};--c:${c.second}"><i></i>${l.name}${locked && html`<small>ab ${l.need} Abzeichen</small>`}</button>`;
    })}</div>
    <p class="hint">Gilt für ${AIRCRAFT.filter((a) => canRepaint(a.id)).map((a) => a.name).join(' und ')}. Die anderen tragen die Farben ihrer Vorbilder.</p>
    <h3>Abzeichen</h3><div class="badges">${BADGES.map((b) => html`<div class="${badges.includes(b) ? 'earned' : ''}"><b>${b.name}</b><small>${b.info}</small></div>`)}</div>
    ${badgeRow(p.id)}
    <h3>Flugbuch</h3><p>Flugzeit <b>${hours(log.seconds)}</b> · Landungen auf Pisten <b>${log.landings}</b> · im Gelände und auf Wasser <b>${log.outside}</b> · Flugplätze <b>${log.places.length}</b> · Rennen <b>${log.races}</b> · Beste Landung <b>${log.points || '–'}</b></p>
    <div class="row"><button data-a="back" autofocus>Fertig</button><button data-a="delete">${sure ? 'Wirklich löschen?' : 'Löschen'}</button></div></div>`, {
    back: () => {
      p.name = cleanName(app.ui.querySelector<HTMLInputElement>('input.name')?.value) || p.name;
      app.profiles.save(p);
      app.usePlayer();
      app.menu();
    },
    livery: (id) => {
      p.name = cleanName(app.ui.querySelector<HTMLInputElement>('input.name')?.value) || p.name;
      p.livery = Number(id);
      app.profiles.save(p);
      again();
    },
    delete: () => {
      if (!sure) return showProfile(app, p, true);
      app.profiles.remove(p.id);
      app.usePlayer();
      showProfiles(app);
    },
  });
}
