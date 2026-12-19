// Shared data model for CP Screens. Everything here is plain JSON so it can be
// stored as files, sent over IPC, and edited by the Claude connector.

export type ScreenId = 'audience' | 'livestream' | 'stage';
export const SCREENS: ScreenId[] = ['audience', 'livestream', 'stage'];

/** Who last changed a document and whether a person still has to review it. */
export interface Review {
  pending: boolean;
  by: string; // "claude", "planning-center", "propresenter-import"
  summary: string;
  at: string; // ISO time
}

/**
 * One lyric slide inside a song section. Each line is ChordPro-style text with
 * inline chords, for example "[G]Amazing [C]grace". Chords are stripped for the
 * audience and livestream screens and shown on the stage screen.
 */
export type SlideLines = string[];

export interface SongSection {
  name: string; // "Verse 1", "Chorus", "Bridge"
  slides: SlideLines[];
}

export interface Arrangement {
  name: string;
  order: string[]; // section names, repeats allowed
}

export interface Song {
  id: string;
  title: string;
  artist?: string;
  copyright?: string;
  ccli?: string;
  key?: string;
  bpm?: number;
  meter?: string;
  sections: SongSection[];
  arrangements: Arrangement[];
  /** Background media path for this song, if any. */
  background?: string;
  pco?: { songId?: string };
  source?: { kind: 'propresenter' | 'chordpro' | 'text' | 'planning-center' | 'claude' | 'manual'; file?: string; uuid?: string };
  notes?: string[];
  review?: Review;
  updatedAt: string;
}

export interface PresentationSlide {
  id: string;
  label?: string;
  text?: string; // main text (newlines allowed)
  notes?: string; // speaker notes, stage screen only
  media?: string; // image or video path
  lowerThird?: { title: string; subtitle?: string };
}

export interface Presentation {
  id: string;
  title: string;
  kind: 'sermon' | 'announcement' | 'countdown' | 'scripture' | 'other';
  slides: PresentationSlide[];
  background?: string;
  source?: { kind: string; file?: string; uuid?: string };
  review?: Review;
  updatedAt: string;
}

export type ServiceItemType = 'song' | 'presentation' | 'header' | 'media' | 'placeholder';

export interface ServiceItem {
  id: string;
  type: ServiceItemType;
  title: string;
  songId?: string;
  /** Section order for this service. Falls back to the song's first arrangement. */
  order?: string[];
  key?: string;
  presentationId?: string;
  media?: string;
  notes?: string;
  pcoItemId?: string;
  lengthSec?: number;
}

export interface Service {
  id: string;
  title: string;
  date?: string; // YYYY-MM-DD
  items: ServiceItem[];
  pco?: { serviceTypeId: string; planId: string; syncedAt: string };
  review?: Review;
  updatedAt: string;
}

export interface MediaEntry {
  path: string;
  name: string;
  folder?: string;
  type: 'video' | 'image' | 'audio' | 'other';
  sizeBytes?: number;
  durationSec?: number;
  width?: number;
  height?: number;
  usedBy?: string[];
}

export interface TextStyle {
  fontFamily: string;
  fontSizePx: number;
  color: string;
  bold?: boolean;
  uppercase?: boolean;
  shadow?: boolean;
  align?: 'left' | 'center' | 'right';
}

export interface Theme {
  id: string;
  name: string;
  audience: TextStyle & { background: string; verticalAlign: 'top' | 'middle' | 'bottom'; maxLinesPerSlide: number };
  livestream: TextStyle & { keyColor: string; barColor: string; barOpacity: number; maxLines: number };
  stage: TextStyle & { chordColor: string; nextColor: string; background: string };
}

export type OutputKind = 'decklink' | 'window' | 'off';

export interface OutputConfig {
  kind: OutputKind;
  deckLinkDevice?: number; // index from the DeckLink device list
  display?: number; // display index for window outputs
}

export interface Settings {
  churchName: string;
  ccliLicense?: string;
  videoMode: '1080p2997' | '1080p5994' | '1080i5994' | '1080p30' | '1080p60' | '720p5994';
  outputs: Record<ScreenId, OutputConfig>;
  themeId: string;
  themes: Theme[];
  logo?: string;
  /** SHA-256 of the Full Mode PIN. Empty means no PIN. */
  pinHash?: string;
  startInSimpleMode: boolean;
  pco?: { appId: string; secret: string; serviceTypeIds?: string[] };
}

export interface Library {
  songs: Song[];
  presentations: Presentation[];
  services: Service[];
  media: MediaEntry[];
}
