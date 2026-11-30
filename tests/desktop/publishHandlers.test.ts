import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPublishHandlers } from '../../src/desktop/publishHandlers.js';
import { OeqClient } from '../../src/core/client.js';
import { OAuthClientCredentials } from '../../src/core/auth.js';
import { saveManifest, writeJsonAtomic } from '../../src/core/state.js';
import type { BatchRecord } from '../../src/core/seriesIndex/batchRecord.js';
import type { Manifest, ManifestEntry } from '../../src/core/types.js';
import { startMockServer, type MockServer } from '../helpers/mockServer.js';

let mock: MockServer;
let dir: string;
beforeEach(async () => {
  mock = await startMockServer();
  dir = await mkdtemp(join(tmpdir(), 'oeq-publish-h-'));
});
afterEach(async () => {
  await mock.close();
  await rm(dir, { recursive: true, force: true });
});

const put = (uuid: string, status: string) =>
  mock.state.collectionItems.push({ uuid, version: 1, status, attachments: [], fields: {} });
const handlers = () =>
  createPublishHandlers({
    connect: async () => ({
      client: new OeqClient(mock.url, new OAuthClientCredentials(mock.url, 'good-id', 'secret')),
      baseUrl: mock.url,
      fallbackSchemaUuid: '',
      setupCollectionUuid: 'c1',
    }),
    newId: () => 'p1',
  });

const recordFile = async (uuids: string[], baseUrl = mock.url): Promise<string> => {
  const record: BatchRecord = {
    kind: 'oeq-batch-record',
    version: 1,
    savedAt: '2026-11-20T09:00:00.000Z',
    baseUrl,
    collectionUuid: 'c1',
    items: uuids.map((uuid, i) => ({ row: i + 2, uuid, version: 1, title: '', label: `FQ_${uuid}.pdf`, state: 'draft', files: [] })),
    leftOut: [],
  };
  const path = join(dir, 'fernbrook.oeq.index.json');
  await writeJsonAtomic(path, record);
  return path;
};

const manifestFile = async (entries: Partial<ManifestEntry>[], baseUrl = mock.url): Promise<string> => {
  const manifest: Manifest = {
    version: 2,
    createdAt: '2026-11-20T08:00:00.000Z',
    baseUrl,
    collectionUuid: 'c1',
    schemaUuid: 's1',
    itemState: 'draft',
    attachmentColumn: 'attachment name',
    warnings: [],
    entries: entries.map((e, i) => ({
      rowNumber: i + 2,
      source: `FQ_${i}.pdf`,
      files: [{ path: `C:/batch/FQ_${i}.pdf`, name: `FQ_${i}.pdf` }],
      metadata: {},
      status: 'pending',
      attempts: 0,
      ...e,
    })) as ManifestEntry[],
  };
  const path = join(dir, 'job.json');
  await saveManifest(path, manifest);
  return path;
};

describe('publish, desktop side', () => {
  it('previews from batch records, changing nothing, then publishes exactly the drafts it counted', async () => {
    put('d1', 'draft');
    put('l1', 'live');
    put('x1', 'deleted');
    const h = handlers();
    const preview = await h.preview({
      instanceId: 'site',
      siteName: 'Sandbox',
      source: { recordPaths: [await recordFile(['d1', 'l1', 'x1'])] },
    });
    if (preview.kind !== 'ask') throw new Error('expected a question');
    expect(preview.publishId).toBe('p1');
    expect(preview.question).toMatch(/^Publish 1 draft on Sandbox\?/);
    expect(preview.question).toContain('1 is already published and left as it is.');
    expect(preview.question).toContain('FQ_x1.pdf (deleted)');
    expect(mock.state.submits).toEqual([]);

    const result = await h.run({ publishId: 'p1' });
    expect(result).toEqual({ lines: ['Live now: 1.'], failed: false });
    expect(mock.state.submits.map((s) => s.uuid)).toEqual(['d1']);
  });

  it("previews from a run's job file: only the rows that made an item", async () => {
    put('d1', 'draft');
    const h = handlers();
    const preview = await h.preview({
      instanceId: 'site',
      siteName: 'Sandbox',
      source: { manifestPath: await manifestFile([{ status: 'created', itemUuid: 'd1', itemVersion: 1 }, { status: 'failed' }]) },
    });
    expect(preview).toMatchObject({ kind: 'ask', question: expect.stringMatching(/^Publish 1 draft on/) });
  });

  it('has no question when there is nothing to publish', async () => {
    put('l1', 'live');
    const preview = await handlers().preview({
      instanceId: 'site',
      siteName: 'Sandbox',
      source: { recordPaths: [await recordFile(['l1'])] },
    });
    expect(preview).toEqual({ kind: 'nothing', lines: ['No drafts to publish: 1 already published.'], failed: false });
  });

  it('calls an item it could not read a FAILURE, never "nothing to publish"', async () => {
    // 'gone' is in the record but not on the server: its status cannot be read.
    const preview = await handlers().preview({
      instanceId: 'site',
      siteName: 'Sandbox',
      source: { recordPaths: [await recordFile(['gone'])] },
    });
    expect(preview).toMatchObject({ kind: 'nothing', failed: true });
    if (preview.kind === 'nothing') expect(preview.lines.join('\n')).toMatch(/1 could not be read/);
  });

  it('refuses a batch of another site before any request', async () => {
    const h = handlers();
    await expect(
      h.preview({ instanceId: 'site', siteName: 'Sandbox', source: { recordPaths: [await recordFile(['d1'], 'https://oeq-test.example.edu')] } }),
    ).rejects.toThrow(/different site/);
    await expect(
      h.preview({ instanceId: 'site', siteName: 'Sandbox', source: { manifestPath: await manifestFile([], 'https://oeq-test.example.edu') } }),
    ).rejects.toThrow(/different site/);
    expect(mock.state.issuedTokens).toEqual([]);
  });

  it('runs a preview once: a second click submits nothing', async () => {
    put('d1', 'draft');
    const h = handlers();
    await h.preview({ instanceId: 'site', siteName: 'Sandbox', source: { recordPaths: [await recordFile(['d1'])] } });
    await h.run({ publishId: 'p1' });
    await expect(h.run({ publishId: 'p1' })).rejects.toThrow(/no longer current/);
    expect(mock.state.submits).toHaveLength(1);
  });

  it('reports a failed submit as failed', async () => {
    put('d1', 'draft');
    mock.state.failSubmitFor.add('d1');
    const h = handlers();
    await h.preview({ instanceId: 'site', siteName: 'Sandbox', source: { recordPaths: [await recordFile(['d1'])] } });
    const result = await h.run({ publishId: 'p1' });
    expect(result.failed).toBe(true);
    expect(result.lines[0]).toMatch(/^Not published: 1 -- FQ_d1\.pdf: still draft/);
  });
});
