// src/core/seriesIndex/searchData.ts
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describeReason } from '../errorReason.js';
import { readPdf } from '../extract/readers/pdf.js';
import { clutterReason } from '../folderFiles.js';
import type { SequenceLabels } from '../extract/types.js';
import type { SeriesIndex } from './types.js';

/**
 * The series index page's full-text search data, built from the PDFs on the
 * operator's own disk -- nothing is downloaded. Spec:
 * docs/superpowers/specs/2026-11-30-series-search-design.md
 *
 * Files are found by their EXACT attached name anywhere under the folder. A
 * name not found, or found more than once, is NAMED and left out -- never
 * guessed: two copies of an issue may differ, and a search over the wrong one
 * would send a reader to a page that does not say what the snippet claims.
 *
 * Only the volumes the index LISTS are read: held-back, withdrawn and
 * not-in-series items never reach the page. Drafts the index lists are named,
 * because their text would be readable by anyone who can open the page.
 *
 * DETERMINISTIC: series order, a fixed key order, and gzip with MTIME 0
 * (Node's default) -- a rebuild with nothing changed is byte-identical.
 */

/** Under this many characters a page counts as having no text: covers, photographs. */
const MIN_PAGE_CHARS = 20;

export interface SearchReport {
  /** Issues whose text is in the file. */
  issues: number;
  /** Pages with text, in the file. */
  pages: number;
  /** Pages under MIN_PAGE_CHARS, left out. */
  emptyPages: number;
  /** Listed files not found under the folder. */
  missing: string[];
  /** Listed files found more than once under the folder -- left out. */
  duplicated: string[];
  /** "name: reason" for each file that could not be read. */
  unreadable: string[];
  /**
   * Listed volumes that are not live, as "heading (status)": the index lists
   * drafts and items awaiting moderation, and their text would be readable by
   * anyone who can open the page.
   */
  notLiveVolumes: string[];
  /** The gzipped file's size. */
  bytes: number;
}

/**
 * Every PDF under `folder`, by file name. A name found twice maps to two paths.
 * Clutter -- `._x.pdf`, `~$x.pdf`, hidden and system files and folders -- is
 * skipped by the rule every other folder read uses (`folderFiles.ts`), so one
 * folder gives one answer everywhere.
 */
export async function findPdfs(folder: string): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>();
  const walk = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (clutterReason(entry.name) !== null) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile() && /\.pdf$/i.test(entry.name)) found.set(entry.name, [...(found.get(entry.name) ?? []), path]);
    }
  };
  await walk(folder);
  return found;
}

/**
 * OCR's line-end hyphens rejoined -- "irri- gation" -> "irrigation" -- and
 * whitespace collapsed. Only a hyphen followed by SPACE and a lower-case
 * letter: "well-known" has no space, and a capital after a break starts a
 * name, not the rest of a word. NOT before "and", "or", "nor" or "to": that is
 * a suspended hyphen ("pre- and post-war"), and joining it would misquote the
 * page in every snippet.
 */
export function joinHyphenation(text: string): string {
  return text
    .replace(/(\p{L})-\s+(?!(?:and|or|nor|to)\b)(\p{Ll})/gu, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

const readPagesOf = async (path: string): Promise<string[]> => (await readPdf(path)).pages ?? [];

export async function buildSearchData(
  index: SeriesIndex,
  labels: SequenceLabels,
  folder: string,
  readPages: (path: string) => Promise<string[]> = readPagesOf,
): Promise<{ data: Uint8Array<ArrayBuffer>; report: SearchReport }> {
  const pdfs = await findPdfs(folder);
  const report: SearchReport = {
    issues: 0,
    pages: 0,
    emptyPages: 0,
    missing: [],
    duplicated: [],
    unreadable: [],
    notLiveVolumes: index.volumes.filter((v) => v.status !== 'live').map((v) => `${v.heading} (${v.status})`),
    bytes: 0,
  };

  const volumes = index.volumes.map((v) => {
    const years = v.issues.flatMap((i) => (i.years ? [i.years] : []));
    return {
      group: v.group,
      heading: v.heading,
      itemUrl: v.itemUrl,
      years:
        years.length === 0
          ? null
          : { from: Math.min(...years.map((y) => y.from)), to: Math.max(...years.map((y) => y.to)) },
    };
  });
  /** `years`: the issue's own, so the page's year filter works issue by issue. */
  const issues: { volume: number; label: string; fileUrl: string; years: { from: number; to: number } | null }[] = [];
  const pages: { issue: number; page: number; text: string }[] = [];

  for (const [vi, v] of index.volumes.entries()) {
    for (const issue of v.issues) {
      const paths = pdfs.get(issue.file) ?? [];
      if (paths.length === 0) {
        report.missing.push(issue.file);
        continue;
      }
      if (paths.length > 1) {
        report.duplicated.push(issue.file);
        continue;
      }
      let texts: string[];
      try {
        texts = await readPages(paths[0]!);
      } catch (err) {
        report.unreadable.push(`${issue.file}: ${describeReason(err)}`);
        continue;
      }
      const ii = issues.push({ volume: vi, label: issue.label, fileUrl: issue.url, years: issue.years }) - 1;
      report.issues += 1;
      for (const [pi, raw] of texts.entries()) {
        const text = joinHyphenation(raw);
        if (text.length < MIN_PAGE_CHARS) {
          report.emptyPages += 1;
          continue;
        }
        pages.push({ issue: ii, page: pi + 1, text });
        report.pages += 1;
      }
    }
  }

  const json = JSON.stringify({
    version: 1,
    labels: { part: labels.part, parts: labels.parts, group: labels.group, groups: labels.groups },
    volumes,
    issues,
    pages,
  });
  const data = new Uint8Array(gzipSync(Buffer.from(json, 'utf8'), { level: 9 }));
  report.bytes = data.length;
  return { data, report };
}
