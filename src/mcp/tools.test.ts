import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LibraryStore } from '../core/store';
import type { Service } from '../core/types';
import { LIVE_LOCK, makeTools } from './tools';

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cps-mcp-'));
  const store = new LibraryStore(dir);
  const tools = Object.fromEntries(makeTools(store).map((t) => [t.name, async (a: any) => t.run(a)]));
  return { dir, store, tools };
}

const SONG = `{title: Open Door}\n{key: G}\nVerse 1\n[G]Here we [C]stand\n\nChorus\n[D]Open [G]door\n{arrangement: Default: Verse 1, Chorus, Chorus}`;

describe('Claude connector tools', () => {
  it('builds a service from plain requests and marks everything for review', async () => {
    const { store, tools } = setup();
    const song = (await tools.create_song({ chordpro: SONG })) as any;
    expect(song.sections).toHaveLength(2);
    await tools.create_presentation({ title: 'Sermon: Open Doors', kind: 'sermon', slides: [{ text: 'Revelation 3:8', notes: 'Pause here', lowerThirdTitle: 'Pastor Demo' }] });
    const svc = (await tools.create_service({
      title: 'Sunday',
      date: '2026-12-20',
      items: [
        { type: 'header', title: 'Worship' },
        { type: 'song', songTitle: 'open door', key: 'A' },
        { type: 'presentation', presentationTitle: 'Open Doors' },
      ],
    })) as any;
    expect(svc.items.map((i: any) => i.type)).toEqual(['header', 'song', 'presentation']);
    expect(svc.items[1].key).toBe('A');
    expect(svc.items[1].problem).toBeUndefined();
    await tools.move_service_item({ service: '2026-12-20', from: 3, to: 2 });
    const again = (await tools.get_service({ service: svc.id })) as any;
    expect(again.items[1].type).toBe('presentation');
    const lib = store.load();
    expect(lib.services[0].review?.by).toBe('claude');
    expect(lib.songs[0].review?.pending).toBe(true);
    expect(lib.presentations[0].slides[0].lowerThird?.title).toBe('Pastor Demo');
  });

  it('refuses unknown songs and edits to the service on air', async () => {
    const { dir, store, tools } = setup();
    await expect(tools.create_service({ title: 'X', items: [{ type: 'song', songTitle: 'Nope' }] })).rejects.toThrow(/not in the library/);
    const svc = (await tools.create_service({ title: 'Live one' })) as any;
    fs.writeFileSync(path.join(dir, LIVE_LOCK), JSON.stringify({ serviceId: svc.id, onAir: true, at: Date.now() }));
    await expect(tools.add_service_items({ service: svc.id, items: [{ type: 'header', title: 'Hi' }] })).rejects.toThrow(/on air/);
    fs.writeFileSync(path.join(dir, LIVE_LOCK), JSON.stringify({ serviceId: svc.id, onAir: false, at: Date.now() }));
    await tools.add_service_items({ service: svc.id, items: [{ type: 'header', title: 'Hi' }] });
    expect(store.get<Service>('services', svc.id)?.items).toHaveLength(1);
  });

  it('round-trips a song through get_song and update_song', async () => {
    const { tools } = setup();
    const { id } = (await tools.create_song({ chordpro: SONG })) as any;
    const got = (await tools.get_song({ song: id })) as any;
    expect(got.chordpro).toContain('[G]Here we [C]stand');
    await tools.update_song({ song: id, chordpro: got.chordpro.replace('Here we', 'Here I') });
    expect(((await tools.get_song({ song: 'Open Door' })) as any).chordpro).toContain('Here I');
  });

  it('drafts macros and looks, attaches them, and never edits the live look', async () => {
    const { dir, store, tools } = setup();
    await tools.create_song({ chordpro: SONG });
    const m = (await tools.save_macro({
      name: 'Lights: Chorus',
      color: '#ff0000',
      steps: [
        { type: 'midi', kind: 'noteOn', channel: 2, number: 4 },
        { type: 'wait', ms: 200 },
        { type: 'look', look: 'Normal' },
      ],
    })) as any;
    expect(m.steps).toEqual(['MIDI ch 2 Note on 4 (vel 127)', 'Wait 0.2s', 'Look: Normal']);
    await tools.set_song_section_macros({ song: 'Open Door', section: 'chorus', macros: ['Lights: Chorus'] });
    expect(store.load().songs[0].sectionMacros).toEqual({ Chorus: [m.id] });
    const svc = (await tools.create_service({ title: 'S', items: [{ type: 'song', songTitle: 'Open Door', macros: ['Worship'] }] })) as any;
    expect(svc.items[0].macros).toEqual(['Worship']);
    await expect(tools.create_service({ title: 'T', items: [{ type: 'header', title: 'x', macros: ['Nope'] }] })).rejects.toThrow(/No macro/);

    const look = (await tools.save_look({ name: 'Baptism', livestream: { mirrorAudience: true } })) as any;
    expect(look.livestream.mirrorAudience).toBe(true);
    expect(look.review.by).toBe('claude');
    fs.writeFileSync(path.join(dir, LIVE_LOCK), JSON.stringify({ lookId: look.id, at: Date.now() }));
    await expect(tools.save_look({ name: 'Baptism', stage: { on: false } })).rejects.toThrow(/live look/);
    const listed = (await tools.list_looks_and_macros({})) as any;
    expect(listed.liveLook).toBe(look.id);
    expect(listed.macros.find((x: any) => x.name === 'Lights: Chorus').needsReview).toBe(true);
  });
});
