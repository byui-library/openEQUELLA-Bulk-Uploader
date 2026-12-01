// src/core/seriesIndex/types.ts
/**
 * The series index: one page listing a serial's volumes and their issues,
 * built from a SEARCH of openEQUELLA (never from a job file), so it shows
 * what is actually there. Spec: docs/superpowers/specs/2026-11-18-series-index-design.md
 */

/** One item the search returned, as the index needs to see it. */
export interface IndexHit {
  uuid: string;
  version: number;
  /** `live`, `draft`, `archived`, ... as openEQUELLA reports it. */
  status: string;
  /** Null when the server sent none -- production's search omits it. */
  name: string | null;
  /**
   * What names the item in a listing when it has no name -- a batch record's
   * row label. Never a volume's heading, which falls back to "Volume N".
   */
  label?: string;
  /** FILE attachments only, in the item's own order. */
  files: { filename: string; uuid: string }[];
}

export interface IndexIssue {
  label: string;
  url: string;
  /** The file's own name, as attached -- how the full-text search finds it on disk. */
  file: string;
  /** Read from the file name; null when it states none. */
  years: { from: number; to: number } | null;
}

export interface IndexVolume {
  group: number;
  heading: string;
  itemUrl: string;
  /** The volume's item, so the index link can be added to it. */
  uuid: string;
  version: number;
  /** As openEQUELLA reported it. A `draft` makes the full-text search preview warn. */
  status: string;
  issues: IndexIssue[];
}

/** A volume the page does not list until a person sorts it out. */
export interface HeldBack {
  /** Null when one item's own files disagree about which volume it is. */
  group: number | null;
  reason: string;
  items: { uuid: string; name: string }[];
}

/** An item the search found that is not one of the series' volumes. */
export interface LeftOut {
  uuid: string;
  name: string;
  reason: string;
}

export interface SeriesIndex {
  volumes: IndexVolume[];
  heldBack: HeldBack[];
  notInSeries: LeftOut[];
  /**
   * The whole numbers strictly between the lowest and highest group listed
   * or held back that are neither -- a volume the page silently lacks -- at
   * most `NOT_IN_SERIES_SHOWN` of them. Told to the operator; the page itself
   * does not mention it.
   */
  missing: number[];
  /** How many such numbers there are in all; `missing` names the first of them. */
  missingCount: number;
}

/** The three page files, by the names they are saved and attached under. */
export const INDEX_FILE_NAMES = ['index.html', 'index.css', 'index.js'] as const;
export type IndexFileName = (typeof INDEX_FILE_NAMES)[number];
/** The full-text search data: binary (gzip), and present only when search was built. */
export const SEARCH_DATA_NAME = 'search-data.json.gz';
export type IndexFiles = Record<IndexFileName, string> & { [SEARCH_DATA_NAME]?: Uint8Array<ArrayBuffer> };
/**
 * Every file this build has, as [name, body], in the order built: the page
 * files first, the search data last (`buildIndex` adds it after rendering).
 */
export const indexFileEntries = (files: IndexFiles): [string, string | Uint8Array<ArrayBuffer>][] =>
  Object.entries(files).filter((e): e is [string, string | Uint8Array<ArrayBuffer>] => e[1] !== undefined);
/**
 * Every name the index manages as its own attachment: a rebuild replaces
 * them, and removes one it no longer has -- a rebuild without search drops a
 * stale search file rather than leave it describing another build.
 */
export const OWNED_FILE_NAMES: readonly string[] = [...INDEX_FILE_NAMES, SEARCH_DATA_NAME];
