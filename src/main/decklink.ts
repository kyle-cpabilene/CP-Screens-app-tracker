// Blackmagic DeckLink output through the "macadam" Node module. It is an
// optional dependency: it only builds on a Mac with Blackmagic Desktop Video
// installed. Without it, outputs fall back to normal windows.

import type { Settings } from '../core/types';

let macadam: any = null;
let loadError = '';
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  macadam = require('macadam');
} catch (e) {
  loadError = (e as Error).message.split('\n')[0];
}

export function deckLinkAvailable(): { ok: boolean; reason?: string } {
  return macadam ? { ok: true } : { ok: false, reason: `DeckLink driver module not loaded (${loadError || 'macadam missing'}). Run "npm run rebuild:decklink" on the Mac.` };
}

export interface DeckLinkDevice {
  index: number;
  name: string;
  canPlay: boolean;
}

export function listDeckLinkDevices(): DeckLinkDevice[] {
  if (!macadam) return [];
  try {
    return (macadam.getDeviceInfo() as any[]).map((d, index) => ({
      index,
      name: `${d.displayName ?? d.modelName ?? 'DeckLink'}${d.subDeviceIndex !== undefined ? ` (${d.subDeviceIndex + 1})` : ''}`,
      canPlay: (d.deviceSupports ?? []).includes('Playback'),
    }));
  } catch {
    return [];
  }
}

const MODES: Record<Settings['videoMode'], { key: string; width: number; height: number; fps: number }> = {
  '1080p2997': { key: 'bmdModeHD1080p2997', width: 1920, height: 1080, fps: 29.97 },
  '1080p5994': { key: 'bmdModeHD1080p5994', width: 1920, height: 1080, fps: 59.94 },
  '1080i5994': { key: 'bmdModeHD1080i5994', width: 1920, height: 1080, fps: 29.97 },
  '1080p30': { key: 'bmdModeHD1080p30', width: 1920, height: 1080, fps: 30 },
  '1080p60': { key: 'bmdModeHD1080p6000', width: 1920, height: 1080, fps: 60 },
  '720p5994': { key: 'bmdModeHD720p5994', width: 1280, height: 720, fps: 59.94 },
};

export function modeSize(mode: Settings['videoMode']) {
  return MODES[mode];
}

/**
 * One DeckLink output connector. Frames are 8-bit BGRA, which is what
 * Electron's offscreen rendering gives us, so no conversion is needed.
 */
export class DeckLinkOutput {
  private playback: any = null;
  private lastFrame: Buffer | null = null;
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  status = 'starting';

  constructor(
    readonly device: number,
    readonly mode: Settings['videoMode'],
  ) {}

  async start(): Promise<void> {
    if (!macadam) throw new Error(deckLinkAvailable().reason);
    const m = MODES[this.mode];
    this.playback = await macadam.playback({
      deviceIndex: this.device,
      displayMode: macadam[m.key],
      pixelFormat: macadam.bmdFormat8BitBGRA,
    });
    this.status = `DeckLink ${this.device + 1}: ${this.playback.displayModeName}`;
    // Keep feeding the last frame so the card never drops to black between changes.
    this.timer = setInterval(() => void this.push(), 1000 / m.fps);
  }

  frame(bgra: Buffer) {
    this.lastFrame = bgra;
  }

  private async push() {
    if (!this.playback || !this.lastFrame || this.busy) return;
    this.busy = true;
    try {
      await this.playback.displayFrame(this.lastFrame);
    } catch (e) {
      this.status = `DeckLink ${this.device + 1} error: ${(e as Error).message}`;
    } finally {
      this.busy = false;
    }
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    try {
      this.playback?.stop();
    } catch {
      /* already stopped */
    }
    this.playback = null;
  }
}
