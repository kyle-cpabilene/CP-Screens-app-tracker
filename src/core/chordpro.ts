// Read and write songs as ChordPro text. Also reads plain lyrics and
// chords-above-lyrics charts (the format Planning Center and many PDFs use).

import { isChordOnlyLine, mergeChordLine } from './chords';
import { newId, nowIso, slugify } from './ids';
import type { Song, SongSection } from './types';

const SECTION_WORDS =
  'verse|chorus|pre-?chorus|bridge|tag|intro|outro|refrain|vamp|interlude|ending|turnaround|instrumental|breakdown|hook|coda|post-?chorus|channel|reprise|spontaneous';
const HEADER_RE = new RegExp(`^\\s*[\\[(]?((?:${SECTION_WORDS})(?:\\s*\\d+[a-z]?)?)[\\])]?\\s*:?\\s*$`, 'i');

const DIRECTIVE_RE = /^\s*\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}\s*$/i;

const SECTION_DIRECTIVES: Record<string, string> = {
  start_of_verse: 'Verse',
  sov: 'Verse',
  start_of_chorus: 'Chorus',
  soc: 'Chorus',
  start_of_bridge: 'Bridge',
  sob: 'Bridge',
  start_of_tab: 'Tab',
  sot: 'Tab',
  start_of_grid: 'Grid',
  sog: 'Grid',
};

/** "VERSE 1" -> "Verse 1", "pre-chorus" -> "Pre-Chorus" */
export function tidySectionName(raw: string): string {
  return raw
    .trim()
    .replace(/:$/, '')
    .toLowerCase()
    .replace(/(^|[\s-])([a-z])/g, (_, p: string, c: string) => p + c.toUpperCase())
    .replace(/^Prechorus/, 'Pre-Chorus')
    .replace(/^Pre Chorus/, 'Pre-Chorus');
}

export interface ParseOptions {
  /** Split sections longer than this into more slides when no blank lines separate them. */
  maxLinesPerSlide?: number;
}

/**
 * Parse ChordPro, plain lyrics, or chords-over-lyrics text into a Song.
 * Blank lines inside a section mark slide breaks.
 */
export function parseSongText(text: string, opts: ParseOptions = {}): Song {
  const maxLines = opts.maxLinesPerSlide ?? 4;
  const song: Song = {
    id: newId(),
    title: '',
    sections: [],
    arrangements: [],
    updatedAt: nowIso(),
  };
  const rawLines = text.replace(/\r\n?/g, '\n').split('\n');

  let current: SongSection | null = null;
  let slide: string[] = [];
  let pendingChordLine: string | null = null;
  const counts: Record<string, number> = {};

  const flushSlide = () => {
    if (pendingChordLine !== null) {
      slide.push(mergeChordLine(pendingChordLine, ''));
      pendingChordLine = null;
    }
    if (!slide.length) return;
    if (!current) {
      current = { name: uniqueName('Verse', counts, song), slides: [] };
      song.sections.push(current);
    }
    current.slides.push(slide);
    slide = [];
  };
  const order: { base: string; section: SongSection }[] = [];
  const startSection = (name: string) => {
    flushSlide();
    current = { name: uniqueName(name, counts, song), slides: [] };
    song.sections.push(current);
    order.push({ base: name, section: current });
  };

  for (const raw of rawLines) {
    const line = raw.replace(/\s+$/, '');
    const d = DIRECTIVE_RE.exec(line);
    if (d) {
      const name = d[1].toLowerCase();
      const value = (d[2] ?? '').trim();
      if (name === 'title' || name === 't') song.title = value;
      else if (name === 'artist' || name === 'subtitle' || name === 'st' || name === 'composer') song.artist ??= value;
      else if (name === 'key') song.key = value;
      else if (name === 'tempo') song.bpm = Number(value) || undefined;
      else if (name === 'time') song.meter = value;
      else if (name === 'ccli') song.ccli = value;
      else if (name === 'copyright') song.copyright = value;
      else if (name === 'arrangement' || name === 'x_arrangement') {
        // {arrangement: Default: Verse 1, Chorus, Verse 2}
        const [arrName, rest] = value.includes(':') ? [value.slice(0, value.indexOf(':')), value.slice(value.indexOf(':') + 1)] : ['Default', value];
        song.arrangements.push({ name: arrName.trim(), order: rest.split(',').map((s) => s.trim()).filter(Boolean) });
      } else if (SECTION_DIRECTIVES[name]) startSection(value || SECTION_DIRECTIVES[name]);
      else if (name.startsWith('start_of_')) startSection(value || tidySectionName(name.slice(9)));
      else if (name.startsWith('end_of_') || ['eov', 'eoc', 'eob', 'eot', 'eog'].includes(name)) {
        flushSlide();
        current = null;
      } else if (name === 'comment' || name === 'c' || name === 'comment_italic' || name === 'ci') {
        if (HEADER_RE.test(value)) startSection(tidySectionName(value));
      }
      continue;
    }
    if (line.trim().startsWith('#')) continue;
    const header = HEADER_RE.exec(line);
    if (header) {
      startSection(tidySectionName(header[1]));
      continue;
    }
    if (!line.trim()) {
      flushSlide();
      continue;
    }
    if (isChordOnlyLine(line)) {
      if (pendingChordLine !== null) slide.push(mergeChordLine(pendingChordLine, ''));
      pendingChordLine = line;
      continue;
    }
    if (pendingChordLine !== null) {
      slide.push(mergeChordLine(pendingChordLine, line));
      pendingChordLine = null;
    } else slide.push(line.trim());
  }
  flushSlide();

  // Split long slides.
  for (const s of song.sections) {
    s.slides = s.slides.flatMap((lines) => chunk(lines, maxLines));
  }
  // A repeated header ("Chorus" again) with no lyrics, or the same lyrics, is a
  // repeat of the first one: keep one copy and keep the repeat in the order.
  const sameSlides = (a: SongSection, b: SongSection) => JSON.stringify(a.slides) === JSON.stringify(b.slides);
  const drop = new Set<SongSection>();
  const resolved: string[] = [];
  for (const { base, section } of order) {
    const first = song.sections.find((s) => s.name === base && !drop.has(s));
    if (section.name !== base && first && (!section.slides.length || sameSlides(first, section))) {
      drop.add(section);
      resolved.push(first.name);
    } else if (section.slides.length) resolved.push(section.name);
    else drop.add(section);
  }
  // Sections created without a header (lyrics before any header) come first.
  const headerless = song.sections.filter((s) => !order.some((o) => o.section === s) && s.slides.length);
  song.sections = song.sections.filter((s) => !drop.has(s) && s.slides.length);
  if (!song.title) song.title = 'Untitled song';
  if (!song.arrangements.length) {
    song.arrangements.push({ name: 'Default', order: [...headerless.map((s) => s.name), ...resolved] });
  }
  return song;
}

function uniqueName(name: string, counts: Record<string, number>, song: Song): string {
  // Repeated "Chorus" headers usually mean the same chorus again: keep one copy.
  counts[name] = (counts[name] ?? 0) + 1;
  if (counts[name] === 1 || !song.sections.some((s) => s.name === name)) return name;
  return `${name} (${counts[name]})`;
}

function chunk<T>(arr: T[], size: number): T[][] {
  if (arr.length <= size) return [arr];
  // Even split: 6 lines at max 4 -> 3 + 3, not 4 + 2.
  const parts = Math.ceil(arr.length / size);
  const per = Math.ceil(arr.length / parts);
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += per) out.push(arr.slice(i, i + per));
  return out;
}

/** Write a Song as ChordPro text. */
export function toChordPro(song: Song): string {
  const out: string[] = [`{title: ${song.title}}`];
  if (song.artist) out.push(`{artist: ${song.artist}}`);
  if (song.key) out.push(`{key: ${song.key}}`);
  if (song.bpm) out.push(`{tempo: ${song.bpm}}`);
  if (song.meter) out.push(`{time: ${song.meter}}`);
  if (song.ccli) out.push(`{ccli: ${song.ccli}}`);
  if (song.copyright) out.push(`{copyright: ${song.copyright}}`);
  for (const a of song.arrangements) out.push(`{arrangement: ${a.name}: ${a.order.join(', ')}}`);
  for (const s of song.sections) {
    const kind = /^chorus/i.test(s.name) ? 'chorus' : /^bridge/i.test(s.name) ? 'bridge' : 'verse';
    out.push('', `{start_of_${kind}: ${s.name}}`);
    s.slides.forEach((lines, i) => {
      if (i) out.push('');
      out.push(...lines);
    });
    out.push(`{end_of_${kind}}`);
  }
  return out.join('\n') + '\n';
}

export function songFileName(song: Song): string {
  return `${slugify(song.title) || 'song'}-${song.id.slice(0, 6)}`;
}
