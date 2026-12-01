import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { OeqClient } from '../src/core/client.js';
import { OAuthClientCredentials } from '../src/core/auth.js';
import { ApiError } from '../src/core/errors.js';
import { startMockServer, type MockServer } from './helpers/mockServer.js';

let mock: MockServer;
let client: OeqClient;

const item = (uuid: string, status: string) => ({
  uuid,
  version: 1,
  status,
  name: `Fernbrook Quarterly ${uuid}`,
  attachments: [],
  fields: {},
});

beforeEach(async () => {
  mock = await startMockServer();
  client = new OeqClient(mock.url, new OAuthClientCredentials(mock.url, 'good-id', 'secret'));
});
afterEach(async () => {
  await mock.close();
});

describe('getItemStatus', () => {
  it("reads an item's status from its record", async () => {
    mock.state.collectionItems.push(item('v1', 'draft'));
    expect(await client.getItemStatus('v1', 1)).toBe('draft');
  });

  it('throws for an item that does not exist', async () => {
    await expect(client.getItemStatus('missing', 1)).rejects.toBeInstanceOf(ApiError);
  });
});

describe('submitItem', () => {
  it('submits a draft -- in a collection with no moderation step it goes live', async () => {
    mock.state.collectionItems.push(item('v1', 'draft'));
    await client.submitItem('v1', 1);
    expect(mock.state.submits).toEqual([{ uuid: 'v1', version: 1, query: '' }]);
    expect(await client.getItemStatus('v1', 1)).toBe('live');
  });

  it('goes into moderation where the collection has a workflow', async () => {
    mock.state.collectionItems.push(item('v1', 'draft'));
    mock.state.submitBecomes = 'moderating';
    await client.submitItem('v1', 1);
    expect(await client.getItemStatus('v1', 1)).toBe('moderating');
  });

  it("surfaces openEQUELLA's refusal for an item that is not a draft", async () => {
    mock.state.collectionItems.push(item('v1', 'deleted'));
    await expect(client.submitItem('v1', 1)).rejects.toThrow(/required to be in one of \[draft\]/);
    expect(await client.getItemStatus('v1', 1)).toBe('deleted');
  });
});

describe('getLatestItem', () => {
  it("reads the LATEST version's status: a recorded version is archived once a newer one exists", async () => {
    mock.state.collectionItems.push({ ...item('v1', 'archived'), version: 1 }, { ...item('v1', 'live'), version: 2 });
    expect(await client.getLatestItem('v1')).toEqual({ version: 2, status: 'live' });
    expect(await client.getItemStatus('v1', 1)).toBe('archived');
  });

  it('throws for an item that does not exist', async () => {
    await expect(client.getLatestItem('missing')).rejects.toBeInstanceOf(ApiError);
  });
});
