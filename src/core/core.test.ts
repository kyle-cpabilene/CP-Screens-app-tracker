import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { mergeChordLine, isChordOnlyLine, segments, stripChords, transposeChord, transposeLine, keyDistance } from './chords';
import { parseSongText, toChordPro } from './chordpro';
import { buildDeck, initialLive, liveReducer, liveView, songCues } from './deck';
import { LibraryStore } from './store';
import type { Library, Service, Song } from './types';

// Made-up lyrics for tests (no copyrighted songs).
const CHORDPRO = `{title: Morning Light}
{artist: Test Writer}
{key: G}
{ccli: 1234567}

{start_of_verse: Verse 1}
[G]Morning light is [C]breaking
[Em]Every heart a[D]wake

[G]Sing a song of [C]praises
[Em]For the [D]light we [G]make
{end_of_verse}

{start_of_chorus}
[C]Hallelujah [G]rise
[D]Lift your [Em]eyes
{end_of_chorus}
`;

describe('chords', () => {
  it('strips chords', () => {
    expect(stripChords('[G]Morning light is [C]breaking')).toBe('Morning light is breaking');
  });
  it('splits segments', () => {
    expect(segments('[G]Morning [C]light')).toEqual([
      { chord: 'G', text: 'Morning ' },
      { chord: 'C', text: 'light' },
    ]);
    expect(segments('no chords')).toEqual([{ chord: undefined, text: 'no chords' }]);
  });
  it('transposes, including slash chords and flats', () => {
    expect(transposeChord('G/B', 2)).toBe('A/C#');
    expect(transposeChord('C', 1, 'Db')).toBe('Db');
    expect(transposeLine('[G]Hi [D/F#]there', 2, 'A')).toBe('[A]Hi [E/G#]there');
    expect(keyDistance('G', 'A')).toBe(2);
    expect(keyDistance('A', 'G')).toBe(10);
  });
  it('detects chord-only lines and merges them', () => {
    expect(isChordOnlyLine('G     C/E   Am7  Dsus4')).toBe(true);
    expect(isChordOnlyLine('Go tell it')).toBe(false);
    expect(mergeChordLine('G       C', 'Morning light is')).toBe('[G]Morning [C]light is');
  });
});

describe('chordpro', () => {
  it('parses directives, sections and slide breaks', () => {
    const song = parseSongText(CHORDPRO);
    expect(song.title).toBe('Morning Light');
    expect(song.key).toBe('G');
    expect(song.ccli).toBe('1234567');
    expect(song.sections.map((s) => s.name)).toEqual(['Verse 1', 'Chorus']);
    expect(song.sections[0].slides).toHaveLength(2);
    expect(song.arrangements[0].order).toEqual(['Verse 1', 'Chorus']);
  });

  it('round-trips through ChordPro', () => {
    const song = parseSongText(CHORDPRO);
    const again = parseSongText(toChordPro(song));
    expect(again.sections).toEqual(song.sections);
    expect(again.arrangements).toEqual(song.arrangements);
  });

  it('reads plain lyrics with headers and chords-over-lyrics', () => {
    const text = `VERSE 1
G         C
Morning light is breaking
Em          D
Every heart awake

CHORUS
Hallelujah rise

Chorus

Verse 2
Second verse line`;
    const song = parseSongText(text);
    expect(song.sections.map((s) => s.name)).toEqual(['Verse 1', 'Chorus', 'Verse 2']);
    expect(song.sections[0].slides[0][0]).toBe('[G]Morning li[C]ght is breaking');
    // The second, empty "Chorus" is a repeat.
    expect(song.arrangements[0].order).toEqual(['Verse 1', 'Chorus', 'Chorus', 'Verse 2']);
  });

  it('splits long sections evenly', () => {
    const song = parseSongText('Verse 1\na\nb\nc\nd\ne\nf', { maxLinesPerSlide: 4 });
    expect(song.sections[0].slides.map((s) => s.length)).toEqual([3, 3]);
  });
});

function sampleLibrary(): { lib: Library; song: Song; service: Service } {
  const song = parseSongText(CHORDPRO);
  const service: Service = {
    id: 'S1',
    title: 'Sunday',
    updatedAt: '',
    items: [
      { id: 'i0', type: 'header', title: 'Worship' },
      { id: 'i1', type: 'song', title: 'Morning Light', songId: song.id, order: ['Verse 1', 'Chorus', 'Chorus', 'Intro'], key: 'A' },
      { id: 'i2', type: 'placeholder', title: 'Welcome' },
      { id: 'i3', type: 'song', title: 'Missing', songId: 'nope' },
    ],
  };
  return { lib: { songs: [song], presentations: [], services: [service], media: [] }, song, service };
}

describe('deck and live state', () => {
  it('builds cues in service order, transposed, skipping instrumental parts', () => {
    const { lib, service } = sampleLibrary();
    const deck = buildDeck(service, lib, '999');
    expect(deck[0].cues).toHaveLength(0);
    expect(deck[1].cues.map((c) => c.label)).toEqual(['Verse 1 a', 'Verse 1 b', 'Chorus', 'Chorus']);
    expect(deck[1].cues[0].lines[0]).toBe('[A]Morning light is [D]breaking');
    expect(deck[1].cues[0].copyright).toContain('CCLI License # 999');
    expect(deck[3].missing).toBe('Song not in library yet');
  });

  it('matches PCO section names to library names', () => {
    const song = parseSongText('Verse 1\na\n\nPre-Chorus\nb\n\nChorus\nc');
    const labels = songCues(song, { id: 'x', type: 'song', title: '', order: ['Verse', 'Pre Chorus 1', 'Chorus 1'] }).map((c) => c.label);
    expect(labels).toEqual(['Verse 1', 'Pre-Chorus', 'Chorus']);
  });

  it('steps through cues across items and computes screen views', () => {
    const { lib, service } = sampleLibrary();
    const deck = buildDeck(service, lib);
    let s = liveReducer(initialLive, { type: 'load', serviceId: 'S1' }, deck);
    s = liveReducer(s, { type: 'next' }, deck);
    expect([s.itemIndex, s.cueIndex]).toEqual([1, 0]);
    let v = liveView(s, deck);
    expect(v.audience.lines).toEqual(['Morning light is breaking', 'Every heart awake']);
    expect(v.livestream.lines).toEqual(['Morning light is breaking', 'Every heart awake']);
    expect(v.stage.lines[0]).toContain('[A]');
    expect(v.stage.nextLabel).toBe('Verse 1 b');

    for (let i = 0; i < 4; i++) s = liveReducer(s, { type: 'next' }, deck);
    expect([s.itemIndex, s.cueIndex]).toEqual([2, 0]); // Welcome placeholder
    v = liveView(s, deck);
    expect(v.audience.lines).toEqual([]);
    s = liveReducer(s, { type: 'next' }, deck); // end: stays put
    expect([s.itemIndex, s.cueIndex]).toEqual([2, 0]);
    s = liveReducer(s, { type: 'prev' }, deck);
    expect([s.itemIndex, s.cueIndex]).toEqual([1, 3]);

    s = liveReducer(s, { type: 'clearText' }, deck);
    expect(liveView(s, deck).audience.lines).toEqual([]);
    s = liveReducer(s, { type: 'stageMessage', text: '2 minutes' }, deck);
    expect(liveView(s, deck).stage.message).toBe('2 minutes');
    s = liveReducer(s, { type: 'black', on: true }, deck);
    expect(liveView(s, deck).audience.black).toBe(true);
  });
});

describe('store', () => {
  it('saves, loads and removes documents', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cps-'));
    const store = new LibraryStore(dir);
    const song = store.save('songs', parseSongText(CHORDPRO));
    const lib = new LibraryStore(dir).load();
    expect(lib.songs[0].title).toBe('Morning Light');
    expect(store.get<Song>('songs', song.id)?.key).toBe('G');
    expect(store.remove('songs', song.id)).toBe(true);
    expect(new LibraryStore(dir).load().songs).toHaveLength(0);
    expect(store.loadSettings().outputs.audience.kind).toBe('decklink');
  });
});
