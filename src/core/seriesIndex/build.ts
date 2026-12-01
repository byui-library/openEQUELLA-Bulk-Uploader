// src/core/seriesIndex/build.ts
import { escapeWhereValue, type CollectionItem, type CollectionSummary, type OeqClient } from '../client.js';
import { describeReason } from '../errorReason.js';
import type { SchemaInfo } from '../discovery.js';
import { ValidationError } from '../errors.js';
import { resolveLabels } from '../extract/sequenceChecks.js';
import type { Profile, SequenceLabels } from '../extract/types.js';
import { collectIndex } from './collect.js';
import { findExistingIndex, type ExistingIndex, type IndexClient } from './publish.js';
import { indexRecord, type IndexRecord, type IndexSchema } from './record.js';
import { renderIndex } from './render.js';
import { SEARCH_DATA_NAME, type IndexFiles, type IndexHit, type SeriesIndex } from './types.js';
import { buildSearchData, type SearchReport } from './searchData.js';
import { andMore, existingNote, missingNote, NOT_IN_SERIES_SHOWN, notCreatedEntry, notInSeriesEntry, plural } from './words.js';
import { readBatchRecordsFor, recordHits, type BatchRecord, type RecordLeftOut } from './batchRecord.js';

/**
 * ONE build, used by the CLI and the desktop alike, so the preview, the files
 * and the uploaded item are one set of bytes.
 */

export interface IndexBuild {
  collectionUuid: string;
  index: SeriesIndex;
  record: IndexRecord;
  files: IndexFiles;
  existing: ExistingIndex;
  /** The template's own words: "issue"/"issues", "volume"/"volumes". */
  labels: SequenceLabels;
  /** The batch record's rows the run did not create. Always empty for a collection build. */
  notCreated: RecordLeftOut[];
  /** What the full-text search read; null when the build has no search. */
  search: SearchReport | null;
}

/**
 * Where the items come from: a search of the collection (narrowed by the
 * template's `index.titleStartsWith`), or the batch records of the runs that made them
 * -- which makes NO collection search at all (spec section 7).
 */
export type BuildSource = { kind: 'collection' } | { kind: 'record'; record: BatchRecord };

/** What an index is built from: batch records, or a search of one collection. */
export type IndexSourceChoice = { records: readonly string[] } | { collectionUuid: string };

export interface SourceSite {
  baseUrl: string;
  /** The collection the site's own schema was read from ('' when none), and that schema ('' when none). */
  configuredCollectionUuid: string;
  configuredSchemaUuid: string;
}

/**
 * Where an index's items come from -- ONE rule for the CLI and the desktop.
 * Without records, a search of the chosen collection. With them, the records
 * -- combined -- in THEIR collection, and only when they were made on this
 * site (`readBatchRecordsFor`): the index's links are built from this site's
 * address. Makes no request, so a record of another site is refused before
 * anything signs in.
 *
 * `fallbackSchemaUuid` is the configured schema only for the configured
 * collection: a site's collections can use different schemas, and another
 * collection borrowing it would write fields its schema lacks.
 */
export async function resolveIndexSource(
  choice: IndexSourceChoice,
  site: SourceSite,
): Promise<{ collectionUuid: string; source: BuildSource; fallbackSchemaUuid: string }> {
  let collectionUuid: string;
  let source: BuildSource;
  if ('collectionUuid' in choice) {
    collectionUuid = choice.collectionUuid;
    source = { kind: 'collection' };
  } else {
    const record = await readBatchRecordsFor(choice.records, site.baseUrl);
    collectionUuid = record.collectionUuid;
    source = { kind: 'record', record };
  }
  const configured = site.configuredCollectionUuid !== '' && collectionUuid === site.configuredCollectionUuid;
  return { collectionUuid, source, fallbackSchemaUuid: configured ? site.configuredSchemaUuid : '' };
}

export interface BuildArgs {
  client: {
    searchCollection(collectionUuid: string, opts?: { where?: string }): Promise<CollectionItem[]>;
  } & Pick<IndexClient, 'findByField'> &
    Pick<OeqClient, 'getLatestItem'>;
  baseUrl: string;
  collectionUuid: string;
  source: BuildSource;
  profile: Profile;
  schema: IndexSchema;
  /**
   * Add the full-text search, read from the issue PDFs under `folder` on this
   * machine. `readPages` is for tests; it defaults to the PDF reader.
   */
  searchPdfs?: { folder: string; readPages?: (path: string) => Promise<string[]> };
}

const toHit = (item: CollectionItem): IndexHit => ({
  uuid: item.uuid,
  version: item.version,
  status: item.status,
  name: item.name,
  files: item.attachments.filter((a) => a.type === 'file').map((a) => ({ filename: a.filename, uuid: a.uuid })),
});

/**
 * A record's items, each with its CURRENT status from openEQUELLA -- never the
 * state the record says it was created in. Read live 2026-12-01: the Snake
 * River Echoes record said "draft" for all 38 volumes an hour after they were
 * published, so the search preview warned that every one was a draft; and a
 * volume deleted since the run would have been listed, linking to nothing.
 *
 * The LATEST version, and its status (`getLatestItem`): the page links to
 * `/items/{uuid}/0/`, the latest version, and the version a record wrote down
 * is archived as soon as a newer one exists -- its status would be wrong for
 * the listing, and the index-link step would edit the archived copy.
 *
 * A status that cannot be read FAILS THE BUILD, naming every one: a session
 * that expired partway, or a server fault, must not quietly drop volumes
 * and leave an index uploaded over a live one with gaps nobody chose -- the
 * same rule as a collection listing that comes back partial. Read one at a
 * time, as everything else here is.
 */
async function withCurrentStatus(
  client: Pick<OeqClient, 'getLatestItem'>,
  hits: readonly IndexHit[],
): Promise<IndexHit[]> {
  const out: IndexHit[] = [];
  const unread: string[] = [];
  for (const hit of hits) {
    try {
      const latest = await client.getLatestItem(hit.uuid);
      out.push({ ...hit, version: latest.version, status: latest.status });
    } catch (err) {
      unread.push(`${hit.label ?? hit.uuid} (${describeReason(err)})`);
    }
  }
  if (unread.length > 0) {
    throw new ValidationError(
      `openEQUELLA could not say the current status of ${plural(unread.length, 'item', 'items')} ` +
        `in the batch record, so nothing is built: ${unread.join('; ')}. Sign in again and preview again.`,
    );
  }
  return out;
}

export async function buildIndex(args: BuildArgs): Promise<IndexBuild> {
  const { profile } = args;
  if (!profile.index) throw new ValidationError('This template has no "index" section, so it cannot build an index.');
  const sequence = profile.checks?.sequence;
  if (!sequence) throw new ValidationError('This template has no file-name patterns to read volumes and issues with.');
  const prefix = profile.index.titleStartsWith;
  const { source } = args;
  let where: string | undefined;
  if (prefix !== undefined && source.kind === 'collection') {
    // Never fall back to reading everything: the template asked to narrow, and a
    // whole-collection read would list what it meant to leave out.
    if (args.schema.titleHeader === null) {
      throw new ValidationError(
        'The template narrows the index by "titleStartsWith", which needs the schema\'s title field, and ' +
          "this collection's schema declares no name path.",
      );
    }
    where = `/xml/${args.schema.titleHeader} LIKE '${escapeWhereValue(prefix)}%'`;
  }

  const record = indexRecord(profile.index, args.schema);
  // Sequential, never side by side: a lookup that fails must not leave the
  // paginated search below still paging in the background.
  const existing = await findExistingIndex(args.client, args.collectionUuid, record);
  const hits =
    source.kind === 'record'
      ? await withCurrentStatus(args.client, recordHits(source.record))
      : (await args.client.searchCollection(args.collectionUuid, { where })).map(toHit);
  // The index item -- or each of several -- is left out of the listing: it
  // lives in the collection it indexes, and is not "not in the series".
  const self = new Set(
    existing.kind === 'one' ? [existing.uuid] : existing.kind === 'many' ? existing.items.map((i) => i.uuid) : [],
  );
  const notCreated = source.kind === 'record' ? source.record.leftOut : [];
  const index = collectIndex(
    hits.filter((hit) => !self.has(hit.uuid)),
    { patterns: sequence.patterns, groupPatterns: profile.index.groupPatterns, labels: sequence.labels },
    args.baseUrl,
  );
  const labels = resolveLabels(sequence.labels);
  const built = args.searchPdfs
    ? await buildSearchData(index, labels, args.searchPdfs.folder, args.searchPdfs.readPages)
    : null;
  const page = renderIndex(
    index,
    { title: record.title, description: record.description, groups: labels.groups },
    built !== null,
  );
  const files: IndexFiles = built !== null ? { ...page, [SEARCH_DATA_NAME]: built.data } : page;
  return {
    collectionUuid: args.collectionUuid,
    index,
    record,
    files,
    existing,
    labels,
    notCreated,
    search: built?.report ?? null,
  };
}

/** Above this the preview warns: slow on a phone. */
const SEARCH_WARN_BYTES = 10 * 1024 * 1024;

/** One line the preview says about the search, and whether it needs the operator's attention. */
export interface SearchLine {
  text: string;
  /**
   * Something left out of the search, or text the page would make public
   * from a volume that is not live. The desktop shows these as an alert.
   * Decided HERE, with the wording, so a new kind of problem cannot be
   * worded without saying how serious it is.
   */
  alert: boolean;
}

/**
 * What the preview says about the full-text search -- ONE wording, which the
 * CLI prints and the desktop shows. Empty without search.
 */
export function searchLines(b: IndexBuild): SearchLine[] {
  const s = b.search;
  if (s === null) return [];
  const L = b.labels;
  const lines: SearchLine[] = [];
  const say = (text: string, alert = false) => lines.push({ text, alert });
  say(
    `Full-text search: ${plural(s.pages, 'page', 'pages')} from ${plural(s.issues, L.part, L.parts)}, ` +
      `${Math.max(1, Math.round(s.bytes / 1024))} KB.`,
  );
  if (s.emptyPages > 0) {
    say(`${plural(s.emptyPages, 'page', 'pages')} had no text (covers, photographs) and ${s.emptyPages === 1 ? 'is' : 'are'} left out.`);
  }
  if (s.missing.length > 0) say(`Not found in the folder, left out of the search: ${s.missing.join(', ')}.`, true);
  if (s.duplicated.length > 0) {
    say(`Found more than once in the folder, left out of the search: ${s.duplicated.join(', ')}.`, true);
  }
  if (s.unreadable.length > 0) say(`Could not be read, left out of the search: ${s.unreadable.join('; ')}.`, true);
  if (s.notLiveVolumes.length > 0) {
    say(
      `These ${L.groups} are NOT LIVE, and their text would be readable by anyone who can open this page: ` +
        `${s.notLiveVolumes.join(', ')}.`,
      true,
    );
  }
  if (s.bytes > SEARCH_WARN_BYTES) say('The search file is over 10 MB; it may be slow to load on a phone.');
  return lines;
}

/** The collection's schema, else the site's saved one, else a refusal naming both. */
export async function resolveIndexSchema(
  client: { getCollection(uuid: string): Promise<CollectionSummary>; getSchema(uuid: string): Promise<SchemaInfo> },
  collectionUuid: string,
  fallbackSchemaUuid: string,
): Promise<SchemaInfo> {
  const fromCollection = (await client.getCollection(collectionUuid)).schemaUuid ?? '';
  const uuid = fromCollection !== '' ? fromCollection : fallbackSchemaUuid;
  if (uuid === '') {
    throw new ValidationError(
      "openEQUELLA did not say which schema this collection uses, and none is known for it here, so the index's " +
        'title and description fields cannot be found. In the desktop app, choose this collection on Setup; ' +
        'on the command line, set OEQ_SCHEMA_UUID.',
    );
  }
  return client.getSchema(uuid);
}

/** What the preview says, as plain lines -- the CLI prints them; the desktop shows the same facts. */
export function previewLines(b: IndexBuild): string[] {
  const L = b.labels;
  const issues = b.index.volumes.reduce((n, v) => n + v.issues.length, 0);
  const lines = [`${plural(b.index.volumes.length, L.group, L.groups)}, ${plural(issues, L.part, L.parts)}.`];
  const gaps = missingNote(b.index, L);
  if (gaps) lines.push(gaps);
  for (const h of b.index.heldBack) {
    lines.push(`Held back: ${h.reason} -- ${h.items.map((i) => i.name).join(', ')}`);
  }
  const left = b.index.notInSeries;
  if (left.length > 0) {
    const more = andMore(left.length);
    lines.push(
      `Not in the series (${left.length}): ` +
        left.slice(0, NOT_IN_SERIES_SHOWN).map(notInSeriesEntry).join('; ') +
        (more ? `; ${more}` : ''),
    );
  }
  if (b.notCreated.length > 0) {
    lines.push(`Not created by the run (${b.notCreated.length}): ` + b.notCreated.map(notCreatedEntry).join('; '));
  }
  lines.push(...searchLines(b).map((l) => l.text));
  lines.push(existingNote(b.existing).text);
  return lines;
}
