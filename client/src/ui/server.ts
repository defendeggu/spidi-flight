import { parseServerAddress } from '@spidi-flight/shared';
import { isBundled, openBundled, openServer } from '../android';
import type { App } from './app';
import { html } from './html';

const KEY = 'spidi-flight-server', PORT = 8093;

/** Android app: the address of the own server for network, ranking and shared profiles (concept 8). */
export function showServer(app: App, notice = '') {
  const back = () => app.menu();
  if (!isBundled()) return app.show('server', html`<div class="panel"><h2>Server</h2><p>Verbunden mit <b>${location.host}</b>. Netzwerk, Rangliste und Profile kommen von dort.</p>
    <div class="row"><button data-a="back" autofocus>Zurück</button><button data-a="offline">Ohne Server fliegen</button></div></div>`, { back, offline: openBundled });
  let known = '';
  try {
    known = localStorage.getItem(KEY) ?? '';
  } catch {
    /* forbidden */
  }
  app.show('server', html`<div class="panel"><h2>Server</h2>
    <p>Fliegen, Aufgaben und eigene Bestzeiten gehen ohne Server. Für Netzwerk und Rangliste braucht es den Rechner, auf dem Spidi Flight läuft: die Windows-App oder Docker im gleichen Netz.</p>
    ${notice && html`<p class="error">${notice}</p>`}
    <label class="opts">Adresse <input class="name" id="server-address" type="text" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="200" placeholder="192.168.1.20:${PORT}" value="${known}" /></label>
    <p class="hint">Die Windows-App zeigt die Adresse unter «Netzwerk». Bestzeiten speichert das Gerät für jeden Server getrennt.</p>
    <div class="row"><button data-a="back">Zurück</button><button class="go" data-a="connect">Verbinden ▶</button></div></div>`, {
    back,
    connect: () => {
      const text = app.ui.querySelector<HTMLInputElement>('#server-address')!.value, origin = parseServerAddress(text, PORT);
      if (!origin) return showServer(app, 'Das ist keine gültige Adresse. Beispiel: 192.168.1.20');
      localStorage.setItem(KEY, text.trim());
      openServer(origin);
    },
  });
}
