// src/cli/publish.ts
import { createInterface } from 'node:readline/promises';
import { loadConfig, createAuthProvider } from '../core/config.js';
import { OeqClient } from '../core/client.js';
import { assertNotGuest } from '../core/identity.js';
import { ValidationError } from '../core/errors.js';
import { loadProfile } from '../core/extract/profile.js';
import { planBatch, publishDrafts, readPublishBatch } from '../core/publishDrafts.js';
import { DECLINED, publishQuestion, publishReport } from '../core/publishWords.js';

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
  const batch = await readPublishBatch(flags.records !== null ? { records: flags.records } : { manifest: flags.manifest! }, {
    baseUrl: cfg.baseUrl,
    configuredCollectionUuid: cfg.collectionUuid,
    configuredSchemaUuid: cfg.schemaUuid,
  });
  const client = new OeqClient(cfg.baseUrl, createAuthProvider(cfg, env));
  assertNotGuest(await client.currentUser(), "Run `oeq-upload login` first.");

  const template = o.template !== undefined ? await loadProfile(o.template) : undefined;
  const plan = await planBatch(client, batch, template);

  let outcome = null;
  if (plan.drafts.length > 0) {
    const agreed = o.yes === true ? true : await (deps.confirm ?? askOnTerminal)(publishQuestion(cfg.baseUrl, plan));
    if (!agreed) {
      console.log(DECLINED);
      return 0;
    }
    outcome = await publishDrafts(client, plan.drafts);
  }
  const report = publishReport(plan, outcome);
  for (const line of report.lines) (line.failure ? console.error : console.log)(line.text);
  return report.failed ? 1 : 0;
}
