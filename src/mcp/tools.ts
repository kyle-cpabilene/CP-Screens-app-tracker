// The Claude connector's tools. They read and write the library files only.
// They cannot change what is on screen, and they refuse to edit a service
// while it is on air. Every change is marked for review in the app.

import * as fs from 'node:fs';
import * as path from 'node:path';
import { z } from 'zod';
import { parseSongText, toChordPro } from '../core/chordpro';
import { buildDeck } from '../core/deck';
import { newId, normalizeTitle, nowIso } from '../core/ids';
import { PcoClient, planToService } from '../core/pco';
import type { LibraryStore } from '../core/store';
import type { Presentation, Review, Service, ServiceItem, Song } from '../core/types';

export const LIVE_LOCK = 'live-state.lock';

const review = (summary: string): Review => ({ pending: true, by: 'claude', summary, at: nowIso() });

/** The app writes this file while a service is on air. */
export function onAirServiceId(store: LibraryStore): string | undefined {
  const f = path.join(store.dir, LIVE_LOCK);
  try {
    const s = JSON.parse(fs.readFileSync(f, 'utf8')) as { serviceId?: string; onAir?: boolean; at?: number };
    if (s.onAir && s.at && Date.now() - s.at < 3 * 3600_000) return s.serviceId;
  } catch {
    /* app not running or nothing live */
  }
  return undefined;
}

const itemInput = z.object({
  type: z.enum(['song', 'presentation', 'header', 'media', 'placeholder']).describe('song, presentation (sermon/announcements), header (section title), media (video/image file), placeholder (blank item)'),
  title: z.string().optional(),
  songId: z.string().optional().describe('Library song id. Or give songTitle.'),
  songTitle: z.string().optional().describe('Song title to look up in the library.'),
  order: z.array(z.string()).optional().describe('Section order for this service, e.g. ["Verse 1","Chorus","Verse 2","Chorus","Bridge","Chorus"]'),
  key: z.string().optional().describe('Key for this service, e.g. "A". The stage screen chords are transposed to it.'),
  presentationId: z.string().optional(),
  presentationTitle: z.string().optional(),
  media: z.string().optional().describe('Absolute path of a media file on the Mac (see search_media).'),
  notes: z.string().optional(),
});
type ItemInput = z.infer<typeof itemInput>;

export interface ToolDef {
  name: string;
  description: string;
  input: z.ZodRawShape;
  run: (args: any) => Promise<unknown> | unknown;
}

export function makeTools(store: LibraryStore): ToolDef[] {
  const lib = () => store.load();
  const findSong = (idOrTitle?: string) => {
    if (!idOrTitle) return undefined;
    const l = lib();
    return l.songs.find((s) => s.id === idOrTitle) ?? l.songs.find((s) => normalizeTitle(s.title) === normalizeTitle(idOrTitle)) ?? l.songs.find((s) => normalizeTitle(s.title).includes(normalizeTitle(idOrTitle)));
  };
  const findPres = (idOrTitle?: string) => {
    if (!idOrTitle) return undefined;
    const l = lib();
    return l.presentations.find((p) => p.id === idOrTitle) ?? l.presentations.find((p) => normalizeTitle(p.title) === normalizeTitle(idOrTitle)) ?? l.presentations.find((p) => normalizeTitle(p.title).includes(normalizeTitle(idOrTitle)));
  };
  const getService = (id: string) => {
    const s = store.get<Service>('services', id) ?? lib().services.find((x) => normalizeTitle(x.title) === normalizeTitle(id) || x.date === id);
    if (!s) throw new Error(`No service "${id}". Use list_services.`);
    return s;
  };
  const guardLive = (serviceId: string) => {
    if (onAirServiceId(store) === serviceId) throw new Error('That service is on air right now. Changes to it are blocked while it runs. Load another service in CP Screens (or close the app) to unlock it, or make the change by hand in the app.');
  };
  const toItem = (i: ItemInput): ServiceItem => {
    const item: ServiceItem = { id: newId(), type: i.type, title: i.title ?? '', order: i.order, key: i.key, notes: i.notes, media: i.media };
    if (i.type === 'song') {
      const song = findSong(i.songId ?? i.songTitle ?? i.title);
      if (!song) throw new Error(`Song "${i.songId ?? i.songTitle ?? i.title}" is not in the library. Create it with create_song first, or use search_songs.`);
      item.songId = song.id;
      item.title ||= song.title;
      item.key ??= song.key;
    }
    if (i.type === 'presentation') {
      const p = findPres(i.presentationId ?? i.presentationTitle ?? i.title);
      if (!p) throw new Error(`Presentation "${i.presentationId ?? i.presentationTitle ?? i.title}" not found. Create it with create_presentation first.`);
      item.presentationId = p.id;
      item.title ||= p.title;
    }
    if (i.type === 'media' && !i.media) throw new Error('A media item needs a media file path.');
    if (!item.title) item.title = i.type === 'header' ? 'Section' : 'Item';
    return item;
  };
  const describeService = (s: Service) => {
    const l = lib();
    const deck = buildDeck(s, l);
    return {
      id: s.id,
      title: s.title,
      date: s.date,
      planningCenter: s.pco ? { planId: s.pco.planId, serviceTypeId: s.pco.serviceTypeId } : undefined,
      needsReview: s.review?.pending ? s.review.summary : undefined,
      onAir: onAirServiceId(store) === s.id,
      items: s.items.map((it, i) => ({
        position: i + 1,
        itemId: it.id,
        type: it.type,
        title: it.title,
        key: it.key,
        order: it.order,
        songId: it.songId,
        presentationId: it.presentationId,
        media: it.media,
        notes: it.notes,
        slides: deck[i].cues.length,
        problem: deck[i].missing,
      })),
    };
  };
  const saveService = (s: Service, summary: string) => {
    s.review = review(summary);
    store.save('services', s);
    return describeService(s);
  };

  return [
    {
      name: 'list_services',
      description: 'List services (newest first) with date, title, item count and whether they need review.',
      input: {},
      run: () => lib().services.map((s) => ({ id: s.id, title: s.title, date: s.date, items: s.items.length, fromPlanningCenter: !!s.pco, needsReview: !!s.review?.pending })),
    },
    {
      name: 'get_service',
      description: 'Get a service with every item, its slide count, and problems such as songs missing from the library. Accepts an id, a title or a date (YYYY-MM-DD).',
      input: { service: z.string() },
      run: ({ service }) => describeService(getService(service)),
    },
    {
      name: 'create_service',
      description: 'Create a new service. Items can be songs (by title), presentations, headers, media or placeholders.',
      input: { title: z.string(), date: z.string().optional().describe('YYYY-MM-DD'), items: z.array(itemInput).optional() },
      run: ({ title, date, items }) => {
        const s: Service = { id: newId(), title, date, items: (items ?? []).map(toItem), updatedAt: nowIso() };
        return saveService(s, `Created by Claude: ${title}`);
      },
    },
    {
      name: 'add_service_items',
      description: 'Add items to a service. position is 1-based (the new items go before the item now at that position); leave it out to add at the end.',
      input: { service: z.string(), items: z.array(itemInput), position: z.number().int().optional() },
      run: ({ service, items, position }) => {
        const s = getService(service);
        guardLive(s.id);
        const add = (items as ItemInput[]).map(toItem);
        const at = position ? Math.max(0, Math.min(s.items.length, position - 1)) : s.items.length;
        s.items.splice(at, 0, ...add);
        return saveService(s, `Claude added ${add.map((i) => i.title).join(', ')}`);
      },
    },
    {
      name: 'update_service_item',
      description: 'Change one item in a service: title, key, section order, notes, linked song or presentation, or media.',
      input: {
        service: z.string(),
        position: z.number().int().describe('1-based position from get_service'),
        title: z.string().optional(),
        key: z.string().optional(),
        order: z.array(z.string()).optional(),
        notes: z.string().optional(),
        songTitle: z.string().optional(),
        presentationTitle: z.string().optional(),
        media: z.string().optional(),
      },
      run: ({ service, position, ...patch }) => {
        const s = getService(service);
        guardLive(s.id);
        const it = s.items[position - 1];
        if (!it) throw new Error(`No item at position ${position}.`);
        if (patch.title !== undefined) it.title = patch.title;
        if (patch.key !== undefined) it.key = patch.key || undefined;
        if (patch.order !== undefined) it.order = patch.order.length ? patch.order : undefined;
        if (patch.notes !== undefined) it.notes = patch.notes || undefined;
        if (patch.songTitle) {
          const song = findSong(patch.songTitle);
          if (!song) throw new Error(`Song "${patch.songTitle}" not found.`);
          Object.assign(it, { type: 'song', songId: song.id });
        }
        if (patch.presentationTitle) {
          const p = findPres(patch.presentationTitle);
          if (!p) throw new Error(`Presentation "${patch.presentationTitle}" not found.`);
          Object.assign(it, { type: 'presentation', presentationId: p.id });
        }
        if (patch.media) Object.assign(it, { type: 'media', media: patch.media });
        return saveService(s, `Claude changed "${it.title}"`);
      },
    },
    {
      name: 'move_service_item',
      description: 'Move an item from one 1-based position to another.',
      input: { service: z.string(), from: z.number().int(), to: z.number().int() },
      run: ({ service, from, to }) => {
        const s = getService(service);
        guardLive(s.id);
        const [it] = s.items.splice(from - 1, 1);
        if (!it) throw new Error(`No item at position ${from}.`);
        s.items.splice(Math.max(0, Math.min(s.items.length, to - 1)), 0, it);
        return saveService(s, `Claude moved "${it.title}"`);
      },
    },
    {
      name: 'remove_service_item',
      description: 'Remove the item at a 1-based position from a service.',
      input: { service: z.string(), position: z.number().int() },
      run: ({ service, position }) => {
        const s = getService(service);
        guardLive(s.id);
        const [it] = s.items.splice(position - 1, 1);
        if (!it) throw new Error(`No item at position ${position}.`);
        return saveService(s, `Claude removed "${it.title}"`);
      },
    },
    {
      name: 'search_songs',
      description: 'Search the song library by title or artist. Returns ids, keys, sections and arrangements (no lyrics).',
      input: { query: z.string().optional() },
      run: ({ query }) =>
        lib()
          .songs.filter((s) => !query || `${s.title} ${s.artist ?? ''}`.toLowerCase().includes(String(query).toLowerCase()))
          .slice(0, 50)
          .map((s) => ({ id: s.id, title: s.title, artist: s.artist, key: s.key, ccli: s.ccli, sections: s.sections.map((x) => x.name), arrangements: s.arrangements, needsReview: !!s.review?.pending })),
    },
    {
      name: 'get_song',
      description: 'Get a song as ChordPro text (lyrics with [chords], sections, blank lines between slides).',
      input: { song: z.string().describe('id or title') },
      run: ({ song }) => {
        const s = findSong(song);
        if (!s) throw new Error(`Song "${song}" not found.`);
        return { id: s.id, chordpro: toChordPro(s), background: s.background };
      },
    },
    {
      name: 'create_song',
      description:
        'Create a song from ChordPro or plain text: {title: ...}, {artist: ...}, {key: G}, {ccli: 123}, section lines like "Verse 1" or {start_of_chorus}, chords inline as [G], blank lines between slides, and {arrangement: Default: Verse 1, Chorus, ...}. Only add lyrics the church provided or is licensed to use.',
      input: { chordpro: z.string(), background: z.string().optional() },
      run: ({ chordpro, background }) => {
        const s = parseSongText(chordpro, { maxLinesPerSlide: store.loadSettings().themes[0]?.audience.maxLinesPerSlide ?? 4 });
        s.source = { kind: 'claude' };
        s.background = background;
        s.review = review('Created by Claude. Check slide breaks and chords.');
        store.save('songs', s);
        return { id: s.id, title: s.title, sections: s.sections.map((x) => `${x.name} (${x.slides.length} slides)`), arrangement: s.arrangements[0] };
      },
    },
    {
      name: 'update_song',
      description: 'Replace a song\'s ChordPro text, and/or set its background media or default key. Get the current text with get_song first.',
      input: { song: z.string(), chordpro: z.string().optional(), background: z.string().optional(), key: z.string().optional() },
      run: ({ song, chordpro, background, key }) => {
        const s = findSong(song);
        if (!s) throw new Error(`Song "${song}" not found.`);
        let next: Song = { ...s };
        if (chordpro) {
          const parsed = parseSongText(chordpro);
          next = { ...next, ...parsed, id: s.id, pco: s.pco, source: s.source, background: s.background };
        }
        if (background !== undefined) next.background = background || undefined;
        if (key !== undefined) next.key = key || undefined;
        next.review = review('Changed by Claude.');
        store.save('songs', next);
        return { id: next.id, title: next.title, sections: next.sections.map((x) => x.name) };
      },
    },
    {
      name: 'search_presentations',
      description: 'Search sermons, announcements and other presentations.',
      input: { query: z.string().optional() },
      run: ({ query }) =>
        lib()
          .presentations.filter((p) => !query || p.title.toLowerCase().includes(String(query).toLowerCase()))
          .map((p) => ({ id: p.id, title: p.title, kind: p.kind, slides: p.slides.length, needsReview: !!p.review?.pending })),
    },
    {
      name: 'get_presentation',
      description: 'Get a presentation with every slide (text, speaker notes, lower third, media).',
      input: { presentation: z.string() },
      run: ({ presentation }) => {
        const p = findPres(presentation);
        if (!p) throw new Error(`Presentation "${presentation}" not found.`);
        return p;
      },
    },
    {
      name: 'create_presentation',
      description:
        'Create a sermon, announcement, scripture or other presentation. Each slide has audience text, optional speaker notes (stage screen only), an optional livestream lower third (title/subtitle), and optional media.',
      input: {
        title: z.string(),
        kind: z.enum(['sermon', 'announcement', 'countdown', 'scripture', 'other']),
        slides: z.array(z.object({ label: z.string().optional(), text: z.string().optional(), notes: z.string().optional(), lowerThirdTitle: z.string().optional(), lowerThirdSubtitle: z.string().optional(), media: z.string().optional() })),
        background: z.string().optional(),
      },
      run: ({ title, kind, slides, background }) => {
        const p: Presentation = {
          id: newId(),
          title,
          kind,
          background,
          slides: slides.map((s: any) => ({ id: newId(), label: s.label, text: s.text, notes: s.notes, media: s.media, lowerThird: s.lowerThirdTitle ? { title: s.lowerThirdTitle, subtitle: s.lowerThirdSubtitle } : undefined })),
          source: { kind: 'claude' },
          review: review('Created by Claude.'),
          updatedAt: nowIso(),
        };
        store.save('presentations', p);
        return { id: p.id, title: p.title, slides: p.slides.length };
      },
    },
    {
      name: 'update_presentation',
      description: 'Replace all slides (and optionally title or kind) of a presentation.',
      input: {
        presentation: z.string(),
        title: z.string().optional(),
        kind: z.enum(['sermon', 'announcement', 'countdown', 'scripture', 'other']).optional(),
        slides: z.array(z.object({ label: z.string().optional(), text: z.string().optional(), notes: z.string().optional(), lowerThirdTitle: z.string().optional(), lowerThirdSubtitle: z.string().optional(), media: z.string().optional() })).optional(),
      },
      run: ({ presentation, title, kind, slides }) => {
        const p = findPres(presentation);
        if (!p) throw new Error(`Presentation "${presentation}" not found.`);
        const next: Presentation = {
          ...p,
          title: title ?? p.title,
          kind: kind ?? p.kind,
          slides: slides ? slides.map((s: any) => ({ id: newId(), label: s.label, text: s.text, notes: s.notes, media: s.media, lowerThird: s.lowerThirdTitle ? { title: s.lowerThirdTitle, subtitle: s.lowerThirdSubtitle } : undefined })) : p.slides,
          review: review('Changed by Claude.'),
        };
        store.save('presentations', next);
        return { id: next.id, title: next.title, slides: next.slides.length };
      },
    },
    {
      name: 'search_media',
      description: 'Search the media catalog (videos, images, audio from the ProPresenter media bin) by name or folder. Returns file paths to use as backgrounds or media items.',
      input: { query: z.string().optional(), type: z.enum(['video', 'image', 'audio']).optional() },
      run: ({ query, type }) =>
        store
          .loadMedia()
          .filter((m) => (!type || m.type === type) && (!query || `${m.name} ${m.folder ?? ''}`.toLowerCase().includes(String(query).toLowerCase())))
          .slice(0, 60)
          .map((m) => ({ path: m.path, name: m.name, folder: m.folder, type: m.type, durationSec: m.durationSec })),
    },
    {
      name: 'list_planning_center_plans',
      description: 'List upcoming Planning Center plans for each service type (needs the Planning Center token in CP Screens settings).',
      input: { serviceTypeId: z.string().optional() },
      run: async ({ serviceTypeId }) => {
        const client = pcoClient(store);
        const types = serviceTypeId ? [{ id: serviceTypeId, name: '' }] : await client.serviceTypes();
        const out = [];
        for (const t of types) out.push({ serviceType: t, plans: await client.upcomingPlans(t.id, 4) });
        return out;
      },
    },
    {
      name: 'import_planning_center_plan',
      description: 'Import (or re-sync) a Planning Center plan as a CP Screens service. Songs are matched to the library by Planning Center id, CCLI number or title; missing songs with chord charts in Planning Center are created.',
      input: { serviceTypeId: z.string(), planId: z.string() },
      run: async ({ serviceTypeId, planId }) => {
        const existing = lib().services.find((s) => s.pco?.planId === planId);
        if (existing) guardLive(existing.id);
        const plan = await pcoClient(store).plan(serviceTypeId, planId);
        const result = planToService(plan, serviceTypeId, lib());
        for (const s of result.newSongs) store.save('songs', s);
        result.service.review = review('Imported from Planning Center by Claude.');
        store.save('services', result.service);
        return { service: describeService(result.service), changes: result.changes };
      },
    },
  ];
}

function pcoClient(store: LibraryStore) {
  const s = store.loadSettings();
  if (!s.pco?.appId || !s.pco?.secret) throw new Error('Planning Center is not set up. Add the Application ID and Secret in CP Screens > Settings.');
  return new PcoClient(s.pco.appId, s.pco.secret);
}
