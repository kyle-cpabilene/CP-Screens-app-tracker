import type { Look, Settings, ShowSetup, Theme } from './types';

export const defaultTheme: Theme = {
  id: 'default',
  name: 'Clean White',
  audience: {
    fontFamily: 'Helvetica Neue, Arial, sans-serif',
    fontSizePx: 84,
    color: '#ffffff',
    bold: true,
    shadow: true,
    align: 'center',
    background: '#000000',
    verticalAlign: 'middle',
    maxLinesPerSlide: 4,
  },
  livestream: {
    fontFamily: 'Helvetica Neue, Arial, sans-serif',
    fontSizePx: 54,
    color: '#ffffff',
    bold: true,
    align: 'center',
    // Pure green so the ATEM chroma keyer has a clean, flat color to remove.
    keyColor: '#00ff00',
    barColor: '#000000',
    barOpacity: 1,
    maxLines: 2,
  },
  stage: {
    fontFamily: 'Helvetica Neue, Arial, sans-serif',
    fontSizePx: 64,
    color: '#ffffff',
    bold: true,
    align: 'left',
    chordColor: '#ffd24a',
    nextColor: '#8fa3b8',
    background: '#000000',
  },
};

export function defaultSettings(): Settings {
  return {
    churchName: 'Our Church',
    videoMode: '1080p2997',
    outputs: {
      // DeckLink Duo 2 connectors 1-3. If the DeckLink module isn't available
      // these fall back to windows on displays 2-4.
      audience: { kind: 'decklink', display: 1, deckLinkDevice: 0 },
      stage: { kind: 'decklink', display: 2, deckLinkDevice: 1 },
      livestream: { kind: 'decklink', display: 3, deckLinkDevice: 2 },
    },
    themeId: 'default',
    themes: [structuredClone(defaultTheme)],
    startInSimpleMode: false,
  };
}

const allOn = (): Omit<Look, 'id' | 'name' | 'color'> => ({
  audience: { on: true, text: true, media: true, lowerThirds: false },
  livestream: { on: true, lyrics: true, lowerThirds: true, mirrorAudience: false },
  stage: { on: true, lyrics: true, chords: true, next: true, notes: true },
});

/** Starter looks and macros. Each church edits these on the Macros tab. */
export function defaultShow(): ShowSetup {
  const normal: Look = { id: 'look-normal', name: 'Normal', color: '#3b82f6', ...allOn() };
  const sermon: Look = {
    id: 'look-sermon',
    name: 'Sermon',
    color: '#a855f7',
    ...allOn(),
    livestream: { on: true, lyrics: false, lowerThirds: true, mirrorAudience: false },
  };
  const stream: Look = {
    id: 'look-stream-full',
    name: 'Video to stream',
    color: '#f97316',
    ...allOn(),
    livestream: { on: true, lyrics: false, lowerThirds: false, mirrorAudience: true },
  };
  const walkIn: Look = {
    id: 'look-walk-in',
    name: 'Walk-in / out',
    color: '#64748b',
    audience: { on: true, text: true, media: true, lowerThirds: false },
    livestream: { on: true, lyrics: false, lowerThirds: false, mirrorAudience: false },
    stage: { on: true, lyrics: false, chords: false, next: false, notes: false },
  };
  return {
    looks: [normal, sermon, stream, walkIn],
    macros: [
      { id: 'macro-worship', name: 'Worship', color: '#3b82f6', simple: true, actions: [{ type: 'look', lookId: normal.id }] },
      { id: 'macro-sermon', name: 'Sermon', color: '#a855f7', simple: true, actions: [{ type: 'look', lookId: sermon.id }] },
      { id: 'macro-video', name: 'Video to stream', color: '#f97316', simple: true, actions: [{ type: 'look', lookId: stream.id }] },
      { id: 'macro-walk', name: 'Walk-in / out', color: '#64748b', simple: true, actions: [{ type: 'look', lookId: walkIn.id }, { type: 'clear', target: 'text' }] },
    ],
    midi: {},
  };
}
