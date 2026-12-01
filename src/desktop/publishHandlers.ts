// src/desktop/publishHandlers.ts
import { randomUUID } from 'node:crypto';
import type { IpcMain } from 'electron';
import { CHANNELS, type OeqApi, type PublishPreview, type PublishRunResult } from './ipc.js';
import type { OeqClient } from '../core/client.js';
import { assertNotGuest } from '../core/identity.js';
import { ValidationError } from '../core/errors.js';
import { loadTemplate } from '../core/extract/templates.js';
import { planBatch, publishDrafts, readPublishBatch, type PublishPlan } from '../core/publishDrafts.js';
import { publishQuestion, publishReport } from '../core/publishWords.js';

/**
 * Publishing a batch's drafts, main-process side -- the same core flow as the
 * CLI (`readPublishBatch`, `planBatch`, `publishDrafts`). Like the index
 * build, the PLAN STAYS HERE, held by id: the run submits exactly the drafts
 * the operator was asked about. The session is NOT held -- the run connects
 * afresh and checks it is not the guest, because an expired session is
 * answered as the guest, never a 401.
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

const texts = (r: ReturnType<typeof publishReport>): PublishRunResult => ({
  lines: r.lines.map((l) => l.text),
  failed: r.failed,
});

export function createPublishHandlers(deps: PublishHandlerDeps) {
  const newId = deps.newId ?? randomUUID;
  let held: { id: string; instanceId: string; plan: PublishPlan } | null = null;

  return {
    async preview(args: Parameters<OeqApi['publishPreview']>[0]): Promise<PublishPreview> {
      held = null;
      // Connecting builds a client and asks nothing; the batch is read and its
      // site checked against this connection's address BEFORE any request.
      const connection = await deps.connect(args.instanceId);
      const batch = await readPublishBatch(
        'recordPaths' in args.source ? { records: args.source.recordPaths } : { manifest: args.source.manifestPath },
        {
          baseUrl: connection.baseUrl,
          configuredCollectionUuid: connection.setupCollectionUuid,
          configuredSchemaUuid: connection.fallbackSchemaUuid,
        },
      );
      const { client } = connection;
      assertNotGuest(await client.currentUser(), 'Sign in to this site again, then publish.');
      const template = args.templateId !== undefined ? await loadTemplate(args.templateId, deps.templatesDir) : undefined;
      const plan = await planBatch(client, batch, template);
      if (plan.drafts.length === 0) return { kind: 'nothing', ...texts(publishReport(plan, null)) };
      const id = newId();
      held = { id, instanceId: args.instanceId, plan };
      return { kind: 'ask', publishId: id, question: publishQuestion(args.siteName, plan) };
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
      return texts(publishReport(plan, await publishDrafts(connection.client, plan.drafts)));
    },
  };
}

export function registerPublishHandlers(ipcMain: IpcMain, deps: PublishHandlerDeps): void {
  const h = createPublishHandlers(deps);
  ipcMain.handle(CHANNELS.publishPreview, (_e, args: Parameters<OeqApi['publishPreview']>[0]) => h.preview(args));
  ipcMain.handle(CHANNELS.publishRun, (_e, args: Parameters<OeqApi['publishRun']>[0]) => h.run(args));
}
