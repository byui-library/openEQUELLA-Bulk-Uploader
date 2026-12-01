# Full-text search on the series index page — Phase 1 design

Date: 2026-11-30. Approved by the operator the same day, section by section.

## Why

LIMB Gallery is BYU-Idaho's portal to its archives and special collections.
It needs a search box that finds words **inside** the Snake River Echoes
issues and takes the reader to **the page** they are on. openEQUELLA cannot do
this:

- Its search returns items only. `keywordFoundInAttachment` says whether a
  word was in a file; it gives no page and no snippet.
- It indexes at most 100,000 characters per file (Tika, no OCR).
- From another site, the browser cannot call its API at all: the front end
  sends `Access-Control-Allow-Origin` twice, and browsers reject a response
  that does.

So the series index page gets its own full-text search.

**Phase 2**, a separate spec, covers subject terms. They will be suggested by
a model, approved by staff and written to each volume's openEQUELLA record.
The search shows a subject filter once volumes carry subjects. Nothing in
Phase 1 depends on Phase 2.

## Decisions (operator, 2026-11-30)

- **Scope:** the Snake River Echoes PDFs only. They already carry OCR text.
  Measured on three issues (1972, 1983, 2004): 24–28 pages, 2,500–2,900
  characters a page, at most 2 pages without text, which are covers and
  photographs. 103 issue PDFs in all, about 2,700 pages and about 7 MB of
  text. No OCR step.
- **A result is a page, with a snippet,** and it opens the PDF at that page.
- **Approach A:**
  - One compressed text file beside the index page.
  - It is loaded on the first search, and the search runs in the browser.
  - No server.
  - The same page, framed in LIMB Gallery. openEQUELLA sends no
    `X-Frame-Options`, measured on content-test.
- **Updates:** on demand, from the Bulk Uploader, as part of building the
  index page.
- **Filters:** volume or year range. Subjects come in Phase 2.

## Part 1: building the search text (Bulk Uploader)

- **Where:** "Build an index page" gains an optional step, **"Add full-text
  search"**, which asks for the folder of PDFs. The CLI equivalent is
  `oeq-upload index … --search-pdfs <folder>`. Without that step the index is
  built exactly as today.
- **Matching files by name, never guessing.** The index build already knows
  every listed volume's files by name, from the batch record or the collection
  listing. Each file is looked up by that exact name anywhere under the chosen
  folder.
  - A file not found is **left out of the search and named** in the preview.
  - So is a name that appears twice under the folder: which copy is right is
    a guess.
- **Text, page by page, from the PDFs on disk,** with the same `pdfjs-dist`
  reader the extractor uses. Nothing is downloaded from openEQUELLA.
  - Pages under 20 characters count as "without text" in the preview.
  - Words split across a line by OCR ("irri- gation") are joined.
  - A file that cannot be read is named in the preview and left out.
- **What is searchable:** only volumes the index page lists. Held-back,
  withdrawn and not-in-series items are never included.
- **The drafts warning.** The index lists drafts as well as live volumes, by
  the operator's earlier decision. The preview therefore warns when any listed
  volume is a draft: its text would be readable by anyone who can open the
  page. Nothing is refused, because a draft index item is itself private; the
  warning is there so a public page is never built over drafts by accident.
- **Output:** one more file beside `index.html`, `index.css` and `index.js`,
  called `search-data.json.gz` (gzip, binary).
  - It is saved to the folder, and/or uploaded with the index item.
  - A rebuild replaces it in place, like the other three.
  - The preview gives its size, and warns if it is over 10 MB.
- **Deterministic:** the same PDFs and the same index produce the same bytes,
  so a rebuild with nothing changed changes nothing.

## Part 2: the search on the page

- **Layout:** a search box at the top of the index page; the volume list
  stays below, unchanged.
- **Progressive enhancement**, as the current filter is: the script inserts
  the box. With scripting off, the page is the volume list as now.
- **First search:** shows *"Loading the full text…"*, fetches
  `search-data.json.gz` (relative to the page), and unpacks it in the browser
  (`DecompressionStream('gzip')`). If that fails, the box says so, and the
  list keeps working.
- **Matching:**
  - Every word typed must appear on the page, in any order.
  - Case and accents are ignored.
  - A "quoted phrase" must appear as typed, ignoring case and spacing.
- **Results:**
  - **In series order** (volume, issue, page), as an archive reader expects.
  - Grouped under each issue, as "Volume 12, Issue 4 (1983)", in the
    template's own words.
  - One line per matching page: "page 14", a snippet of about 160 characters
    around the first match, and the words highlighted.
  - Each line links to `…/items/{uuid}/0/{file}#page=14`, the PDF at that
    page. Whether the `#page` fragment survives openEQUELLA's redirect is to
    be **checked live**; if it does not, the link is to the file and the
    result names the page.
  - The first 50 pages are shown, then "Show more". The count is stated: "312
    pages in 41 issues".
  - All text from the data file is inserted as text, never as markup.
- **Filters:** a volume range and a year range, built from the volumes the
  data file lists. A subject filter appears in Phase 2, when there are
  subjects.
- **LIMB Gallery:** an `<iframe>` of the page. No other code.

## Data file

One JSON object, gzipped:

- `version: 1`
- `labels`: the template's words for an issue and a volume.
- `volumes`: in order, each `{ group, heading, itemUrl, years }`.
- `issues`: in order, each `{ volume, label, fileUrl }`. `volume` is an index
  into `volumes`.
- `pages`: each `{ issue, page, text }`. `issue` is an index into `issues`.
  Pages without text are left out.

## Testing

- **Building:**
  - matching by name;
  - a missing file and a duplicated name, both named;
  - joining OCR hyphenation;
  - pages without text are counted;
  - the drafts warning;
  - deterministic output;
  - against small invented PDFs made in the test, never real issues.
- **Searching:**
  - The search code is the shipped script, run in Node the way the current
    filter is tested.
  - It covers matching all words, phrases, ignoring case and accents, series
    order, snippets, highlighting that inserts no markup, filters, and "Show
    more".
- **Live check:** build against the real series folder. Confirm the size and
  the page count, that a known word lands on its page, and that `#page`
  survives the redirect.

## Out of scope

- Subjects (Phase 2).
- Other series and collections.
- Searching openEQUELLA's own index.
- OCR.
- Hosting other than openEQUELLA or a plain web server.
