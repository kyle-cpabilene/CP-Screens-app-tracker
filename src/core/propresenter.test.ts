import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { importProPresenter, protoRoot, textWithChords, urlToPath } from './propresenter';
import { rtfToText } from './rtf';
import { applyImport } from './importer';
import { LibraryStore } from './store';

const PROTO = path.resolve(__dirname, '../../proto');

const rtf = (text: string) =>
  Buffer.from(`{\\rtf1\\ansi\\ansicpg1252\\cocoartf2639\n{\\fonttbl\\f0\\fswiss\\fcharset0 Helvetica;}\n{\\colortbl;\\red255\\green255\\blue255;}\n\\pard\\qc\\f0\\fs120 \\cf1 ${text.replace(/\n/g, '\\\n')}}`, 'latin1');

function encodePresentation(obj: any): Uint8Array {
  const T = protoRoot(PROTO).lookupType('rv.data.Presentation');
  return T.encode(T.fromObject(obj)).finish();
}
function encodePlaylists(obj: any): Uint8Array {
  const T = protoRoot(PROTO).lookupType('rv.data.PlaylistDocument');
  return T.encode(T.fromObject(obj)).finish();
}

const textEl = (text: string, chords: { start: number; chord: string }[] = []) => ({
  element: { name: 'Lyrics', text: { rtf_data: rtf(text), attributes: { custom_attributes: chords.map((c) => ({ range: { start: c.start, end: c.start }, chord: c.chord })) } } },
  info: 3,
});
const cue = (id: string, text: string, chords: { start: number; chord: string }[] = [], notes?: string) => ({
  uuid: { string: id },
  actions: [{ slide: { presentation: { base_slide: { elements: [textEl(text, chords)] }, ...(notes ? { notes: { rtf_data: rtf(notes) } } : {}) } } }],
});

const withMedia = (c: any, file: string) => ({ ...c, actions: [{ media: { element: { url: { absolute_string: `file://${file}` } } } }, ...c.actions] });

describe('rtf', () => {
  it('extracts text, breaks and escapes', () => {
    expect(rtfToText(rtf('Morning light\nis breaking'))).toBe('Morning light\nis breaking');
    expect(rtfToText('{\\rtf1 caf\\\'e9 \\u8217? ok}')).toBe('café ’ ok');
  });
});

describe('propresenter import', () => {
  it('places chords at their ranges', () => {
    expect(textWithChords({ rtf_data: rtf('Morning light'), attributes: { custom_attributes: [{ range: { start: 0 }, chord: 'G' }, { range: { start: 8 }, chord: 'C' }] } })).toBe('[G]Morning [C]light');
  });

  it('maps file URLs', () => {
    expect(urlToPath({ absolute_string: 'file:///Users/x/Media/My%20Loop.mp4' })).toBe('/Users/x/Media/My Loop.mp4');
    expect(urlToPath({ local: { root: 'ROOT_USER_DOCUMENTS', path: 'ProPresenter/Media/a.mov' } }, '/Users/x')).toBe('/Users/x/Documents/ProPresenter/Media/a.mov');
  });

  it('reads a workspace: songs with chords and arrangements, presentations, playlists, media bin', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-'));
    fs.mkdirSync(path.join(dir, 'Libraries', 'Songs'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'Libraries', 'Sermons'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'Playlists'), { recursive: true });

    const songFile = path.join(dir, 'Libraries', 'Songs', 'Morning Light.pro');
    fs.writeFileSync(
      songFile,
      encodePresentation({
        uuid: { string: 'SONG-1' },
        name: 'Morning Light',
        ccli: { author: 'Test Writer', song_title: 'Morning Light', song_number: 1234567, copyright_year: 2020, publisher: 'Test Music' },
        music: { user: { music_key: 'MUSIC_KEY_G' } },
        cue_groups: [
          { group: { uuid: { string: 'G-V1' }, name: 'VERSE 1' }, cue_identifiers: [{ string: 'C1' }, { string: 'C2' }] },
          { group: { uuid: { string: 'G-CH' }, name: 'Chorus' }, cue_identifiers: [{ string: 'C3' }] },
        ],
        cues: [withMedia(cue('C1', 'Morning light\nis breaking', [{ start: 0, chord: 'G' }, { start: 8, chord: 'C' }]), '/Media/blue.mp4'), cue('C2', 'Every heart awake'), cue('C3', 'Hallelujah rise')],
        arrangements: [{ uuid: { string: 'A1' }, name: 'Sunday', group_identifiers: [{ string: 'G-V1' }, { string: 'G-CH' }, { string: 'G-CH' }] }],
        selected_arrangement: { string: 'A1' },
      }),
    );
    fs.writeFileSync(
      path.join(dir, 'Libraries', 'Sermons', 'Advent Week 4.pro'),
      encodePresentation({ uuid: { string: 'SERMON-1' }, name: 'Advent Week 4', cues: [cue('S1', 'Hope has a name', [], 'Point 1: open with the story'), cue('S2', 'Luke 2:10')] }),
    );
    fs.writeFileSync(
      path.join(dir, 'Playlists', 'Library'),
      encodePlaylists({
        type: 'TYPE_PRESENTATION',
        root_node: {
          type: 'TYPE_ROOT',
          playlists: {
            playlists: [
              {
                name: '2026-12-20 Sunday',
                type: 'TYPE_PLAYLIST',
                items: {
                  items: [
                    { name: 'Worship', header: {} },
                    { name: 'Morning Light', presentation: { document_path: { absolute_string: `file://${encodeURI(songFile)}` }, arrangement_name: 'Sunday' } },
                    { name: 'Sermon', presentation: { document_path: { absolute_string: 'file:///elsewhere/Advent%20Week%204.pro' } } },
                    { name: 'Walk-in Loop', cue: { actions: [{ media: { element: { url: { absolute_string: 'file:///Media/walkin.mp4' } } } }] } },
                  ],
                },
              },
            ],
          },
        },
      }),
    );
    fs.writeFileSync(
      path.join(dir, 'Playlists', 'Media'),
      encodePlaylists({
        type: 'TYPE_MEDIA',
        root_node: { type: 'TYPE_ROOT', playlists: { playlists: [{ name: 'Backgrounds', items: { items: [{ name: 'blue', cue: { actions: [{ media: { element: { url: { absolute_string: 'file:///Media/blue.mp4' } } } }] } }] } }] } },
      }),
    );

    const r = importProPresenter(dir, PROTO);
    expect(r.errors).toEqual([]);
    expect(r.songs).toHaveLength(1);
    const song = r.songs[0];
    expect(song).toMatchObject({ title: 'Morning Light', artist: 'Test Writer', ccli: '1234567', key: 'G', copyright: '2020 Test Music', background: '/Media/blue.mp4' });
    expect(song.sections.map((s) => s.name)).toEqual(['Verse 1', 'Chorus']);
    expect(song.sections[0].slides).toEqual([['[G]Morning [C]light', 'is breaking'], ['Every heart awake']]);
    expect(song.arrangements[0]).toEqual({ name: 'Sunday', order: ['Verse 1', 'Chorus', 'Chorus'] });

    expect(r.presentations[0]).toMatchObject({ title: 'Advent Week 4', kind: 'sermon' });
    expect(r.presentations[0].slides[0]).toMatchObject({ text: 'Hope has a name', notes: 'Point 1: open with the story' });

    expect(r.services).toHaveLength(1);
    expect(r.services[0].date).toBe('2026-12-20');
    expect(r.services[0].items.map((i) => i.type)).toEqual(['header', 'song', 'presentation', 'media']);
    expect(r.services[0].items[1].songId).toBe(song.id);

    const blue = r.media.find((m) => m.path === '/Media/blue.mp4');
    expect(blue).toMatchObject({ folder: 'Backgrounds', type: 'video', usedBy: ['Morning Light'] });
  });

  it('imports macros with MIDI, looks, and the macros on slides', () => {
    const enc = (type: string, obj: any) => {
      const T = protoRoot(PROTO).lookupType(type);
      return T.encode(T.fromObject(obj)).finish();
    };
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ppm-'));
    fs.mkdirSync(path.join(dir, 'Libraries', 'Songs'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'Configuration'), { recursive: true });
    const macroRef = (u: string) => ({ type: 'ACTION_TYPE_MACRO', macro: { identification: { parameter_uuid: { string: u }, parameter_name: 'x' } } });
    const c1 = cue('C1', 'Up we go');
    c1.actions.push(macroRef('m-chorus') as any);
    fs.writeFileSync(
      path.join(dir, 'Libraries', 'Songs', 'Lift.pro'),
      enc('rv.data.Presentation', {
        uuid: { string: 'SONG-2' },
        name: 'Lift',
        ccli: { song_number: 1 },
        cue_groups: [{ group: { uuid: { string: 'G1' }, name: 'Chorus' }, cue_identifiers: [{ string: 'C1' }] }],
        cues: [c1],
      }),
    );
    fs.writeFileSync(
      path.join(dir, 'Configuration', 'Macros'),
      enc('rv.data.MacrosDocument', {
        macros: [
          {
            uuid: { string: 'm-chorus' },
            name: 'Lights: Chorus',
            color: { red: 1, green: 0.5, blue: 0, alpha: 1 },
            actions: [
              { type: 'ACTION_TYPE_COMMUNICATION', communication: { device_identification: { parameter_name: 'Lighting' }, midi_command: { state: 'STATE_ON', channel: 2, note: 5, intensity: 100 } } },
              { type: 'ACTION_TYPE_AUDIENCE_LOOK', delay_time: 1.5, audience_look: { identification: { parameter_uuid: { string: 'look-1' } } } },
              { type: 'ACTION_TYPE_STAGE_LAYOUT', name: 'Stage: Lyrics', stage: {} },
            ],
          },
        ],
      }),
    );
    fs.writeFileSync(
      path.join(dir, 'Configuration', 'Workspace'),
      enc('rv.data.ProPresenterWorkspace', {
        pro_screens: [
          { name: 'Main', uuid: { string: 'scr-main' }, screen_type: 'SCREEN_TYPE_AUDIENCE' },
          { name: 'Livestream Key', uuid: { string: 'scr-live' }, screen_type: 'SCREEN_TYPE_AUDIENCE' },
        ],
        audience_looks: [
          {
            uuid: { string: 'look-1' },
            name: 'Message',
            screen_looks: [
              { pro_screen_uuid: { string: 'scr-main' }, presentation_foreground_enabled: true, presentation_background_enabled: true },
              { pro_screen_uuid: { string: 'scr-live' }, presentation_foreground_enabled: false, presentation_background_enabled: false },
            ],
          },
        ],
      }),
    );

    const r = importProPresenter(dir, PROTO);
    expect(r.macros).toEqual([
      {
        id: 'PP-M-CHORUS',
        name: 'Lights: Chorus',
        color: '#ff8000',
        source: { kind: 'propresenter', uuid: 'm-chorus' },
        actions: [
          { type: 'midi', kind: 'noteOn', channel: 2, number: 5, value: 100, output: 'Lighting' },
          { type: 'wait', ms: 1500 },
          { type: 'look', lookId: 'PP-LOOK-1' },
        ],
      },
    ]);
    expect(r.errors).toEqual(['Macro step not converted: Lights: Chorus: Stage: Lyrics']);
    expect(r.looks[0]).toMatchObject({ id: 'PP-LOOK-1', name: 'Message', audience: { text: true, media: true }, livestream: { lyrics: false, lowerThirds: false, mirrorAudience: false } });
    expect(r.songs[0].sectionMacros).toEqual({ Chorus: ['PP-M-CHORUS'] });

    // Applying twice adds the macro once.
    const store = new LibraryStore(fs.mkdtempSync(path.join(os.tmpdir(), 'ppm-lib-')));
    applyImport(store, r);
    const again = applyImport(store, importProPresenter(dir, PROTO));
    expect(again.macros).toEqual({ added: 0, kept: 1 });
    expect(store.loadShow().macros.filter((m) => m.id === 'PP-M-CHORUS')).toHaveLength(1);
    expect(store.loadShow().looks.map((l) => l.name)).toContain('Message');
  });
});
