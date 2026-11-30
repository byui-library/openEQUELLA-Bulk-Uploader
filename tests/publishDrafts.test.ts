import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OeqClient } from '../src/core/client.js';
import { saveManifest } from '../src/core/state.js';
import { OAuthClientCredentials } from '../src/core/auth.js';
import {
  findIndexTarget,
  planPublish,
  publishDrafts,
  readPublishBatch,
  targetsFromRecord,
  type PublishTarget,
} from '../src/core/publishDrafts.js';
import type { BatchRecord } from '../src/core/seriesIndex/batchRecord.js';
import type { Manifest, ManifestEntry } from '../src/core/types.js';
import { startMockServer, type MockServer } from './helpers/mockServer.js';

let mock: MockServer;
let client: OeqClient;

const put = (uuid: string, status: string) =>
  mock.state.collectionItems.push({ uuid, version: 1, status, attachments: [], fields: {} });
const target = (uuid: string): PublishTarget => ({ uuid, version: 1, label: `FQ_${uuid}.pdf`, kind: 'batch' });

beforeEach(async () => {
  mock = await startMockServer();
  client = new OeqClient(mock.url, new OAuthClientCredentials(mock.url, 'good-id', 'secret'));
});
afterEach(async () => {
  await mock.close();
});

describe('planPublish', () => {
  it('sorts each item by its CURRENT status: drafts to submit, published ones skipped, withdrawn ones left alone', async () => {
    put('d1', 'draft');
    put('l1', 'live');
    put('m1', 'moderating');
    put('x1', 'deleted');
    put('a1', 'archived');
    const plan = await planPublish(client, ['d1', 'l1', 'm1', 'x1', 'a1', 'gone'].map(target));
    expect(plan.drafts.map((t) => t.uuid)).toEqual(['d1']);
    expect(plan.already.map((t) => t.uuid)).toEqual(['l1', 'm1']);
    expect(plan.leftAlone.map((t) => t.uuid)).toEqual(['x1', 'a1']);
    // Kept apart: an unread item is a failure, never "nothing to publish".
    expect(plan.unreadable.map((t) => t.uuid)).toEqual(['gone']);
    expect(plan.unreadable[0]!.status).toMatch(/^could not be read/);
    // Reading changes nothing.
    expect(mock.state.submits).toEqual([]);
  });
});

describe('publishDrafts', () => {
  it('submits each draft and reports what it is afterwards', async () => {
    put('d1', 'draft');
    put('d2', 'draft');
    const outcome = await publishDrafts(client, [target('d1'), target('d2')]);
    expect(outcome.live.map((t) => t.uuid)).toEqual(['d1', 'd2']);
    expect(outcome.moderating).toEqual([]);
    expect(outcome.notPublished).toEqual([]);
    expect(mock.state.submits.map((s) => s.uuid)).toEqual(['d1', 'd2']);
  });

  it('says so when the collection sent them to moderation instead', async () => {
    put('d1', 'draft');
    mock.state.submitBecomes = 'moderating';
    const outcome = await publishDrafts(client, [target('d1')]);
    expect(outcome.live).toEqual([]);
    expect(outcome.moderating.map((t) => t.uuid)).toEqual(['d1']);
  });

  it('names a failed submit with its reason and goes on to the next item', async () => {
    put('d1', 'draft');
    put('d2', 'draft');
    mock.state.failSubmitFor.add('d1');
    const outcome = await publishDrafts(client, [target('d1'), target('d2')]);
    expect(outcome.notPublished).toEqual([
      expect.objectContaining({ uuid: 'd1', status: 'draft', error: expect.stringMatching(/500/) }),
    ]);
    expect(outcome.live.map((t) => t.uuid)).toEqual(['d2']);
  });

  it('believes the status read back, not the submit: a submit that left a draft is not published', async () => {
    put('d1', 'draft');
    mock.state.submitBecomes = 'draft';
    const outcome = await publishDrafts(client, [target('d1')]);
    expect(outcome.live).toEqual([]);
    expect(outcome.notPublished).toEqual([expect.objectContaining({ uuid: 'd1', status: 'draft' })]);
  });
});

describe('the end to end rule: a withdrawn item is never submitted', () => {
  it('plans, then publishes only the drafts', async () => {
    put('d1', 'draft');
    put('x1', 'deleted');
    const plan = await planPublish(client, [target('d1'), target('x1')]);
    await publishDrafts(client, plan.drafts);
    expect(mock.state.submits.map((s) => s.uuid)).toEqual(['d1']);
  });
});

describe('targets', () => {
  it("from a batch record: every item, by its row label", () => {
    const record = {
      kind: 'oeq-batch-record',
      version: 1,
      savedAt: '',
      baseUrl: 'https://oeq.example.edu',
      collectionUuid: 'c1',
      items: [{ row: 2, uuid: 'u1', version: 3, title: 'T', label: 'FQ_1971_Vol1 (2 files)', state: 'draft', files: [] }],
      leftOut: [],
    } satisfies BatchRecord;
    expect(targetsFromRecord(record)).toEqual([{ uuid: 'u1', version: 3, label: 'FQ_1971_Vol1 (2 files)', kind: 'batch' }]);
  });

  it("from a job file: the batch record's own rule for what the batch created", async () => {
    const dir = await mkdtemp(join(tmpdir(), 'oeq-publish-batch-'));
    try {
      const entry = (over: Partial<ManifestEntry>): ManifestEntry => ({
        rowNumber: 2,
        source: 'FQ_1971_Vol1_No1.pdf',
        files: [{ path: 'C:/b/FQ_1971_Vol1_No1.pdf', name: 'FQ_1971_Vol1_No1.pdf' }],
        metadata: {},
        status: 'pending',
        attempts: 0,
        ...over,
      });
      const manifest: Manifest = {
        version: 2,
        createdAt: '2026-11-20T08:00:00.000Z',
        baseUrl: 'https://oeq.example.edu',
        collectionUuid: 'c1',
        schemaUuid: 's1',
        itemState: 'draft',
        attachmentColumn: 'attachment name',
        warnings: [],
        entries: [
          entry({ status: 'created', itemUuid: 'u1', itemVersion: 1, attachmentUuids: ['a'] }),
          entry({ rowNumber: 3, status: 'failed' }),
          // An item that kept fewer files than were sent: not in the batch, stays a draft to check by hand.
          entry({
            rowNumber: 4,
            status: 'incomplete',
            itemUuid: 'u4',
            itemVersion: 1,
            files: [
              { path: 'C:/b/x1.pdf', name: 'x1.pdf' },
              { path: 'C:/b/x2.pdf', name: 'x2.pdf' },
            ],
            attachmentUuids: ['b'],
          }),
        ],
      };
      const path = join(dir, 'job.json');
      await saveManifest(path, manifest);
      const site = { baseUrl: 'https://oeq.example.edu/', configuredCollectionUuid: 'c1', configuredSchemaUuid: 's-cfg' };
      expect(await readPublishBatch({ manifest: path }, site)).toEqual({
        targets: [{ uuid: 'u1', version: 1, label: 'FQ_1971_Vol1_No1.pdf', kind: 'batch' }],
        collectionUuid: 'c1',
        fallbackSchemaUuid: 's-cfg',
      });
      // Another site: refused, with publishing's own reason.
      await expect(
        readPublishBatch({ manifest: path }, { ...site, baseUrl: 'https://oeq-test.example.edu' }),
      ).rejects.toThrow(/job file was made on a different site.*its items are not on this site/);
      // The configured schema is lent only to the configured collection.
      expect((await readPublishBatch({ manifest: path }, { ...site, configuredCollectionUuid: 'other' })).fallbackSchemaUuid).toBe('');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('findIndexTarget', () => {
  const profile = {
    index: {
      columns: [
        { path: 'DC/title', value: 'Fernbrook Quarterly: an index' },
        { path: 'DC/description', value: 'Every volume.' },
        { path: 'DC/identifier', value: 'FQ_index' },
      ],
    },
  } as unknown as Parameters<typeof findIndexTarget>[2];
  const schema = {
    titleHeader: 'DC/title',
    descriptionHeader: 'DC/description',
    paths: new Set(['DC/title', 'DC/description', 'DC/identifier']),
  };
  const finding = (...statuses: string[]) => ({
    asked: [] as string[],
    async findByField(_c: string, path: string, value: string) {
      this.asked.push(`${path}=${value}`);
      return statuses.map((status, i) => ({ uuid: `idx${i}`, version: 2, status, name: `idx${i}`, attachments: [] }));
    },
  });

  it("finds the index item by the template's identifier", async () => {
    const client = finding('draft');
    expect(await findIndexTarget(client, 'c1', profile, schema)).toEqual({
      uuid: 'idx0',
      version: 2,
      label: 'the series index item',
      kind: 'index',
    });
    expect(client.asked).toEqual(['DC/identifier=FQ_index']);
  });

  it('is null when there is none, or only a deleted one', async () => {
    expect(await findIndexTarget(finding(), 'c1', profile, schema)).toBeNull();
    expect(await findIndexTarget(finding('deleted'), 'c1', profile, schema)).toBeNull();
  });

  it('refuses two, rather than publish a guess', async () => {
    await expect(findIndexTarget(finding('draft', 'draft'), 'c1', profile, schema)).rejects.toThrow(/2 items carry/);
  });

  it('refuses a template with no index section', async () => {
    await expect(findIndexTarget(finding('draft'), 'c1', {}, schema)).rejects.toThrow(/no index section/);
  });
});
