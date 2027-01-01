import { aircraftById, NAME_LENGTH, cleanName, NET, withEmblem, type NetResult, type RoomInfo, type RoomSettings, type ServerMsg } from '@spidi-flight/shared';
import { isBundled } from '../android';
import { desktopHost } from '../desktop';
import type { Player } from '../game/flight';
import { isTouchDevice } from '../input/touch';
import { Net } from '../net/net';
import { NetRace } from '../net/netRace';
import { pilotColour, type App } from './app';
import { showControls } from './controls';
import { html } from './html';
import { clock } from './hud';
import { savePrefs } from './prefs';

type RoomMsg = Extract<ServerMsg, { type: 'room' }>;
/** the last one is still seen crossing the line (ms) */
const RESULT_DELAY = 2500;

/** Network mode (concept 6.3), after Spidi Ski: connection, list of rooms, room, race and results. */
export class NetworkSession {
  private net = new Net();
  private rooms: RoomInfo[] = [];
  private room: RoomMsg | null = null;
  private results: NetResult[] | null = null;
  private race: NetRace | null = null;
  private notice = '';
  private timer = 0;
  private closed = false;
  private two: Player[] | null = null;

  constructor(private app: App) {
    app.show('net', html`<div class="panel"><h2>Netzwerk</h2><p>Verbinde mit dem Server …</p><div class="row"><button data-a="back">Abbrechen</button></div></div>`);
    if (isBundled()) {
      setTimeout(() => this.fail('Dafür braucht es einen Server (Hauptmenü → Server).'));
      return;
    }
    this.net.on((m) => this.receive(m));
    this.net.onClose = () => this.fail('Die Verbindung zum Server ist abgebrochen.');
    this.net.connect().then(() => !this.closed && this.showRooms(), (e: Error) => this.fail(e.message));
  }

  private players() {
    return this.two ?? this.app.netPlayers(false);
  }

  private receive(m: ServerMsg) {
    const { app } = this;
    if (m.type === 'rooms') {
      this.rooms = m.rooms;
      if (app.screen === 'net-rooms') this.showRooms();
    } else if (m.type === 'room') {
      this.room = m;
      // not over a running race or its results
      if (app.screen === 'net-rooms' || app.screen === 'net-room') this.showRoom();
    } else if (m.type === 'left') {
      this.room = null;
      this.showRooms();
    } else if (m.type === 'error') {
      this.notice = m.text;
      if (this.room) this.showRoom();
      else this.showRooms();
    } else if (m.type === 'start') this.start(m);
    else if (m.type === 'aborted') {
      this.notice = m.by === 'Server' ? 'Der Flug wurde wegen eines Fehlers abgebrochen.' : `${m.by} hat den Flug beendet.`;
      this.back();
    } else if (m.type === 'end') {
      this.results = m.results;
      this.timer = window.setTimeout(() => this.showResults(), RESULT_DELAY);
    }
  }

  private note() {
    return this.notice && html`<div class="notice">${this.notice}</div>`;
  }

  private course(id: string) {
    const t = this.app.tasks.find((x) => x.id === id);
    return t ? `Rennen ${t.name}` : 'Freier Flug';
  }

  private showRooms() {
    const { app } = this, host = desktopHost(), all = this.players(), typed = app.ui.querySelector<HTMLInputElement>('input.name');
    const keepName = () => {
      const el = app.ui.querySelector<HTMLInputElement>('input.name');
      if (!el) return;
      app.prefs.name = cleanName(el.value);
      savePrefs(app.prefs);
    };
    // the list of rooms may arrive while somebody is typing
    if (typed) keepName();
    const join = (room: string | null) => {
      keepName();
      this.notice = '';
      this.net.send({ type: 'join', room, players: this.players().map(({ name, aircraft, mode, livery, emblem }) => ({ name, aircraft, mode, livery, emblem })) });
    };
    app.show('net-rooms', html`<div class="panel wide"><h2>Netzwerk · Raum wählen</h2>
      <p class="hint">${host ? html`Die anderen Geräte öffnen <b>http://${host}</b> im Browser.` : 'Alle Geräte öffnen die gleiche Adresse im Browser.'} Jemand eröffnet einen Raum, die anderen treten bei: höchstens ${NET.maxPilots} Flugzeuge, pro Gerät ein oder zwei Spieler.</p>
      ${this.note()}
      <div class="toggle"><span>Hier</span>${all.map((p) => html`<b class="pilot">${withEmblem(p.name, p.emblem)}<small>${aircraftById(p.aircraft)!.name} · ${p.mode === 'easy' ? 'Einfach' : 'Pilot'}</small></b>`)}
        ${!isTouchDevice() && (this.two ? html`<button data-a="one">Allein an diesem Gerät</button>` : html`<button data-a="two">Zu zweit an diesem Gerät</button>`)}</div>
      ${!this.two && !app.profiles.active && html`<label class="opts">Name <input class="name" maxlength="${NAME_LENGTH}" value="${app.prefs.name}" placeholder="Gast" /></label>`}
      <div class="cards"><button class="card" data-a="new" autofocus><b>+ Neuer Raum</b><span></span><small>Du wählst das Rennen und startest es</small></button>
        ${this.rooms.map((r) => html`<button class="card" data-a="join" data-id="${r.id}"><b>Raum ${r.id}</b><span>${r.pilots} / ${NET.maxPilots}</span><small>von ${r.host} · ${this.course(r.course)}${r.phase === 'race' ? ' · fliegt gerade' : ''}</small></button>`)}</div>
      <div class="row"><button data-a="back">Zurück</button></div></div>`, {
      new: () => join(null),
      join: (id) => join(id),
      one: () => {
        this.two = null;
        this.showRooms();
      },
      two: () => app.netLobby((players) => {
        if (players) this.two = players;
        this.showRooms();
      }),
    });
  }

  private showRoom() {
    const m = this.room!, me = this.net.id, host = m.hostId === me, own = m.clients.find((c) => c.id === me), waiting = m.clients.filter((c) => c.id !== m.hostId && !c.ready).length;
    let idx = 0;
    const courses = this.app.tasks.filter((t) => t.kind === 'rings');
    this.app.show('net-room', html`<div class="panel wide"><h2>Raum ${m.id}</h2>${this.note()}
      <div class="net-clients">${m.clients.map((c) => html`<div>${c.players.map((p) => html`<b><i class="dot" style="background:${pilotColour(idx++)}"></i> ${withEmblem(p.name, p.emblem)}<small>${aircraftById(p.aircraft)?.name} · ${p.mode === 'easy' ? 'Einfach' : 'Pilot'}</small></b>`)}
        <span>${c.racing ? 'fliegt gerade' : c.id === m.hostId ? 'Host' : c.ready ? 'Bereit ✔' : 'noch nicht bereit'}</span></div>`)}</div>
      ${host ? html`<div class="toggle"><span>Was</span>${['', ...courses.map((t) => t.id)].map((id) => html`<button data-a="course" data-id="${id}" class="${id === m.settings.course ? 'on' : ''}">${this.course(id)}</button>`)}</div>` : html`<p><b>${this.course(m.settings.course)}</b> <span class="hint">(wählt der Host)</span></p>`}
      ${m.phase === 'race' && html`<p class="hint">Es läuft gerade ein Flug. Beim nächsten seid ihr dabei.</p>`}
      <div class="row"><button data-a="leave">Raum verlassen</button>${host
        ? html`<button class="go" data-a="start" autofocus ${m.phase === 'race' && 'disabled'}>${waiting ? `Starten (${waiting} nicht bereit)` : 'Starten ▶'}</button>`
        : html`<button class="go" data-a="ready" autofocus>${own?.ready ? 'Doch nicht bereit' : 'Bereit ✔'}</button>`}</div></div>`, {
      leave: () => this.net.send({ type: 'leave' }),
      start: () => this.net.send({ type: 'start' }),
      ready: () => {
        this.notice = '';
        this.net.send({ type: 'ready', ready: !own?.ready });
      },
      course: (id) => this.net.send({ type: 'settings', settings: { course: id } satisfies RoomSettings }),
      // Escape and ○ press this one
      back: () => this.net.send({ type: 'leave' }),
    });
  }

  private start(m: Extract<ServerMsg, { type: 'start' }>) {
    const race = new NetRace(this.net, m);
    // joined while the race was starting
    if (!race.own.length) return race.dispose();
    this.results = null;
    this.notice = '';
    this.race = race;
    this.app.startNet(race, this.players());
  }

  /** The flight goes on, the menu lies on top. */
  showMenu() {
    const { app } = this;
    if (app.screen !== 'none' && app.screen !== 'controls') return;
    app.ui.classList.add('dim');
    app.show('net-menu', html`<div class="menu"><div class="panel"><h2>Menü</h2><p class="hint">Der Flug geht weiter.</p><div class="menu">
      <button class="big" data-a="resume" autofocus>Weiter</button>${this.room?.hostId === this.net.id && html`<button class="big secondary" data-a="abort">Für alle beenden</button>`}
      <button class="big secondary" data-a="controls">Steuerung</button><button class="big secondary" data-a="leave">Raum verlassen</button></div></div></div>`, {
      controls: () => showControls(app, () => this.showMenu()),
      resume: () => app.resumeNet(),
      back: () => app.resumeNet(),
      abort: () => this.net.send({ type: 'abort' }),
      leave: () => {
        this.back();
        this.net.send({ type: 'leave' });
      },
    });
  }

  private showResults() {
    const { app, results: list, race } = this;
    if (!list || !race) return;
    const own = new Set(race.own.map((s) => s.idx)), emblem = (idx: number) => [...race.own, ...race.others].find((s) => s.idx === idx)?.emblem;
    app.ui.classList.add('dim');
    app.show('net-results', html`<div class="menu"><div class="panel over"><h2>${list[0].out ? 'Niemand im Ziel' : `${list[0].name} gewinnt`}</h2><p><b>${this.course(race.course)}</b></p>
      <table class="score">${list.map((r, i) => html`<tr class="${own.has(r.idx) ? 'own' : ''}"><td>${i + 1}. <i class="dot" style="background:${pilotColour(r.idx)}"></i> ${withEmblem(r.name, emblem(r.idx))}</td><td>${r.missed ? `${r.missed} verfehlt` : ''}</td><td>${r.out ? 'nicht im Ziel' : clock(r.ticks)}</td></tr>`)}</table>
      <div class="menu"><button class="big" data-a="back" autofocus>Zurück zum Raum</button></div></div></div>`, { back: () => this.back() });
  }

  private back() {
    clearTimeout(this.timer);
    this.results = null;
    this.race = null;
    this.app.leaveNet();
    if (this.room) this.showRoom();
    else this.showRooms();
  }

  private fail(text: string) {
    if (this.closed) return;
    this.dispose();
    this.app.leaveNet();
    this.app.show('net', html`<div class="panel"><h2>Netzwerk</h2><p class="error">${text}</p><div class="row"><button data-a="back">Hauptmenü</button><button data-a="network" autofocus>Nochmals verbinden</button></div></div>`);
  }

  dispose() {
    this.closed = true;
    clearTimeout(this.timer);
    this.net.close();
  }
}
