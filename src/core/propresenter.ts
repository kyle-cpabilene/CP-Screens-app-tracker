// Read-only importer for a ProPresenter 7 library. It never writes to the
// ProPresenter folders. Presentations become songs or presentations,
// playlists become services, and the media bin becomes a media catalog.

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as protobuf from 'protobufjs';
import { tidySectionName } from './chordpro';
import { newId, nowIso } from './ids';
import { convertLooks, convertMacros, cueMacroIds } from './ppmacros';
import { rtfToText } from './rtf';
import type { Look, Macro, MediaEntry, Presentation, PresentationSlide, Service, ServiceItem, Song, SongSection } from './types';

let root: protobuf.Root | null = null;

export function protoRoot(protoDir: string): protobuf.Root {
  if (root) return root;
  const r = new protobuf.Root();
  r.resolvePath = (_origin, target) => (target.startsWith('google/') ? path.join(protoDir, target) : path.join(protoDir, path.basename(target)));
  r.loadSync(['presentation.proto', 'propresenter.proto', 'macros.proto', 'proworkspace.proto'].map((f) => path.join(protoDir, f)), { keepCase: true });
  r.resolveAll();
  root = r;
  return r;
}

const OBJ_OPTS: protobuf.IConversionOptions = { longs: Number, enums: String, defaults: false, oneofs: true };

export function decodePresentation(protoDir: string, bytes: Uint8Array): any {
  const T = protoRoot(protoDir).lookupType('rv.data.Presentation');
  return T.toObject(T.decode(bytes), OBJ_OPTS);
}

function decodeAs(protoDir: string, type: string, bytes: Uint8Array): any {
  const T = protoRoot(protoDir).lookupType(type);
  return T.toObject(T.decode(bytes), OBJ_OPTS);
}

export function decodePlaylistDocument(protoDir: string, bytes: Uint8Array): any {
  const T = protoRoot(protoDir).lookupType('rv.data.PlaylistDocument');
  return T.toObject(T.decode(bytes), OBJ_OPTS);
}

// ------------------------------------------------------------------ helpers

const ROOTS: Record<string, string> = {
  ROOT_BOOT_VOLUME: '/',
  ROOT_USER_HOME: '~',
  ROOT_USER_DOCUMENTS: '~/Documents',
  ROOT_USER_DOWNLOADS: '~/Downloads',
  ROOT_USER_MUSIC: '~/Music',
  ROOT_USER_PICTURES: '~/Pictures',
  ROOT_USER_VIDEOS: '~/Movies',
  ROOT_USER_DESKTOP: '~/Desktop',
  ROOT_USER_APP_SUPPORT: '~/Library/Application Support',
  ROOT_SHARED: '/Users/Shared',
};

/** A ProPresenter URL message to a local file path. */
export function urlToPath(url: any, home = os.homedir()): string | undefined {
  if (!url) return undefined;
  if (url.local?.path && ROOTS[url.local.root]) {
    return path.join(ROOTS[url.local.root].replace(/^~/, home), url.local.path);
  }
  const s: string | undefined = url.absolute_string;
  if (s) {
    if (s.startsWith('file://')) {
      try {
        return decodeURIComponent(new URL(s).pathname);
      } catch {
        return decodeURIComponent(s.replace(/^file:\/\//, ''));
      }
    }
    return s;
  }
  if (url.relative_path) return url.relative_path;
  return undefined;
}

/** Plain text with chords inserted at ProPresenter's chord ranges: "[G]Amazing". */
export function textWithChords(textMsg: any): string {
  if (!textMsg?.rtf_data) return '';
  const plain = rtfToText(textMsg.rtf_data);
  const chords: { at: number; chord: string }[] = (textMsg.attributes?.custom_attributes ?? [])
    .filter((a: any) => a.chord)
    .map((a: any) => ({ at: a.range?.start ?? 0, chord: a.chord as string }))
    .sort((a: any, b: any) => b.at - a.at);
  let out = plain;
  for (const { at, chord } of chords) {
    const pos = Math.min(Math.max(0, at), out.length);
    out = `${out.slice(0, pos)}[${chord}]${out.slice(pos)}`;
  }
  return out;
}

function mediaFromAction(action: any): string | undefined {
  const media = action?.media?.element ?? action?.background?.element?.media;
  if (!media) return undefined;
  return urlToPath(media.url ?? media.video?.url ?? media.image?.url);
}

interface CueInfo {
  uuid: string;
  name?: string;
  text: string; // lines joined with \n, chords inline
  notes?: string;
  media?: string;
  macroIds: string[];
}

function cueInfo(cue: any): CueInfo {
  const info: CueInfo = { uuid: cue.uuid?.string ?? newId(), name: cue.name, text: '', macroIds: cueMacroIds(cue) };
  for (const action of cue.actions ?? []) {
    const ps = action.slide?.presentation;
    if (ps) {
      const texts: string[] = [];
      for (const el of ps.base_slide?.elements ?? []) {
        const t = textWithChords(el.element?.text);
        if (t.trim()) texts.push(t);
      }
      if (texts.length) info.text = texts[0];
      if (ps.notes?.rtf_data) info.notes = rtfToText(ps.notes.rtf_data) || undefined;
    }
    const m = mediaFromAction(action);
    if (m && !info.media) info.media = m;
  }
  return info;
}

/** "MUSIC_KEY_E_FLAT" + "MUSIC_SCALE_MINOR" -> "Ebm" */
function scaleToKey(k: any): string | undefined {
  if (!k?.music_key) return undefined;
  const m = /^MUSIC_KEY_([A-G])(?:_(FLAT|SHARP))?$/.exec(k.music_key);
  if (!m) return undefined;
  return m[1] + (m[2] === 'FLAT' ? 'b' : m[2] === 'SHARP' ? '#' : '') + (/MINOR/.test(k.music_scale ?? '') ? 'm' : '');
}

function musicKey(doc: any): string | undefined {
  return scaleToKey(doc.music?.user) ?? scaleToKey(doc.music?.original) ?? (doc.music?.user_music_key || doc.music?.original_music_key || doc.music_key || undefined);
}

const SONG_GROUP = /^(verse|chorus|pre-?\s?chorus|bridge|tag|refrain|vamp|intro|outro|ending|interlude|turnaround|hook|post-?\s?chorus)\b/i;

export interface ConvertedPresentation {
  kind: 'song' | 'presentation';
  song?: Song;
  presentation?: Presentation;
  uuid: string;
  file: string;
  arrangements: { uuid: string; name: string }[];
}

/** Convert one decoded presentation. `file` is used for source tracking only. */
export function convertPresentation(doc: any, file: string, library = ''): ConvertedPresentation {
  const uuid: string = doc.uuid?.string ?? newId();
  const title: string = doc.name || path.basename(file, '.pro');
  const cues = new Map<string, CueInfo>();
  for (const c of doc.cues ?? []) {
    const ci = cueInfo(c);
    cues.set(ci.uuid, ci);
  }
  const groups: { uuid: string; name: string; cueIds: string[] }[] = (doc.cue_groups ?? []).map((g: any) => ({
    uuid: g.group?.uuid?.string ?? newId(),
    name: (g.group?.name || '').trim(),
    cueIds: (g.cue_identifiers ?? []).map((u: any) => u.string),
  }));
  const ccli = doc.ccli ?? {};
  const isSong = !!(ccli.song_number || ccli.author || ccli.song_title) || groups.filter((g) => SONG_GROUP.test(g.name)).length >= 2;
  // Presentation backgrounds in PP7 are colors; media backgrounds live on cues.
  const background: string | undefined = undefined;
  const arrangementsRaw = (doc.arrangements ?? []).map((a: any) => ({
    uuid: a.uuid?.string ?? '',
    name: a.name || 'Arrangement',
    groupIds: (a.group_identifiers ?? []).map((u: any) => u.string),
  }));

  if (isSong) {
    const used = new Map<string, number>();
    const nameFor = new Map<string, string>(); // group uuid -> section name
    const sections: SongSection[] = [];
    const sectionMacros: Record<string, string[]> = {};
    const lostMacros: string[] = [];
    for (const g of groups) {
      let name = g.name ? tidySectionName(g.name) : 'Verse';
      const n = (used.get(name) ?? 0) + 1;
      used.set(name, n);
      if (n > 1) name = `${name} (${n})`;
      nameFor.set(g.uuid, name);
      const slides = g.cueIds
        .map((id) => cues.get(id))
        .filter((c): c is CueInfo => !!c && !!c.text.trim())
        .map((c) => c.text.split('\n').map((l) => l.trim()).filter(Boolean));
      if (slides.length) sections.push({ name, slides });
      // Macros on a section's first slide fire when the section starts; others can't be kept per slide.
      const groupCues = g.cueIds.map((id) => cues.get(id)).filter((c): c is CueInfo => !!c);
      if (groupCues[0]?.macroIds.length) sectionMacros[name] = groupCues[0].macroIds;
      groupCues.slice(1).forEach((c, i) => c.macroIds.length && lostMacros.push(`${name} slide ${i + 2}`));
    }
    const arrangements = arrangementsRaw
      .map((a: any) => ({ name: a.name, order: a.groupIds.map((id: string) => nameFor.get(id)).filter(Boolean) as string[] }))
      .filter((a: any) => a.order.length);
    if (!arrangements.length) arrangements.push({ name: 'Default', order: sections.map((s) => s.name) });
    // Put ProPresenter's selected arrangement first.
    const selected = arrangementsRaw.find((a: any) => a.uuid === doc.selected_arrangement?.string);
    if (selected) arrangements.sort((a: any, b: any) => (a.name === selected.name ? -1 : b.name === selected.name ? 1 : 0));
    const firstMedia = [...cues.values()].find((c) => c.media)?.media;
    const song: Song = {
      id: newId(),
      title: ccli.song_title || title,
      artist: ccli.author || ccli.artist_credits || undefined,
      copyright: [ccli.copyright_year, ccli.publisher].filter(Boolean).join(' ') || undefined,
      ccli: ccli.song_number ? String(ccli.song_number) : undefined,
      key: musicKey(doc),
      sections,
      arrangements,
      background: background ?? firstMedia,
      sectionMacros: Object.keys(sectionMacros).length ? sectionMacros : undefined,
      notes: lostMacros.length ? [`ProPresenter had macros on slides that aren't a section's first slide (${lostMacros.join(', ')}). Attach them to the section or to the service item.`] : undefined,
      source: { kind: 'propresenter', file, uuid },
      review: { pending: true, by: 'propresenter-import', summary: `Imported from ProPresenter${library ? ` (${library})` : ''}.`, at: nowIso() },
      updatedAt: nowIso(),
    };
    return { kind: 'song', song, uuid, file, arrangements: arrangementsRaw.map((a: any) => ({ uuid: a.uuid, name: a.name })) };
  }

  // Not a song: keep slides in display order (groups first, then any loose cues).
  const ordered: CueInfo[] = [];
  const seen = new Set<string>();
  for (const g of groups) for (const id of g.cueIds) if (cues.has(id) && !seen.has(id)) (seen.add(id), ordered.push(cues.get(id)!));
  for (const c of cues.values()) if (!seen.has(c.uuid)) ordered.push(c);
  const slides: PresentationSlide[] = ordered.map((c) => ({
    id: newId(),
    label: c.name || undefined,
    text: c.text ? c.text.replace(/\[[^\]]*\]/g, '') : undefined,
    notes: c.notes,
    media: c.media,
    macroIds: c.macroIds.length ? c.macroIds : undefined,
  }));
  const lower = `${library} ${title}`.toLowerCase();
  const kind: Presentation['kind'] = /sermon|message/.test(lower) ? 'sermon' : /announce/.test(lower) ? 'announcement' : /countdown/.test(lower) ? 'countdown' : /scripture|bible/.test(lower) ? 'scripture' : 'other';
  return {
    kind: 'presentation',
    uuid,
    file,
    arrangements: [],
    presentation: { id: newId(), title, kind, slides, background, source: { kind: 'propresenter', file, uuid }, updatedAt: nowIso() },
  };
}

// --------------------------------------------------------------- workspace

export interface ProPresenterFolders {
  root: string;
  libraries?: string;
  playlistLibrary?: string;
  mediaBin?: string;
}

/** Find the Libraries and Playlists folders under a ProPresenter folder. */
export function findWorkspace(start: string): ProPresenterFolders {
  const queue: { dir: string; depth: number }[] = [{ dir: start, depth: 0 }];
  while (queue.length) {
    const { dir, depth } = queue.shift()!;
    if (fs.existsSync(path.join(dir, 'Libraries'))) {
      const pl = path.join(dir, 'Playlists');
      return {
        root: dir,
        libraries: path.join(dir, 'Libraries'),
        playlistLibrary: fs.existsSync(path.join(pl, 'Library')) ? path.join(pl, 'Library') : undefined,
        mediaBin: fs.existsSync(path.join(pl, 'Media')) ? path.join(pl, 'Media') : undefined,
      };
    }
    if (depth >= 4) continue;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) if (e.isDirectory() && !e.name.startsWith('.') && e.name !== 'Media') queue.push({ dir: path.join(dir, e.name), depth: depth + 1 });
  }
  return { root: start };
}

function walk(dir: string, ext: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, ext));
    else if (e.name.toLowerCase().endsWith(ext)) out.push(p);
  }
  return out;
}

const VIDEO = /\.(mp4|mov|m4v|avi|mkv|webm|mxf)$/i;
const IMAGE = /\.(png|jpe?g|gif|bmp|tiff?|heic|webp)$/i;
const AUDIO = /\.(mp3|wav|aiff?|m4a|aac|flac)$/i;

export function mediaType(p: string): MediaEntry['type'] {
  return VIDEO.test(p) ? 'video' : IMAGE.test(p) ? 'image' : AUDIO.test(p) ? 'audio' : 'other';
}

export interface ImportReport {
  songs: Song[];
  presentations: Presentation[];
  services: Service[];
  media: MediaEntry[];
  macros: Macro[];
  looks: Look[];
  log: string[];
  errors: string[];
}

/** Read a whole ProPresenter library. Read only. */
export function importProPresenter(start: string, protoDir: string): ImportReport {
  const ws = findWorkspace(start);
  const report: ImportReport = { songs: [], presentations: [], services: [], media: [], macros: [], looks: [], log: [], errors: [] };
  if (!ws.libraries) {
    report.errors.push(`No "Libraries" folder found under ${start}. Point the importer at the ProPresenter folder.`);
    return report;
  }
  report.log.push(`ProPresenter folder: ${ws.root}`);

  const byFile = new Map<string, ConvertedPresentation>();
  const byUuid = new Map<string, ConvertedPresentation>();
  for (const file of walk(ws.libraries, '.pro')) {
    const library = path.basename(path.dirname(file));
    try {
      const conv = convertPresentation(decodePresentation(protoDir, fs.readFileSync(file)), file, library);
      byFile.set(path.resolve(file), conv);
      byFile.set(path.basename(file).toLowerCase(), conv);
      byUuid.set(conv.uuid, conv);
      if (conv.song) report.songs.push(conv.song);
      if (conv.presentation) report.presentations.push(conv.presentation);
    } catch (e) {
      report.errors.push(`${path.relative(ws.root, file)}: ${(e as Error).message}`);
    }
  }
  report.log.push(`Presentations read: ${byUuid.size} (${report.songs.length} songs, ${report.presentations.length} other)`);

  // Playlists -> services
  if (ws.playlistLibrary) {
    try {
      const doc = decodePlaylistDocument(protoDir, fs.readFileSync(ws.playlistLibrary));
      collectPlaylists(doc.root_node, '', (name, items) => {
        const svcItems: ServiceItem[] = [];
        for (const it of items) {
          const converted = playlistItem(it, byFile);
          if (converted) svcItems.push(converted);
        }
        if (svcItems.length) {
          const m = /(\d{4})[-.](\d{2})[-.](\d{2})/.exec(name);
          report.services.push({ id: newId(), title: name, date: m ? `${m[1]}-${m[2]}-${m[3]}` : undefined, items: svcItems, review: { pending: true, by: 'propresenter-import', summary: 'Imported ProPresenter playlist.', at: nowIso() }, updatedAt: nowIso() });
        }
      });
      report.log.push(`Playlists converted to services: ${report.services.length}`);
    } catch (e) {
      report.errors.push(`Playlists: ${(e as Error).message}`);
    }
  }

  // Media bin -> catalog
  const seen = new Map<string, MediaEntry>();
  if (ws.mediaBin) {
    try {
      const doc = decodePlaylistDocument(protoDir, fs.readFileSync(ws.mediaBin));
      collectPlaylists(doc.root_node, '', (folder, items) => {
        for (const it of items) for (const a of it.cue?.actions ?? []) {
          const p = mediaFromAction(a);
          if (p && !seen.has(p)) seen.set(p, mediaEntry(p, folder));
        }
      });
    } catch (e) {
      report.errors.push(`Media bin: ${(e as Error).message}`);
    }
  }
  // Media used by slides but not in the bin.
  const usage = new Map<string, string[]>();
  for (const s of report.songs) if (s.background) usage.set(s.background, [...(usage.get(s.background) ?? []), s.title]);
  for (const p of report.presentations) for (const sl of [p.background, ...p.slides.map((x) => x.media)]) if (sl) usage.set(sl, [...(usage.get(sl) ?? []), p.title]);
  for (const [p, users] of usage) {
    const e = seen.get(p) ?? mediaEntry(p, 'Used in presentations');
    e.usedBy = [...new Set(users)];
    seen.set(p, e);
  }
  report.media = [...seen.values()];
  importShowSetup(ws.root, protoDir, report);
  const missing = report.media.filter((m) => m.sizeBytes === undefined).length;
  report.log.push(`Media files catalogued: ${report.media.length}${missing ? ` (${missing} not found on this computer)` : ''}`);
  return report;
}

/** Macros and audience looks from <ProPresenter>/Configuration. */
function importShowSetup(root: string, protoDir: string, report: ImportReport) {
  const conf = path.join(root, 'Configuration');
  const macrosFile = path.join(conf, 'Macros');
  if (fs.existsSync(macrosFile)) {
    try {
      const r = convertMacros(decodeAs(protoDir, 'rv.data.MacrosDocument', fs.readFileSync(macrosFile)));
      report.macros = r.macros;
      report.log.push(`Macros: ${r.macros.length} (${r.macros.filter((m) => m.actions.some((a) => a.type === 'midi')).length} send MIDI)`);
      for (const s of r.skipped) report.errors.push(`Macro step not converted: ${s}`);
    } catch (e) {
      report.errors.push(`Macros: ${(e as Error).message}`);
    }
  } else report.log.push('Macros: none found (no Configuration/Macros file)');
  const wsFile = path.join(conf, 'Workspace');
  if (fs.existsSync(wsFile)) {
    try {
      report.looks = convertLooks(decodeAs(protoDir, 'rv.data.ProPresenterWorkspace', fs.readFileSync(wsFile)));
      report.log.push(`Looks: ${report.looks.length}. Check each one on the Macros & Looks tab; ProPresenter's screens don't map one-to-one.`);
    } catch (e) {
      report.errors.push(`Looks: ${(e as Error).message}`);
    }
  }
  const known = new Set(report.macros.map((m) => m.id));
  const missing = new Set<string>();
  for (const s of report.songs) for (const ids of Object.values(s.sectionMacros ?? {})) ids.forEach((id) => !known.has(id) && missing.add(id));
  for (const p of report.presentations) for (const sl of p.slides) (sl.macroIds ?? []).forEach((id) => !known.has(id) && missing.add(id));
  if (missing.size) report.errors.push(`${missing.size} macro(s) used on slides weren't in the macros file.`);
}

function mediaEntry(p: string, folder: string): MediaEntry {
  let sizeBytes: number | undefined;
  try {
    sizeBytes = fs.statSync(p).size;
  } catch {
    /* missing on this computer */
  }
  return { path: p, name: path.basename(p), folder, type: mediaType(p), sizeBytes };
}

function collectPlaylists(node: any, prefix: string, fn: (name: string, items: any[]) => void) {
  if (!node) return;
  const name = node.type === 'TYPE_ROOT' ? '' : node.name ?? '';
  const full = [prefix, name].filter(Boolean).join(' / ');
  if (node.items?.items?.length) fn(full || 'Playlist', node.items.items);
  for (const child of node.playlists?.playlists ?? []) collectPlaylists(child, full, fn);
}

function playlistItem(it: any, byFile: Map<string, ConvertedPresentation>): ServiceItem | undefined {
  const base = { id: newId(), title: it.name || '' };
  if (it.header) return { ...base, type: 'header' };
  const pres = it.presentation ?? it.planning_center?.linked_data?.presentation ?? it.placeholder?.linked_data?.presentation;
  if (pres) {
    const p = urlToPath(pres.document_path);
    const conv = (p && (byFile.get(path.resolve(p)) ?? byFile.get(path.basename(p).toLowerCase()))) || undefined;
    if (!conv) return { ...base, type: 'placeholder', notes: `ProPresenter file not found: ${p ?? '?'}` };
    if (conv.song) {
      const arrName = pres.arrangement_name || conv.arrangements.find((a) => a.uuid === pres.arrangement?.string)?.name;
      const arr = conv.song.arrangements.find((a) => a.name === arrName);
      return { ...base, title: base.title || conv.song.title, type: 'song', songId: conv.song.id, order: arr && arr !== conv.song.arrangements[0] ? arr.order : undefined };
    }
    return { ...base, title: base.title || conv.presentation!.title, type: 'presentation', presentationId: conv.presentation!.id };
  }
  if (it.cue) {
    const media = (it.cue.actions ?? []).map(mediaFromAction).find(Boolean);
    if (media) return { ...base, title: base.title || path.basename(media), type: 'media', media };
  }
  if (it.planning_center || it.placeholder) return { ...base, type: 'placeholder' };
  return undefined;
}
