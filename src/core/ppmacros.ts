// Converts ProPresenter 7 macros (Configuration/Macros) and audience looks
// (Configuration/Workspace) into CP Screens macros and looks. Read only.
// Imported ids are "PP-<ProPresenter UUID>", so slides that reference a
// ProPresenter macro point at the imported macro without a lookup table.

import type { Look, Macro, MacroAction } from './types';

export const ppId = (uuid?: string) => (uuid ? `PP-${uuid.toUpperCase()}` : undefined);

function hex(c: any): string | undefined {
  if (!c) return undefined;
  const h = (v: number | undefined) =>
    Math.round(Math.max(0, Math.min(1, v ?? 0)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${h(c.red)}${h(c.green)}${h(c.blue)}`;
}

/** One ProPresenter action to CP Screens steps, or a note on why it was skipped. */
function convertAction(a: any): { step?: MacroAction; skipped?: string } {
  const type: string = a.type ?? '';
  const midiCmd = a.communication?.midi_command;
  if (midiCmd) {
    return {
      step: {
        type: 'midi',
        kind: midiCmd.state === 'STATE_OFF' ? 'noteOff' : 'noteOn',
        // ProPresenter shows channels 1-16; a stored 0 means channel 1.
        channel: Math.max(1, Math.min(16, midiCmd.channel || 1)),
        number: midiCmd.note ?? 0,
        value: midiCmd.intensity ?? (midiCmd.state === 'STATE_OFF' ? 0 : 127),
        output: a.communication?.device_identification?.parameter_name || undefined,
      },
    };
  }
  if (a.communication) return { skipped: `${a.communication.device_identification?.parameter_name ?? 'device'} command (only MIDI is supported)` };
  if (a.audience_look || type === 'ACTION_TYPE_AUDIENCE_LOOK') {
    const id = ppId(a.audience_look?.identification?.parameter_uuid?.string);
    return id ? { step: { type: 'look', lookId: id } } : { skipped: 'look with no id' };
  }
  if (a.clear || type === 'ACTION_TYPE_CLEAR') {
    const layer: string = a.clear?.target_layer ?? 'CLEAR_TARGET_LAYER_ALL';
    if (layer === 'CLEAR_TARGET_LAYER_ALL') return { step: { type: 'clear', target: 'all' } };
    if (layer === 'CLEAR_TARGET_LAYER_SLIDE') return { step: { type: 'clear', target: 'text' } };
    if (layer === 'CLEAR_TARGET_LAYER_BACKGROUND') return { step: { type: 'clear', target: 'media' } };
    if (layer === 'CLEAR_TARGET_LAYER_LOGO') return { step: { type: 'logo', on: false } };
    return { skipped: `clear ${layer.replace('CLEAR_TARGET_LAYER_', '').toLowerCase()}` };
  }
  const what = (a.name || type.replace('ACTION_TYPE_', '').toLowerCase().replace(/_/g, ' ') || 'unknown action').trim();
  return { skipped: what };
}

export interface MacroImport {
  macros: Macro[];
  skipped: string[]; // "Macro name: step"
}

/** ProPresenter delays are per action; CP Screens runs steps in order, so delays become waits. */
export function convertMacros(doc: any): MacroImport {
  const out: MacroImport = { macros: [], skipped: [] };
  for (const m of doc?.macros ?? []) {
    const id = ppId(m.uuid?.string);
    if (!id) continue;
    const actions = [...(m.actions ?? [])].filter((a: any) => a.isEnabled !== false).sort((a: any, b: any) => (a.delay_time ?? 0) - (b.delay_time ?? 0));
    const steps: MacroAction[] = [];
    let at = 0;
    for (const a of actions) {
      const r = convertAction(a);
      if (r.skipped) {
        out.skipped.push(`${m.name || 'Macro'}: ${r.skipped}`);
        continue;
      }
      const delay = Math.round((a.delay_time ?? 0) * 1000);
      if (delay > at) steps.push({ type: 'wait', ms: delay - at });
      at = Math.max(at, delay);
      steps.push(r.step!);
    }
    out.macros.push({ id, name: m.name || 'Macro', color: hex(m.color), actions: steps, source: { kind: 'propresenter', uuid: m.uuid?.string } });
  }
  return out;
}

const STREAM = /stream|live|broadcast|key|lower|record|camera/i;

/**
 * ProPresenter looks are per audience screen. Screens named like "Livestream"
 * map to the livestream output; the first other one maps to the audience.
 * The stage screen isn't part of a ProPresenter look, so it stays fully on.
 */
export function convertLooks(workspace: any): Look[] {
  const screens: { uuid: string; name: string; stage: boolean }[] = (workspace?.pro_screens ?? []).map((s: any) => ({
    uuid: (s.uuid?.string ?? '').toUpperCase(),
    name: s.name ?? '',
    stage: s.screen_type === 'SCREEN_TYPE_STAGE',
  }));
  const audienceScreens = screens.filter((s) => !s.stage);
  const streamScreen = audienceScreens.find((s) => STREAM.test(s.name));
  const mainScreen = audienceScreens.find((s) => s !== streamScreen);
  return (workspace?.audience_looks ?? []).map((l: any): Look => {
    const lookFor = (screen?: { uuid: string }) => (screen ? (l.screen_looks ?? []).find((x: any) => (x.pro_screen_uuid?.string ?? '').toUpperCase() === screen.uuid) : undefined);
    const main = lookFor(mainScreen);
    const stream = lookFor(streamScreen);
    const text = (x: any, fallback: boolean) => (x ? !!x.presentation_foreground_enabled : fallback);
    const media = (x: any, fallback: boolean) => (x ? !!x.presentation_background_enabled : fallback);
    return {
      id: ppId(l.uuid?.string) ?? `PP-${l.name}`,
      name: l.name || 'Look',
      audience: { on: true, text: text(main, true), media: media(main, true), lowerThirds: false },
      livestream: { on: true, lyrics: text(stream, true), lowerThirds: text(stream, true), mirrorAudience: stream ? !!stream.presentation_background_enabled : false },
      stage: { on: true, lyrics: true, chords: true, next: true, notes: true },
    };
  });
}

/** Macro ids attached to a cue (ACTION_TYPE_MACRO actions). */
export function cueMacroIds(cue: any): string[] {
  const ids: string[] = [];
  for (const a of cue?.actions ?? []) {
    const id = ppId(a.macro?.identification?.parameter_uuid?.string);
    if (id && a.isEnabled !== false && !ids.includes(id)) ids.push(id);
  }
  return ids;
}
