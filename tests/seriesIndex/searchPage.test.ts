import { describe, it, expect } from 'vitest';
import { INDEX_JS } from '../../src/core/seriesIndex/assets.js';

/**
 * The page's full-text search, as SHIPPED: the script is run outside a
 * browser, where (with no `document`) it hands back its pure functions
 * instead of wiring up the page -- so these tests cover the exact text a
 * reader's browser runs, never a copy.
 */
const page = (() => {
  const mod = { exports: {} as Record<string, unknown> };
  new Function('module', INDEX_JS)(mod);
  return mod.exports as {
    normalise(t: string): string;
    parseQuery(q: string): { words: string[]; phrases: string[] };
    pageMatches(q: string, t: string): boolean;
    snippet(q: string, t: string, width: number): { text: string; mark: boolean }[];
    search(d: unknown, q: string, f: Record<string, number | undefined>): { issue: number; page: number }[];
  };
})();

const data = {
  version: 1,
  labels: { part: 'issue', parts: 'issues', group: 'volume', groups: 'volumes' },
  volumes: [
    { group: 1, heading: 'Volume 1', itemUrl: 'u1', years: { from: 1971, to: 1971 } },
    { group: 2, heading: 'Volume 2', itemUrl: 'u2', years: { from: 1972, to: 1973 } },
    { group: 3, heading: 'Volume 3', itemUrl: 'u3', years: null },
  ],
  issues: [
    { volume: 0, label: 'Issue 1 (1971)', fileUrl: 'f1' },
    { volume: 1, label: 'Issue 1 (1972)', fileUrl: 'f2' },
    { volume: 2, label: 'Supplement', fileUrl: 'f3' },
  ],
  pages: [
    { issue: 0, page: 3, text: 'The Fernbrook Dam flood reached Alder Springs in June.' },
    { issue: 1, page: 2, text: 'Irrigation canals near Alder Springs were rebuilt after the flood.' },
    { issue: 1, page: 5, text: 'José Fernández ran the general store.' },
    { issue: 2, page: 1, text: 'An undated flood notice.' },
  ],
};

describe('parsing a query', () => {
  it('separates quoted phrases from loose words, normalised', () => {
    expect(page.parseQuery('Alder  "Fernbrook DAM" flood')).toEqual({ words: ['alder', 'flood'], phrases: ['fernbrook dam'] });
  });
  it('ignores case and accents', () => {
    expect(page.normalise('  José   FERNÁNDEZ ')).toBe('jose fernandez');
  });
});

describe('the page search, as shipped', () => {
  it('needs every word, in any order, ignoring case -- in series order', () => {
    expect(page.search(data, 'springs FLOOD', {})).toEqual([
      { issue: 0, page: 3 },
      { issue: 1, page: 2 },
    ]);
    expect(page.search(data, 'springs canals', {})).toEqual([{ issue: 1, page: 2 }]);
  });
  it('matches a quoted phrase as typed, and not reordered', () => {
    expect(page.search(data, '"fernbrook dam"', {})).toEqual([{ issue: 0, page: 3 }]);
    expect(page.search(data, '"dam fernbrook"', {})).toEqual([]);
  });
  it('ignores accents in both the query and the text', () => {
    expect(page.search(data, 'jose fernandez', {})).toEqual([{ issue: 1, page: 5 }]);
    expect(page.search(data, 'fernández', {})).toEqual([{ issue: 1, page: 5 }]);
  });
  it("filters by year and by volume, through the issue's volume", () => {
    expect(page.search(data, 'flood', { fromYear: 1972 })).toEqual([{ issue: 1, page: 2 }]);
    expect(page.search(data, 'flood', { toVolume: 1 })).toEqual([{ issue: 0, page: 3 }]);
    expect(page.search(data, 'flood', { fromVolume: 2, toVolume: 3 })).toEqual([
      { issue: 1, page: 2 },
      { issue: 2, page: 1 },
    ]);
  });
  it('leaves out a volume with no years when a year range is asked for', () => {
    expect(page.search(data, 'flood', { fromYear: 1900 }).some((r) => r.issue === 2)).toBe(false);
    expect(page.search(data, 'flood', {}).some((r) => r.issue === 2)).toBe(true);
  });
  it('finds nothing for an empty query', () => {
    expect(page.search(data, '   ', {})).toEqual([]);
    expect(page.search(data, '""', {})).toEqual([]);
  });
});

describe('snippets', () => {
  const marked = (parts: { text: string; mark: boolean }[]) => parts.filter((p) => p.mark).map((p) => p.text);

  it('cut around the first match, say they were cut, and mark every match', () => {
    const parts = page.snippet('flood', 'a '.repeat(200) + 'the flood came, another flood ' + 'b '.repeat(200), 80);
    expect(marked(parts)).toEqual(['flood', 'flood']);
    expect(parts[0]!.text).toBe('…');
    expect(parts[parts.length - 1]!.text).toBe('…');
  });
  it('mark the original text exactly, accents and all', () => {
    const parts = page.snippet('fernandez', 'José Fernández ran the general store.', 160);
    expect(marked(parts)).toEqual(['Fernández']);
    expect(parts.map((p) => p.text).join('')).toBe('José Fernández ran the general store.');
  });
  it('mark a phrase whole', () => {
    expect(marked(page.snippet('"fernbrook dam"', 'The Fernbrook Dam flood', 160))).toEqual(['Fernbrook Dam']);
  });
});
