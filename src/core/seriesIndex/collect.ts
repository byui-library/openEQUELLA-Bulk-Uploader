// src/core/seriesIndex/collect.ts
import { nameReader, resolveLabels, type NameRead } from '../extract/sequenceChecks.js';
import type { SequenceLabels } from '../extract/types.js';
import { instanceEndpoint } from '../instanceUrl.js';
import type { HeldBack, IndexHit, IndexVolume, LeftOut, SeriesIndex } from './types.js';
import { NOT_IN_SERIES_SHOWN } from './words.js';

/**
 * Search hits -> the series' volumes. PURE.
 *
 * NEVER GUESSES. Two items claiming one volume, or one item whose files name
 * two, is HELD BACK and named: nothing here can know which copy is right, and
 * a page offering both -- or a silently chosen one -- is worse than a gap a
 * person can see. An item no pattern fits is LISTED as not in the series.
 *
 * Draft and live are listed alike (operator, 2026-11-18): an item's links do
 * not change with its state -- and so are items awaiting moderation
 * (`moderating`, `review`), which are on their way to live, not withdrawn.
 * Only a WITHDRAWN item (`deleted`, `archived`, `suspended`, `rejected`, or
 * any status not listed here) is left out, saying so.
 */

export interface IndexRule {
  /** The template's `checks.sequence.patterns` -- each has {part}. */
  patterns: readonly string[];
  /** The template's `index.groupPatterns` -- tried after `patterns`. */
  groupPatterns?: readonly string[];
  labels?: Partial<SequenceLabels>;
}

const LISTED = new Set(['live', 'draft', 'moderating', 'review']);

/** Not withdrawn. `showall=true` returns deleted items too (content-test, 2026-11-18). */
export const isListed = (status: string): boolean => LISTED.has(status);

/** The item, at whatever its latest version is (`/items/{uuid}/0/`, checked live 2026-11-17). */
export function itemUrl(base: string, uuid: string): string {
  return instanceEndpoint(base, `items/${encodeURIComponent(uuid)}/0/`).href;
}

/** One of its files, at the latest version. */
export function fileUrl(base: string, uuid: string, filename: string): string {
  return instanceEndpoint(base, `items/${encodeURIComponent(uuid)}/0/${encodeURIComponent(filename)}`).href;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const stem = (filename: string) => filename.replace(/\.[^.]+$/, '');
const isRun = (parts: number[]) => parts.every((p, i) => i === 0 || p === parts[i - 1]! + 1);

type Read = NameRead | null;

/**
 * "Issue 2 (1972)", "Issues 2–3", or the file's stem when it states no part.
 * `whole` -- the item's ONLY file, naming its volume and no part -- reads
 * "Complete volume (1988)" (operator, 2026-11-18): Snake River Echoes 17-20
 * are one PDF each. An unnumbered file BESIDE numbered issues keeps its stem,
 * since it is a supplement, not the volume.
 */
export function issueLabel(read: Read, filename: string, labels: SequenceLabels, whole = false): string {
  const years =
    read?.years ? ` (${read.years.from === read.years.to ? read.years.from : `${read.years.from}–${read.years.to}`})` : '';
  if (whole && read && read.parts.length === 0 && read.group !== null) return `Complete ${labels.group}${years}`;
  if (!read || read.parts.length === 0) return stem(filename);
  const parts = read.parts;
  const numbers =
    parts.length === 1 ? `${parts[0]}` : isRun(parts) ? `${parts[0]}–${parts[parts.length - 1]}` : parts.join(', ');
  const word = capital(parts.length === 1 ? labels.part : labels.parts);
  return `${word} ${numbers}${years}`;
}

export function collectIndex(hits: readonly IndexHit[], rule: IndexRule, base: string): SeriesIndex {
  const labels = resolveLabels(rule.labels);
  const readName = nameReader([...rule.patterns, ...(rule.groupPatterns ?? [])]);
  const notInSeries: LeftOut[] = [];
  const heldBack: HeldBack[] = [];
  const byGroup = new Map<number, { hit: IndexHit; reads: Read[] }[]>();
  /** Every group listed or held back -- what is NOT a gap. */
  const present = new Set<number>();
  // Listings only. A volume's heading never uses `label`: it falls back to "Volume N".
  const nameOf = (hit: IndexHit) => hit.name?.trim() || hit.label?.trim() || hit.uuid;

  for (const hit of hits) {
    if (!isListed(hit.status)) {
      notInSeries.push({ uuid: hit.uuid, name: nameOf(hit), reason: `its status is ${hit.status}` });
      continue;
    }
    const reads = hit.files.map((f) => readName(f.filename));
    const groups = [...new Set(reads.flatMap((r) => (r && r.group !== null ? [r.group] : [])))].sort(
      (a, b) => a - b,
    );
    if (groups.length === 0) {
      notInSeries.push({
        uuid: hit.uuid,
        name: nameOf(hit),
        reason: "none of its files fits the template's file-name patterns",
      });
      continue;
    }
    if (groups.length > 1) {
      for (const g of groups) present.add(g);
      heldBack.push({
        group: null,
        reason: `its files name more than one ${labels.group}: ${groups.join(', ')}`,
        items: [{ uuid: hit.uuid, name: nameOf(hit) }],
      });
      continue;
    }
    const group = groups[0]!;
    const claims = byGroup.get(group);
    if (claims) claims.push({ hit, reads });
    else byGroup.set(group, [{ hit, reads }]);
  }

  const volumes: IndexVolume[] = [];
  for (const group of [...byGroup.keys()].sort((a, b) => a - b)) {
    const claims = byGroup.get(group)!;
    if (claims.length > 1) {
      heldBack.push({
        group,
        reason: `${claims.length} items claim ${labels.group} ${group}`,
        items: claims.map((c) => ({ uuid: c.hit.uuid, name: nameOf(c.hit) })),
      });
      continue;
    }
    const { hit, reads } = claims[0]!;
    volumes.push({
      group,
      heading: hit.name?.trim() || `${capital(labels.group)} ${group}`,
      itemUrl: itemUrl(base, hit.uuid),
      uuid: hit.uuid,
      version: hit.version,
      status: hit.status,
      issues: hit.files.map((f, i) => ({
        label: issueLabel(reads[i] ?? null, f.filename, labels, hit.files.length === 1),
        url: fileUrl(base, hit.uuid, f.filename),
        file: f.filename,
        years: reads[i]?.years ?? null,
      })),
    });
  }
  for (const group of byGroup.keys()) present.add(group);
  return { volumes, heldBack, notInSeries, ...gaps(present) };
}

/**
 * The whole numbers strictly between the lowest and highest present group
 * that are not present: the first `NOT_IN_SERIES_SHOWN` of them, and how many
 * there are. A volume that exists only as a withdrawn item is a gap like any
 * other: the page silently lacks it, so the operator is told.
 *
 * NEVER WALKS THE SPAN. One stray group (`Vol2147483647`) would otherwise
 * loop for billions of steps in the main process; the count is arithmetic,
 * and the list stops at the cap.
 */
function gaps(present: ReadonlySet<number>): { missing: number[]; missingCount: number } {
  const sorted = [...present].sort((a, b) => a - b);
  const missing: number[] = [];
  let missingCount = 0;
  for (let i = 1; i < sorted.length; i++) {
    const low = sorted[i - 1]!;
    const high = sorted[i]!;
    missingCount += high - low - 1;
    for (let n = low + 1; n < high && missing.length < NOT_IN_SERIES_SHOWN; n++) missing.push(n);
  }
  return { missing, missingCount };
}
