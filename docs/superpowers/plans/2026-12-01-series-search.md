# Series Full-Text Search (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The series index page can search every page of every listed issue and show page-level hits with snippets. The search text is built by the Bulk Uploader from the PDFs on the operator's disk.

**Architecture:**

- **Build** (`src/core/seriesIndex/searchData.ts`): reads every listed issue's PDF from a chosen folder, one string per page, through `readPdf`. It writes one deterministic gzipped JSON file, `search-data.json.gz`, which becomes a fourth file of the index, saved and uploaded beside the other three.
- **Page:** the in-page search lives in the existing constant script `INDEX_JS`.
  - Its matching, snippet and filter functions are pure, and are exported when there is no `document`. The tests therefore run the shipped text, as they already do for the filter.
  - It fetches the data file on the first search and searches in the browser.

**Tech Stack:**

- TypeScript.
- `pdfjs-dist` (already used by `src/core/extract/readers/pdf.ts`).
- `node:zlib` `gzipSync`. Node writes MTIME 0, so the output is deterministic.
- vitest.
- Source files are CRLF, so edit them with the Edit tool.
- Typecheck with `npm run typecheck`.

**Spec:** `docs/superpowers/specs/2026-11-30-series-search-design.md`

---

## File structure

- **Modify `src/core/extract/readers/pdf.ts`:** `DocumentData` gains `pages?: string[]`. The PDF reader already builds the pages, so it returns them.
- **Modify `src/core/seriesIndex/types.ts`:**
  - `IndexIssue` gains `file` and `years`.
  - `IndexVolume` gains `status`.
  - `IndexFiles` gains an optional `'search-data.json.gz': Uint8Array`.
  - Add `SEARCH_DATA_NAME`, and `indexFileNames(files)` listing the files present.
- **Modify `src/core/seriesIndex/collect.ts`:** fill the new fields.
- **Create `src/core/seriesIndex/searchData.ts`:** `findPdfs`, `joinHyphenation`, `buildSearchData`, and the `SearchReport` type.
- **Modify `src/core/seriesIndex/render.ts`:** `renderIndex(index, page, search?)`. When there is search data, `#volumes` carries `data-search="search-data.json.gz"`.
- **Modify `src/core/seriesIndex/assets.ts`:**
  - `INDEX_JS` gains the search: pure functions plus a progressive UI.
  - `INDEX_CSS` gains styles for the search box and the results.
- **Modify `src/core/seriesIndex/files.ts`:** save the data file, binary, when present.
- **Modify `src/core/seriesIndex/publish.ts`:**
  - Upload the data file when present.
  - Treat it as one of the index's own attachments, so a rebuild without search removes a stale copy.
- **Modify `src/core/seriesIndex/build.ts`:**
  - `BuildArgs.searchPdfs?`.
  - `IndexBuild.search: SearchReport | null`.
  - `previewLines` gains the search lines and the drafts warning.
- **Modify `src/cli/indexPage.ts` and `src/cli/index.ts`:** `--search-pdfs <folder>`.
- **Modify the desktop:**
  - `src/desktop/ipc.ts`: `indexPreview` takes `searchPdfs?`, and `IndexPreview` gains `search`.
  - `src/desktop/indexHandlers.ts`.
  - `src/desktop/ui/seriesIndex/{state,controller,screen}.ts`: "Add full-text search: choose the folder of PDFs…".
- **Tests:**
  - `tests/seriesIndex/searchData.test.ts`
  - `tests/seriesIndex/searchPage.test.ts`
  - Additions to `collect`, `render`, `files`, `publish`, `build`, `cli-index`, and the desktop index tests.

---

### Task 1: `readPdf` returns its pages

**Files:**
- Modify `src/core/extract/types.ts`, in `DocumentData`.
- Modify `src/core/extract/readers/pdf.ts`.
- Test: `tests/extract/readers.test.ts`. Find the existing PDF reader test with `grep -rn "readPdf" tests`.

- [ ] **Step 1: Failing test.** Using the PDF fixture the existing reader test uses:

```ts
it('returns each page of a PDF on its own, in order', async () => {
  const doc = await readPdf(FIXTURE_PDF);
  expect(doc.pages?.length).toBeGreaterThan(0);
  expect(doc.pages!.join('\n').trim()).toBe(doc.text);
});
```

- [ ] **Step 2:** Run `npx vitest run tests/extract/readers.test.ts`. Expect FAIL (`pages` is undefined).
- [ ] **Step 3:** In `DocumentData`, add:

```ts
  /** PDF only: the text of each page, in order, '' for a page with none. */
  pages?: string[];
```

In `readPdf`, return `{ text, hasTextLayer: …, properties, tables: [], pages }`.

- [ ] **Step 4:** Run the test; expect PASS.
- [ ] **Step 5:** Commit with `feat(extract): readPdf returns each page's text`.

### Task 2: Index types carry what the search needs

**Files:**
- Modify `src/core/seriesIndex/types.ts`.
- Modify `src/core/seriesIndex/collect.ts`.
- Test: `tests/seriesIndex/collect.test.ts`.

- [ ] **Step 1: Failing test**

```ts
it("gives each issue its file name and years, and each volume its status", () => {
  const index = collectIndex([hit('v2', ['FQ_1972_Vol2_No1.pdf', 'FQ_1972-73_Vol2_No2.pdf'], { status: 'draft' })], RULE, BASE);
  expect(index.volumes[0]!.status).toBe('draft');
  expect(index.volumes[0]!.issues.map((i) => [i.file, i.years])).toEqual([
    ['FQ_1972_Vol2_No1.pdf', { from: 1972, to: 1972 }],
    ['FQ_1972-73_Vol2_No2.pdf', { from: 1972, to: 1973 }],
  ]);
});
```

- [ ] **Step 2:** Run `npx vitest run tests/seriesIndex/collect.test.ts`. Expect FAIL.
- [ ] **Step 3:** In `types.ts`:

```ts
export interface IndexIssue {
  label: string;
  url: string;
  /** The file's own name, as attached -- how the search finds it on disk. */
  file: string;
  /** From the file name, null when it states none. */
  years: { from: number; to: number } | null;
}
```

Add `status: string;` to `IndexVolume`, documented as "as openEQUELLA reported it: `draft` volumes make the search preview warn".

In `collect.ts`, the volume gets `status: hit.status`. Each issue gets `file: f.filename` and `years: reads[i]?.years ?? null`.

- [ ] **Step 4:** Run the collect tests, then `npm run typecheck`. Fix any test fixture that builds an `IndexVolume` or `IndexIssue` by hand: `grep -rn "issues: \[" tests/seriesIndex tests/desktop`.
- [ ] **Step 5:** Commit with `feat(index): issues carry their file and years; volumes their status`.

### Task 3: Build the search data

**Files:**
- Create `src/core/seriesIndex/searchData.ts`.
- Test: `tests/seriesIndex/searchData.test.ts`.

The interface:

```ts
export const SEARCH_DATA_NAME = 'search-data.json.gz';
/** Every PDF under `folder`, by file name; a name found twice is a list of two. */
export async function findPdfs(folder: string): Promise<Map<string, string[]>>;
/** OCR's line-end hyphens rejoined: "irri- gation" -> "irrigation". */
export function joinHyphenation(text: string): string;
export interface SearchReport {
  issues: number;          // issues with text included
  pages: number;           // pages with text included
  emptyPages: number;      // pages under 20 characters, left out
  missing: string[];       // listed files not found under the folder
  duplicated: string[];    // listed files found more than once -- left out
  unreadable: string[];    // "name: reason"
  draftVolumes: string[];  // headings of listed volumes that are drafts
  bytes: number;           // size of the gzipped file
}
export async function buildSearchData(
  index: SeriesIndex,
  labels: SequenceLabels,
  folder: string,
  readPages?: (path: string) => Promise<string[]>,
): Promise<{ data: Uint8Array; report: SearchReport }>;
```

The data, before gzip, is
`{ version: 1, labels: {part, parts, group, groups}, volumes: [{ group, heading, itemUrl, years }], issues: [{ volume, label, fileUrl }], pages: [{ issue, page, text }] }`:

- `volumes[].years` spans its issues' years, or is null.
- `issues[].volume` and `pages[].issue` are array indexes.
- `pages[].page` is 1-based.

- [ ] **Step 1: Failing tests.** They make files in a temp dir and inject `readPages`, so no real PDFs are needed.

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { buildSearchData, findPdfs, joinHyphenation } from '../../src/core/seriesIndex/searchData.js';
import type { SeriesIndex } from '../../src/core/seriesIndex/types.js';

const labels = { part: 'issue', parts: 'issues', group: 'volume', groups: 'volumes' };
const issue = (file: string, years: { from: number; to: number } | null = { from: 1972, to: 1972 }) => ({
  label: `Issue for ${file}`, url: `https://oeq.example.edu/items/u/0/${file}`, file, years,
});
const index = (volumes: SeriesIndex['volumes']): SeriesIndex => ({
  volumes, heldBack: [], notInSeries: [], missing: [], missingCount: 0,
});
const vol = (group: number, files: string[], status = 'live') => ({
  group, heading: `Volume ${group}`, itemUrl: `https://oeq.example.edu/items/v${group}/0/`,
  uuid: `v${group}`, version: 1, status, issues: files.map((f) => issue(f)),
});

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'oeq-search-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });
const touch = async (...parts: string[]) => {
  await mkdir(join(dir, ...parts.slice(0, -1)), { recursive: true });
  await writeFile(join(dir, ...parts), '%PDF');
};
const unzip = (d: Uint8Array) => JSON.parse(gunzipSync(d).toString('utf8'));

describe('joinHyphenation', () => {
  it('rejoins a word OCR split across a line, and leaves real hyphens', () => {
    expect(joinHyphenation('the irri- gation canal')).toBe('the irrigation canal');
    expect(joinHyphenation('a well-known road')).toBe('a well-known road');
  });
});

describe('findPdfs', () => {
  it('finds PDFs anywhere under the folder, by name, any case of extension', async () => {
    await touch('Vol1', 'FQ_1971_Vol1_No1.pdf');
    await touch('FQ_1972_Vol2_No1.PDF');
    await touch('notes.txt');
    const found = await findPdfs(dir);
    expect([...found.keys()].sort()).toEqual(['FQ_1971_Vol1_No1.pdf', 'FQ_1972_Vol2_No1.PDF']);
  });
});

describe('buildSearchData', () => {
  it('reads every listed issue page by page, in series order, leaving out pages without text', async () => {
    await touch('a', 'A1.pdf');
    await touch('a', 'A2.pdf');
    const pages: Record<string, string[]> = { 'A1.pdf': ['Cover', 'The irri- gation canal opened in 1972.'], 'A2.pdf': ['Floods at Rexburg.'] };
    const { data, report } = await buildSearchData(index([vol(1, ['A1.pdf', 'A2.pdf'])]), labels, dir, async (p) => pages[p.split(/[\\/]/).pop()!]!);
    const json = unzip(data);
    expect(json.version).toBe(1);
    expect(json.volumes).toEqual([{ group: 1, heading: 'Volume 1', itemUrl: 'https://oeq.example.edu/items/v1/0/', years: { from: 1972, to: 1972 } }]);
    expect(json.issues.map((i: { label: string }) => i.label)).toEqual(['Issue for A1.pdf', 'Issue for A2.pdf']);
    expect(json.pages).toEqual([
      { issue: 0, page: 2, text: 'The irrigation canal opened in 1972.' },
      { issue: 1, page: 1, text: 'Floods at Rexburg.' },
    ]);
    expect(report).toMatchObject({ issues: 2, pages: 2, emptyPages: 1, missing: [], duplicated: [], unreadable: [] });
  });

  it('names a file it cannot find, one found twice, and one it cannot read -- and leaves all three out', async () => {
    await touch('x', 'Twice.pdf');
    await touch('y', 'Twice.pdf');
    await touch('Bad.pdf');
    const { report, data } = await buildSearchData(
      index([vol(1, ['Gone.pdf', 'Twice.pdf', 'Bad.pdf'])]), labels, dir,
      async () => { throw new Error('not a readable PDF'); },
    );
    expect(report.missing).toEqual(['Gone.pdf']);
    expect(report.duplicated).toEqual(['Twice.pdf']);
    expect(report.unreadable).toEqual(['Bad.pdf: not a readable PDF']);
    expect(unzip(data).pages).toEqual([]);
  });

  it('names listed volumes that are drafts', async () => {
    const { report } = await buildSearchData(index([vol(1, [], 'draft'), vol(2, [])]), labels, dir, async () => []);
    expect(report.draftVolumes).toEqual(['Volume 1']);
  });

  it('is byte-identical for the same input', async () => {
    await touch('A1.pdf');
    const read = async () => ['Same text.'];
    const a = await buildSearchData(index([vol(1, ['A1.pdf'])]), labels, dir, read);
    const b = await buildSearchData(index([vol(1, ['A1.pdf'])]), labels, dir, read);
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(true);
    expect(a.report.bytes).toBe(a.data.length);
  });
});
```

- [ ] **Step 2:** Run `npx vitest run tests/seriesIndex/searchData.test.ts`. Expect FAIL (no module).
- [ ] **Step 3: Implement** `src/core/seriesIndex/searchData.ts`:

```ts
// src/core/seriesIndex/searchData.ts
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describeReason } from '../errorReason.js';
import { readPdf } from '../extract/readers/pdf.js';
import type { SequenceLabels } from '../extract/types.js';
import type { SeriesIndex } from './types.js';

/**
 * The series index page's full-text search data, built from the PDFs on the
 * operator's own disk -- nothing is downloaded. Files are found by their EXACT
 * name: a name not found, or found twice, is named and left out, never guessed
 * (spec: docs/superpowers/specs/2026-11-30-series-search-design.md).
 *
 * DETERMINISTIC: volumes, issues and pages in series order, JSON with a fixed
 * key order, and gzip with MTIME 0 (Node's default), so a rebuild with nothing
 * changed is byte-identical.
 */

export const SEARCH_DATA_NAME = 'search-data.json.gz';
/** Under this many characters a page counts as having no text (covers, photographs). */
const MIN_PAGE_CHARS = 20;

export interface SearchReport {
  issues: number;
  pages: number;
  emptyPages: number;
  missing: string[];
  duplicated: string[];
  unreadable: string[];
  draftVolumes: string[];
  bytes: number;
}

export async function findPdfs(folder: string): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>();
  const walk = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile() && /\.pdf$/i.test(entry.name)) found.set(entry.name, [...(found.get(entry.name) ?? []), path]);
    }
  };
  await walk(folder);
  return found;
}

export function joinHyphenation(text: string): string {
  return text.replace(/(\p{L})- +(\p{Ll})/gu, '$1$2').replace(/\s+/g, ' ').trim();
}

const readPagesOf = async (path: string): Promise<string[]> => (await readPdf(path)).pages ?? [];

export async function buildSearchData(
  index: SeriesIndex,
  labels: SequenceLabels,
  folder: string,
  readPages: (path: string) => Promise<string[]> = readPagesOf,
): Promise<{ data: Uint8Array; report: SearchReport }> {
  const pdfs = await findPdfs(folder);
  const report: SearchReport = {
    issues: 0, pages: 0, emptyPages: 0, missing: [], duplicated: [], unreadable: [],
    draftVolumes: index.volumes.filter((v) => v.status === 'draft').map((v) => v.heading), bytes: 0,
  };
  const volumes = index.volumes.map((v) => {
    const years = v.issues.flatMap((i) => (i.years ? [i.years] : []));
    return {
      group: v.group, heading: v.heading, itemUrl: v.itemUrl,
      years: years.length === 0 ? null : { from: Math.min(...years.map((y) => y.from)), to: Math.max(...years.map((y) => y.to)) },
    };
  });
  const issues: { volume: number; label: string; fileUrl: string }[] = [];
  const pages: { issue: number; page: number; text: string }[] = [];
  for (const [vi, v] of index.volumes.entries()) {
    for (const issue of v.issues) {
      const paths = pdfs.get(issue.file) ?? [];
      if (paths.length === 0) { report.missing.push(issue.file); continue; }
      if (paths.length > 1) { report.duplicated.push(issue.file); continue; }
      let texts: string[];
      try {
        texts = await readPages(paths[0]!);
      } catch (err) {
        report.unreadable.push(`${issue.file}: ${describeReason(err)}`);
        continue;
      }
      const ii = issues.push({ volume: vi, label: issue.label, fileUrl: issue.url }) - 1;
      report.issues += 1;
      for (const [pi, raw] of texts.entries()) {
        const text = joinHyphenation(raw);
        if (text.length < MIN_PAGE_CHARS) { report.emptyPages += 1; continue; }
        pages.push({ issue: ii, page: pi + 1, text });
        report.pages += 1;
      }
    }
  }
  const json = JSON.stringify({ version: 1, labels: { part: labels.part, parts: labels.parts, group: labels.group, groups: labels.groups }, volumes, issues, pages });
  const data = new Uint8Array(gzipSync(Buffer.from(json, 'utf8'), { level: 9 }));
  report.bytes = data.length;
  return { data, report };
}
```

- [ ] **Step 4:** Run the tests; expect PASS. If the "unreadable" assertion fails because `describeReason` wraps the message, match on `/^Bad\.pdf: .*not a readable PDF/` instead.
- [ ] **Step 5:** Commit with `feat(index): build the full-text search data from the PDFs on disk`.

### Task 4: The fourth file — types, save, upload

**Files:**
- Modify `src/core/seriesIndex/types.ts`, `files.ts` and `publish.ts`.
- Tests: `tests/seriesIndex/files.test.ts` and `tests/seriesIndex/publish.test.ts`.

- [ ] **Step 1: Failing tests**

In `files.test.ts`:

```ts
it('saves the search data, binary, beside the three files when there is some', async () => {
  const data = new Uint8Array([0x1f, 0x8b, 1, 2, 3]);
  const saved = await saveIndexFiles(dir, { ...files, 'search-data.json.gz': data }, false);
  expect(saved.kind).toBe('saved');
  expect(new Uint8Array(await readFile(join(dir, 'search-data.json.gz')))).toEqual(data);
});
it('counts the search data as a file that would be replaced', async () => {
  await writeFile(join(dir, 'search-data.json.gz'), 'old');
  expect(await saveIndexFiles(dir, { ...files, 'search-data.json.gz': new Uint8Array([1]) }, false)).toEqual({ kind: 'exists', names: ['search-data.json.gz'] });
});
```

Adapt `files`, `dir`, `readFile` and `writeFile` to that file's existing helpers.

In `publish.test.ts`:
- An upload with search data stages four files and attaches `search-data.json.gz`.
- A rebuild WITHOUT search data on an item that has one drops that attachment, while keeping any non-index attachment.

Copy the shape of the existing "update in place" test there, and add `'search-data.json.gz'` to the item's current attachments in the second case.

- [ ] **Step 2:** Run them; expect FAIL.
- [ ] **Step 3: Implement**

`types.ts`:

```ts
/** The three page files, by the names they are saved and attached under. */
export const INDEX_FILE_NAMES = ['index.html', 'index.css', 'index.js'] as const;
export type IndexFileName = (typeof INDEX_FILE_NAMES)[number];
/** The full-text search data: binary, and present only when search was built. */
export const SEARCH_DATA_NAME = 'search-data.json.gz';
export type IndexFiles = Record<IndexFileName, string> & { [SEARCH_DATA_NAME]?: Uint8Array };
/** Every file this build has, page files first. */
export const indexFileNames = (files: IndexFiles): string[] => [
  ...INDEX_FILE_NAMES,
  ...(files[SEARCH_DATA_NAME] ? [SEARCH_DATA_NAME] : []),
];
/** Every name the index manages as its own attachment -- a rebuild replaces or removes them. */
export const OWNED_FILE_NAMES: readonly string[] = [...INDEX_FILE_NAMES, SEARCH_DATA_NAME];
```

`searchData.ts` then imports `SEARCH_DATA_NAME` from `./types.js` rather than declaring its own.

`files.ts`: check `indexFileNames(files)` for existing names, and write each. Write a `Uint8Array` as is, and a string as `'utf8'`.

`publish.ts`:
- Upload `for (const name of indexFileNames(args.files))`, with the body `args.files[name as keyof IndexFiles]`.
- `isOurs` uses `OWNED_FILE_NAMES`.
- `ours` maps `indexFileNames(args.files)`.

A rebuild without search therefore drops a stale `search-data.json.gz`, because it is "ours" but not in `ours`.

- [ ] **Step 4:** Run `npx vitest run tests/seriesIndex` and `npm run typecheck`; expect PASS.
- [ ] **Step 5:** Commit with `feat(index): save and upload the search data as the index's fourth file`.

### Task 5: The search on the page

**Files:**
- Modify `src/core/seriesIndex/assets.ts` and `render.ts`.
- Test: create `tests/seriesIndex/searchPage.test.ts`; add to `tests/seriesIndex/render.test.ts`.

The pure functions, exported from `INDEX_JS` when there is no `document`:

- `normalise(text)`: lower case, accents stripped (`NFD` and remove `\u0300-\u036f`), whitespace collapsed.
- `parseQuery(q)`: returns `{ words: string[], phrases: string[] }`. A "quoted phrase" goes in `phrases`, and the rest is split into `words`, both normalised.
- `pageMatches(query, text)`: every word and every phrase is a substring of `normalise(text)`.
- `snippet(query, text, width)`: returns `[{ text, mark }]`. The pieces are about `width` characters around the first match, with every word or phrase occurrence marked. Leading and trailing "…" are added when cut.
- `search(data, query, filter)`: returns matching `{ issue, page }` in data order (series order). `filter = { fromYear?, toYear?, fromVolume?, toVolume? }`, applied through the issue's volume.

- [ ] **Step 1: Failing tests** in `searchPage.test.ts`, run against the shipped text as `tests/seriesIndex/render.test.ts` runs the filter. Find how with `grep -n "INDEX_JS" tests/seriesIndex/*.ts`.

```ts
import { describe, it, expect } from 'vitest';
import { INDEX_JS } from '../../src/core/seriesIndex/assets.js';

/** The shipped script, run with no `document`: it exports its pure functions. */
const page = (() => {
  const module = { exports: {} as Record<string, (...a: never[]) => unknown> };
  new Function('module', INDEX_JS)(module);
  return module.exports as unknown as {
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
  ],
  issues: [
    { volume: 0, label: 'Issue 1 (1971)', fileUrl: 'f1' },
    { volume: 1, label: 'Issue 1 (1972)', fileUrl: 'f2' },
  ],
  pages: [
    { issue: 0, page: 3, text: 'The Teton Dam flood reached Rexburg in June.' },
    { issue: 1, page: 2, text: 'Irrigation canals near Rexburg were rebuilt after the flood.' },
    { issue: 1, page: 5, text: 'José Fernández ran the general store.' },
  ],
};

describe('the page search, as shipped', () => {
  it('needs every word, in any order, ignoring case', () => {
    expect(page.search(data, 'rexburg FLOOD', {})).toEqual([{ issue: 0, page: 3 }, { issue: 1, page: 2 }]);
    expect(page.search(data, 'rexburg canals', {})).toEqual([{ issue: 1, page: 2 }]);
  });
  it('matches a quoted phrase as typed', () => {
    expect(page.search(data, '"teton dam"', {})).toEqual([{ issue: 0, page: 3 }]);
    expect(page.search(data, '"dam teton"', {})).toEqual([]);
  });
  it('ignores accents', () => {
    expect(page.search(data, 'jose fernandez', {})).toEqual([{ issue: 1, page: 5 }]);
  });
  it('filters by year and by volume, through the issue\'s volume', () => {
    expect(page.search(data, 'flood', { fromYear: 1972 })).toEqual([{ issue: 1, page: 2 }]);
    expect(page.search(data, 'flood', { toVolume: 1 })).toEqual([{ issue: 0, page: 3 }]);
  });
  it('finds nothing for an empty query', () => {
    expect(page.search(data, '   ', {})).toEqual([]);
  });
  it('cuts a snippet around the first match and marks every match', () => {
    const parts = page.snippet('flood', 'a '.repeat(200) + 'the flood came ' + 'b '.repeat(200), 60);
    expect(parts.filter((p) => p.mark).map((p) => p.text)).toEqual(['flood']);
    expect(parts[0]!.text.startsWith('…')).toBe(true);
    expect(parts[parts.length - 1]!.text.endsWith('…')).toBe(true);
  });
});
```

In `render.test.ts`:
- `renderIndex(index, page, true)` puts `data-search="search-data.json.gz"` on `#volumes`.
- Without the flag, no `data-search` appears.

- [ ] **Step 2:** Run both; expect FAIL.
- [ ] **Step 3: Implement.**

`render.ts`:
- `renderIndex(index, page, search = false)`.
- The `#volumes` div gets `${search ? ' data-search="search-data.json.gz"' : ''}`.

`assets.ts`, `INDEX_JS`: keep the existing filter. Before the `typeof document === 'undefined'` early return, add the pure functions, and extend `module.exports` to `{ matches, normalise, parseQuery, pageMatches, snippet, search }`.

```js
  function normalise(text) {
    return String(text).normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().replace(/\\s+/g, ' ').trim();
  }
  function parseQuery(q) {
    var phrases = [];
    var rest = String(q).replace(/"([^"]*)"/g, function (_, p) { var n = normalise(p); if (n) phrases.push(n); return ' '; });
    var words = normalise(rest).split(' ').filter(function (w) { return w !== ''; });
    return { words: words, phrases: phrases };
  }
  function pageMatches(query, text) {
    var q = typeof query === 'string' ? parseQuery(query) : query;
    if (q.words.length === 0 && q.phrases.length === 0) return false;
    var t = normalise(text);
    return q.words.concat(q.phrases).every(function (w) { return t.indexOf(w) !== -1; });
  }
  function snippet(query, text, width) {
    var q = typeof query === 'string' ? parseQuery(query) : query;
    var terms = q.phrases.concat(q.words);
    var t = normalise(text);
    var first = terms.reduce(function (min, w) { var i = t.indexOf(w); return i !== -1 && (min === -1 || i < min) ? i : min; }, -1);
    var start = Math.max(0, first - Math.floor(width / 3));
    var end = Math.min(text.length, start + width);
    var piece = text.slice(start, end);
    var lower = normalise(piece);
    var marks = [];
    terms.forEach(function (w) {
      var from = 0, i;
      while ((i = lower.indexOf(w, from)) !== -1) { marks.push([i, i + w.length]); from = i + w.length; }
    });
    marks.sort(function (a, b) { return a[0] - b[0]; });
    var parts = [], at = 0;
    marks.forEach(function (m) {
      if (m[0] < at) return;
      if (m[0] > at) parts.push({ text: piece.slice(at, m[0]), mark: false });
      parts.push({ text: piece.slice(m[0], m[1]), mark: true });
      at = m[1];
    });
    if (at < piece.length) parts.push({ text: piece.slice(at), mark: false });
    if (start > 0) parts.unshift({ text: '…', mark: false });
    if (end < text.length) parts.push({ text: '…', mark: false });
    return parts;
  }
  function search(data, query, filter) {
    var q = parseQuery(query);
    if (q.words.length === 0 && q.phrases.length === 0) return [];
    var f = filter || {};
    return data.pages.filter(function (p) {
      var v = data.volumes[data.issues[p.issue].volume];
      if (f.fromVolume !== undefined && v.group < f.fromVolume) return false;
      if (f.toVolume !== undefined && v.group > f.toVolume) return false;
      if (f.fromYear !== undefined && (!v.years || v.years.to < f.fromYear)) return false;
      if (f.toYear !== undefined && (!v.years || v.years.from > f.toYear)) return false;
      return pageMatches(q, p.text);
    }).map(function (p) { return { issue: p.issue, page: p.page }; });
  }
```

The `snippet` marks are found on `normalise(piece)`. NFD can change length only for accented letters, so match on the piece's own lower-cased text when it has no accents. Accept the small offset otherwise: the snippet stays readable, and highlighting a few accented words imprecisely is acceptable for Phase 1. Note this in a comment.

The browser UI goes inside the `document` branch, only when `list.getAttribute('data-search')` is set. It must:

1. Insert, before the filter box, a `<form class="search" role="search">` holding a label "Search the full text", an `input type="search"`, a "From year"/"To year" pair of number inputs, a submit button, an `aria-live` status `<p>` and a results `<div>`.
2. On submit:
   - If no data is loaded yet, set the status to "Loading the full text…", then `fetch(src)`, then `arrayBuffer()`.
   - If the first two bytes are `0x1f 0x8b`, decompress with `new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text()`. Otherwise decode the buffer as text, because the server already decompressed it.
   - `JSON.parse` the text.
   - On any failure, the status reads "The full text could not be loaded. The list below still works.".
3. Run `search(data, input, filter)`. The status reads "N pages in M issues" (in `data.labels` words), or "Nothing found.".
4. Render the first 50 results grouped by issue:
   - an `h3` with `volumes[v].heading + ' — ' + issue.label`;
   - a `ul` of `li` entries, each holding an `a href = fileUrl + '#page=' + page` with text "page N", then the snippet parts as text nodes and `<mark>` elements.
   - Build everything with `createElement` and `textContent`, never `innerHTML`.
   - Add a "Show more" button for the next 50.

`INDEX_CSS`: add `.search` (like `.filter`), `.search-results h3 { font-size: 1rem; margin: 1rem 0 0.25rem; }`, and `mark { background: #ffe58a; color: inherit; }`, with a dark-mode `mark` colour in the existing `prefers-color-scheme` block.

- [ ] **Step 4:** Run `npx vitest run tests/seriesIndex`; expect PASS.
- [ ] **Step 5:** Commit with `feat(index): full-text search on the index page`.

### Task 6: Build, preview, CLI

**Files:**
- Modify `src/core/seriesIndex/build.ts`, `src/cli/indexPage.ts` and `src/cli/index.ts`.
- Tests: `tests/seriesIndex/build.test.ts` and `tests/cli-index.test.ts`.

- [ ] **Step 1: Failing tests**

In `build.test.ts`, using its existing build fixture with an injected `searchPdfs: { folder, readPages }`:
- `build.files['search-data.json.gz']` is set.
- `build.search` reports pages.
- `previewLines` includes `Full-text search: 2 pages from 2 issues` plus the empty-page, missing and draft lines below.
- With no `searchPdfs`: `build.search === null`, there is no fourth file, and there are no search lines.

The `previewLines` additions, exact wording, in the template's words:

- `Full-text search: {pages} pages from {issues} {issues-word}, {KB} KB.`
- `{n} pages had no text (covers, photographs) and are left out.` (when n > 0)
- `Not found in the folder, left out of the search: {names}.` (when any)
- `Found more than once in the folder, left out of the search: {names}.` (when any)
- `Could not be read, left out of the search: {names}.` (when any)
- `These {volumes} are DRAFTS, and their text would be readable by anyone who can open this page: {headings}.` (when any)
- `The search file is over 10 MB; it may be slow to load on a phone.` (when bytes > 10 MB)

In `cli-index.test.ts`: `checkIndexFlags({ template: 't', searchPdfs: 'dir' })` carries `searchPdfs`.

- [ ] **Step 2:** Run them; expect FAIL.
- [ ] **Step 3: Implement.**

- `BuildArgs` gains `searchPdfs?: { folder: string; readPages?: (path: string) => Promise<string[]> }`.
- `IndexBuild` gains `search: SearchReport | null`.
- In `buildIndex`, after `collectIndex`:
  - when `args.searchPdfs` is set, call `buildSearchData(index, labels, folder, readPages)`;
  - `renderIndex(index, page, search !== null)`;
  - `files = { ...rendered, ...(search ? { 'search-data.json.gz': search.data } : {}) }`.
- `previewLines` appends the lines above.
- CLI:
  - `IndexCliOptions.searchPdfs?: string`;
  - `checkIndexFlags` returns `searchPdfs: o.searchPdfs ?? null`;
  - `indexAction` passes `searchPdfs: flags.searchPdfs ? { folder: flags.searchPdfs } : undefined`.
- `index.ts` gains `.option('--search-pdfs <folder>', 'add full-text search, read from the issue PDFs in this folder')`.

- [ ] **Step 4:** Run the tests and `npm run typecheck`; expect PASS.
- [ ] **Step 5:** Commit with `feat(index): build the search with the index -- preview lines and --search-pdfs`.

### Task 7: Desktop

**Files:**
- Modify `src/desktop/ipc.ts`, `src/desktop/indexHandlers.ts`, and `src/desktop/ui/seriesIndex/{state,controller,screen}.ts`.
- Tests: `tests/desktop/indexHandlers.test.ts` and `tests/desktop/ui/seriesIndex/*.test.ts`.

- `indexPreview(args)` gains `searchPdfs?: string`.
- `IndexPreview` gains `search: { lines: string[]; failed: boolean } | null`. `lines` are the search lines of `previewLines`. Export a `searchLines(build)` from `build.ts`, so the CLI and desktop share the wording. `failed` is set when anything was missing, duplicated or unreadable.
- The handler passes `searchPdfs: args.searchPdfs ? { folder: args.searchPdfs } : undefined` and fills `search`.
- **State:** `searchFolder: string | null`.
- **Screen:** above the preview, a fieldset "Full-text search (optional)" with:
  - a button **Choose the folder of PDFs…**, using the existing `api.chooseFolder()`;
  - the chosen path;
  - a **Remove** button;
  - the hint: "Each listed issue's PDF is found in this folder by its file name. Nothing is downloaded."
- Choosing or removing the folder re-runs the preview for the current template. The controller's `setTemplate` gains `searchPdfs: state.searchFolder ?? undefined`.
- The preview shows `search.lines`, as an alert when `failed`.

- [ ] **Step 1:** Failing tests:
  - The handler returns `search.lines` when `searchPdfs` is given, and the saved files then include the data file.
  - The screen shows the fieldset, and the lines when there is a preview with search.
  - The controller passes `searchFolder` to `indexPreview`.
- [ ] **Step 2:** Run them; expect FAIL.
- [ ] **Step 3:** Implement as above.
- [ ] **Step 4:** Run the full suite, `npm run typecheck` and `npm run build:desktop`; expect PASS, including `tests/desktop/rendererPurity.test.ts`.
- [ ] **Step 5:** Commit with `feat(desktop): add full-text search to an index build`.

### Task 8: Live check, docs, review

- [ ] **Build against the real series** with the CLI: `--search-pdfs "C:\Users\milesm\Documents\repos\Snake River Echoes\SRE"` with `--from-record` set to the production record and `--out` to a scratch folder. **No upload.** Report:
  - pages, issues and size;
  - empty, missing and duplicated counts.
- [ ] **Open the saved `index.html` in a browser** served locally. Use `npx http-server <scratch> -p 8123` or `python -m http.server`, because `fetch` does not work from `file://`. Then:
  - search a word known to be on a page;
  - confirm the result's page;
  - confirm the "Show more" and year filters.
- [ ] **Check `#page` survives openEQUELLA's redirect:** open one result link to the production PDF in a browser, and see whether the viewer lands on the page.
- [ ] **Docs:**
  - CLAUDE.md Status;
  - the README's series index section: `--search-pdfs` and the desktop step;
  - `docs/INSTALL.md`: a short "Add full-text search" paragraph;
  - the handoff.
- [ ] **Run a code review and /simplify**; fix what they find; push.
- [ ] **STOP and ask the operator** before uploading the rebuilt index item to production.
