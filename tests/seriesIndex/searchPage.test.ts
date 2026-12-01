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
  type Parsed = { words: string[]; phrases: string[] };
  return mod.exports as {
    normalise(t: string): string;
    parseQuery(q: string): Parsed;
    prepare<D>(d: D): D;
    pageMatches(q: Parsed, norm: string): boolean;
    snippet(q: Parsed, t: string, width: number): { text: string; mark: boolean }[];
    search(
      d: unknown,
      q: Parsed,
      f: Record<string, number | undefined>,
    ): { hits: { issue: number; page: number; at: number }[]; undated: number };
  };
})();
/** The page parses a query once per search; these helpers do the same. */
const run = (d: unknown, q: string, f: Record<string, number | undefined>) => page.search(d, page.parseQuery(q), f);
/** The hits as issue and page; `at` (the hit's index in the data) is checked on its own. */
const find = (d: unknown, q: string, f: Record<string, number | undefined>) =>
  run(d, q, f).hits.map(({ issue, page: p }) => ({ issue, page: p }));
const snippetOf = (q: string, t: string, width: number) => page.snippet(page.parseQuery(q), t, width);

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
  it('takes curly quotes as quotes -- a phone or Word types them, and loose words would be silently wrong', () => {
    expect(page.parseQuery('“Fernbrook Dam” flood')).toEqual({ words: ['flood'], phrases: ['fernbrook dam'] });
    expect(page.parseQuery('„Fernbrook Dam“')).toEqual({ words: [], phrases: ['fernbrook dam'] });
  });
  it('ignores case and accents', () => {
    expect(page.normalise('  José   FERNÁNDEZ ')).toBe('jose fernandez');
  });
});

describe('the page search, as shipped', () => {
  it('needs every word, in any order, ignoring case -- in series order', () => {
    expect(find(data, 'springs FLOOD', {})).toEqual([
      { issue: 0, page: 3 },
      { issue: 1, page: 2 },
    ]);
    expect(find(data, 'springs canals', {})).toEqual([{ issue: 1, page: 2 }]);
  });
  it('matches a quoted phrase as typed, and not reordered', () => {
    expect(find(data, '"fernbrook dam"', {})).toEqual([{ issue: 0, page: 3 }]);
    expect(find(data, '"dam fernbrook"', {})).toEqual([]);
  });
  it('ignores accents in both the query and the text', () => {
    expect(find(data, 'jose fernandez', {})).toEqual([{ issue: 1, page: 5 }]);
    expect(find(data, 'fernández', {})).toEqual([{ issue: 1, page: 5 }]);
  });
  it("filters by year and by volume, through the issue's volume", () => {
    expect(find(data, 'flood', { fromYear: 1972 })).toEqual([{ issue: 1, page: 2 }]);
    expect(find(data, 'flood', { toVolume: 1 })).toEqual([{ issue: 0, page: 3 }]);
    expect(find(data, 'flood', { fromVolume: 2, toVolume: 3 })).toEqual([
      { issue: 1, page: 2 },
      { issue: 2, page: 1 },
    ]);
  });
  it('leaves out a volume with no years when a year range is asked for', () => {
    expect(find(data, 'flood', { fromYear: 1900 }).some((r) => r.issue === 2)).toBe(false);
    expect(find(data, 'flood', {}).some((r) => r.issue === 2)).toBe(true);
  });
  it('finds nothing for an empty query', () => {
    expect(find(data, '   ', {})).toEqual([]);
    expect(find(data, '""', {})).toEqual([]);
  });
});

describe('snippets', () => {
  const marked = (parts: { text: string; mark: boolean }[]) => parts.filter((p) => p.mark).map((p) => p.text);

  it('cut around the first match, say they were cut, and mark every match', () => {
    const parts = snippetOf('flood', 'a '.repeat(200) + 'the flood came, another flood ' + 'b '.repeat(200), 80);
    expect(marked(parts)).toEqual(['flood', 'flood']);
    expect(parts[0]!.text).toBe('…');
    expect(parts[parts.length - 1]!.text).toBe('…');
  });
  it('mark the original text exactly, accents and all', () => {
    const parts = snippetOf('fernandez', 'José Fernández ran the general store.', 160);
    expect(marked(parts)).toEqual(['Fernández']);
    expect(parts.map((p) => p.text).join('')).toBe('José Fernández ran the general store.');
  });
  it('mark a phrase whole', () => {
    expect(marked(snippetOf('"fernbrook dam"', 'The Fernbrook Dam flood', 160))).toEqual(['Fernbrook Dam']);
  });
});

describe('the year filter, issue by issue', () => {
  const spanning = {
    ...data,
    issues: [
      { volume: 0, label: 'Issue 1 (1971)', fileUrl: 'f1', years: { from: 1971, to: 1971 } },
      { volume: 1, label: 'Issue 1 (1972)', fileUrl: 'f2', years: { from: 1972, to: 1972 } },
      { volume: 2, label: 'Supplement', fileUrl: 'f3', years: null },
    ],
    volumes: data.volumes.map((v, i) => (i === 1 ? { ...v, years: { from: 1972, to: 1975 } } : v)),
  };

  it("uses the issue's own years before its volume's", () => {
    // Volume 2 spans 1972-1975, but its issue is 1972: a 1973-on filter leaves it out.
    expect(find(spanning, 'flood', { fromYear: 1973 })).toEqual([]);
  });

  it('counts the matching pages a year bound left out for stating no year', () => {
    expect(run(spanning, 'flood', { fromYear: 1900 }).undated).toBe(1);
    expect(run(spanning, 'flood', {}).undated).toBe(0);
  });

  it("gives each hit its index in the data, so showing it needs no second pass", () => {
    expect(run(data, 'jose', {}).hits).toEqual([{ issue: 1, page: 5, at: 2 }]);
  });
});

describe('preparing the data once', () => {
  it('finds exactly the same pages from text normalised at load as from text normalised per query', () => {
    const prepared = page.prepare(JSON.parse(JSON.stringify(data)));
    for (const q of ['springs flood', '"fernbrook dam"', 'jose fernandez', 'nothing at all']) {
      expect(run(prepared, q, {})).toEqual(run(data, q, {}));
    }
  });

  it('matches a parsed query against normalised text only', () => {
    expect(page.pageMatches(page.parseQuery('JOSÉ'), page.normalise('José Fernández'))).toBe(true);
    expect(page.pageMatches(page.parseQuery(''), 'anything')).toBe(false);
  });
});
