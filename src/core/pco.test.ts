import { describe, expect, it } from 'vitest';
import { PcoClient, planToService } from './pco';
import { parseSongText } from './chordpro';
import type { Library } from './types';

// Shaped like real Planning Center responses (made-up lyrics).
const items = [
  { id: '1', type: 'Item', attributes: { title: 'Stage Set Up', item_type: 'item', sequence: 1, service_position: 'pre', length: 4500 } },
  { id: '2', type: 'Item', attributes: { title: 'Worship', item_type: 'header', sequence: 2, service_position: 'during' } },
  {
    id: '3',
    type: 'Item',
    attributes: { title: 'Morning Light', item_type: 'song', sequence: 3, service_position: 'during', key_name: 'A', custom_arrangement_sequence: null },
    relationships: { song: { data: { type: 'Song', id: '100' } }, arrangement: { data: { type: 'Arrangement', id: '200' } }, key: { data: { type: 'Key', id: '300' } } },
  },
  {
    id: '4',
    type: 'Item',
    attributes: { title: 'New Song', item_type: 'song', sequence: 4, service_position: 'during', key_name: 'D' },
    relationships: { song: { data: { type: 'Song', id: '101' } }, arrangement: { data: { type: 'Arrangement', id: '201' } }, key: { data: null } },
  },
  { id: '5', type: 'Item', attributes: { title: 'Sermon', item_type: 'item', sequence: 5, service_position: 'during', length: 2280 } },
];
const included = [
  { id: '100', type: 'Song', attributes: { title: 'Morning Light', ccli_number: 1234567, author: 'Test Writer' } },
  { id: '101', type: 'Song', attributes: { title: 'New Song', ccli_number: null, author: 'Someone' } },
  { id: '200', type: 'Arrangement', attributes: { name: 'Default', sequence: ['Intro', 'Verse 1', 'Chorus', 'Chorus'] } },
  { id: '201', type: 'Arrangement', attributes: { name: 'Default', sequence: ['Verse 1', 'Chorus'] } },
  { id: '300', type: 'Key', attributes: { starting_key: 'A' } },
];
const arrangementLyrics: Record<string, any> = {
  '200': { id: '200', type: 'Arrangement', attributes: { name: 'Default', sequence: ['Intro', 'Verse 1', 'Chorus', 'Chorus'], chord_chart: null, lyrics: null } },
  '201': {
    id: '201',
    type: 'Arrangement',
    attributes: { name: 'Default', sequence: ['Verse 1', 'Chorus'], chord_chart: 'VERSE 1\nD        G\nNew song line one\n\nCHORUS\nSing it out', chord_chart_key: 'D' },
  },
};

function fakeFetch(calls: string[]) {
  return async (url: string, init?: { headers?: Record<string, string> }) => {
    calls.push(url);
    expect(init?.headers?.Authorization).toBe(`Basic ${Buffer.from('app:secret').toString('base64')}`);
    let body: any;
    if (url.endsWith('/plans/9')) body = { data: { id: '9', type: 'Plan', attributes: { title: null, dates: 'December 20, 2026', sort_date: '2026-12-20T16:45:00Z' } } };
    else if (url.includes('/plans/9/items')) body = { data: items, included, links: {} };
    else if (url.includes('/arrangements/')) body = { data: arrangementLyrics[url.split('/').pop()!] };
    else throw new Error(`unexpected ${url}`);
    return { ok: true, status: 200, json: async () => body, text: async () => '' };
  };
}

describe('planning center import', () => {
  it('builds a service, matches library songs and creates missing ones from chord charts', async () => {
    const existing = parseSongText('{title: Morning Light}\n{ccli: 1234567}\nVerse 1\na\n\nChorus\nb');
    const lib: Library = { songs: [existing], presentations: [], services: [], media: [] };
    const calls: string[] = [];
    const client = new PcoClient('app', 'secret', fakeFetch(calls));
    const plan = await client.plan('55', '9');
    const { service, newSongs, changes } = planToService(plan, '55', lib);

    expect(service.title).toBe('December 20, 2026');
    expect(service.date).toBe('2026-12-20');
    expect(service.items.map((i) => [i.type, i.title])).toEqual([
      ['header', 'Worship'],
      ['song', 'Morning Light'],
      ['song', 'New Song'],
      ['placeholder', 'Sermon'],
    ]);
    expect(service.items[1].songId).toBe(existing.id); // matched by CCLI
    expect(service.items[1].order).toEqual(['Intro', 'Verse 1', 'Chorus', 'Chorus']);
    expect(service.items[1].key).toBe('A');
    expect(newSongs).toHaveLength(1);
    expect(newSongs[0].sections[0].slides[0][0]).toBe('[D]New song [G]line one');
    expect(newSongs[0].review?.pending).toBe(true);
    expect(changes).toContain('New song from Planning Center: New Song');

    // Re-sync keeps ids and operator links.
    service.items[3].type = 'presentation';
    service.items[3].presentationId = 'P1';
    const lib2: Library = { ...lib, songs: [...lib.songs, ...newSongs], services: [service] };
    const again = planToService(plan, '55', lib2);
    expect(again.service.id).toBe(service.id);
    expect(again.service.items[3]).toMatchObject({ type: 'presentation', presentationId: 'P1' });
    expect(again.newSongs).toHaveLength(0);
  });
});
