import { describe, expect, it } from 'vitest';
import { parseSongText } from './chordpro';
import { buildDeck, initialLive, liveReducer, liveView, resolveLook, type LiveAction } from './deck';
import { defaultShow } from './defaults';
import { describeAction, macrosById, midiBytes, runMacro } from './macros';
import type { Library, Macro, Service } from './types';

const song = parseSongText('{title: Lift}\n{key: G}\nVerse 1\n[G]One line\n\nChorus\n[C]Up we go\n\n[D]Higher\n{arrangement: Default: Verse 1, Chorus, Verse 1}');
song.sectionMacros = { chorus: ['m-chorus'] };
const lib: Library = {
  songs: [song],
  presentations: [{ id: 'P', title: 'Talk', kind: 'sermon', slides: [{ id: 's1', text: 'Point one', notes: 'say hi', lowerThird: { title: 'Pastor' }, macroIds: ['m-slide'] }], updatedAt: '' }],
  services: [],
  media: [],
};
const service: Service = {
  id: 'S',
  title: 'Sun',
  items: [
    { id: 'i1', type: 'song', title: 'Lift', songId: song.id, macroIds: ['m-worship'] },
    { id: 'i2', type: 'presentation', title: 'Talk', presentationId: 'P' },
  ],
  updatedAt: '',
};

describe('cue macros', () => {
  it('fires item macros on the first slide, section macros on each section start, slide macros on the slide', () => {
    const deck = buildDeck(service, lib);
    expect(deck[0].cues.map((c) => c.macroIds)).toEqual([['m-worship'], ['m-chorus'], undefined, undefined]);
    expect(deck[1].cues[0].macroIds).toEqual(['m-slide']);
  });
});

describe('looks', () => {
  const deck = buildDeck(service, lib);
  const show = defaultShow();
  const at = (lookId: string, item: number, cue: number) => {
    let s = liveReducer(initialLive, { type: 'load', serviceId: 'S' }, deck);
    s = liveReducer(s, { type: 'go', itemIndex: item, cueIndex: cue }, deck);
    s = liveReducer(s, { type: 'look', lookId }, deck);
    return liveView(s, deck, 2, resolveLook(show.looks, s.lookId));
  };

  it('normal look shows lyrics everywhere and chords on stage', () => {
    const v = at('look-normal', 0, 1);
    expect(v.audience.lines).toEqual(['Up we go']);
    expect(v.livestream.lines).toEqual(['Up we go']);
    expect(v.stage.lines).toEqual(['[C]Up we go']);
    expect(v.livestream.mirror).toBe(false);
  });

  it('sermon look keeps lyrics off the stream but shows lower thirds', () => {
    const v = at('look-sermon', 1, 0);
    expect(v.livestream.lines).toEqual([]);
    expect(v.livestream.lowerThird?.title).toBe('Pastor');
    expect(v.stage.notes).toBe('say hi');
  });

  it('walk-in look turns the stage words off and keeps the clock', () => {
    const v = at('look-walk-in', 0, 0);
    expect(v.stage.lines).toEqual([]);
    expect(v.stage.off).toBe(false);
    expect(v.livestream.lines).toEqual([]);
  });

  it('video look mirrors the audience to the stream; screens can be switched off', () => {
    expect(at('look-stream-full', 0, 0).livestream.mirror).toBe(true);
    const off = { ...show.looks[0], id: 'x', audience: { ...show.looks[0].audience, on: false }, stage: { ...show.looks[0].stage, on: false, chords: false } };
    let s = liveReducer(initialLive, { type: 'go', itemIndex: 0, cueIndex: 0 }, deck);
    const v = liveView(s, deck, 2, off);
    expect(v.audience.black).toBe(true);
    expect(v.stage.off).toBe(true);
    expect(v.stage.lines).toEqual(['One line']);
    s = liveReducer(s, { type: 'load', serviceId: 'S2' }, deck);
    expect(s.lookId).toBeUndefined();
  });

  it('keeps the look when another service loads', () => {
    let s = liveReducer(initialLive, { type: 'look', lookId: 'look-sermon' }, deck);
    s = liveReducer(s, { type: 'load', serviceId: 'S' }, deck);
    expect(s.lookId).toBe('look-sermon');
  });
});

describe('macro runner', () => {
  it('encodes MIDI messages with 1-based channels', () => {
    expect(midiBytes({ kind: 'noteOn', channel: 2, number: 60 })).toEqual([0x91, 60, 127]);
    expect(midiBytes({ kind: 'noteOff', channel: 1, number: 60 })).toEqual([0x80, 60, 0]);
    expect(midiBytes({ kind: 'cc', channel: 16, number: 7, value: 64 })).toEqual([0xbf, 7, 64]);
    expect(midiBytes({ kind: 'program', channel: 3, number: 5 })).toEqual([0xc2, 5]);
    expect(midiBytes({ kind: 'noteOn', channel: 99, number: 200, value: -4 })).toEqual([0x9f, 127, 0]);
  });

  it('runs steps in order, with waits', async () => {
    const log: string[] = [];
    const m: Macro = {
      id: 'm',
      name: 'Message',
      actions: [
        { type: 'look', lookId: 'look-sermon' },
        { type: 'midi', kind: 'noteOn', channel: 2, number: 1, output: 'Lighting' },
        { type: 'wait', ms: 500 },
        { type: 'clear', target: 'text' },
        { type: 'timer', durationSec: 1800, label: 'Sermon' },
      ],
    };
    await runMacro(m, {
      dispatch: (a: LiveAction) => log.push(a.type),
      midi: (b, out) => log.push(`midi ${b.join(',')} ${out}`),
      sleep: async (ms) => void log.push(`wait ${ms}`),
      now: () => 1,
    });
    expect(log).toEqual(['look', 'midi 145,1,127 Lighting', 'wait 500', 'clearText', 'timerStart']);
  });

  it('looks up macros and describes steps', () => {
    const show = defaultShow();
    expect(macrosById(show.macros, ['macro-sermon', 'gone']).map((m) => m.name)).toEqual(['Sermon']);
    expect(describeAction({ type: 'midi', kind: 'noteOn', channel: 2, number: 3 })).toBe('MIDI ch 2 Note on 3 (vel 127)');
  });
});
