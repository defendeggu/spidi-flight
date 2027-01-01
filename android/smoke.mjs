/**
 * Trial run of the Android app on a connected device or emulator (adb):
 *   node android/smoke.mjs <test.apk> <server> [release.apk [old.apk]]
 * Installs the test build, checks menu, flight, Back key and the way to a server and back; then installs the
 * release build (as an update of the older release, if given) and looks whether it stays alive. <server>: address of a running Spidi Flight server as the device
 * sees it (emulator: 10.0.2.2:8093). Screenshots go to android/build/. Used by .github/workflows/apps.yml.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const APP = 'io.github.defendeggu.spidiflight';
const PORT = 9334;
const [testApk, server, releaseApk, oldApk] = process.argv.slice(2);
const out = join(import.meta.dirname, 'build');
mkdirSync(out, { recursive: true });

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const shot = (name) => writeFileSync(join(out, `${name}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 }));
const pid = () => {
  try {
    return adb('shell', 'pidof', APP).trim();
  } catch {
    return '';
  }
};
const start = () => adb('shell', 'am', 'start', '-W', '-n', `${APP}/.MainActivity`);

/** The page of the app; a slow emulator needs several tries. Nothing has been sent to the page yet, so repeating is safe. */
async function findPage() {
  let last;
  for (let i = 0; i < 4; i++) {
    try {
      adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid()}`);
      const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`, { signal: AbortSignal.timeout(15_000) })).json();
      const page = pages.find((p) => p.type === 'page');
      if (page) return page;
      last = new Error('keine Seite');
    } catch (e) {
      last = e;
    }
    await pause(1000);
  }
  throw last;
}

/** Evaluates an expression in the page of the app (DevTools protocol, test build only). */
async function evaluate(expression) {
  const page = await findPage();
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Die Seite antwortet nicht')), 30_000);
      ws.onerror = () => reject(new Error('Keine Verbindung zur Seite'));
      ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
      ws.onmessage = (m) => {
        const answer = JSON.parse(m.data);
        if (answer.id !== 1) return;
        clearTimeout(timer);
        if (answer.result?.exceptionDetails) reject(new Error(answer.result.exceptionDetails.exception?.description ?? 'Fehler in der Seite'));
        else resolve(answer.result?.result?.value);
      };
    });
  } finally {
    ws.close();
  }
}

/** Repeats the expression until it is true. */
async function until(what, expression, seconds = 60) {
  let last = '';
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await pause(1000)) {
    try {
      const value = await evaluate(expression);
      if (value === true) return console.log(`✔ ${what}`);
      last = JSON.stringify(value);
    } catch (e) {
      last = e.message;
    }
  }
  throw new Error(`${what}: ${last}`);
}
const click = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
const menu = `!!document.querySelector('.menu.main [data-a="server"]')`;

try {
  adb('install', '-r', testApk);
  // Android's own hint at the first full screen would take the Back key
  adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed');
  // «System UI isn't responding» of a slow emulator would take it as well
  adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1');
  start();
  await until('Hauptmenü aus der App', `${menu} && location.host === 'appassets.androidplatform.net'`, 120);
  console.log(await evaluate(`navigator.userAgent + ' | ' + innerWidth + 'x' + innerHeight`));
  shot('menu');

  await click('[data-a="credits"]');
  await until('Credits mit Update-Knopf', `!!document.querySelector('#update button')`);
  adb('shell', 'input', 'keyevent', '4');
  await until('Zurück führt ins Hauptmenü', menu);

  await click('[data-a="fly"]');
  await until('Flug mit Bild', `!!document.querySelector('canvas') && !document.querySelector('#ui .menu') && !!document.querySelector('.gauge')`, 120);
  await pause(8000);
  shot('flug');
  adb('shell', 'input', 'keyevent', '4');
  await until('Zurück macht Pause', `!!document.querySelector('#ui .panel')`);

  // map modules: load, play with it, delete; a wrong one leaves nothing behind
  const maps = createServer((_req, res) => res.end(readFileSync(join(import.meta.dirname, 'release/probe.spidimap')))).listen(8094);
  const state = (id, check) => `fetch('/api/maps').then((r) => r.json()).then(({ maps }) => { const m = maps.find((x) => x.id === '${id}'); return ${check} || JSON.stringify(m); })`;
  await evaluate(`location.assign('spidi-flight://map?action=load&id=falsch')`);
  await until('falsche Karte abgelehnt', state('falsch', 'm.loading === null && !!m.error && !m.folder'));
  await evaluate(`location.assign('/')`);
  await until('Hauptmenü', menu, 120);
  await click('[data-a="maps"]');
  await until('Menü «Karten»', `document.querySelectorAll('#maps .map').length === 2`);
  await click('[data-a="map-load"][data-id="probe"]');
  await until('Karte geladen', state('probe', 'm.loading === null && !!m.folder'));
  await until('Karte im Menü', `!!document.querySelector('[data-a="map-use"]')`);
  shot('karten');
  await until('Datei der Karte', `fetch('/api/maps').then((r) => r.json()).then(({ maps }) => fetch('/maps/' + maps.find((m) => m.folder).folder + '/terrain/10/-1_0.00000000.bin')).then((r) => r.arrayBuffer()).then((b) => b.byteLength === 3000000)`);
  await click('[data-a="map-use"]');
  await until('Spiel mit Karte', menu, 120);
  await evaluate(`location.assign('spidi-flight://map?action=remove&id=probe')`);
  await until('Karte gelöscht', state('probe', '!m.folder && !m.old'));
  maps.close();

  await evaluate(`location.assign('spidi-flight://server?url=' + encodeURIComponent('http://${server}'))`);
  await until('Spiel vom Server', `${menu} && location.host === '${server}' && fetch('/health').then((r) => r.text()).then((t) => t === 'ok')`);
  await evaluate(`location.assign('spidi-flight://offline')`);
  await until('zurück zum eigenen Spiel', `${menu} && location.host === 'appassets.androidplatform.net'`);
  await evaluate(`location.assign('spidi-flight://server?url=' + encodeURIComponent('http://${server.split(':')[0]}:9'))`);
  await until('Server weg: Meldung', `location.search === '?server=weg' && !!document.querySelector('#server-address') && !!document.querySelector('.error')`);
  shot('server');

  if (releaseApk) {
    adb('uninstall', APP);
    const installed = () => /versionCode=(\d+)/.exec(adb('shell', 'dumpsys', 'package', APP))?.[1];
    if (oldApk) {
      adb('install', oldApk);
      const before = installed();
      // fails for another key or a lower version, like on a player's tablet
      adb('install', '-r', releaseApk);
      if (!(Number(installed()) > Number(before))) throw new Error(`Update von ${before} ergibt ${installed()}`);
      console.log(`✔ Update von ${before} auf ${installed()}`);
    } else adb('install', releaseApk);
    start();
    await pause(15_000);
    if (!pid()) throw new Error('Die fertige App läuft nicht');
    shot('release');
    console.log('✔ Fertige App läuft');
  }
} catch (e) {
  console.log(`FEHLER: ${e.message}`);
  try {
    shot('fehler');
    // why did the app or its page go away: reasons kept by the system, memory, and what it did to the app
    console.log(adb('shell', 'dumpsys', 'activity', 'exit-info', APP).slice(0, 5000));
    console.log(adb('shell', 'cat', '/proc/meminfo').split('\n').slice(0, 5).join('\n'));
    const system = adb('logcat', '-d', '-b', 'system,main,events,crash').split('\n');
    console.log(system.filter((l) => /lmkd|lowmemorykiller|am_(kill|proc_died|crash|anr|low_memory)|wm_(relaunch|destroy|finish)\w*|Killing \d+|SandboxedProcess|SpidiFlight|Fatal signal/.test(l)).slice(-80).join('\n'));
    console.log(adb('logcat', '-d', '-s', 'SpidiFlight', 'chromium', 'AndroidRuntime').slice(-6000));
    console.log(adb('logcat', '-d', '-t', '300', '*:W').slice(-12_000));
  } catch {
    /* no device any more */
  }
  process.exit(1);
}
