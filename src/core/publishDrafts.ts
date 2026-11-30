// src/core/publishDrafts.ts
import type { OeqClient } from './client.js';
import { describeReason } from './errorReason.js';
import { ValidationError } from './errors.js';
import type { Profile } from './extract/types.js';
import type { BatchRecord } from './seriesIndex/batchRecord.js';
import { findExistingIndex, type IndexClient } from './seriesIndex/publish.js';
import { indexRecord, type IndexSchema } from './seriesIndex/record.js';
import { rowLabel, type Manifest } from './types.js';

/**
 * Publish the drafts ONE UPLOAD created -- the items its batch record or
 * manifest lists, and nothing a search turns up.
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
}

export type StatusedTarget = PublishTarget & { status: string };

export interface PublishPlan {
  /** Current drafts: these are submitted. */
  drafts: PublishTarget[];
  /** Live, or on their way (moderating, review): skipped. */
  already: StatusedTarget[];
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

const PUBLISHED = new Set(['live', 'moderating', 'review']);
const IN_MODERATION = new Set(['moderating', 'review']);

export function targetsFromRecord(record: BatchRecord): PublishTarget[] {
  return record.items.map((i) => ({ uuid: i.uuid, version: i.version, label: i.label }));
}

/** Only the rows that created an item; the rest have nothing to publish. */
export function targetsFromManifest(manifest: Manifest): PublishTarget[] {
  return manifest.entries.flatMap((e) =>
    e.itemUuid ? [{ uuid: e.itemUuid, version: e.itemVersion ?? 1, label: rowLabel(e) }] : [],
  );
}

export const INDEX_ITEM_LABEL = 'the series index item';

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
  if (existing.kind === 'one') return { uuid: existing.uuid, version: existing.version, label: INDEX_ITEM_LABEL };
  if (existing.kind === 'many') {
    throw new ValidationError(
      `${existing.items.length} items carry this series index's identifier ` +
        `(${existing.items.map((i) => i.name).join(', ')}), so which one to publish is a guess. ` +
        'Remove the extra ones in openEQUELLA first.',
    );
  }
  return null;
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
    else if (PUBLISHED.has(status)) plan.already.push({ ...t, status });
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
