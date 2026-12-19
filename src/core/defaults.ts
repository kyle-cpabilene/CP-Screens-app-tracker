import type { Settings, Theme } from './types';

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
