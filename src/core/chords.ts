// Chord helpers: strip chords from lyric lines, split lines into chord/lyric
// segments for the stage screen, and transpose.

const CHORD_RE = /\[([^\]]*)\]/g;

/** "[G]Amazing [C]grace" -> "Amazing grace" */
export function stripChords(line: string): string {
  return line.replace(CHORD_RE, '').replace(/\s{2,}/g, ' ').trim();
}

export function hasChords(line: string): boolean {
  return /\[[^\]]+\]/.test(line);
}

export interface Segment {
  chord?: string;
  text: string;
}

/** "[G]Amazing [C]grace" -> [{chord:G,text:"Amazing "},{chord:C,text:"grace"}] */
export function segments(line: string): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  let chord: string | undefined;
  for (const m of line.matchAll(CHORD_RE)) {
    const text = line.slice(last, m.index);
    if (text || chord !== undefined) out.push({ chord, text });
    chord = m[1];
    last = m.index! + m[0].length;
  }
  out.push({ chord, text: line.slice(last) });
  return out.filter((s, i) => i > 0 || s.text || s.chord !== undefined);
}

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const NOTE_INDEX: Record<string, number> = {};
SHARPS.forEach((n, i) => (NOTE_INDEX[n] = i));
FLATS.forEach((n, i) => (NOTE_INDEX[n] = i));
Object.assign(NOTE_INDEX, { Cb: 11, Fb: 4, 'E#': 5, 'B#': 0 });

const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);

function transposeNote(note: string, semitones: number, useFlats: boolean): string {
  const idx = NOTE_INDEX[note];
  if (idx === undefined) return note;
  const n = (((idx + semitones) % 12) + 12) % 12;
  return (useFlats ? FLATS : SHARPS)[n];
}

/** Transpose one chord symbol, including slash chords: "G/B" +2 -> "A/C#". */
export function transposeChord(chord: string, semitones: number, targetKey?: string): string {
  if (!semitones) return chord;
  const useFlats = targetKey ? FLAT_KEYS.has(targetKey) || /b/.test(targetKey.slice(1, 2)) : false;
  return chord.replace(/([A-G][#b]?)/g, (m) => transposeNote(m, semitones, useFlats));
}

export function transposeLine(line: string, semitones: number, targetKey?: string): string {
  if (!semitones) return line;
  return line.replace(CHORD_RE, (_, c: string) => `[${transposeChord(c, semitones, targetKey)}]`);
}

/** Semitones from one key to another ("G" -> "A" = 2). Minor suffix ignored. */
export function keyDistance(from?: string, to?: string): number {
  if (!from || !to) return 0;
  const a = NOTE_INDEX[from.replace(/m$/, '')];
  const b = NOTE_INDEX[to.replace(/m$/, '')];
  if (a === undefined || b === undefined) return 0;
  return (((b - a) % 12) + 12) % 12;
}

const CHORD_TOKEN = /^[A-G][#b]?(m|maj|min|dim|aug|sus|add|M)?\d*(\([^)]*\))?([#b]\d+)*(sus\d*)?(\/[A-G][#b]?)?$/;

/** True when a text line is only chord names, e.g. "G   D/F#   Em   C". */
export function isChordOnlyLine(line: string): boolean {
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return false;
  return tokens.every((t) => CHORD_TOKEN.test(t) || t === '|' || t === '-' || /^\(?x\d\)?$/i.test(t));
}

/**
 * Merge a chords-above-lyrics pair into one inline line:
 *   "G       C"  +  "Amazing grace" -> "[G]Amazing [C]grace"
 */
export function mergeChordLine(chordLine: string, lyricLine: string): string {
  const positions: { pos: number; chord: string }[] = [];
  for (const m of chordLine.matchAll(/\S+/g)) positions.push({ pos: m.index!, chord: m[0] });
  let out = '';
  let cursor = 0;
  const padded = lyricLine.padEnd(Math.max(lyricLine.length, (positions.at(-1)?.pos ?? 0) + 1), ' ');
  for (const { pos, chord } of positions) {
    out += padded.slice(cursor, pos) + `[${chord}]`;
    cursor = pos;
  }
  out += padded.slice(cursor);
  return out.replace(/\s+$/, '');
}
