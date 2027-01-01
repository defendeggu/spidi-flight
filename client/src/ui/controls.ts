import { ACTIONS, KEYS } from '../input/input';
import { gamepads } from '../input/gamepads';
import { isPlayStation } from '../input/padMapping';
import { isTouchDevice } from '../input/touch';
import type { App } from './app';
import { html, type SafeHtml } from './html';

/** The menu «Steuerung»: which key and which button does what. The keys come from the input itself, so the table cannot lie. */
const { left, right, up, down, more, less, yawLeft, yawRight, boost, brake } = KEYS;
type Codes = readonly (readonly string[])[];

/** [action, note, keys in their order, PlayStation, Xbox] */
export const ROWS: [name: string, note: string, keys: Codes[], ps: string[], xbox: string[]][] = [
  ['Rollen und Nicken', 'Helikopter: vorwärts fliegen und drehen', [up, left, down, right], ['linker Stick'], ['linker Stick']],
  ['Gas mehr / weniger', 'Helikopter: steigen / sinken', [more, less], ['R2', 'L2'], ['RT', 'LT']],
  ['Seitenruder links / rechts', 'Helikopter: seitwärts schieben', [yawLeft, yawRight], ['L1', 'R1'], ['LB', 'RB']],
  ['Bremse', 'in der Luft Luftbremse, Segler klinkt aus', [brake], ['○'], ['B']],
  ['Boost', 'nur «Einfach»; Helikopter: Winde, halten', [boost], ['✕'], ['A']],
  ['Klappen aus / ein', '□ und X schalten reihum', [ACTIONS.flapsOut, ACTIONS.flapsIn], ['□', 'Steuerkreuz ↓ ↑'], ['X', 'Steuerkreuz ↓ ↑']],
  ['Fahrwerk oder Kunstflug', '«Pilot»: Fahrwerk. «Einfach»: im freien Flug ab 800 m über Boden, danach ziehen = Looping, links oder rechts = Rolle. L3 und LS: linken Stick drücken', [ACTIONS.gear], ['L3'], ['LS']],
  ['Foto oder Absprung', 'Rundflug: Foto; PC-6 und A400M: halten, bis alle draussen sind', [ACTIONS.photo], ['□'], ['X']],
  ['Kamera wechseln', 'Verfolger, Cockpit, Bug', [ACTIONS.camera], ['△'], ['Y']],
  ['Geografie-Modus', 'Namen von Gemeinden, Bergen, Seen und Flüssen; R3 und RS: rechten Stick drücken', [ACTIONS.names], ['R3'], ['RS']],
  ['Umsehen', 'Tastatur: mit der Maus ziehen', [], ['rechter Stick'], ['rechter Stick']],
  ['Neu starten', 'am letzten Startpunkt', [ACTIONS.restart], ['Select'], ['Back']],
  ['Pause', '', [ACTIONS.pause], ['Start'], ['Start']],
];

/** Names on a Swiss keyboard; the browser corrects letters and signs if it knows the layout. */
const NAMES: Record<string, string> = {
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Period: '.', Comma: ',', Slash: '-', Space: 'Leertaste', Enter: 'Enter', NumpadEnter: 'Enter (Ziffernblock)', Tab: 'Tab', Backspace: 'Rücktaste', Escape: 'Esc', PageUp: 'Bild ↑', PageDown: 'Bild ↓', KeyZ: 'Y', KeyY: 'Z',
};
export function keyName(code: string, layout?: ReadonlyMap<string, string>) {
  const own = /^(Key|Digit)|^(Period|Comma|Slash)$/.test(code) ? layout?.get(code) : undefined;
  return own?.trim() ? own.toUpperCase() : NAMES[code] ?? code.replace(/^(Key|Digit)/, '');
}

const caps = (names: string[]) => names.map((n) => html`<kbd>${n}</kbd> `);
/** main keys first, then the ones that do the same */
function side(keys: Codes[], player: 0 | 1, layout?: ReadonlyMap<string, string>): SafeHtml {
  if (!keys.length) return html`${player ? '–' : 'Maus'}`;
  const also = keys.flatMap((k) => k[player].slice(1));
  return html`${caps(keys.map((k) => keyName(k[player][0], layout)))}${also.length > 0 && html`<br><small>auch ${also.map((c) => keyName(c, layout)).join(', ')}</small>`}`;
}

export function controlsTable(pads: { id: string; ps: boolean }[], touch: boolean, layout?: ReadonlyMap<string, string>) {
  const ps = pads.some((p) => p.ps), xbox = pads.some((p) => !p.ps);
  return html`<table class="keys controls">
      <tr><th>Aktion</th><th>Tastatur</th><th>Tastatur, Spieler 2</th><th class="${ps ? 'own' : ''}">PlayStation</th><th class="${xbox ? 'own' : ''}">Xbox</th></tr>
      ${ROWS.map(([name, note, keys, a, b]) => html`<tr><td><b>${name}</b>${note && html`<br><small>${note}</small>`}</td><td>${side(keys, 0, layout)}</td><td>${side(keys, 1, layout)}</td>
        <td class="${ps ? 'own' : ''}">${caps(a)}</td><td class="${xbox ? 'own' : ''}">${caps(b)}</td></tr>`)}
    </table>
    <p class="hint">${pads.length ? html`Verbunden: ${pads.map((p) => p.id.replace(/\s*\(.*$/, '') || 'Gamepad').join(', ')}. ` : 'Kein Controller verbunden: anschliessen und eine Taste drücken. '}Wer allein fliegt, kann beide Tastensätze benutzen.</p>
    <p class="hint"><b>Stick:</b> ziehen (nach unten) hebt die Nase, drücken (nach oben) senkt sie, bei «Einfach» und bei «Pilot»; umstellbar in den Einstellungen. Bei «Pilot» bleibt das Gas stehen, wo du es hinstellst.</p>
    ${touch && html`<p class="hint"><b>Handy und Tablet:</b> links der Stick oder Neigen, rechts der Gashebel, daneben Kunstflug oder Klappen und Bremse, mit Springern an Bord der Absprung, oben Kamera, Geografie-Modus und Pause.</p>`}`;
}

/** `back`: where the button «Zurück» leads. */
export function showControls(app: App, back: () => void) {
  let layout: ReadonlyMap<string, string> | undefined, open = true, last = '';
  const connected = () => gamepads().flatMap((p) => (p ? [{ id: p.id, ps: isPlayStation(p) }] : []));
  const draw = () => {
    if (open && app.screen !== 'controls' && last) open = false;
    if (!open) return;
    const pads = connected();
    last = JSON.stringify(pads);
    app.show('controls', html`<div class="panel wide"><h2>Steuerung</h2>${controlsTable(pads, isTouchDevice(), layout)}<div class="row"><button data-a="back" autofocus>Zurück</button></div></div>`, { back: () => { open = false; clearInterval(timer); back(); } });
  };
  // a pad that is plugged in now gets its column marked
  const timer = setInterval(() => {
    if (app.screen !== 'controls') clearInterval(timer);
    else if (JSON.stringify(connected()) !== last) draw();
  }, 700);
  draw();
  // on small screens the table is higher than the picture: begin at its top, not at the button
  app.ui.querySelector('.panel')?.scrollIntoView({ block: 'start' });
  const keyboard = (navigator as unknown as { keyboard?: { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> } }).keyboard;
  void keyboard?.getLayoutMap?.().then((m) => { layout = m; draw(); }).catch(() => undefined);
}
