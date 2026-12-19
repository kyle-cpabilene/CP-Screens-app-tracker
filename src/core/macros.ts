// Runs macros: a list of steps that switch looks, send MIDI, clear layers and
// wait. The main process supplies the side effects, so this stays testable.

import type { LiveAction } from './deck';
import type { Macro, MacroAction, MidiKind } from './types';

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));

/** The raw MIDI message for a MIDI step. Channels are 1-16, as lighting apps show them. */
export function midiBytes(a: { kind: MidiKind; channel: number; number: number; value?: number }): number[] {
  const ch = clamp(a.channel, 1, 16) - 1;
  const n = clamp(a.number, 0, 127);
  switch (a.kind) {
    case 'noteOn':
      return [0x90 | ch, n, clamp(a.value ?? 127, 0, 127)];
    case 'noteOff':
      return [0x80 | ch, n, clamp(a.value ?? 0, 0, 127)];
    case 'cc':
      return [0xb0 | ch, n, clamp(a.value ?? 127, 0, 127)];
    case 'program':
      return [0xc0 | ch, n];
  }
}

export interface MacroDeps {
  dispatch: (a: LiveAction) => void;
  midi: (bytes: number[], output?: string) => void;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  log?: (msg: string) => void;
}

export function liveActionFor(a: MacroAction, now: number): LiveAction | undefined {
  switch (a.type) {
    case 'look':
      return { type: 'look', lookId: a.lookId };
    case 'clear':
      return { type: a.target === 'text' ? 'clearText' : a.target === 'media' ? 'clearMedia' : 'clearAll' };
    case 'logo':
      return { type: 'logo', on: a.on };
    case 'black':
      return { type: 'black', on: a.on };
    case 'stageMessage':
      return { type: 'stageMessage', text: a.text };
    case 'timer':
      return a.durationSec > 0 ? { type: 'timerStart', durationSec: a.durationSec, label: a.label, now } : { type: 'timerStop' };
    default:
      return undefined;
  }
}

/** Runs the steps in order. Waits are capped at 10 minutes. */
export async function runMacro(macro: Macro, deps: MacroDeps): Promise<void> {
  for (const a of macro.actions) {
    try {
      if (a.type === 'wait') await deps.sleep(clamp(a.ms, 0, 600_000));
      else if (a.type === 'midi') deps.midi(midiBytes(a), a.output);
      else {
        const live = liveActionFor(a, deps.now());
        if (live) deps.dispatch(live);
      }
    } catch (e) {
      deps.log?.(`Macro "${macro.name}": ${(e as Error).message}`);
    }
  }
}

/** Macros for ids, in order, skipping ones that were deleted. */
export function macrosById(all: Macro[], ids: string[] | undefined): Macro[] {
  return (ids ?? []).map((id) => all.find((m) => m.id === id)).filter((m): m is Macro => !!m);
}

export function describeAction(a: MacroAction, lookName: (id: string) => string = (id) => id): string {
  switch (a.type) {
    case 'look':
      return `Look: ${lookName(a.lookId)}`;
    case 'midi': {
      const what = a.kind === 'program' ? `Program ${a.number}` : a.kind === 'cc' ? `CC ${a.number} = ${a.value ?? 127}` : `Note ${a.kind === 'noteOn' ? 'on' : 'off'} ${a.number}${a.kind === 'noteOn' ? ` (vel ${a.value ?? 127})` : ''}`;
      return `MIDI ch ${a.channel} ${what}${a.output ? ` → ${a.output}` : ''}`;
    }
    case 'clear':
      return a.target === 'all' ? 'Clear all' : `Clear ${a.target === 'text' ? 'words' : 'background'}`;
    case 'logo':
      return a.on ? 'Logo on' : 'Logo off';
    case 'black':
      return a.on ? 'Black on' : 'Black off';
    case 'stageMessage':
      return a.text ? `Stage message: ${a.text}` : 'Clear stage message';
    case 'timer':
      return a.durationSec > 0 ? `Timer ${Math.round(a.durationSec / 60)} min` : 'Stop timer';
    case 'wait':
      return `Wait ${a.ms / 1000}s`;
  }
}
