import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { buildSearchData, findPdfs, joinHyphenation } from '../../src/core/seriesIndex/searchData.js';
import type { IndexVolume, SeriesIndex } from '../../src/core/seriesIndex/types.js';

const labels = { part: 'issue', parts: 'issues', group: 'volume', groups: 'volumes' };
const issue = (file: string, years: { from: number; to: number } | null = { from: 1972, to: 1972 }) => ({
  label: `Issue for ${file}`,
  url: `https://oeq.example.edu/items/u/0/${file}`,
  file,
  years,
});
const index = (volumes: IndexVolume[]): SeriesIndex => ({
  volumes,
  heldBack: [],
  notInSeries: [],
  missing: [],
  missingCount: 0,
});
const vol = (group: number, files: string[], status = 'live'): IndexVolume => ({
  group,
  heading: `Volume ${group}`,
  itemUrl: `https://oeq.example.edu/items/v${group}/0/`,
  uuid: `v${group}`,
  version: 1,
  status,
  issues: files.map((f) => issue(f)),
});

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'oeq-search-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});
const touch = async (...parts: string[]) => {
  await mkdir(join(dir, ...parts.slice(0, -1)), { recursive: true });
  await writeFile(join(dir, ...parts), '%PDF');
};
const unzip = (d: Uint8Array) => JSON.parse(gunzipSync(d).toString('utf8'));
const base = (p: string) => p.split(/[\\/]/).pop()!;

describe('joinHyphenation', () => {
  it('rejoins a word OCR split across a line, and leaves real hyphens', () => {
    expect(joinHyphenation('the irri- gation canal')).toBe('the irrigation canal');
    expect(joinHyphenation('a well-known road')).toBe('a well-known road');
    expect(joinHyphenation('  spaced \n  out  ')).toBe('spaced out');
    // A suspended hyphen is not a line break: joining it would misquote the page.
    expect(joinHyphenation('pre- and post-war, nineteenth- or twentieth-century')).toBe(
      'pre- and post-war, nineteenth- or twentieth-century',
    );
  });
});

describe('findPdfs', () => {
  it('finds PDFs anywhere under the folder, by name, any case of extension', async () => {
    await touch('Vol1', 'FQ_1971_Vol1_No1.pdf');
    await touch('FQ_1972_Vol2_No1.PDF');
    await touch('notes.txt');
    // Clutter, skipped as every other folder read skips it.
    await touch('._FQ_1971_Vol1_No1.pdf');
    await touch('~$FQ_1972_Vol2_No1.pdf');
    await touch('.hidden', 'FQ_1973_Vol3_No1.pdf');
    const found = await findPdfs(dir);
    expect([...found.keys()].sort()).toEqual(['FQ_1971_Vol1_No1.pdf', 'FQ_1972_Vol2_No1.PDF']);
  });
});

describe('buildSearchData', () => {
  it('reads every listed issue page by page, in series order, leaving out pages without text', async () => {
    await touch('a', 'A1.pdf');
    await touch('a', 'A2.pdf');
    const pages: Record<string, string[]> = {
      'A1.pdf': ['Cover', 'The irri- gation canal opened in 1972.'],
      'A2.pdf': ['Floods reached Fernbrook in the spring.'],
    };
    const { data, report } = await buildSearchData(index([vol(1, ['A1.pdf', 'A2.pdf'])]), labels, dir, async (p) => pages[base(p)]!);
    const json = unzip(data);
    expect(json.version).toBe(1);
    expect(json.labels).toEqual(labels);
    expect(json.volumes).toEqual([
      { group: 1, heading: 'Volume 1', itemUrl: 'https://oeq.example.edu/items/v1/0/', years: { from: 1972, to: 1972 } },
    ]);
    expect(json.issues).toEqual([
      { volume: 0, label: 'Issue for A1.pdf', fileUrl: 'https://oeq.example.edu/items/u/0/A1.pdf', years: { from: 1972, to: 1972 } },
      { volume: 0, label: 'Issue for A2.pdf', fileUrl: 'https://oeq.example.edu/items/u/0/A2.pdf', years: { from: 1972, to: 1972 } },
    ]);
    expect(json.pages).toEqual([
      { issue: 0, page: 2, text: 'The irrigation canal opened in 1972.' },
      { issue: 1, page: 1, text: 'Floods reached Fernbrook in the spring.' },
    ]);
    expect(report).toMatchObject({ issues: 2, pages: 2, emptyPages: 1, missing: [], duplicated: [], unreadable: [] });
  });

  it('names a file it cannot find, one found twice, and one it cannot read -- and leaves all three out', async () => {
    await touch('x', 'Twice.pdf');
    await touch('y', 'Twice.pdf');
    await touch('Bad.pdf');
    const { report, data } = await buildSearchData(index([vol(1, ['Gone.pdf', 'Twice.pdf', 'Bad.pdf'])]), labels, dir, async () => {
      throw new Error('not a readable PDF');
    });
    expect(report.missing).toEqual(['Gone.pdf']);
    expect(report.duplicated).toEqual(['Twice.pdf']);
    expect(report.unreadable).toEqual([expect.stringMatching(/^Bad\.pdf: .*not a readable PDF/)]);
    expect(report.issues).toBe(0);
    expect(unzip(data).pages).toEqual([]);
  });

  it('names listed volumes that are not live -- drafts and those awaiting moderation alike', async () => {
    const { report } = await buildSearchData(
      index([vol(1, [], 'draft'), vol(2, []), vol(3, [], 'moderating')]),
      labels,
      dir,
      async () => [],
    );
    expect(report.notLiveVolumes).toEqual(['Volume 1 (draft)', 'Volume 3 (moderating)']);
  });

  it("gives each issue its own years, for the page's year filter", async () => {
    await touch('A1.pdf');
    const json = unzip((await buildSearchData(index([vol(1, ['A1.pdf'])]), labels, dir, async () => ['Some text on a page.'])).data);
    expect(json.issues[0].years).toEqual({ from: 1972, to: 1972 });
  });

  it("spans a volume's years across its issues, and is null when no issue states one", async () => {
    const v = vol(3, []);
    v.issues = [issue('a.pdf', { from: 1975, to: 1975 }), issue('b.pdf', { from: 1975, to: 1976 }), issue('c.pdf', null)];
    const none = vol(4, []);
    none.issues = [issue('d.pdf', null)];
    const json = unzip((await buildSearchData(index([v, none]), labels, dir, async () => [])).data);
    expect(json.volumes.map((x: { years: unknown }) => x.years)).toEqual([{ from: 1975, to: 1976 }, null]);
  });

  it('is byte-identical for the same input, and reports its own size', async () => {
    await touch('A1.pdf');
    const read = async () => ['Same text on this page.'];
    const a = await buildSearchData(index([vol(1, ['A1.pdf'])]), labels, dir, read);
    const b = await buildSearchData(index([vol(1, ['A1.pdf'])]), labels, dir, read);
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(true);
    expect(a.report.bytes).toBe(a.data.length);
  });
});
