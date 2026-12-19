// CP Screens main process: owns the library, the live state and the outputs.
// Windows talk to it over IPC. Live state only changes from the operator
// window; the Claude connector edits library files and never touches it.

import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, screen, shell } from 'electron';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseSongText } from '../core/chordpro';
import { buildDeck, initialLive, liveReducer, liveView, resolveLook, type DeckItem, type LiveAction, type LiveState } from '../core/deck';
import { macrosById, runMacro } from '../core/macros';
import { applyImport } from '../core/importer';
import { PcoClient, planToService } from '../core/pco';
import { importProPresenter } from '../core/propresenter';
import { LibraryStore, type Kind } from '../core/store';
import type { Library, Macro, Service, Settings, ShowSetup, Song } from '../core/types';
import { deckLinkAvailable, listDeckLinkDevices } from './decklink';
import { MidiBridge } from './midi';
import { OutputManager } from './outputs';

const ROOT = path.resolve(__dirname, '../../..'); // repo or app.asar root
const RENDERER = path.join(ROOT, 'dist', 'renderer');
const PRELOAD = path.join(__dirname, 'preload.js');
const PROTO = app.isPackaged ? path.join(process.resourcesPath, 'proto') : path.join(ROOT, 'proto');

protocol.registerSchemesAsPrivileged([{ scheme: 'cpsmedia', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true } }]);

const store = new LibraryStore();
let settings: Settings = store.loadSettings();
let lib: Library = store.load();
let live: LiveState = { ...initialLive };
let deck: DeckItem[] = [];
let operator: BrowserWindow | null = null;
const outputs = new OutputManager(RENDERER, PRELOAD);
const midi = new MidiBridge(RENDERER, PRELOAD, () => lib.show?.midi.output);

function currentService(): Service | undefined {
  return lib.services.find((s) => s.id === live.serviceId);
}

function theme() {
  return settings.themes.find((t) => t.id === settings.themeId) ?? settings.themes[0];
}

function rebuildDeck() {
  const svc = currentService();
  deck = svc ? buildDeck(svc, lib, settings.ccliLicense) : [];
}

function allWindows(): BrowserWindow[] {
  return [operator, ...outputs.windows()].filter((w): w is BrowserWindow => !!w && !w.isDestroyed());
}

function snapshot() {
  const look = resolveLook(lib.show?.looks, live.lookId);
  return { live, look, view: liveView(live, deck, theme().livestream.maxLines, look), deck, theme: theme(), logo: settings.logo, outputs: outputs.statuses(), midi: midi.info(), now: Date.now() };
}

function broadcastLive() {
  writeLiveLock();
  const snap = snapshot();
  for (const w of allWindows()) w.webContents.send('live:update', snap);
}

// Tells the Claude connector which service is on air, so it won't edit it.
let lastLock = '';
function writeLiveLock() {
  const onAir = !!live.serviceId && live.cueIndex >= 0; // a slide has been taken in this service
  const key = `${live.serviceId}|${onAir}|${live.lookId}`;
  const now = Date.now();
  if (key === lastLock.split('@')[0] && now - Number(lastLock.split('@')[1]) < 60_000) return;
  lastLock = `${key}@${now}`;
  try {
    fs.writeFileSync(path.join(store.dir, 'live-state.lock'), JSON.stringify({ serviceId: live.serviceId, onAir, lookId: resolveLook(lib.show?.looks, live.lookId).id, at: now }));
  } catch {
    /* library folder not writable; connector just won't see the lock */
  }
}

function fireMacro(m: Macro) {
  void runMacro(m, {
    dispatch: (a) => {
      live = liveReducer(live, a, deck);
      broadcastLive();
    },
    midi: (bytes, output) => midi.send(bytes, output),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    now: () => Date.now(),
    log: (msg) => console.warn(msg),
  });
}

function broadcastLibrary() {
  for (const w of allWindows()) w.webContents.send('lib:update', { lib, settings: publicSettings() });
}

function publicSettings(): Settings {
  // The PCO secret stays in the main process.
  return { ...settings, pco: settings.pco ? { ...settings.pco, secret: settings.pco.secret ? '••••••••' : '' } : undefined };
}

function reloadLibrary() {
  lib = store.load();
  rebuildDeck();
  broadcastLibrary();
  broadcastLive();
}

// Reload when files change on disk (Claude connector, Finder, git pull).
let reloadTimer: NodeJS.Timeout | null = null;
function watchLibrary() {
  try {
    fs.watch(store.dir, { recursive: true }, (_ev, file) => {
      if (!file || !String(file).endsWith('.json') || String(file).includes('.tmp-')) return;
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(reloadLibrary, 300);
    });
  } catch (e) {
    console.warn('Library watch unavailable:', (e as Error).message);
  }
}

function pco(): PcoClient {
  if (!settings.pco?.appId || !settings.pco?.secret) throw new Error('Add your Planning Center Application ID and Secret in Settings first.');
  return new PcoClient(settings.pco.appId, settings.pco.secret, net.fetch as never);
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

function registerIpc() {
  ipcMain.handle('lib:get', () => ({ lib, settings: publicSettings(), libraryDir: store.dir }));
  ipcMain.handle('live:get', () => snapshot());

  ipcMain.handle('lib:save', (_e, kind: Kind, doc: Song) => {
    const saved = store.save(kind, doc);
    lib = store.load();
    rebuildDeck();
    broadcastLibrary();
    broadcastLive();
    return saved;
  });
  ipcMain.handle('lib:remove', (_e, kind: Kind, id: string) => {
    if (kind === 'services' && id === live.serviceId) throw new Error('This service is live. Load another service first.');
    store.remove(kind, id);
    reloadLibrary();
    return true;
  });
  ipcMain.handle('song:parse', (_e, text: string) => parseSongText(text, { maxLinesPerSlide: theme().audience.maxLinesPerSlide }));

  ipcMain.handle('settings:save', async (_e, next: Settings) => {
    // Keep the stored secret when the UI sends back the masked value.
    if (next.pco && next.pco.secret === '••••••••') next.pco.secret = settings.pco?.secret ?? '';
    const outputsChanged = JSON.stringify(next.outputs) !== JSON.stringify(settings.outputs) || next.videoMode !== settings.videoMode;
    settings = next;
    store.saveSettings(settings);
    rebuildDeck();
    if (outputsChanged) await outputs.apply(settings);
    broadcastLibrary();
    broadcastLive();
    return publicSettings();
  });
  ipcMain.handle('pin:check', (_e, pin: string) => !settings.pinHash || sha(pin) === settings.pinHash);
  ipcMain.handle('pin:set', (_e, pin: string) => {
    settings.pinHash = pin ? sha(pin) : undefined;
    store.saveSettings(settings);
    return true;
  });

  ipcMain.handle('live:dispatch', (_e, action: LiveAction) => {
    if (action.type === 'load') {
      live = liveReducer(live, action, deck);
      rebuildDeck();
    } else {
      const before = `${live.itemIndex}:${live.cueIndex}`;
      live = liveReducer(live, action.type === 'timerStart' ? { ...action, now: Date.now() } : action, deck);
      // Taking a slide fires its macros (item, section and slide cues).
      if ((action.type === 'go' || action.type === 'next' || action.type === 'prev') && `${live.itemIndex}:${live.cueIndex}` !== before) {
        for (const m of macrosById(lib.show?.macros ?? [], deck[live.itemIndex]?.cues[live.cueIndex]?.macroIds)) fireMacro(m);
      }
    }
    broadcastLive();
    return live;
  });

  ipcMain.handle('macro:run', (_e, id: string) => {
    const m = lib.show?.macros.find((x) => x.id === id);
    if (!m) throw new Error('That macro no longer exists.');
    fireMacro(m);
    return true;
  });
  ipcMain.handle('show:save', (_e, show: ShowSetup) => {
    store.saveShow(show);
    reloadLibrary();
    return true;
  });
  ipcMain.handle('midi:info', () => midi.info());
  ipcMain.handle('midi:test', (_e, bytes: number[], output?: string) => midi.send(bytes, output));

  ipcMain.handle('outputs:info', () => ({
    displays: screen.getAllDisplays().map((d, i) => ({ index: i, label: `${i + 1}: ${d.label || 'Display'} ${d.size.width}×${d.size.height}${i === 0 ? ' (main)' : ''}` })),
    deckLink: { ...deckLinkAvailable(), devices: listDeckLinkDevices() },
    statuses: outputs.statuses(),
  }));
  ipcMain.handle('outputs:restart', async () => {
    await outputs.apply(settings);
    broadcastLive();
    return outputs.statuses();
  });

  ipcMain.handle('pco:serviceTypes', () => pco().serviceTypes());
  ipcMain.handle('pco:plans', (_e, serviceTypeId: string) => pco().upcomingPlans(serviceTypeId, 8));
  ipcMain.handle('pco:import', async (_e, serviceTypeId: string, planId: string) => {
    const plan = await pco().plan(serviceTypeId, planId);
    const result = planToService(plan, serviceTypeId, lib);
    for (const s of result.newSongs) store.save('songs', s);
    store.save('services', result.service);
    reloadLibrary();
    return { serviceId: result.service.id, changes: result.changes };
  });

  ipcMain.handle('pp:import', async () => {
    const home = app.getPath('home');
    const guess = [path.join(home, 'Library/Application Support/RenewedVision/ProPresenter'), path.join(home, 'Documents/ProPresenter')].find((p) => fs.existsSync(p));
    const pick = await dialog.showOpenDialog(operator!, { title: 'Choose your ProPresenter folder', defaultPath: guess ?? home, properties: ['openDirectory', 'showHiddenFiles'] });
    if (pick.canceled || !pick.filePaths[0]) return null;
    const report = importProPresenter(pick.filePaths[0], PROTO);
    const result = applyImport(store, report);
    fs.writeFileSync(path.join(store.dir, 'import-report.md'), result.markdown);
    reloadLibrary();
    return result;
  });

  ipcMain.handle('media:pick', async () => {
    const pick = await dialog.showOpenDialog(operator!, { title: 'Choose media', properties: ['openFile'], filters: [{ name: 'Media', extensions: ['mp4', 'mov', 'm4v', 'webm', 'png', 'jpg', 'jpeg', 'gif', 'webp'] }] });
    return pick.canceled ? null : pick.filePaths[0];
  });
  ipcMain.handle('library:reveal', () => shell.openPath(store.dir));
}

function createOperator() {
  operator = new BrowserWindow({
    width: 1500,
    height: 920,
    minWidth: 1100,
    minHeight: 700,
    title: 'CP Screens',
    backgroundColor: '#14161a',
    webPreferences: { preload: PRELOAD, backgroundThrottling: false },
  });
  void operator.loadFile(path.join(RENDERER, 'operator.html'));
  operator.on('closed', () => {
    operator = null;
    outputs.closeAll();
    app.quit();
  });
}

function setMenu() {
  const isMac = process.platform === 'darwin';
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(isMac ? [{ role: 'appMenu' as const }] : []),
      { role: 'editMenu' as const },
      {
        label: 'Outputs',
        submenu: [
          { label: 'Restart outputs', click: () => void outputs.apply(settings).then(broadcastLive) },
          { label: 'Open library folder', click: () => void shell.openPath(store.dir) },
        ],
      },
      { role: 'viewMenu' as const },
      { role: 'windowMenu' as const },
    ]),
  );
}

app.whenReady().then(async () => {
  protocol.handle('cpsmedia', (req) => {
    // cpsmedia://file/<encoded absolute path>
    const p = decodeURIComponent(new URL(req.url).pathname);
    return net.fetch(pathToFileURL(p).toString());
  });
  registerIpc();
  setMenu();
  createOperator();
  await outputs.apply(settings);
  midi.onChange = () => operator?.webContents.send('midi:update', midi.info());
  midi.start();
  watchLibrary();
  // Open the most recent upcoming service so Sunday starts ready.
  const today = new Date().toISOString().slice(0, 10);
  const next = [...lib.services].filter((s) => (s.date ?? '') >= today).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))[0] ?? lib.services[0];
  if (next) {
    live = liveReducer(live, { type: 'load', serviceId: next.id }, deck);
    rebuildDeck();
  }
  // The timer and clock on the stage screen tick in the renderer; refresh statuses now and then.
  setInterval(broadcastLive, 5000);
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => {
  try {
    fs.rmSync(path.join(store.dir, 'live-state.lock'), { force: true });
  } catch {
    /* ignore */
  }
});
