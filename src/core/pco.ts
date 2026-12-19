// Planning Center Services: list plans and turn a plan into a CP Screens
// service. Uses a Personal Access Token (Application ID + Secret), created at
// https://api.planningcenteronline.com/oauth/applications.

import { parseSongText } from './chordpro';
import { newId, normalizeTitle, nowIso } from './ids';
import type { Library, Service, ServiceItem, Song } from './types';

const API = 'https://api.planningcenteronline.com/services/v2';

type Fetch = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<any>; text(): Promise<string> }>;

interface JsonApiResource {
  id: string;
  type: string;
  attributes: Record<string, any>;
  relationships?: Record<string, { data: { id: string; type: string } | null }>;
}

export interface PcoPlanSummary {
  id: string;
  serviceTypeId: string;
  serviceTypeName?: string;
  title: string;
  dates: string;
  sortDate: string;
  seriesTitle?: string;
}

export class PcoClient {
  constructor(
    private appId: string,
    private secret: string,
    private fetchImpl: Fetch = globalThis.fetch as unknown as Fetch,
  ) {}

  private async get(pathAndQuery: string): Promise<{ data: any; included?: JsonApiResource[]; links?: { next?: string } }> {
    const url = pathAndQuery.startsWith('http') ? pathAndQuery : `${API}${pathAndQuery}`;
    const auth = Buffer.from(`${this.appId}:${this.secret}`).toString('base64');
    const res = await this.fetchImpl(url, { headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' } });
    if (res.status === 401) throw new Error('Planning Center rejected the Application ID or Secret. Check them in Settings.');
    if (!res.ok) throw new Error(`Planning Center request failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
    return res.json();
  }

  private async getAll(pathAndQuery: string) {
    let next: string | undefined = pathAndQuery;
    const data: JsonApiResource[] = [];
    const included: JsonApiResource[] = [];
    for (let page = 0; next && page < 20; page++) {
      const r = await this.get(next);
      data.push(...(r.data as JsonApiResource[]));
      included.push(...(r.included ?? []));
      next = r.links?.next;
    }
    return { data, included };
  }

  async serviceTypes(): Promise<{ id: string; name: string }[]> {
    const { data } = await this.getAll('/service_types?per_page=100&order=sequence');
    return data.map((d) => ({ id: d.id, name: d.attributes.name }));
  }

  async upcomingPlans(serviceTypeId: string, count = 6): Promise<PcoPlanSummary[]> {
    const r = await this.get(`/service_types/${serviceTypeId}/plans?filter=future&order=sort_date&per_page=${count}`);
    return (r.data as JsonApiResource[]).map((p) => ({
      id: p.id,
      serviceTypeId,
      title: p.attributes.title || p.attributes.dates,
      dates: p.attributes.dates,
      sortDate: p.attributes.sort_date,
      seriesTitle: p.attributes.series_title ?? undefined,
    }));
  }

  async plan(serviceTypeId: string, planId: string): Promise<PcoPlan> {
    const plan = (await this.get(`/service_types/${serviceTypeId}/plans/${planId}`)).data as JsonApiResource;
    const items = await this.getAll(`/service_types/${serviceTypeId}/plans/${planId}/items?include=song,arrangement,key&per_page=100`);
    // Lyrics and chord charts come from each arrangement's own endpoint.
    const arrangements = new Map<string, JsonApiResource>();
    for (const item of items.data) {
      const songId = item.relationships?.song?.data?.id;
      const arrId = item.relationships?.arrangement?.data?.id;
      if (songId && arrId && !arrangements.has(arrId)) {
        try {
          arrangements.set(arrId, (await this.get(`/songs/${songId}/arrangements/${arrId}`)).data);
        } catch {
          /* keep going without lyrics */
        }
      }
    }
    return { plan, items: items.data, included: items.included, arrangements };
  }
}

export interface PcoPlan {
  plan: JsonApiResource;
  items: JsonApiResource[];
  included: JsonApiResource[];
  arrangements: Map<string, JsonApiResource>;
}

export interface ImportResult {
  service: Service;
  newSongs: Song[];
  changes: string[];
}

function findIncluded(p: PcoPlan, type: string, id?: string) {
  return id ? p.included.find((r) => r.type === type && r.id === id) : undefined;
}

/** Find a library song for a Planning Center song: by PCO id, then CCLI number, then title. */
export function matchSong(lib: Library, pcoSongId: string, ccli?: string | number, title?: string): Song | undefined {
  return (
    lib.songs.find((s) => s.pco?.songId === pcoSongId) ??
    (ccli ? lib.songs.find((s) => s.ccli && String(s.ccli) === String(ccli)) : undefined) ??
    (title ? lib.songs.find((s) => normalizeTitle(s.title) === normalizeTitle(title)) : undefined)
  );
}

/**
 * Turn a Planning Center plan into a service. If the plan was imported before,
 * the same service is updated and local links (presentations, media) are kept.
 */
export function planToService(p: PcoPlan, serviceTypeId: string, lib: Library, opts: { includePrePost?: boolean } = {}): ImportResult {
  const existing = lib.services.find((s) => s.pco?.planId === p.plan.id);
  const changes: string[] = [];
  const newSongs: Song[] = [];
  const sortDate: string | undefined = p.plan.attributes.sort_date;
  const items: ServiceItem[] = [];

  const sorted = [...p.items].sort((a, b) => (a.attributes.sequence ?? 0) - (b.attributes.sequence ?? 0));
  for (const it of sorted) {
    const a = it.attributes;
    const position = a.service_position ?? 'during';
    if (!opts.includePrePost && position !== 'during' && a.item_type !== 'song') continue;
    const prev = existing?.items.find((x) => x.pcoItemId === it.id);
    const base: ServiceItem = { id: prev?.id ?? newId(), type: 'placeholder', title: a.title ?? '', pcoItemId: it.id, lengthSec: a.length ?? undefined, notes: a.description ?? undefined };

    if (a.item_type === 'header') {
      items.push({ ...base, type: 'header' });
    } else if (a.item_type === 'song') {
      const songRes = findIncluded(p, 'Song', it.relationships?.song?.data?.id);
      const arrId = it.relationships?.arrangement?.data?.id;
      const arr = (arrId && p.arrangements.get(arrId)) || findIncluded(p, 'Arrangement', arrId);
      const key = findIncluded(p, 'Key', it.relationships?.key?.data?.id);
      const pcoSongId = songRes?.id ?? '';
      let song = matchSong({ ...lib, songs: [...lib.songs, ...newSongs] }, pcoSongId, songRes?.attributes.ccli_number, songRes?.attributes.title ?? a.title);
      const chart: string | undefined = arr?.attributes.chord_chart || arr?.attributes.lyrics || undefined;
      if (!song && chart) {
        song = parseSongText(chart);
        song.title = songRes?.attributes.title ?? a.title;
        song.artist = songRes?.attributes.author ?? undefined;
        song.copyright = songRes?.attributes.copyright?.trim() || undefined;
        song.ccli = songRes?.attributes.ccli_number ? String(songRes.attributes.ccli_number) : undefined;
        song.key = arr?.attributes.chord_chart_key || key?.attributes.starting_key || undefined;
        song.bpm = arr?.attributes.bpm ?? undefined;
        song.meter = arr?.attributes.meter ?? undefined;
        song.pco = { songId: pcoSongId };
        song.source = { kind: 'planning-center' };
        song.review = { pending: true, by: 'planning-center', summary: 'Created from the Planning Center chord chart. Check slide breaks.', at: nowIso() };
        newSongs.push(song);
        changes.push(`New song from Planning Center: ${song.title}`);
      } else if (!song) {
        changes.push(`Not in library and no lyrics in Planning Center: ${a.title}`);
      }
      const order: string[] | undefined = (Array.isArray(a.custom_arrangement_sequence) && a.custom_arrangement_sequence.length ? a.custom_arrangement_sequence : undefined) ?? arr?.attributes.sequence ?? undefined;
      items.push({ ...base, type: 'song', songId: song?.id, order: order?.length ? order : undefined, key: key?.attributes.starting_key ?? a.key_name ?? undefined });
    } else {
      // Media and plain items: keep any presentation or media the operator linked before.
      items.push({ ...base, type: prev?.type && prev.type !== 'header' && prev.type !== 'song' ? prev.type : 'placeholder', presentationId: prev?.presentationId, media: prev?.media });
    }
  }

  if (existing) {
    const before = new Set(existing.items.map((i) => i.pcoItemId));
    const after = new Set(items.map((i) => i.pcoItemId));
    for (const i of items) if (!before.has(i.pcoItemId)) changes.push(`Added: ${i.title}`);
    for (const i of existing.items) if (i.pcoItemId && !after.has(i.pcoItemId)) changes.push(`Removed: ${i.title}`);
    // Items the operator added by hand stay where they were, at the end.
    items.push(...existing.items.filter((i) => !i.pcoItemId));
  }

  const service: Service = {
    id: existing?.id ?? newId(),
    title: p.plan.attributes.title || `${p.plan.attributes.dates}`,
    date: sortDate ? sortDate.slice(0, 10) : undefined,
    items,
    pco: { serviceTypeId, planId: p.plan.id, syncedAt: nowIso() },
    updatedAt: nowIso(),
  };
  return { service, newSongs, changes };
}
