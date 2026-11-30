// src/cli/publish.ts
import { createInterface } from 'node:readline/promises';
import { loadConfig, createAuthProvider } from '../core/config.js';
import { OeqClient } from '../core/client.js';
import { assertNotGuest } from '../core/identity.js';
import { ValidationError } from '../core/errors.js';
import { sameSite } from '../core/instanceUrl.js';
import { loadManifest } from '../core/state.js';
import { loadProfile } from '../core/extract/profile.js';
import { readBatchRecordsFor } from '../core/seriesIndex/batchRecord.js';
import { resolveIndexSchema } from '../core/seriesIndex/build.js';
import {
  findIndexTarget,
  planPublish,
  publishDrafts,
  targetsFromManifest,
  targetsFromRecord,
  type PublishTarget,
} from '../core/publishDrafts.js';
import { publishQuestion, publishReport } from '../core/publishWords.js';

type Env = Record<string, string | undefined>;

export interface PublishCliOptions {
  /** Batch records written by `run --index-record`: the route for a past batch. */
  fromRecord?: string[];
  /** A run's manifest (job file). */
  manifest?: string;
  /** A template with an `index` section: also offer the series index item. */
  template?: string;
  /** Publish without asking -- for a script that has already decided. */
  yes?: boolean;
}

export interface PublishDeps {
  /** The y/N prompt. Defaults to the terminal. */
  confirm?: (question: string) => Promise<boolean>;
}

/** Flag rules, checked before any I/O. */
export function checkPublishFlags(o: PublishCliOptions): { records: string[] | null; manifest: string | null } {
  if (o.fromRecord !== undefined && o.fromRecord.length === 0) {
    throw new ValidationError('--from-record needs at least one batch record file.');
  }
  if ((o.fromRecord === undefined) === (o.manifest === undefined)) {
    throw new ValidationError(
      'Say which batch to publish: exactly one of --from-record or --manifest. Nothing is published by searching.',
    );
  }
  return { records: o.fromRecord ?? null, manifest: o.manifest ?? null };
}

async function askOnTerminal(question: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await rl.question(`${question}\nPublish? [y/N] `)).trim());
  } finally {
    rl.close();
  }
}

/**
 * Publish the drafts ONE batch created. The record or manifest is checked
 * against the configured site before anything is sent; then every item's
 * current status is read, the one question is asked, the drafts are
 * submitted, and what each IS afterwards is reported. Exit 1 when any draft
 * was not published.
 */
export async function publishAction(o: PublishCliOptions, env: Env = process.env, deps: PublishDeps = {}): Promise<number> {
  const flags = checkPublishFlags(o);
  const cfg = loadConfig(env);

  // Before signing in: a batch of another site is refused without a request.
  let targets: PublishTarget[];
  let collectionUuid: string;
  if (flags.records !== null) {
    const record = await readBatchRecordsFor(flags.records, cfg.baseUrl);
    targets = targetsFromRecord(record);
    collectionUuid = record.collectionUuid;
  } else {
    const manifest = await loadManifest(flags.manifest!);
    if (!sameSite(manifest.baseUrl, cfg.baseUrl)) {
      throw new ValidationError(
        `The job file was made on a different site (${manifest.baseUrl}) from the one in use here (${cfg.baseUrl}). ` +
          'Refusing: its items are not on this site.',
      );
    }
    targets = targetsFromManifest(manifest);
    collectionUuid = manifest.collectionUuid;
  }

  const client = new OeqClient(cfg.baseUrl, createAuthProvider(cfg, env));
  assertNotGuest(await client.currentUser(), 'Run `oeq-upload login` first.');

  let indexUuid: string | null = null;
  if (o.template !== undefined) {
    const profile = await loadProfile(o.template);
    // OEQ_SCHEMA_UUID describes the CONFIGURED collection; it is never lent to another one.
    const fallback = collectionUuid === cfg.collectionUuid ? cfg.schemaUuid : '';
    const schema = await resolveIndexSchema(client, collectionUuid, fallback);
    const index = await findIndexTarget(client, collectionUuid, profile, schema);
    if (index !== null && !targets.some((t) => t.uuid === index.uuid)) {
      targets = [...targets, index];
      indexUuid = index.uuid;
    }
  }

  const plan = await planPublish(client, targets);
  // Named in the question only when it is itself a draft about to be published.
  const includesIndex = plan.drafts.some((t) => t.uuid === indexUuid);
  if (plan.drafts.length === 0) {
    console.log(
      `No drafts to publish: ${plan.already.length} already published, ${plan.leftAlone.length} left alone` +
        (plan.leftAlone.length > 0 ? ` (${plan.leftAlone.map((t) => `${t.label}: ${t.status}`).join('; ')})` : '') +
        '.',
    );
    return 0;
  }

  const question = publishQuestion({
    site: cfg.baseUrl,
    drafts: plan.drafts,
    already: plan.already,
    leftAlone: plan.leftAlone,
    indexItem: includesIndex,
  });
  const agreed = o.yes === true ? true : await (deps.confirm ?? askOnTerminal)(question);
  if (!agreed) {
    console.log('Nothing was published.');
    return 0;
  }

  const outcome = await publishDrafts(client, plan.drafts);
  const lines = publishReport(outcome);
  const failed = outcome.notPublished.length > 0;
  for (const line of lines) (failed && line.startsWith('Not published') ? console.error : console.log)(line);
  return failed ? 1 : 0;
}
