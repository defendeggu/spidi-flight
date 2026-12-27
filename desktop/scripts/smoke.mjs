/**
 * Trial run of the finished app: starts it, waits for the main menu and asks its server something.
 *   node scripts/smoke.mjs                      Windows: installs release/Spidi-Flight-Setup-*.exe silently first
 *   node scripts/smoke.mjs <program> [options]  starts a program that is already there
 * Used by .github/workflows/apps.yml. Needs nothing but Node.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DEBUG_PORT = 9333;
const START_S = 60;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function install() {
  const release = join(import.meta.dirname, '../release');
  const setup = readdirSync(release).find((f) => /^Spidi-Flight-Setup-.*\.exe$/.test(f));
  if (!setup) throw new Error('Kein Installer in desktop/release');
  const dir = join(mkdtempSync(join(tmpdir(), 'spidi-flight-')), 'app');
  // NSIS: /D must be the last argument and must not be quoted
  const r = spawnSync(join(release, setup), ['/S', `/D=${dir}`], { windowsVerbatimArguments: true, timeout: 180_000 });
  if (r.error || r.status !== 0) throw new Error(`Installation fehlgeschlagen (${r.error?.message ?? r.status})`);
  console.log(`Installiert: ${setup}`);
  return join(dir, 'Spidi Flight.exe');
}

/** Evaluates an expression in the game window (DevTools protocol). */
async function evaluate(page, expression, timeout = 5000) {
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  try {
    return await new Promise((resolve, reject) => {
      ws.onerror = () => reject(new Error('Keine Verbindung zum Fenster'));
      ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
      ws.onmessage = (m) => {
        const answer = JSON.parse(m.data);
        if (answer.id === 1) resolve(answer.result?.result?.value);
      };
      setTimeout(() => reject(new Error('Das Fenster antwortet nicht')), timeout).unref();
    });
  } finally {
    ws.close();
  }
}

const [program = install(), ...options] = process.argv.slice(2);

function start() {
  const game = spawn(program, [`--remote-debugging-port=${DEBUG_PORT}`, ...options], { stdio: 'ignore' });
  const run = { game, failed: '' };
  game.on('error', (e) => (run.failed = e.message));
  game.on('exit', (code) => (run.failed ||= `Programm beendet (${code})`));
  return run;
}

/** Waits until the main menu is there and returns what the page knows, or an error text. */
async function mainMenu(run) {
  let last = 'kein Fenster';
  for (const end = Date.now() + START_S * 1000; !run.failed && Date.now() < end; await pause(500)) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json();
      const page = pages.find((p) => p.type === 'page');
      if (!page) continue;
      const state = await evaluate(page, `(async () => ({
        url: location.origin, title: document.title,
        buttons: document.querySelectorAll('#ui button').length,
        health: await fetch('/health').then((r) => r.text()),
        board: (await fetch('/api/ranking?task=lake&aircraft=trainer&mode=easy')).status,
        bridge: typeof window.spidiDesktop?.lanHost(), node: typeof require,
      }))()`);
      last = JSON.stringify(state);
      if (state?.buttons) return { page, state, last };
    } catch (e) {
      last = e.message;
    }
  }
  return { last: run.failed || last };
}

function stop(game) {
  // the game has several processes; Windows does not end the children with their parent
  if (process.platform !== 'win32') return void game.kill();
  try {
    execFileSync('taskkill', ['/pid', String(game.pid), '/t', '/f'], { stdio: 'ignore' });
  } catch {
    /* already gone */
  }
}

const run = start();
const { state, last } = await mainMenu(run);
const ok = !run.failed && state?.health === 'ok' && state.board === 200 && state.node === 'undefined'
  && state.bridge !== 'undefined';
stop(run.game);
console.log(ok ? `Das Hauptmenü ist da: ${last}` : `FEHLER: ${last}`);
process.exit(ok ? 0 : 1);
