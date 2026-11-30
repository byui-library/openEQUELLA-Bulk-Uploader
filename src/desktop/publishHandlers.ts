// src/desktop/publishHandlers.ts
import { randomUUID } from 'node:crypto';
import type { IpcMain } from 'electron';
import { CHANNELS, type OeqApi, type PublishPreview, type PublishRunResult } from './ipc.js';
import type { OeqClient } from '../core/client.js';
import { assertNotGuest } from '../core/identity.js';
import { ValidationError } from '../core/errors.js';
import { sameSite } from '../core/instanceUrl.js';
import { loadManifest } from '../core/state.js';
import { loadTemplate } from '../core/extract/templates.js';
import { readBatchRecordsFor } from '../core/seriesIndex/batchRecord.js';
import { resolveIndexSchema } from '../core/seriesIndex/build.js';
import {
  findIndexTarget,
  planPublish,
  publishDrafts,
  targetsFromManifest,
  targetsFromRecord,
  type PublishPlan,
  type PublishTarget,
} from '../core/publishDrafts.js';
import { publishQuestion, publishReport } from '../core/publishWords.js';

/**
 * Publishing a batch's drafts, main-process side. Like the index build, the
 * PLAN STAYS HERE, held by id: the run submits exactly the drafts the operator
 * was asked about, never a fresh reading of a file that may have changed.
 * The session is NOT held -- the run connects afresh and checks it is not the
 * guest, because an expired session is answered as the guest, never a 401.
 */

export interface PublishConnection {
  client: Pick<OeqClient, 'currentUser' | 'getItemStatus' | 'submitItem' | 'findByField' | 'getCollection' | 'getSchema'>;
  baseUrl: string;
  /** The schema Setup read for this site, used for `setupCollectionUuid` only. */
  fallbackSchemaUuid: string;
  setupCollectionUuid: string;
}

export interface PublishHandlerDeps {
  templatesDir?: string;
  connect(instanceId: string): Promise<PublishConnection>;
  newId?: () => string;
}

export function createPublishHandlers(deps: PublishHandlerDeps) {
  const newId = deps.newId ?? randomUUID;
  let held: { id: string; instanceId: string; plan: PublishPlan } | null = null;

  return {
    async preview(args: Parameters<OeqApi['publishPreview']>[0]): Promise<PublishPreview> {
      held = null;
      const connection = await deps.connect(args.instanceId);
      // The batch is read and its site checked BEFORE anything is asked of the server.
      let targets: PublishTarget[];
      let collectionUuid: string;
      if ('recordPaths' in args.source) {
        const record = await readBatchRecordsFor(args.source.recordPaths, connection.baseUrl);
        targets = targetsFromRecord(record);
        collectionUuid = record.collectionUuid;
      } else {
        const manifest = await loadManifest(args.source.manifestPath);
        if (!sameSite(manifest.baseUrl, connection.baseUrl)) {
          throw new ValidationError(
            `That batch was uploaded to a different site (${manifest.baseUrl}), not this one (${connection.baseUrl}).`,
          );
        }
        targets = targetsFromManifest(manifest);
        collectionUuid = manifest.collectionUuid;
      }
      const { client } = connection;
      assertNotGuest(await client.currentUser(), 'Sign in to this site again, then publish.');

      let indexUuid: string | null = null;
      if (args.templateId !== undefined) {
        const profile = await loadTemplate(args.templateId, deps.templatesDir);
        const fallback = collectionUuid === connection.setupCollectionUuid ? connection.fallbackSchemaUuid : '';
        const schema = await resolveIndexSchema(client, collectionUuid, fallback);
        const index = await findIndexTarget(client, collectionUuid, profile, schema);
        if (index !== null && !targets.some((t) => t.uuid === index.uuid)) {
          targets = [...targets, index];
          indexUuid = index.uuid;
        }
      }

      const plan = await planPublish(client, targets);
      const id = newId();
      held = { id, instanceId: args.instanceId, plan };
      const includesIndex = plan.drafts.some((t) => t.uuid === indexUuid);
      return {
        publishId: id,
        drafts: plan.drafts.length,
        already: plan.already.length,
        leftAlone: plan.leftAlone.map((t) => ({ label: t.label, status: t.status })),
        includesIndex,
        question:
          plan.drafts.length === 0
            ? null
            : publishQuestion({
                site: args.siteName,
                drafts: plan.drafts,
                already: plan.already,
                leftAlone: plan.leftAlone,
                indexItem: includesIndex,
              }),
      };
    },

    async run(args: Parameters<OeqApi['publishRun']>[0]): Promise<PublishRunResult> {
      if (held === null || held.id !== args.publishId) {
        throw new ValidationError('That check is no longer current. Check the batch again, then publish.');
      }
      const { instanceId, plan } = held;
      // Spent: a second click must not submit the same plan twice.
      held = null;
      const connection = await deps.connect(instanceId);
      assertNotGuest(await connection.client.currentUser(), 'Sign in to this site again, then publish.');
      const outcome = await publishDrafts(connection.client, plan.drafts);
      return { lines: publishReport(outcome), failed: outcome.notPublished.length > 0 };
    },
  };
}

export function registerPublishHandlers(ipcMain: IpcMain, deps: PublishHandlerDeps): void {
  const h = createPublishHandlers(deps);
  ipcMain.handle(CHANNELS.publishPreview, (_e, args: Parameters<OeqApi['publishPreview']>[0]) => h.preview(args));
  ipcMain.handle(CHANNELS.publishRun, (_e, args: Parameters<OeqApi['publishRun']>[0]) => h.run(args));
}
