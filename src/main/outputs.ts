// Creates the three output renderers. Each screen is a page (output.html) that
// draws from the live state. It is shown either as a full-screen window on a
// display or rendered offscreen and sent to a DeckLink connector.

import { BrowserWindow, screen } from 'electron';
import * as path from 'node:path';
import { SCREENS, type ScreenId, type Settings } from '../core/types';
import { DeckLinkOutput, deckLinkAvailable, modeSize } from './decklink';

interface Output {
  screen: ScreenId;
  win: BrowserWindow;
  deck?: DeckLinkOutput;
  status: string;
}

export class OutputManager {
  private outputs = new Map<ScreenId, Output>();

  constructor(
    private rendererDir: string,
    private preload: string,
  ) {}

  statuses(): Record<ScreenId, string> {
    const out = {} as Record<ScreenId, string>;
    for (const s of SCREENS) out[s] = this.outputs.get(s)?.status ?? 'Off';
    return out;
  }

  windows(): BrowserWindow[] {
    return [...this.outputs.values()].map((o) => o.win).filter((w) => !w.isDestroyed());
  }

  async apply(settings: Settings) {
    this.closeAll();
    for (const id of SCREENS) {
      const cfg = settings.outputs[id];
      if (cfg.kind === 'off') continue;
      if (cfg.kind === 'decklink') {
        const avail = deckLinkAvailable();
        if (avail.ok) {
          try {
            await this.openDeckLink(id, cfg.deckLinkDevice ?? 0, settings.videoMode);
            continue;
          } catch (e) {
            this.openWindow(id, cfg.display, `DeckLink failed (${(e as Error).message}); showing in a window`);
            continue;
          }
        }
        this.openWindow(id, cfg.display, `${avail.reason} Showing in a window.`);
        continue;
      }
      this.openWindow(id, cfg.display);
    }
  }

  private load(win: BrowserWindow, id: ScreenId) {
    void win.loadFile(path.join(this.rendererDir, 'output.html'), { query: { screen: id } });
  }

  private openWindow(id: ScreenId, displayIndex = 1, note?: string) {
    const displays = screen.getAllDisplays();
    const display = displays[displayIndex];
    const onOwnDisplay = !!display && displayIndex > 0;
    const bounds = onOwnDisplay ? display.bounds : { x: 40 + SCREENS.indexOf(id) * 40, y: 40 + SCREENS.indexOf(id) * 40, width: 960, height: 540 };
    const win = new BrowserWindow({
      ...bounds,
      title: `CP Screens: ${id}`,
      frame: !onOwnDisplay,
      fullscreen: false,
      backgroundColor: '#000000',
      show: true,
      webPreferences: { preload: this.preload, backgroundThrottling: false },
    });
    if (onOwnDisplay) win.setSimpleFullScreen(true);
    this.load(win, id);
    const status = note ?? (onOwnDisplay ? `Display ${displayIndex + 1}` : `Window (display ${displayIndex + 1} not connected)`);
    this.outputs.set(id, { screen: id, win, status });
  }

  private async openDeckLink(id: ScreenId, device: number, mode: Settings['videoMode']) {
    const size = modeSize(mode);
    const deck = new DeckLinkOutput(device, mode);
    await deck.start();
    const win = new BrowserWindow({
      width: size.width,
      height: size.height,
      show: false,
      useContentSize: true,
      backgroundColor: '#000000',
      webPreferences: { preload: this.preload, offscreen: true, backgroundThrottling: false, zoomFactor: 1 },
    });
    win.webContents.setFrameRate(Math.round(size.fps));
    win.webContents.on('paint', (_e, _dirty, image) => {
      let img = image;
      const s = img.getSize();
      if (s.width !== size.width || s.height !== size.height) img = img.resize({ width: size.width, height: size.height });
      deck.frame(img.toBitmap());
    });
    this.load(win, id);
    this.outputs.set(id, { screen: id, win, deck, status: deck.status });
  }

  closeAll() {
    for (const o of this.outputs.values()) {
      o.deck?.stop();
      if (!o.win.isDestroyed()) o.win.destroy();
    }
    this.outputs.clear();
  }
}
