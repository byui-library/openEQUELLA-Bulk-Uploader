// src/core/publishDrafts.ts
import type { CollectionSummary, OeqClient } from './client.js';
import type { SchemaInfo } from './discovery.js';
import { describeReason } from './errorReason.js';
import { ValidationError } from './errors.js';
import type { Profile } from './extract/types.js';
import { loadManifest } from './state.js';
import { assertSameSite, readBatchRecordsFor, recordFromManifest, type BatchRecord } from './seriesIndex/batchRecord.js';
import { resolveIndexSchema, type SourceSite } from './seriesIndex/build.js';
import { findExistingIndex, type IndexClient } from './seriesIndex/publish.js';
import { indexRecord, type IndexSchema } from './seriesIndex/record.js';

/**
 * Publish the drafts ONE UPLOAD created -- the items its batch record or
 * manifest lists, and nothing a search turns up. ONE flow for the CLI and the
 * desktop: `readPublishBatch` (no request), then `planBatch` (reads), then
 * `publishDrafts` (submits). The surfaces only ask the question and print.
 *
 * A draft is SUBMITTED (`client.submitItem`). In a collection with no
 * moderation workflow it goes live; in one with a workflow it goes into
 * moderation. Which happened is READ BACK, never assumed: an item is reported
 * as what openEQUELLA says it is afterwards.
 *
 * Statuses come from openEQUELLA, never from the record. A record says what an
 * item was when it was created; a volume deleted since must not be revived by
 * a publish, so only a CURRENT draft is submitted, and anything withdrawn
 * (deleted, archived, suspended, rejected) or unreadable is left alone and
 * named.
 */

export interface PublishTarget {
  uuid: string;
  version: number;
  /** How the operator knows it: a row label, or "the series index item". */
  label: string;
  /** One of the batch's items, or the series index item (found by a template). */
  kind: 'batch' | 'index';
}

export type StatusedTarget = PublishTarget & { status: string };

export interface PublishPlan {
  /** Current drafts: these are submitted. */
  drafts: PublishTarget[];
  /** Live, or on their way (moderating, review): skipped. */
  already: PublishTarget[];
  /** Withdrawn (deleted, archived, ...): never touched. */
  leftAlone: StatusedTarget[];
  /**
   * Could not be read: never touched, and ALWAYS A FAILURE. Kept apart from
   * `leftAlone` because "nothing to publish" said over items nobody looked at
   * is a check reporting success without running -- an expired session or a
   * 403 on every item would otherwise read as a batch already handled.
   */
  unreadable: StatusedTarget[];
}

export interface PublishOutcome {
  live: PublishTarget[];
  /** In moderation (`moderating` or `review`) after the submit. */
  moderating: PublishTarget[];
  /** Anything else afterwards, with the submit's error when it failed. */
  notPublished: (StatusedTarget & { error?: string })[];
}

/** Which batch: batch records (a past batch), or a run's job file. */
export type PublishSourceChoice = { records: readonly string[] } | { manifest: string };

export interface PublishBatch {
  targets: PublishTarget[];
  collectionUuid: string;
  /** The configured schema, for the configured collection only (as `resolveIndexSource`). */
  fallbackSchemaUuid: string;
}

const PUBLISHED = new Set(['live', 'moderating', 'review']);
const IN_MODERATION = new Set(['moderating', 'review']);
const OTHER_SITE = 'its items are not on this site';

export const INDEX_ITEM_LABEL = 'the series index item';

/**
 * The batch's items. One rule for both sources: a job file is projected
 * through `recordFromManifest`, so the two cannot disagree about what one
 * batch created -- an incomplete item that kept FEWER files than were sent is
 * not in it, and stays a draft to be checked by hand, as the run said.
 */
export function targetsFromRecord(record: BatchRecord): PublishTarget[] {
  return record.items.map((i) => ({ uuid: i.uuid, version: i.version, label: i.label, kind: 'batch' as const }));
}

/**
 * Read the batch and check it was made on this site. Makes NO request, so a
 * batch of another site is refused before anything signs in.
 */
export async function readPublishBatch(choice: PublishSourceChoice, site: SourceSite): Promise<PublishBatch> {
  let record: BatchRecord;
  if ('records' in choice) {
    record = await readBatchRecordsFor(choice.records, site.baseUrl, OTHER_SITE);
  } else {
    const manifest = await loadManifest(choice.manifest);
    assertSameSite('job file', manifest.baseUrl, site.baseUrl, OTHER_SITE);
    record = recordFromManifest(manifest, null);
  }
  const configured = site.configuredCollectionUuid !== '' && record.collectionUuid === site.configuredCollectionUuid;
  return {
    targets: targetsFromRecord(record),
    collectionUuid: record.collectionUuid,
    fallbackSchemaUuid: configured ? site.configuredSchemaUuid : '',
  };
}

/**
 * The series index item, found the way the index build finds it: by the
 * identifier the template's `index` section gives it. It is not in any batch
 * -- it was built afterwards -- so this is the only way to include it.
 *
 * Null when there is none to find. Two items carrying one identifier is
 * refused, as the index upload refuses it: publishing a guess is no better
 * than updating one.
 */
export async function findIndexTarget(
  client: Pick<IndexClient, 'findByField'>,
  collectionUuid: string,
  profile: Pick<Profile, 'index'>,
  schema: IndexSchema,
): Promise<PublishTarget | null> {
  if (profile.index === undefined) {
    throw new ValidationError('This template has no index section, so it names no series index item.');
  }
  const existing = await findExistingIndex(client, collectionUuid, indexRecord(profile.index, schema));
  if (existing.kind === 'one') {
    return { uuid: existing.uuid, version: existing.version, label: INDEX_ITEM_LABEL, kind: 'index' };
  }
  if (existing.kind === 'many') {
    throw new ValidationError(
      `${existing.items.length} items carry this series index's identifier ` +
        `(${existing.items.map((i) => i.name).join(', ')}), so which one to publish is a guess. ` +
        'Remove the extra ones in openEQUELLA first.',
    );
  }
  return null;
}

/**
 * The batch's plan: every target's current status, with the series index item
 * added when a template is given and it is not already one of the batch's.
 * Reads only.
 */
export async function planBatch(
  client: Pick<OeqClient, 'getItemStatus'> &
    Pick<IndexClient, 'findByField'> & {
      getCollection(uuid: string): Promise<CollectionSummary>;
      getSchema(uuid: string): Promise<SchemaInfo>;
    },
  batch: PublishBatch,
  template?: Pick<Profile, 'index'>,
): Promise<PublishPlan> {
  let targets = batch.targets;
  if (template !== undefined) {
    const schema = await resolveIndexSchema(client, batch.collectionUuid, batch.fallbackSchemaUuid);
    const index = await findIndexTarget(client, batch.collectionUuid, template, schema);
    if (index !== null && !targets.some((t) => t.uuid === index.uuid)) targets = [...targets, index];
  }
  return planPublish(client, targets);
}

/** Each target's CURRENT status, read one at a time. Changes nothing. */
export async function planPublish(
  client: Pick<OeqClient, 'getItemStatus'>,
  targets: readonly PublishTarget[],
): Promise<PublishPlan> {
  const plan: PublishPlan = { drafts: [], already: [], leftAlone: [], unreadable: [] };
  for (const t of targets) {
    let status: string;
    try {
      status = await client.getItemStatus(t.uuid, t.version);
    } catch (err) {
      plan.unreadable.push({ ...t, status: `could not be read (${describeReason(err)})` });
      continue;
    }
    if (status === 'draft') plan.drafts.push(t);
    else if (PUBLISHED.has(status)) plan.already.push(t);
    else plan.leftAlone.push({ ...t, status });
  }
  return plan;
}

/**
 * Submit each draft, one at a time, then read it back. A failed submit is
 * recorded and the next item still runs: one refusal must not leave the rest
 * of a batch unpublished with nothing said about which.
 */
export async function publishDrafts(
  client: Pick<OeqClient, 'getItemStatus' | 'submitItem'>,
  drafts: readonly PublishTarget[],
): Promise<PublishOutcome> {
  const outcome: PublishOutcome = { live: [], moderating: [], notPublished: [] };
  for (const t of drafts) {
    let error: string | undefined;
    try {
      await client.submitItem(t.uuid, t.version);
    } catch (err) {
      error = describeReason(err);
    }
    let status: string;
    try {
      status = await client.getItemStatus(t.uuid, t.version);
    } catch (err) {
      status = `could not be read (${describeReason(err)})`;
    }
    if (status === 'live') outcome.live.push(t);
    else if (IN_MODERATION.has(status)) outcome.moderating.push(t);
    else outcome.notPublished.push({ ...t, status, ...(error !== undefined ? { error } : {}) });
  }
  return outcome;
}
