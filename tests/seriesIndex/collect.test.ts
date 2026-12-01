import { describe, it, expect } from 'vitest';
import { collectIndex, issueLabel, fileUrl, itemUrl } from '../../src/core/seriesIndex/collect.js';
import type { IndexHit } from '../../src/core/seriesIndex/types.js';

const BASE = 'https://oeq.example.edu/repo';
const RULE = {
  patterns: ['{year}_Vol{group}_No{part}'],
  groupPatterns: ['{year}_Vol{group}'],
  labels: { part: 'issue', group: 'volume' },
};

const hit = (uuid: string, files: string[], over: Partial<IndexHit> = {}): IndexHit => ({
  uuid,
  version: 1,
  status: 'live',
  name: `Fernbrook Quarterly ${uuid}`,
  files: files.map((filename, i) => ({ filename, uuid: `${uuid}-a${i}` })),
  ...over,
});

describe('collectIndex', () => {
  it('lists volumes in numeric order with issues in attachment order', () => {
    const index = collectIndex(
      [
        hit('v10', ['FQ_1981_Vol10_No1.pdf', 'FQ_1981_Vol10_No2.pdf']),
        hit('v2', ['FQ_1972_Vol2_No1.pdf', 'FQ_1972-73_Vol2_No2.pdf']),
      ],
      RULE,
      BASE,
    );
    expect(index.volumes.map((v) => v.group)).toEqual([2, 10]);
    expect(index.volumes[0]!.issues.map((i) => i.label)).toEqual(['Issue 1 (1972)', 'Issue 2 (1972–1973)']);
    expect(index.volumes[0]!.itemUrl).toBe(`${BASE}/items/v2/0/`);
    expect(index.volumes[0]).toMatchObject({ uuid: 'v2', version: 1 });
    expect(index.volumes[0]!.issues[0]!.url).toBe(`${BASE}/items/v2/0/FQ_1972_Vol2_No1.pdf`);
  });

  it('gives each issue its file name and years, and each volume its status -- the full-text search needs all three', () => {
    const index = collectIndex(
      [hit('v2', ['FQ_1972_Vol2_No1.pdf', 'FQ_1972-73_Vol2_No2.pdf', 'FQ_Supplement.pdf'], { status: 'draft' })],
      RULE,
      BASE,
    );
    expect(index.volumes[0]!.status).toBe('draft');
    expect(index.volumes[0]!.issues.map((i) => [i.file, i.years])).toEqual([
      ['FQ_1972_Vol2_No1.pdf', { from: 1972, to: 1972 }],
      ['FQ_1972-73_Vol2_No2.pdf', { from: 1972, to: 1973 }],
      ['FQ_Supplement.pdf', null],
    ]);
  });

  it('names every number between the lowest and highest volume that nothing lists or holds back', () => {
    const index = collectIndex(
      [
        hit('v9', ['FQ_1980_Vol9_No1.pdf']),
        hit('v13a', ['FQ_1984_Vol13_No1.pdf']),
        hit('v13b', ['FQ_1984_Vol13_No1.pdf']), // two claim 13: held back, not missing
        hit('v15', ['FQ_1986_Vol15_No1.pdf', 'FQ_1987_Vol16_No1.pdf']), // one item naming 15 and 16: held back
        hit('v11', ['FQ_1982_Vol11_No1.pdf'], { status: 'deleted' }), // withdrawn: missing
        hit('v18', ['FQ_1989_Vol18_No1.pdf']),
      ],
      RULE,
      BASE,
    );
    expect(index.missing).toEqual([10, 11, 12, 14, 17]);
    expect(index.missingCount).toBe(5);
  });

  it('names at most 20 missing numbers and counts the rest without walking the span', () => {
    const started = Date.now();
    const index = collectIndex(
      [hit('a', ['FQ_1971_Vol1_No1.pdf']), hit('b', ['FQ_1972_Vol3_No1.pdf']), hit('c', ['FQ_1973_Vol2147483647_No1.pdf'])],
      RULE,
      BASE,
    );
    expect(Date.now() - started).toBeLessThan(500);
    expect(index.missing).toEqual([2, ...Array.from({ length: 19 }, (_, i) => 4 + i)]);
    expect(index.missingCount).toBe(2147483647 - 3);
  });

  it('names nothing missing for a run with no gaps, one volume, or none', () => {
    expect(collectIndex([hit('a', ['FQ_1971_Vol1_No1.pdf']), hit('b', ['FQ_1972_Vol2_No1.pdf'])], RULE, BASE).missing).toEqual([]);
    expect(collectIndex([hit('a', ['FQ_1971_Vol5_No1.pdf'])], RULE, BASE).missing).toEqual([]);
    expect(collectIndex([], RULE, BASE).missing).toEqual([]);
    expect(collectIndex([], RULE, BASE).missingCount).toBe(0);
  });

  it('lists draft and live alike', () => {
    const index = collectIndex([hit('a', ['FQ_1971_Vol1_No1.pdf'], { status: 'draft' })], RULE, BASE);
    expect(index.volumes).toHaveLength(1);
  });

  it('lists an item awaiting moderation (moderating, review) like any other', () => {
    for (const status of ['moderating', 'review']) {
      const index = collectIndex([hit('a', ['FQ_1971_Vol1_No1.pdf'], { status })], RULE, BASE);
      expect(index.volumes).toHaveLength(1);
      expect(index.notInSeries).toEqual([]);
    }
  });

  it('leaves out a withdrawn item, saying why', () => {
    const index = collectIndex([hit('a', ['FQ_1971_Vol1_No1.pdf'], { status: 'archived' })], RULE, BASE);
    expect(index.volumes).toEqual([]);
    expect(index.notInSeries).toEqual([{ uuid: 'a', name: 'Fernbrook Quarterly a', reason: 'its status is archived' }]);
  });

  it('holds back a volume two items claim, naming both', () => {
    const index = collectIndex(
      [hit('a', ['FQ_1971_Vol1_No1.pdf']), hit('b', ['FQ_1971_Vol1_No1.pdf']), hit('c', ['FQ_1972_Vol2_No1.pdf'])],
      RULE,
      BASE,
    );
    expect(index.volumes.map((v) => v.group)).toEqual([2]);
    expect(index.heldBack).toEqual([
      {
        group: 1,
        reason: '2 items claim volume 1',
        items: [
          { uuid: 'a', name: 'Fernbrook Quarterly a' },
          { uuid: 'b', name: 'Fernbrook Quarterly b' },
        ],
      },
    ]);
  });

  it('holds back an item whose files name different volumes', () => {
    const index = collectIndex([hit('a', ['FQ_1971_Vol1_No1.pdf', 'FQ_1972_Vol2_No1.pdf'])], RULE, BASE);
    expect(index.heldBack[0]).toEqual({
      group: null,
      reason: 'its files name more than one volume: 1, 2',
      items: [{ uuid: 'a', name: 'Fernbrook Quarterly a' }],
    });
  });

  it('lists an item no pattern fits as not in the series -- the index item itself lands here', () => {
    const index = collectIndex([hit('idx', ['index.html', 'index.css', 'index.js'])], RULE, BASE);
    expect(index.notInSeries).toEqual([
      { uuid: 'idx', name: 'Fernbrook Quarterly idx', reason: "none of its files fits the template's file-name patterns" },
    ]);
  });

  it('reads a one-file volume through a group pattern', () => {
    const index = collectIndex([hit('v20', ['FQ_1991_Vol20.pdf'])], RULE, BASE);
    expect(index.volumes[0]!.group).toBe(20);
    expect(index.volumes[0]!.issues[0]!.label).toBe('Complete volume (1991)');
  });

  it('labels an unnumbered file by its stem and keeps its position', () => {
    const index = collectIndex(
      [hit('v27', ['FQ_1998_Vol27_No1.pdf', 'FQ_1998_Vol27_No2.pdf', 'FQ_1998_Commemorative.pdf'])],
      RULE,
      BASE,
    );
    expect(index.volumes[0]!.issues.map((i) => i.label)).toEqual([
      'Issue 1 (1998)',
      'Issue 2 (1998)',
      'FQ_1998_Commemorative',
    ]);
  });

  it('falls back to the label when the server sent no name', () => {
    const index = collectIndex([hit('a', ['FQ_1971_Vol1_No1.pdf'], { name: null })], RULE, BASE);
    expect(index.volumes[0]!.heading).toBe('Volume 1');
  });

  it('encodes a file name in its URL', () => {
    expect(fileUrl(BASE, 'u1', 'FQ_1975_Vol4_No2&3.pdf')).toBe(`${BASE}/items/u1/0/FQ_1975_Vol4_No2%263.pdf`);
    expect(itemUrl(`${BASE}/`, 'u1')).toBe(`${BASE}/items/u1/0/`);
  });
});

describe('issueLabel', () => {
  const labels = { part: 'issue', parts: 'issues', group: 'volume', groups: 'volumes' };
  it('names a run of parts as a span', () => {
    expect(issueLabel({ parts: [2, 3], group: 4, years: { from: 1975, to: 1975 } }, 'x.pdf', labels)).toBe(
      'Issues 2–3 (1975)',
    );
  });
  it('lists parts that are not a run', () => {
    expect(issueLabel({ parts: [1, 3], group: 4, years: null }, 'x.pdf', labels)).toBe('Issues 1, 3');
  });
  it("calls an item's only file, naming its volume and no part, the complete volume", () => {
    const read = { parts: [], group: 17, years: { from: 1988, to: 1988 } };
    expect(issueLabel(read, 'FQ_1988_Vol17.pdf', labels, true)).toBe('Complete volume (1988)');
    // Beside numbered issues it is a supplement, and keeps its own name.
    expect(issueLabel(read, 'FQ_1988_Vol17.pdf', labels, false)).toBe('FQ_1988_Vol17');
  });
  it('reads one single-file volume as complete, end to end', () => {
    const index = collectIndex(
      [hit('a', ['FQ_1988_Vol17.pdf']), hit('b', ['FQ_1989_Vol18_No1.pdf', 'FQ_1989_Vol18.pdf'])],
      { patterns: ['{year}_Vol{group}_No{part}'], groupPatterns: ['{year}_Vol{group}'], labels: { part: 'issue', group: 'volume' } },
      BASE,
    );
    expect(index.volumes.map((v) => v.issues.map((i) => i.label))).toEqual([
      ['Complete volume (1988)'],
      ['Issue 1 (1989)', 'FQ_1989_Vol18'],
    ]);
  });
});

describe('a blank name is no name', () => {
  it('headings fall back, and the not-in-series list falls back to the uuid', () => {
    const index = collectIndex(
      [hit('a', ['FQ_1971_Vol1_No1.pdf'], { name: '  ' }), hit('b', ['unrelated.pdf'], { name: '' })],
      RULE,
      BASE,
    );
    expect(index.volumes[0]!.heading).toBe('Volume 1');
    expect(index.notInSeries[0]!.name).toBe('b');
  });

  it("names an unnamed item in the listings by its label -- a record's row label -- but never heads a volume by it", () => {
    const index = collectIndex(
      [
        hit('a', ['FQ_1971_Vol1_No1.pdf'], { name: null, label: 'FQ_1971_Vol1_No1.pdf' }),
        hit('b', ['unrelated.pdf'], { name: null, label: 'unrelated.pdf' }),
        hit('c', ['FQ_1972_Vol2_No1.pdf'], { name: null, label: 'Vol2a' }),
        hit('d', ['FQ_1972_Vol2_No1.pdf'], { name: null, label: 'Vol2b' }),
        hit('e', ['FQ_1973_Vol3_No1.pdf', 'FQ_1974_Vol4_No1.pdf'], { name: '  ', label: 'Vol3-4' }),
      ],
      RULE,
      BASE,
    );
    expect(index.volumes[0]!.heading).toBe('Volume 1');
    expect(index.notInSeries.map((l) => l.name)).toEqual(['unrelated.pdf']);
    expect(index.heldBack.map((h) => h.items.map((i) => i.name))).toEqual([['Vol3-4'], ['Vol2a', 'Vol2b']]);
  });
});
