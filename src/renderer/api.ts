import type { DeckItem, LiveAction, LiveState, LiveView } from '../core/deck';
import type { Library, Look, ScreenId, Settings, ShowSetup, Theme } from '../core/types';

export interface MidiInfo {
  available: boolean;
  ports: string[];
  error?: string;
  log: string[];
}

export interface Snapshot {
  live: LiveState;
  view: LiveView;
  look: Look;
  midi: MidiInfo;
  deck: DeckItem[];
  theme: Theme;
  logo?: string;
  outputs: Record<ScreenId, string>;
  now: number;
}

declare global {
  interface Window {
    cps: {
      invoke<T = unknown>(channel: string, ...args: unknown[]): Promise<T>;
      on(channel: string, fn: (payload: any) => void): () => void;
    };
  }
}

export const api = {
  getLibrary: () => window.cps.invoke<{ lib: Library; settings: Settings; libraryDir: string }>('lib:get'),
  getLive: () => window.cps.invoke<Snapshot>('live:get'),
  dispatch: (a: Omit<Extract<LiveAction, { type: 'timerStart' }>, 'now'> | Exclude<LiveAction, { type: 'timerStart' }>) => window.cps.invoke<LiveState>('live:dispatch', a),
  save: <T>(kind: 'songs' | 'presentations' | 'services', doc: T) => window.cps.invoke<T>('lib:save', kind, doc),
  remove: (kind: 'songs' | 'presentations' | 'services', id: string) => window.cps.invoke<boolean>('lib:remove', kind, id),
  parseSong: (text: string) => window.cps.invoke<import('../core/types').Song>('song:parse', text),
  saveSettings: (s: Settings) => window.cps.invoke<Settings>('settings:save', s),
  checkPin: (pin: string) => window.cps.invoke<boolean>('pin:check', pin),
  setPin: (pin: string) => window.cps.invoke<boolean>('pin:set', pin),
  outputsInfo: () =>
    window.cps.invoke<{ displays: { index: number; label: string }[]; deckLink: { ok: boolean; reason?: string; devices: { index: number; name: string; canPlay: boolean }[] }; statuses: Record<ScreenId, string> }>('outputs:info'),
  restartOutputs: () => window.cps.invoke('outputs:restart'),
  pcoServiceTypes: () => window.cps.invoke<{ id: string; name: string }[]>('pco:serviceTypes'),
  pcoPlans: (serviceTypeId: string) => window.cps.invoke<{ id: string; title: string; dates: string; sortDate: string }[]>('pco:plans', serviceTypeId),
  pcoImport: (serviceTypeId: string, planId: string) => window.cps.invoke<{ serviceId: string; changes: string[] }>('pco:import', serviceTypeId, planId),
  ppImport: () => window.cps.invoke<{ markdown: string } | null>('pp:import'),
  pickMedia: () => window.cps.invoke<string | null>('media:pick'),
  revealLibrary: () => window.cps.invoke('library:reveal'),
  runMacro: (id: string) => window.cps.invoke<boolean>('macro:run', id),
  saveShow: (show: ShowSetup) => window.cps.invoke<boolean>('show:save', show),
  midiInfo: () => window.cps.invoke<MidiInfo>('midi:info'),
  midiTest: (bytes: number[], output?: string) => window.cps.invoke('midi:test', bytes, output),
};

/** Local file path -> URL the renderer can load. */
export function mediaUrl(p?: string): string | undefined {
  if (!p) return undefined;
  if (/^https?:/.test(p)) return p;
  return 'cpsmedia://file' + p.split('/').map(encodeURIComponent).join('/');
}

export const isVideo = (p?: string) => !!p && /\.(mp4|mov|m4v|webm|mkv)$/i.test(p);
