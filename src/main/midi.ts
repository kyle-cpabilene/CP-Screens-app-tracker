// MIDI out through a hidden window that uses Chromium's Web MIDI (CoreMIDI on
// the Mac), so no native module is needed. Every port macOS knows works: the
// IAC Driver (to a lighting app on this Mac), USB interfaces and network MIDI.

import { BrowserWindow, ipcMain } from 'electron';
import * as path from 'node:path';

export interface MidiStatus {
  available: boolean;
  ports: string[];
  error?: string;
  log: string[];
}

export class MidiBridge {
  private win: BrowserWindow | null = null;
  private status: MidiStatus = { available: false, ports: [], log: [] };
  onChange: () => void = () => {};

  constructor(
    private rendererDir: string,
    private preload: string,
    private defaultOutput: () => string | undefined,
  ) {
    ipcMain.handle('midi:ports', (_e, ports: string[], error?: string) => {
      this.status = { ...this.status, available: !error, ports, error };
      this.onChange();
    });
    ipcMain.handle('midi:log', (_e, msg: string) => this.log(msg));
  }

  start() {
    if (this.win && !this.win.isDestroyed()) return;
    this.win = new BrowserWindow({ show: false, webPreferences: { preload: this.preload, backgroundThrottling: false } });
    void this.win.loadFile(path.join(this.rendererDir, 'midi.html'));
    this.win.on('closed', () => (this.win = null));
  }

  stop() {
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
  }

  info(): MidiStatus {
    return { ...this.status, log: [...this.status.log] };
  }

  /** Sends to the named port, else the default port, else the first port. */
  send(bytes: number[], output?: string) {
    const ports = this.status.ports;
    const pick = (name?: string) => (name ? ports.find((p) => p === name) ?? ports.find((p) => p.toLowerCase().includes(name.toLowerCase())) : undefined);
    const port = pick(output) ?? pick(this.defaultOutput()) ?? ports[0];
    const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ');
    if (!port || !this.win || this.win.isDestroyed()) {
      this.log(`Not sent (no MIDI output): ${hex}`);
      return;
    }
    if (output && port !== output && !port.toLowerCase().includes(output.toLowerCase())) this.log(`Port "${output}" not found; used "${port}"`);
    this.win.webContents.send('midi:send', { port, bytes });
    this.log(`${hex} → ${port}`);
  }

  private log(msg: string) {
    const t = new Date().toLocaleTimeString();
    this.status.log = [`${t}  ${msg}`, ...this.status.log].slice(0, 40);
    this.onChange();
  }
}
