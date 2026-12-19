// The library lives in plain JSON files so it can be backed up, synced, put
// in git, and edited by the Claude connector while the app runs:
//
//   <library>/songs/*.json
//   <library>/presentations/*.json
//   <library>/services/*.json
//   <library>/media-catalog.json
//   <library>/show.json            looks, macros, MIDI
//   <library>/settings.json

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { defaultSettings, defaultShow } from './defaults';
import { slugify, nowIso } from './ids';
import type { Library, MediaEntry, Presentation, Service, Settings, ShowSetup, Song } from './types';

export type Kind = 'songs' | 'presentations' | 'services';
type Doc = Song | Presentation | Service;

export function defaultLibraryDir(): string {
  return process.env.CP_SCREENS_LIBRARY || path.join(os.homedir(), 'Documents', 'CP Screens');
}

function writeAtomic(file: string, data: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

export class LibraryStore {
  readonly dir: string;
  private files = new Map<string, string>(); // id -> file path

  constructor(dir = defaultLibraryDir()) {
    this.dir = dir;
    for (const k of ['songs', 'presentations', 'services'] as Kind[]) fs.mkdirSync(path.join(dir, k), { recursive: true });
  }

  private readKind<T extends Doc>(kind: Kind): T[] {
    const folder = path.join(this.dir, kind);
    const out: T[] = [];
    for (const f of fs.readdirSync(folder)) {
      if (!f.endsWith('.json')) continue;
      const file = path.join(folder, f);
      try {
        const doc = JSON.parse(fs.readFileSync(file, 'utf8')) as T;
        if (!doc.id) continue;
        this.files.set(doc.id, file);
        out.push(doc);
      } catch (e) {
        console.warn(`Skipping unreadable ${file}: ${(e as Error).message}`);
      }
    }
    return out.sort((a, b) => ((a as Song).title ?? '').localeCompare((b as Song).title ?? ''));
  }

  load(): Library {
    this.files.clear();
    return {
      songs: this.readKind<Song>('songs'),
      presentations: this.readKind<Presentation>('presentations'),
      services: this.readKind<Service>('services').sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')),
      media: this.loadMedia(),
      show: this.loadShow(),
    };
  }

  get<T extends Doc>(kind: Kind, id: string): T | undefined {
    let file = this.files.get(id);
    if (!file) {
      this.readKind(kind);
      file = this.files.get(id);
    }
    if (!file || !fs.existsSync(file)) return undefined;
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  }

  save<T extends Doc>(kind: Kind, doc: T): T {
    doc.updatedAt = nowIso();
    let file = this.files.get(doc.id);
    if (!file) {
      const title = (doc as Song).title || 'untitled';
      const date = (doc as Service).date ? `${(doc as Service).date}-` : '';
      file = path.join(this.dir, kind, `${date}${slugify(title) || 'untitled'}-${doc.id.slice(0, 6).toLowerCase()}.json`);
      this.files.set(doc.id, file);
    }
    writeAtomic(file, JSON.stringify(doc, null, 2) + '\n');
    return doc;
  }

  remove(kind: Kind, id: string): boolean {
    if (!this.files.has(id)) this.readKind(kind);
    const file = this.files.get(id);
    if (!file || !fs.existsSync(file)) return false;
    fs.unlinkSync(file);
    this.files.delete(id);
    return true;
  }

  loadMedia(): MediaEntry[] {
    const file = path.join(this.dir, 'media-catalog.json');
    return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as MediaEntry[]) : [];
  }

  saveMedia(entries: MediaEntry[]) {
    writeAtomic(path.join(this.dir, 'media-catalog.json'), JSON.stringify(entries, null, 2) + '\n');
  }

  /** Looks, macros and MIDI setup, in show.json. */
  loadShow(): ShowSetup {
    const file = path.join(this.dir, 'show.json');
    if (!fs.existsSync(file)) return defaultShow();
    const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<ShowSetup>;
    const base = defaultShow();
    return { looks: saved.looks?.length ? saved.looks : base.looks, macros: saved.macros ?? base.macros, midi: { ...base.midi, ...saved.midi } };
  }

  saveShow(show: ShowSetup) {
    writeAtomic(path.join(this.dir, 'show.json'), JSON.stringify(show, null, 2) + '\n');
  }

  loadSettings(): Settings {
    const file = path.join(this.dir, 'settings.json');
    const base = defaultSettings();
    if (!fs.existsSync(file)) return base;
    const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<Settings>;
    return { ...base, ...saved, outputs: { ...base.outputs, ...saved.outputs }, themes: saved.themes?.length ? saved.themes : base.themes };
  }

  saveSettings(s: Settings) {
    writeAtomic(path.join(this.dir, 'settings.json'), JSON.stringify(s, null, 2) + '\n');
  }
}
