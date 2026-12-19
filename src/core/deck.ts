// Turns a service plan plus the library into the list of cues an operator
// clicks through, and works out what each screen shows for the live cue.

import { keyDistance, stripChords, transposeLine } from './chords';
import type { Library, Look, Service, ServiceItem, Song } from './types';

export type CueKind = 'lyric' | 'text' | 'media' | 'blank';

export interface Cue {
  id: string;
  kind: CueKind;
  label: string; // section name or slide label
  lines: string[]; // lyric lines with inline [chords]
  text?: string;
  notes?: string;
  media?: string;
  lowerThird?: { title: string; subtitle?: string };
  copyright?: string; // shown on the first slide of a song
  macroIds?: string[]; // fired when this cue goes live
}

export interface DeckItem {
  item: ServiceItem;
  title: string;
  cues: Cue[];
  missing?: string; // why the item has no slides
  background?: string;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ');

/** Find a section by name, forgiving "Pre Chorus 1" vs "Pre-Chorus" and "Verse" vs "Verse 1". */
export function findSection(song: Song, name: string) {
  const want = norm(name);
  const base = want.replace(/\s*\d+$/, '');
  return (
    song.sections.find((s) => norm(s.name) === want) ??
    song.sections.find((s) => norm(s.name) === `${want} 1`) ??
    (/\s1$/.test(want) ? song.sections.find((s) => norm(s.name) === base) : undefined)
  );
}

export function songOrder(song: Song, item?: ServiceItem): string[] {
  if (item?.order?.length) return item.order;
  return song.arrangements[0]?.order?.length ? song.arrangements[0].order : song.sections.map((s) => s.name);
}

export function songCues(song: Song, item: ServiceItem | undefined, ccliLicense?: string): Cue[] {
  const shift = keyDistance(song.key, item?.key);
  const cues: Cue[] = [];
  let n = 0;
  for (const name of songOrder(song, item)) {
    const section = findSection(song, name);
    if (!section) continue; // instrumental parts like "Intro" have no lyrics
    const macros = sectionMacros(song, section.name);
    section.slides.forEach((lines, i) => {
      cues.push({
        id: `${item?.id ?? song.id}:${n++}`,
        kind: 'lyric',
        label: section.slides.length > 1 ? `${section.name} ${String.fromCharCode(97 + i)}` : section.name,
        lines: lines.map((l) => transposeLine(l, shift, item?.key)),
        macroIds: i === 0 && macros.length ? macros : undefined,
      });
    });
  }
  if (cues.length) {
    const parts = [song.title, song.artist, song.copyright ? `© ${song.copyright}` : '', song.ccli ? `CCLI Song # ${song.ccli}` : '', ccliLicense ? `CCLI License # ${ccliLicense}` : ''];
    cues[0].copyright = parts.filter(Boolean).join(' · ');
  }
  return cues;
}

function sectionMacros(song: Song, name: string): string[] {
  if (!song.sectionMacros) return [];
  const key = Object.keys(song.sectionMacros).find((k) => norm(k) === norm(name));
  return key ? song.sectionMacros[key] : [];
}

/** The item's own macros fire on its first slide, before the slide's macros. */
function withItemMacros(d: DeckItem): DeckItem {
  const ids = d.item.macroIds;
  if (!ids?.length || !d.cues.length) return d;
  const [first, ...rest] = d.cues;
  return { ...d, cues: [{ ...first, macroIds: [...ids, ...(first.macroIds ?? []).filter((x) => !ids.includes(x))] }, ...rest] };
}

export function buildDeck(service: Service, lib: Library, ccliLicense?: string): DeckItem[] {
  return service.items.map((item) => withItemMacros(deckItem(item, lib, ccliLicense)));
}

function deckItem(item: ServiceItem, lib: Library, ccliLicense?: string): DeckItem {
  const base = { item, title: item.title };
  switch (item.type) {
    case 'song': {
      const song = lib.songs.find((s) => s.id === item.songId);
      if (!song) return { ...base, cues: [], missing: 'Song not in library yet' };
      const cues = songCues(song, item, ccliLicense);
      return { ...base, cues, background: song.background, missing: cues.length ? undefined : 'Song has no lyrics' };
    }
    case 'presentation': {
      const p = lib.presentations.find((x) => x.id === item.presentationId);
      if (!p) return { ...base, cues: [], missing: 'Presentation not in library yet' };
      return {
        ...base,
        background: p.background,
        cues: p.slides.map((s, i) => ({
          id: `${item.id}:${i}`,
          kind: s.media && !s.text ? ('media' as const) : ('text' as const),
          label: s.label ?? `Slide ${i + 1}`,
          lines: s.text ? s.text.split('\n') : [],
          text: s.text,
          notes: s.notes,
          media: s.media,
          lowerThird: s.lowerThird,
          macroIds: s.macroIds?.length ? s.macroIds : undefined,
        })),
      };
    }
    case 'media':
      return { ...base, cues: item.media ? [{ id: `${item.id}:0`, kind: 'media', label: item.title, lines: [], media: item.media }] : [], missing: item.media ? undefined : 'No media file' };
    case 'placeholder':
      return { ...base, cues: [{ id: `${item.id}:0`, kind: 'blank', label: item.title, lines: [], notes: item.notes }] };
    case 'header':
    default:
      return { ...base, cues: [] };
  }
}

// ---------------------------------------------------------------- live state

export interface LiveState {
  serviceId?: string;
  itemIndex: number; // -1 = nothing live
  cueIndex: number;
  textCleared: boolean;
  media?: string; // background currently on the media layer
  logo: boolean;
  black: boolean;
  stageMessage: string;
  timer: { label: string; durationSec: number; startedAt?: number };
  lookId?: string; // the live look; undefined = the first look
}

export const initialLive: LiveState = {
  itemIndex: -1,
  cueIndex: -1,
  textCleared: true,
  logo: false,
  black: false,
  stageMessage: '',
  timer: { label: 'Timer', durationSec: 0 },
};

export type LiveAction =
  | { type: 'load'; serviceId: string }
  | { type: 'go'; itemIndex: number; cueIndex: number }
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'clearText' }
  | { type: 'clearMedia' }
  | { type: 'clearAll' }
  | { type: 'logo'; on?: boolean }
  | { type: 'black'; on?: boolean }
  | { type: 'stageMessage'; text: string }
  | { type: 'timerStart'; durationSec: number; label?: string; now: number }
  | { type: 'timerStop' }
  | { type: 'look'; lookId: string };

/** Flat positions of every cue, so next/prev can cross item boundaries. */
function positions(deck: DeckItem[]): [number, number][] {
  const out: [number, number][] = [];
  deck.forEach((d, i) => d.cues.forEach((_, j) => out.push([i, j])));
  return out;
}

function goTo(state: LiveState, deck: DeckItem[], itemIndex: number, cueIndex: number): LiveState {
  const d = deck[itemIndex];
  const cue = d?.cues[cueIndex];
  if (!cue) return state;
  let media = state.media;
  if (cue.media) media = cue.media;
  else if (d.background && state.itemIndex !== itemIndex) media = d.background;
  return { ...state, itemIndex, cueIndex, textCleared: cue.kind === 'blank', media, logo: false, black: false };
}

export function liveReducer(state: LiveState, action: LiveAction, deck: DeckItem[]): LiveState {
  switch (action.type) {
    case 'load':
      return { ...initialLive, serviceId: action.serviceId, stageMessage: state.stageMessage, timer: state.timer, lookId: state.lookId };
    case 'go':
      return goTo(state, deck, action.itemIndex, action.cueIndex);
    case 'next':
    case 'prev': {
      const pos = positions(deck);
      if (!pos.length) return state;
      const at = pos.findIndex(([i, j]) => i === state.itemIndex && j === state.cueIndex);
      let target: number;
      if (at === -1) {
        // Nothing live: next starts at the first cue of the selected item (or the top).
        const firstOfItem = pos.findIndex(([i]) => i >= Math.max(0, state.itemIndex));
        target = action.type === 'next' ? Math.max(0, firstOfItem) : -1;
      } else target = action.type === 'next' ? at + 1 : at - 1;
      if (target < 0 || target >= pos.length) return state;
      return goTo(state, deck, pos[target][0], pos[target][1]);
    }
    case 'clearText':
      return { ...state, textCleared: true };
    case 'clearMedia':
      return { ...state, media: undefined };
    case 'clearAll':
      return { ...state, textCleared: true, media: undefined, logo: false, black: false };
    case 'logo':
      return { ...state, logo: action.on ?? !state.logo, black: false };
    case 'black':
      return { ...state, black: action.on ?? !state.black };
    case 'stageMessage':
      return { ...state, stageMessage: action.text.slice(0, 200) };
    case 'timerStart':
      return { ...state, timer: { label: action.label ?? state.timer.label, durationSec: action.durationSec, startedAt: action.now } };
    case 'timerStop':
      return { ...state, timer: { ...state.timer, startedAt: undefined } };
    case 'look':
      return { ...state, lookId: action.lookId };
  }
}

// ---------------------------------------------------------------- screen views

export interface LiveView {
  lookId?: string;
  audience: { lines: string[]; media?: string; copyright?: string; lowerThird?: { title: string; subtitle?: string }; logo: boolean; black: boolean };
  /** mirror: the stream shows the audience picture instead of the key color. */
  livestream: { lines: string[]; lowerThird?: { title: string; subtitle?: string }; black: boolean; mirror: boolean };
  stage: {
    off: boolean;
    label: string;
    lines: string[]; // with chords unless the look hides them
    nextLabel: string;
    nextLines: string[];
    notes?: string;
    itemTitle: string;
    nextItemTitle?: string;
    key?: string;
    message: string;
    timer: LiveState['timer'];
  };
}

/** The live look: the one chosen, else the first one, else everything on. */
export function resolveLook(looks: Look[] | undefined, lookId?: string): Look {
  return (
    looks?.find((l) => l.id === lookId) ??
    looks?.[0] ?? {
      id: 'all',
      name: 'All',
      audience: { on: true, text: true, media: true, lowerThirds: false },
      livestream: { on: true, lyrics: true, lowerThirds: true, mirrorAudience: false },
      stage: { on: true, lyrics: true, chords: true, next: true, notes: true },
    }
  );
}

export function liveView(state: LiveState, deck: DeckItem[], livestreamMaxLines = 2, look: Look = resolveLook(undefined)): LiveView {
  const d = deck[state.itemIndex];
  const cue = d?.cues[state.cueIndex];
  const pos = positions(deck);
  const at = pos.findIndex(([i, j]) => i === state.itemIndex && j === state.cueIndex);
  const nextPos = at >= 0 ? pos[at + 1] : pos.find(([i]) => i >= Math.max(0, state.itemIndex));
  const nextCue = nextPos ? deck[nextPos[0]].cues[nextPos[1]] : undefined;
  const nextItem = deck.slice(Math.max(0, state.itemIndex) + 1).find((x) => x.cues.length);
  const { audience: A, livestream: L, stage: S } = look;

  const showText = !!cue && !state.textCleared && !state.black;
  const plain = showText ? cue.lines.map(stripChords).filter(Boolean) : [];
  const stageLines = (lines: string[]) => (S.chords ? lines : lines.map(stripChords));
  const stageText = !!cue && !state.textCleared && S.lyrics;
  return {
    lookId: look.id,
    audience: {
      lines: A.text ? plain : [],
      media: state.black || !A.media ? undefined : state.media,
      copyright: showText && A.text ? cue.copyright : undefined,
      lowerThird: showText && A.lowerThirds ? cue.lowerThird : undefined,
      logo: state.logo,
      black: state.black || !A.on,
    },
    livestream: {
      lines: L.on && L.lyrics && cue?.kind === 'lyric' ? plain.slice(-livestreamMaxLines) : [],
      lowerThird: L.on && L.lowerThirds && showText ? cue.lowerThird : undefined,
      black: state.black || !L.on,
      mirror: L.on && L.mirrorAudience,
    },
    stage: {
      off: !S.on,
      label: stageText ? cue.label : '',
      lines: stageText ? stageLines(cue.lines) : [],
      nextLabel: nextCue && S.next ? (nextPos![0] !== state.itemIndex ? `${deck[nextPos![0]].title} · ${nextCue.label}` : nextCue.label) : '',
      nextLines: nextCue && S.next ? stageLines(nextCue.lines) : [],
      notes: S.notes ? cue?.notes : undefined,
      itemTitle: d?.title ?? '',
      nextItemTitle: nextItem?.title,
      key: d?.item.key,
      message: state.stageMessage,
      timer: state.timer,
    },
  };
}
