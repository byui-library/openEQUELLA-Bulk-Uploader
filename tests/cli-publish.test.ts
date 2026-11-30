import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkPublishFlags, publishAction } from '../src/cli/publish.js';
import type { BatchRecord } from '../src/core/seriesIndex/batchRecord.js';
import { writeJsonAtomic } from '../src/core/state.js';
import { startMockServer, type MockServer } from './helpers/mockServer.js';

describe('oeq-upload publish flags', () => {
  it('needs exactly one of --from-record and --manifest', () => {
    expect(() => checkPublishFlags({})).toThrow(/exactly one of --from-record or --manifest/);
    expect(() => checkPublishFlags({ fromRecord: ['a'], manifest: 'm' })).toThrow(/exactly one/);
    expect(() => checkPublishFlags({ fromRecord: [] })).toThrow(/at least one/);
    expect(checkPublishFlags({ fromRecord: ['a.index.json'] })).toEqual({ records: ['a.index.json'], manifest: null });
    expect(checkPublishFlags({ manifest: 'job.json' })).toEqual({ records: null, manifest: 'job.json' });
  });
});

describe('oeq-upload publish', () => {
  let mock: MockServer;
  let dir: string;
  let out: string[];
  beforeEach(async () => {
    mock = await startMockServer();
    dir = await mkdtemp(join(tmpdir(), 'oeq-cli-publish-'));
    out = [];
    vi.spyOn(console, 'log').mockImplementation((s: unknown) => void out.push(String(s)));
    vi.spyOn(console, 'error').mockImplementation((s: unknown) => void out.push(String(s)));
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await mock.close();
    await rm(dir, { recursive: true, force: true });
  });

  const env = () => ({
    OEQ_BASE_URL: mock.url,
    OEQ_AUTH_MODE: 'client_credentials',
    OEQ_CLIENT_ID: 'good-id',
    OEQ_CLIENT_SECRET: 'secret',
    OEQ_COLLECTION_UUID: 'c1',
  });
  const put = (uuid: string, status: string) =>
    mock.state.collectionItems.push({ uuid, version: 1, status, attachments: [], fields: {} });
  const saveRecord = async (uuids: string[], baseUrl = mock.url): Promise<string> => {
    const record: BatchRecord = {
      kind: 'oeq-batch-record',
      version: 1,
      savedAt: '2026-11-20T09:00:00.000Z',
      baseUrl,
      collectionUuid: 'c1',
      items: uuids.map((uuid, i) => ({
        row: i + 2,
        uuid,
        version: 1,
        title: '',
        label: `FQ_${uuid}.pdf`,
        state: 'draft',
        files: [],
      })),
      leftOut: [],
    };
    const path = join(dir, 'fernbrook.oeq.index.json');
    await writeJsonAtomic(path, record);
    return path;
  };

  it('publishes the drafts, skips the live one, never touches the deleted one', async () => {
    put('d1', 'draft');
    put('d2', 'draft');
    put('l1', 'live');
    put('x1', 'deleted');
    const path = await saveRecord(['d1', 'd2', 'l1', 'x1']);
    const asked: string[] = [];
    const code = await publishAction({ fromRecord: [path] }, env(), {
      confirm: async (q) => {
        asked.push(q);
        return true;
      },
    });
    expect(code).toBe(0);
    expect(asked[0]).toMatch(/^Publish 2 drafts on /);
    expect(asked[0]).toContain('FQ_x1.pdf (deleted)');
    expect(mock.state.submits.map((s) => s.uuid)).toEqual(['d1', 'd2']);
    expect(out).toContain('Live now: 2.');
  });

  it('submits nothing when the operator answers no', async () => {
    put('d1', 'draft');
    const path = await saveRecord(['d1']);
    const code = await publishAction({ fromRecord: [path] }, env(), { confirm: async () => false });
    expect(code).toBe(0);
    expect(mock.state.submits).toEqual([]);
    expect(out.join('\n')).toMatch(/Nothing was published/);
  });

  it('asks nothing with --yes', async () => {
    put('d1', 'draft');
    const path = await saveRecord(['d1']);
    const confirm = vi.fn(async () => false);
    await publishAction({ fromRecord: [path], yes: true }, env(), { confirm });
    expect(confirm).not.toHaveBeenCalled();
    expect(mock.state.submits.map((s) => s.uuid)).toEqual(['d1']);
  });

  it('asks nothing and submits nothing when there is no draft', async () => {
    put('l1', 'live');
    const path = await saveRecord(['l1']);
    const confirm = vi.fn(async () => true);
    expect(await publishAction({ fromRecord: [path] }, env(), { confirm })).toBe(0);
    expect(confirm).not.toHaveBeenCalled();
    expect(out.join('\n')).toMatch(/No drafts to publish/);
  });

  it('exits 1 when any draft was not published', async () => {
    put('d1', 'draft');
    mock.state.failSubmitFor.add('d1');
    const path = await saveRecord(['d1']);
    expect(await publishAction({ fromRecord: [path], yes: true }, env())).toBe(1);
  });

  it('refuses a record of another site before any request', async () => {
    const path = await saveRecord(['d1'], 'https://oeq-test.example.edu');
    await expect(publishAction({ fromRecord: [path], yes: true }, env())).rejects.toThrow(/different site/);
    expect(mock.state.issuedTokens).toEqual([]);
  });
});

describe('oeq-upload publish: an item it could not read', () => {
  let mock: MockServer;
  let dir: string;
  beforeEach(async () => {
    mock = await startMockServer();
    dir = await mkdtemp(join(tmpdir(), 'oeq-cli-publish-u-'));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await mock.close();
    await rm(dir, { recursive: true, force: true });
  });

  /**
   * The review finding: with every status unreadable (an expired session, a
   * 403), "No drafts to publish" and exit 0 told a script the batch was
   * handled when nothing had been looked at.
   */
  it('exits 1, never 0, when nothing could be read', async () => {
    const path = join(dir, 'b.oeq.index.json');
    await writeJsonAtomic(path, {
      kind: 'oeq-batch-record',
      version: 1,
      savedAt: '2026-11-20T09:00:00.000Z',
      baseUrl: mock.url,
      collectionUuid: 'c1',
      items: [{ row: 2, uuid: 'gone', version: 1, title: '', label: 'FQ_gone.pdf', state: 'draft', files: [] }],
      leftOut: [],
    } satisfies BatchRecord);
    const env = {
      OEQ_BASE_URL: mock.url,
      OEQ_AUTH_MODE: 'client_credentials',
      OEQ_CLIENT_ID: 'good-id',
      OEQ_CLIENT_SECRET: 'secret',
      OEQ_COLLECTION_UUID: 'c1',
    };
    expect(await publishAction({ fromRecord: [path], yes: true }, env)).toBe(1);
    expect(mock.state.submits).toEqual([]);
  });
});
