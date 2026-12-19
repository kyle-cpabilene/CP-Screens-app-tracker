// Save a ProPresenter import into the library without duplicating anything
// that was imported before (matched by the ProPresenter UUID).

import type { ImportReport } from './propresenter';
import type { LibraryStore } from './store';
import type { MediaEntry, Presentation, Service, Song } from './types';

export interface ApplyResult {
  added: { songs: number; presentations: number; services: number };
  updated: { songs: number; presentations: number };
  media: number;
  macros: { added: number; kept: number };
  looks: { added: number; kept: number };
  markdown: string;
}

export function applyImport(store: LibraryStore, report: ImportReport): ApplyResult {
  const lib = store.load();
  const songByUuid = new Map(lib.songs.filter((s) => s.source?.uuid).map((s) => [s.source!.uuid!, s]));
  const presByUuid = new Map(lib.presentations.filter((p) => p.source?.uuid).map((p) => [p.source!.uuid!, p]));
  const idMap = new Map<string, string>(); // new id -> existing id
  const res: ApplyResult = { added: { songs: 0, presentations: 0, services: 0 }, updated: { songs: 0, presentations: 0 }, media: 0, macros: { added: 0, kept: 0 }, looks: { added: 0, kept: 0 }, markdown: '' };

  for (const s of report.songs) {
    const prev = songByUuid.get(s.source!.uuid!);
    if (prev) {
      idMap.set(s.id, prev.id);
      // Keep edits made in CP Screens (pco link, background), refresh the lyrics.
      store.save<Song>('songs', { ...s, id: prev.id, pco: prev.pco, background: prev.background ?? s.background, sectionMacros: prev.sectionMacros ?? s.sectionMacros });
      res.updated.songs++;
    } else {
      store.save('songs', s);
      res.added.songs++;
    }
  }
  for (const p of report.presentations) {
    const prev = presByUuid.get(p.source!.uuid!);
    if (prev) {
      idMap.set(p.id, prev.id);
      store.save<Presentation>('presentations', { ...p, id: prev.id });
      res.updated.presentations++;
    } else {
      store.save('presentations', p);
      res.added.presentations++;
    }
  }
  const existingTitles = new Set(lib.services.map((s) => s.title));
  for (const svc of report.services) {
    if (existingTitles.has(svc.title)) continue; // imported before
    const mapped: Service = {
      ...svc,
      items: svc.items.map((i) => ({ ...i, songId: i.songId && (idMap.get(i.songId) ?? i.songId), presentationId: i.presentationId && (idMap.get(i.presentationId) ?? i.presentationId) })),
    };
    store.save('services', mapped);
    res.added.services++;
  }
  const media = new Map<string, MediaEntry>(lib.media.map((m) => [m.path, m]));
  for (const m of report.media) media.set(m.path, { ...media.get(m.path), ...m });
  store.saveMedia([...media.values()]);
  res.media = media.size;

  // Macros and looks: add new ones; ones imported before keep any changes made in CP Screens.
  if (report.macros.length || report.looks.length) {
    const show = store.loadShow();
    for (const m of report.macros) {
      if (show.macros.some((x) => x.id === m.id)) res.macros.kept++;
      else (show.macros.push(m), res.macros.added++);
    }
    for (const l of report.looks) {
      if (show.looks.some((x) => x.id === l.id)) res.looks.kept++;
      else (show.looks.push(l), res.looks.added++);
    }
    store.saveShow(show);
  }

  const noChords = report.songs.filter((s) => !s.sections.some((sec) => sec.slides.some((sl) => sl.some((l) => l.includes('[')))));
  const lines = [
    '# ProPresenter import report',
    '',
    ...report.log.map((l) => `- ${l}`),
    `- Songs added: ${res.added.songs}, updated: ${res.updated.songs}`,
    `- Presentations added: ${res.added.presentations}, updated: ${res.updated.presentations}`,
    `- Services added: ${res.added.services}`,
    `- Media catalog entries: ${res.media}`,
    `- Macros added: ${res.macros.added}${res.macros.kept ? `, already imported (kept as they are): ${res.macros.kept}` : ''}`,
    `- Looks added: ${res.looks.added}${res.looks.kept ? `, already imported: ${res.looks.kept}` : ''}`,
    '',
    `## Songs without chords (${noChords.length})`,
    '',
    ...noChords.map((s) => `- ${s.title}`),
    '',
    `## Problems (${report.errors.length})`,
    '',
    ...(report.errors.length ? report.errors.map((e) => `- ${e}`) : ['None.']),
    '',
  ];
  res.markdown = lines.join('\n');
  return res;
}
