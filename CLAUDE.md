# openEQUELLA Bulk Uploader

A local tool for bulk-creating openEQUELLA contributions from a directory of files
plus a metadata spreadsheet. **One spreadsheet row becomes one contribution**,
holding either one file or every file in one folder (in `folderFiles.ts` order).
It was a strict one-file-one-item tool until the folder work of 2026-11-13; much
of the commentary below predates that and says "file" where it now means "row".

Works at any openEQUELLA institution. BYU-Idaho (`https://content.byui.edu`) is
one configuration of it, not the only one it fits — but it is the **only** one
it has ever been run against.

Replaces an older, no-longer-working tool by Jim Kurian.

## Status

**Read [docs/SESSION-HANDOFF.md](docs/SESSION-HANDOFF.md) first.** It states
where the work stands and exactly what to do next.

**The CLI is finished and has run in production** — 37 jury videos contributed
to BYU-Idaho Faculty Content on 2026-08-04, every one verified byte-for-byte
against its source file.

**The desktop GUI is finished, released and merged.** Seven screens, a
sandboxed renderer, per-instance encrypted credentials, a typed IPC contract.
First released as v0.1.0 and clean-machine tested by the operator.

**Sign-in works on both instances.** Authorization-code flow, `src/core/authCode.ts`.
Not a blocker any more; the handoff records what the fix actually was.

**The metadata extractor is finished and merged** (PR #2 and PR #3). It builds
the spreadsheet from a folder of PDFs and Word files so nobody types it by
hand -- core, `oeq-upload extract`, and three desktop screens.

**Collection templates are finished and merged** (PR #5, PR #6). A template is
a profile JSON in `templates/`; supporting a new collection is configuration,
never code. One ships: `templates/alumni-obituary.profile.json`.

**The institution-agnostic work is MERGED** (PRs #7, #8, #9). Username/password
sign-in, collections and schemas discovered from the API, an operator-managed
instance list, nothing BYU-Idaho-specific read at runtime, and `check` grown
into a compatibility probe. Typecheck clean, `build:desktop` clean. `main`
carries everything and no PR is open.

**The sign-in state plan is COMPLETE — rows 1 to 14, five tasks, merged as
PR #15 and released in v1.2.1.** Its value was not the tasks; it was what
testing the STATES turned up, none of which 2221 tests could see:

- **A refused token had no way out.** `hasToken` reads the STORE, so a token the
  server rejects is indistinguishable from a good one — no warning, no sign-in
  button, and a collection list that keeps failing. `currentUser(instanceId)`
  returning null is the signal, TYPED rather than matched in the prose of the
  error, because a 403 here carries an empty body. **A server fault is
  deliberately not that signal**: a browser flow that cannot help is worse than
  an error.
- **That fix then broke password sites**, and only reasoning about the next row
  of the table caught it — the offer IS the OAuth browser flow and the notice
  beside it says so, so a password site would have been told something false
  about how it signs in.
- **Switching a site to a password silently destroyed its client secret**, in
  contradiction of the store's own rule, written in two places, that
  `forgetOAuth` is the ONLY thing that removes one. A password entry now carries
  the OAuth record **dormant** — kept, never read to sign in — and `forgetOAuth`
  clears it whichever mode the site is in today.
- **The wipe understated itself.** `clearSettings` unlinks `settings.enc`
  outright; the confirm described *"the saved client ID and secret"* — one site,
  one credential, and one a password-mode operator does not even have. **A
  confirm that understates what it confirms is worse than no confirm: it
  collects consent for something other than what happens.** The control is now
  labelled **"Clear all credentials…"**.

**Choose starts on the collection the site was set up against** (operator's
decision, 2026-08-20). This was deliberately NOT remembered — the collection
decides where real items land and the target collection has no moderation
workflow — so two conditions keep it honest: only if the server listed it, and
only when nothing is chosen yet. It is pre-selected and **never written back**,
because `Instance.collectionUuid` is what Setup read the schema from and what
filled the attachment field in.

**Every screen but Progress now has a way off it.** Choose and Results both
carry "Site settings for {site}…" and "Sign out of {site}…", and Setup has a
Back that saves nothing, offered only when it was opened from somewhere.
Progress deliberately has none: signing out under a running batch would end the
session the runner uploads through.

**Setup fills the attachment-ID field in from the schema.** Choosing a
collection reads its schema; where that schema declares exactly one leaf whose
last segment is `attachment(s)` -- BYUI_MWDL declares exactly one,
`BYUI_extended/attachments/attachment` -- the field is filled and the verdict
line says it was. Never over what the operator typed, never on a re-render (a
cleared field has to stay cleared), and never when the schema declares two:
picking between them would be the institution-specific assumption this branch
exists to remove. **2283 tests across 106 files** (2026-10-02).

That was spec 1 of two. **Spec 2 — publishing the repository — happened, and
the repository is PUBLIC, by the operator's decision (confirmed 2026-10-02).**
Verified that day: `gh repo view` reports `"visibility": "PUBLIC"` and an
anonymous request returns 200. It was first public 2026-08-03 to 2026-08-18,
was made private on 2026-08-18, and was public again by 2026-10-02 — when, and
by whom, is not recorded. `LICENSE` is present and `package.json` declares
`"license": "Apache-2.0"`. Every release and its installers are world-readable.

**Everything committed here IS public.** No credential, no real name, no real
spreadsheet, no institutional detail. The "every person is invented" convention
below is a hard rule, not a tidiness preference.

**History was REWRITTEN on 2026-10-02 and force-pushed** — `main` and every
tag. The real names, birth and death dates, towns, causes of death and quoted
document text from the obituary batch were replaced throughout all 360 commits
and their messages with the pseudonyms the tree already used. Verified: the
current tree came through byte-identical, and no real token survives in any
commit or message. **Every commit hash before that date changed**; hashes
quoted in older notes, PR descriptions and review comments refer to the old
history and will not resolve locally. Two things the rewrite did not do, both
by the operator's decision:

- **The operator's own identity stays** — real name, institutional email, and
  the `schema/sample.xml` identity block below remain in history, and on the
  author line of every commit regardless.
- **No GitHub Support purge was requested.** Pull requests #1–#16 still
  reference the old commits, which GitHub keeps reachable by hash. The
  operator judged the data not sensitive enough to pursue it. Copies cloned
  while it was public (240 clones from 56 unique sources in the first fifteen
  days) are beyond reach either way.

**That violation happened once, and is now fixed.** The operator’s real
surname reached 48 places — test fixtures, two docs, a comment recording a
live cookie measurement — and `schema/sample.xml` carried a whole identity
block: username, given name, surname and institutional email, from a real
contributed item kept as the golden output target. All of it is scrubbed, on
its own branch, reviewed as a change of its own. **It is still in published
history**, deliberately: the 2026-10-02 rewrite covered third parties only.
Do not re-introduce a real name to describe the incident — this paragraph
used to quote the surname it was warning about.

**Electron 44 is MERGED (PR #17)**, replacing an out-of-support Electron 33
that ships in every installer up to v1.2.2. Checked by launching the dev and
packaged builds over CDP, not only by the suite. Not yet in any release, and
released in v1.3.0 (2026-11-17), the first release to carry it; not yet
installed on a staff machine.

**Several files on one contribution is MERGED (PR #20) and RELEASED in
v1.3.0** (2026-11-17; built from 2026-11-13). A row's `attachment name` may name a
subfolder; every file in it becomes an attachment of one item, in
`folderFiles.ts#orderFiles` order. Manifest v2 (`files: ManifestFile[]`); v1
still loads. The extractor gains `--per-folder` / a desktop toggle and the
`each` column option; the model pass does NOT run on folder rows. Proven live
before design (2026-11-11, content-test): one staging area, N PUTs, one
`POST /api/item` with N attachments is accepted, **order is kept**, client
uuids are honoured. A live folder batch through the desktop app worked
(2026-11-17) and showed descriptions far too long, now capped (see the
description-length fact below). Branch pushed. **A model description for
folder rows is BUILT** (2026-11-17,
[spec](docs/superpowers/specs/2026-11-17-folder-descriptions-design.md)): the
model reads the start of every issue, its claims are checked against all of
them joined, and `{ "ai": true, "after": true }` writes it after the
template's fixed sentence, never replacing it. Run live with the operator's
model on 2026-11-17 ("worked very well"). Next: the series index page.
Design: [docs/superpowers/specs/2026-11-13-multi-file-items-design.md](docs/superpowers/specs/2026-11-13-multi-file-items-design.md).

**The series index page is BUILT, REVIEWED, LIVE-TESTED, MERGED (PR #21) and
RELEASED in v1.4.0** (2026-11-19). One page
listing every volume of a serial, each linking to its item and each issue to
its PDF, as `index.html`/`.css`/`.js`, saved to a folder for another web
server and/or uploaded as one openEQUELLA item that a rebuild updates in
place. Built from one of two sources: **a batch record** the run keeps beside
the spreadsheet (`<sheet stem>.<site host>.index.json`, the main route, by the
operator's design), or **a search of the collection**, narrowed by the
template's `index.titleStartsWith`, for series uploaded before records
existed. `oeq-upload index [--from-record <file...>]`, `run --index-record`;
on the desktop Review's "Keep a record of this batch…" box, Results' "Build an
index page from this batch…", and Choose's "Build an index of this
collection…" / "Build an index from saved batch records…". Draft and live
volumes are listed alike; a volume two items claim is HELD BACK and named,
never guessed; a partial listing builds nothing; gaps in the run are named.
Optionally a link to the index becomes every listed volume's first
attachment, idempotently. Four code reviews and a /simplify ran over it, all
findings fixed or explicitly declined; no Copilot review (no credits that
month). **The live run PASSED on content-test through the search
route** (36 volumes, 94 issues; files, upload as draft, rebuild in place, links
added to all 36 exactly once, a second link run adding none). **The
batch-record route is unit-tested but NOT yet run live** -- the operator chose
not to re-upload the series; do it on the next real upload.
Design: [docs/superpowers/specs/2026-11-18-series-index-design.md](docs/superpowers/specs/2026-11-18-series-index-design.md).

**Sites can be added from Sign-in and removed one at a time** (2026-11-19,
MERGED as PR #22 and RELEASED in v1.5.0;
[spec](docs/superpowers/specs/2026-11-19-add-and-remove-sites-design.md)).
The operator, installing v1.4.0 to upload to production, could not find how
to add a second site: the only route was Sign-in, then "Settings for {site}…",
then Setup's own dropdown. Sign-in now offers **"Add another site…" as a
button under its "Site" dropdown -- never as an option IN the dropdown**,
because arrowing through a closed `<select>` on Windows fires `change` for
every option passed, and an option that navigated would drop someone stepping
between test and production into Setup. Setup offers **"Remove this site…"**
for a saved site (`removeInstance`: ends its sessions first, clears the token
only if it is that site's, then deletes its entry, password and model in one
write). The app still opens on the FIRST site, by the operator's decision, so
a session never starts on production because of yesterday. Hand-tested over
CDP with `--user-data-dir` pointed at a scratch folder: **the dev and packaged
builds share `%APPDATA%\oeq-bulk-uploader`**, so a hand test without it
writes into the store the operator's installed copy is using.

**Publishing a batch's drafts is MERGED (PR #23) and RELEASED in v1.6.0**
(2026-12-01; live-tested on content-test the same day -- both the Results
and the past-batch routes;
[spec](docs/superpowers/specs/2026-11-30-publish-drafts-design.md)). The
Snake River Echoes series sat on production as 39 drafts plus the index
item, and openEQUELLA's bulk "Make live" failed on every one (see the Key
domain fact). `oeq-upload publish --from-record|--manifest [--template]
[--yes]`, Results' "Publish this batch's drafts…", Choose's "Publish a past
batch…". One core flow (`core/publishDrafts.ts`): `readPublishBatch` (no
request; another site refused), `planBatch` (every status read from
openEQUELLA, never the record), `publishDrafts` (submit, then READ BACK).
An item that could not be read is never touched and FAILS the run. **Run
on PRODUCTION 2026-12-01** by the operator, from
`extracted Production.content.byui.edu.index.json` with the Snake River
Echoes template: it asked to publish 36 drafts (3 of the 39 were already
live, and were skipped). Verified signed out afterwards: all 39 live, the
series index item live, its `index.html` and a volume PDF open to a guest.
**Snake River Echoes is public.**

**Full-text search on the series index page (Phase 1) is MERGED (PR #24) and
RELEASED in v1.7.0** (2026-12-01; reviewed and simplified; the production
index item is not yet rebuilt with it -- the operator does that with the
release; [spec](docs/superpowers/specs/2026-11-30-series-search-design.md)),
for LIMB Gallery, BYU-Idaho's archives portal, which will frame the page.
"Add full-text search" on the index flow / `index --search-pdfs <folder>`
reads every listed issue's PDF, page by page, FROM DISK (found by exact name;
missing, duplicated and unreadable named), into a fourth file
`search-data.json.gz`; the page's script searches it in the browser (every
word, "phrases", case and accents ignored, series order, marked snippets,
year filter, 50 at a time) and links to `…/file.pdf#page=N`. **Measured on
the real series:** 38 volumes, 102 issues, 3,117 pages with text (135
without), 3.4 MB, built in 24 s; "Teton Dam" finds Vol 5 Issue 2 (1976)
page 4; checked in Chrome, and `#page` survives openEQUELLA's redirect. The
live check also caught that a BATCH-RECORD index build listed items by the
state recorded at upload ("draft" an hour after publishing) -- it now reads
each item's current status. **v1.7.1** (PR #25), from Special Collections staff:
results open in a new tab, a tip to quote topics, and curly quotes count as
quotes. Phase 2 (staff-approved subjects) is not
started.

**v1.2.2 fixes password sign-in, which is BROKEN in v1.2.1 and earlier at
both BYU-Idaho sites**, because openEQUELLA now refuses the old query-string
login (see the password bullet under Key domain facts). Released and tagged
2026-11-12 from PR #18, still on Electron 33. Staff who sign in with a
password need it. OAuth users are unaffected.

**v1.2.1 was released and tagged before that.** (v1.1.1 is the
release the two paragraphs below describe, and both still apply to anyone
upgrading from it.) Two things staff
must be told about that release: **they will
re-enter their credentials once** (deliberate — the store version changed and
Setup explains it), and **they must choose their collection on Setup**, which is
what fills the attachment field in from the schema. Skipping it leaves the field
blank and their contributions silently lose
`BYUI_extended/attachments/attachment`.

**Password auth is VERIFIED against a live instance** — 2026-08-13,
`content-test.byui.edu`, an ordinary openEQUELLA account, driven through the
desktop app's own stored credentials and code path: `POST /api/auth/login`
returned 200, `currentuser` identified the real user, and all 29 contributable
collections came back. This file previously said it was unverified and must not
be described as working; that is superseded.

**It took a defect to get there, and hand-testing is what found it.** The
provider kept only `JSESSIONID` from the sign-in response and discarded the
load balancer's `AWSALB`/`ROUTEID` cookies, so every request landed on a
backend that had never seen the session — served as **guest, 200, empty list**.
The whole test suite passed throughout. See the cookie-jar fact below.

Description extraction is tiered — a stated field, then a named section
(`Abstract`, `Summary`, …), then the opening paragraph, then eventually a
language model. **Tiers 1–3 are built.** Anything from tier 3, and any section
that ran to the length cap, is always flagged in `_notes`.

**Tier 4 — the language model — is BUILT and merged.** It was
deferred by the operator on 2026-08-10 ("hold off on the ai piece for now") and
taken up again on 2026-08-14. `src/core/ai/` holds it; either front end can run
it; the shipped obituary template enables it on `MWDL/description` and on
nothing else. Design:
[docs/superpowers/specs/2026-08-14-llm-provider-design.md](docs/superpowers/specs/2026-08-14-llm-provider-design.md).

**It has now been run against two real models, and that split the question in
two.** Ten scanned obituaries, `llama3.2:3b` on CPU (2026-08-14) and then
`llama3.1:8b` on a GPU (2026-08-16), both served locally by Ollama:
**fabrication is measured and guarded, and whether the kept descriptions are
GOOD is still a human judgement.** Two of the ten generated descriptions
asserted facts the documents do not contain, so `src/core/ai/verify.ts` was
built and every generated value is now checked against the document before it is
written — see the verification fact below for the evidence and the measurement.
The 8B run is strong evidence the kept descriptions now follow house style,
which is not the same thing as being worth cataloguing: no assertion in the
suite can say a description reads well or serves a cataloguer, and none tries.
What was already tested is the machinery — the rule about what may be
overwritten, the cap, every failure path, and the guarantee that an institution
which configures no endpoint sends nothing anywhere.

**Released as v1.0.0** on 2026-08-07. Packaging is tag-driven: bump the version
in package.json, tag `vX.Y.Z`, push the tag, and .github/workflows/release.yml
builds both Windows installers and creates the GitHub Release. **The repo is
PUBLIC** (see Status above) -- this is the sentence a next reader consults when
deciding what may safely be committed, so it is the worst one in this file to
leave wrong. Staff still get the executable from the network share, so the
Release remains the version archive in practice; it is also world-readable,
along with every artifact attached to it.

The wire format is settled — the `{ type: 'file', filename, description, uuid }`
attachment payload was confirmed by the production run, not just by
`schema/swagger.json`, which does not model openEQUELLA's polymorphic
attachment subtypes.

The spec lives at
[docs/superpowers/specs/2026-08-03-oeq-bulk-uploader-design.md](docs/superpowers/specs/2026-08-03-oeq-bulk-uploader-design.md).

## Repository layout

```text
files/            Batch inputs — MP4s + spreadsheet. GITIGNORED (size + student names).
src/core/         All logic. Free of CLI, MCP and Electron concerns. Reused by every front end.
  folderFiles.ts    THE upload order of a folder's files (orderFiles) and what a folder
                    contributes (listFolderFiles). Plan, run and extractor all use it.
  folderReport.ts   Pure. How a plan lists each folder row's files -- CLI, MCP and desktop.
  attachmentOrder.ts  Pure, renderer-safe. Both halves of the `attachment order` cell, and
                    reorderFiles -- the one rule for matching an order to a folder.
  discovery.ts      Parses /api/collection and /api/schema. PURE — never fetches, so every
                    response shape is pinned against a recorded fixture.
  schemaCache.ts    A fetched schema on disk, keyed (instance url, schema uuid). Exists so
                    extract/ stays offline. Every read failure returns null, never throws.
  passwordAuth.ts   UsernamePasswordAuth. Cookie-based; no expiry logic — a 401 goes through
                    client.ts's existing invalidate-and-retry-once path.
  instanceUrl.ts    Validate/normalise an operator-typed address. HTTPS enforcement lives here.
  redact.ts         One redactor for secrets on the wire. Used by every error path.
src/core/extract/ Build the spreadsheet from a folder of files. Never touches the network.
  length.ts         Imports nothing. DESCRIPTION_LIMIT (1,000), limitFor, shortenText -- the
                    one length rule for the extractor, the model pass and plan's warning.
src/core/ai/      The language-model pass. SEPARATE FROM extract/ because it is async and
                  does I/O, which extract/ must never be. Runs AFTER extraction, over the
                  finished rows.
  eligible.ts       Pure. The rule: which cells a model may write. The safety property.
  slice.ts          Pure. How much of a document to send, and how the budget is divided.
                    sliceFolder: the start of each of a folder row's files, budget split evenly.
  prompt.ts         Pure. Builds the request; cleans and judges the reply.
  verify.ts         Pure. Which claims in a reply the document does not support. The guard.
  provider.ts       One OpenAI-compatible HTTP call. Injectable fetch. Every failure throws.
  fill.ts           The pass itself. Mutates rows, flags every write, discloses in the item.
  pass.ts           One construction of provider+options, so CLI and desktop cannot diverge.
  confirm.ts        The consent text. ONE copy, shown by both surfaces. Renderer-safe.
  defaults.ts       budget/cap. Imports NOTHING -- Setup reads it from the sandboxed renderer.
  endpoint.ts       Is this address on this machine? Decides the dialog and the key rule.
  review.ts         Two counts: what is wrong, and what a machine wrote. Renderer-safe.
src/core/seriesIndex/  The series index page. collect (hits -> volumes; holds back, never
                  guesses), render (three deterministic files), record (the item's record
                  from the template), publish (create, or update in place), links (the
                  index link on every volume), build (ONE build for CLI and desktop).
  batchRecord.ts    What a run created, for an index: a projection of the manifest,
                    rewritten whole after every row, carried forward across runs of
                    one sheet. runKeepingRecord is the ONE lifecycle CLI and desktop
                    share; a record that cannot be written never fails the run.
src/cli/          plan | run | status | retry | login | logout | check | extract | index
  indexPage.ts      `oeq-upload index`. Flag rules checked before any I/O.
src/mcp/          Nine MCP tools
src/desktop/      Electron app. Renderer is sandboxed: NO Node access, no `node:` imports.
  indexHandlers.ts  The index build, HELD in the main process by id, so save and upload use
                    the previewed bytes.
src/desktop/ui/extract/  The extract flow's own state, controller and screens.
src/desktop/ui/seriesIndex/  The index flow's state, controller and screen.
scripts/
  probe-instance.mjs  Read-only live probe. Committed so any institution can run it against
                      their own site and answer the response-shape questions themselves.
schema/           openEQUELLA schema reference material (committed).
  _entity.xml       BYU-Idaho's BYUI_MWDL export, uuid c93181f3-a443-41bf-9afe-ac9f7daf90b7.
                    Still `--schema-file`'s default, so it is the one institution-specific
                    default left in the CLI; elsewhere, export and pass your own.
  sample.xml        A real contributed item, used as the golden target for output
  oai_dc_limb.xsl   OAI Dublin Core export transform
docs/             Specs and design docs.
tests/fixtures/   Anonymized test data. Never put real student names here.
tests/fixtures/api/  Real /api/collection and /api/schema responses, recorded by the probe on
                     2026-08-12 and trimmed (security blocks and owner uuids stripped).
```

## Key domain facts

These were established by inspecting the instance and existing data. They are
easy to get wrong from first principles.

**Some of them are BYU-Idaho's configuration, not properties of openEQUELLA.**
They are marked. Reading one as universal is how `MWDL/title` came to be
hardcoded into duplicate detection; treat every marked fact as an example of a
shape, never as a value the code may assume.

- **A schema declares its own name and description paths, and the tool reads
  them.** `namePath` / `descriptionPath` over REST, `<itemNamePath>` /
  `<itemDescriptionPath>` in an `_entity.xml` export — note the REST spelling
  differs from the export's, and the probe of 2026-08-12 is the only reason we
  know. Where a schema declares no name path the answer is **null**, and every
  consumer must report "could not check" rather than substitute a guess.
- *(BYU-Idaho production's configuration — NOT universal)* **A collection LIST
  entry MAY carry `schema: { uuid }`**, and where it does, a chosen collection
  resolves to its schema in one hop with no follow-up request. Confirmed live
  on `content.byui.edu`, 2026-08-12.

  **It is absent on `content-test.byui.edu`**, measured 2026-08-17 by pasting
  the URL into a signed-in browser: all 29 entries carry only `uuid`, `name`,
  `nameStrings`, `readonly` and `links`, **with and without `full=true`**,
  while the recorded production fixture carries `description`, `owner`,
  `schema`, `filestoreId` and the rest. Two instances of the same product
  answer the same request with different entity shapes.

  This bullet used to state the one-hop resolution as a property of
  openEQUELLA. It is not, and reading it that way is the mistake this file
  warns about at the top of this section. **Where the list carries no schema,
  `parseCollections` yields `schema: ''`**, and everything downstream of it —
  the attachment-field autofill on Setup, the schema-derived title path in the
  duplicate check — has nothing to read. Not yet handled in code; see the
  handoff.
- **A schema's `definition` comes back over REST as nested JSON, not XML**, so
  `parseSchemaPaths` (which parses the export) cannot be reused on that path —
  `discovery.ts` walks the tree instead. The two must agree: parse
  `schema/_entity.xml` one way, walk `tests/fixtures/api/schema.json` the
  other, and assert the results match. They describe one schema, so any
  disagreement is a bug in one of them. That cross-check found three: the `xml`
  root must be stripped, containers must not be emitted (openEQUELLA cannot
  store a value at one), and `@attr` keys are addressable segments while `_`
  keys are metadata.
- *(BYU-Idaho's configuration)* **Schema**: `BYUI_MWDL`, uuid
  `c93181f3-a443-41bf-9afe-ac9f7daf90b7`. Declares `/MWDL/title` and
  `/MWDL/description`. 158 valid xpaths from the export, 98 of them under
  `BYUI_extended`. **Target collection**: "BYU-Idaho Faculty Content", itemdef
  `bb348ab1-7a81-4e37-8ef7-adc095ade4f9`, one of 29 the account can contribute
  to, across two distinct schemas — an institution really can have more than
  one. **That collection has no moderation workflow**, so publishing puts an
  item live immediately with no queue to catch mistakes. Draft is the default
  for this reason, and nothing in the code knows whether any other collection
  is the same.
- **Spreadsheet convention**: row 1 headers are literal schema xpaths
  (`MWDL/title`, `MWDL/creators/creator`, …). `attachment name` is a reserved
  header naming the file on disk; it is never written as metadata.
- **The attachment-uuid field is configuration, and defaults to written-nowhere.**
  `OEQ_ATTACHMENT_UUID_PATH` names it; BYU-Idaho sets it to
  `BYUI_extended/attachments/attachment`, which holds the attachment UUID, not
  the filename — even though incoming spreadsheets put the filename there. The
  tool substitutes the real UUID. Left blank, no such field is written at all:
  it is a convenience index a schema may declare, the attachment is linked
  through the attachment API regardless, and writing a guessed path would put
  metadata outside the collection's schema on every item. Note that
  `schema/sample.xml` shows ~170 UUIDs on a single-attachment item; that is
  accreted junk from repeated bulk edits, not the intended pattern.
- **openEQUELLA answers an unauthenticated request with 200, not 401.** Probed
  against `content-test.byui.edu` on 2026-08-13 with no credentials at all:

  ```text
  GET /api/content/currentuser  -> 200  { "username": "guest", "guest": true }
  GET /api/collection?privilege=CREATE_ITEM
                                -> 200  { "available": 29, "results": [] }
  ```

  Note `available: 29` beside **zero** rows -- the server says "there are 29,
  you get none". **This cost four defects at once**, all the same shape: a
  successful HTTP call taken as proof of sign-in. `currentUser()` dropped the
  `guest` field, so `check` reported *"Identity ok -- logged in as guest"*, and
  the collection dropdown rendered "No collections match", indistinguishable
  from an account that genuinely has none. **Two reliable signals exist and
  must be used: `guest: true` on `/api/content/currentuser`, and `available > 0`
  with an empty `results`.** A failed `POST /api/auth/login` *does* return 401 --
  but it still issues a JSESSIONID, and that cookie yields a guest session, so
  holding a cookie is not proof either.
- **A session is the WHOLE cookie jar, not just `JSESSIONID`.** Measured on
  `content-test.byui.edu`, 2026-08-12, with a real account. One sign-in
  response set four cookies, and which of them went back decided who the
  instance thought you were:

  ```text
  Set-Cookie: AWSALB (124 chars), AWSALBCORS (124), JSESSIONID (32), ROUTEID (2)

  JSESSIONID alone -> username=guest,      guest=true
  all four         -> username=<operator>, guest=false
  ```

  (The real account name is not recorded. What was measured is that one request
  was answered as the guest and the other as the signed-in operator.)

  The instance is behind an AWS load balancer; `AWSALB` and `ROUTEID` carry the
  routing state that reaches the backend actually holding the session, and
  without them the request lands on one that has never seen it. **openEQUELLA
  serves that as guest -- 200, empty-but-plausible data -- rather than
  rejecting it**, which is the previous bullet's failure mode arriving through
  a different door and is why this went unnoticed: the desktop collection list
  simply looked empty. `passwordAuth.ts` therefore keeps every cookie the
  sign-in set and sends them all back. Any future cookie-carrying auth path
  must do the same.
- *(BYU-Idaho's configuration)* **Authentication is SSO-backed** (Okta via
  `id.churchofjesuschrist.org`). Interactive login cannot be automated. The API
  client needs `CREATE_ITEM` on the target collection; `VIEW_APIDOCS` gates
  `/api/swagger.json`. Everywhere else, `OEQ_AUTH_MODE=password` is the
  expected route.
- **`OEQ_AUTH_MODE` defaults to `code`, NOT to `password`.** The desktop's
  Setup screen offers username and password first, with OAuth behind an
  Advanced disclosure -- that is the UI default, and it is a different thing
  from the env default. A site that sets `OEQ_USERNAME`/`OEQ_PASSWORD` and
  nothing else silently gets OAuth, and openEQUELLA answers with `No OAuth
  client can be found with the supplied client_id (null)`, naming neither the
  variables they set nor the one they didn't. `runPreflight` detects exactly
  that combination and says so; do not describe password mode as "the default"
  without saying which surface.
- **The password travels in a JSON body, and the query form is DEAD.**
  `POST /api/auth/login` with `{"username","password"}` and
  `content-type: application/json`. Until late 2026 openEQUELLA took them as
  query parameters (`?username=&password=`, which `schema/swagger.json` still
  documents). Measured 2026-11-11 with a made-up account against BOTH
  `content.byui.edu` and `content-test.byui.edu`: the query form now answers
  **415** "RESTEASY003065: Cannot consume content type" whatever content type
  is sent, and a JSON body is the only form accepted. **v1.2.1 and earlier
  cannot sign in with a password at either site.** No fallback to the query
  form, by the operator's decision (2026-11-11): nobody has asked for one. The
  swagger file disagreeing with the server is now the sixth time. Plain http
  is still *refused* rather than warned about, and nothing may put the request
  body into a log, a message or the manifest. **`normaliseInstanceUrl` rejects loopback over
  http too** -- this file used to say "(loopback exempted)" here, and that is
  wrong about the rule. The exemption is `preflight.ts#httpsCheck`'s alone: it
  *reports* a loopback base URL as passing, and per its own docblock that verdict
  is only ever reachable in the OAuth modes, because `OEQ_AUTH_MODE=password`
  against `http://localhost` fails when `UsernamePasswordAuth` is constructed,
  before any report is built. Note this is the OPPOSITE of the model endpoint
  rule below, and deliberately: there the reason to refuse http is a bearer key,
  which loopback genuinely removes. `tests/passwordAuth.test.ts` walks
  every string reachable from a thrown error for the password in literal,
  percent-encoded and JSON-escaped form. `redact.ts` matches the URL forms
  as fixed strings and ANY JSON spelling (each character literal, `\uXXXX` in
  either hex case, or its short escape) by one pattern, because a list of
  serialiser spellings cannot keep up; both are mutation-checked. **A constant
  message the code wrote is never redacted**: a weak password that is also a
  word in it would leave a marker whose position reveals it. That guard exists because a debug line added later
  would leak passwords into a file the operator emails around asking for help.
- **BYU-Idaho's OAuth client cannot do the client-credentials grant.** Probed
  2026-08-12: it answers `invalid_client` — *"To use the Client Credentials
  flow your client must be registered with a fixed user"*. This file previously
  said unattended runs require that grant; they cannot use it as registered.
  `OEQ_AUTH_MODE=code` (authorization code, interactive) is the working path
  here, and `password` is the path for institutions that are not behind SSO.
- **The duplicate check matches the schema's declared item name path exactly**
  -- `/xml/<namePath>` in the search API's `where` clause, not free-text `q`,
  whose matching semantics are unconfirmed and would raise false alarms. At
  BYU-Idaho that resolves to `/xml/MWDL/title`, which is what this file used to
  state as the literal; hardcoding it made the clause match nothing anywhere
  else, so every row came back clean from a check that never looked. **With no
  declared name path, no search is issued at all and every pending row is
  `could-not-check`** -- returning an empty list there would borrow the
  vocabulary of "checked, all clean". CONFIRMED against production: the clause
  filters, and an attachment's filename is at `attachments[].filename`. A
  result carries NO `name` field, even with `info=basic`. `showall=true` is
  mandatory or it cannot see this tool's own drafts.
- **The identifier path is resolved by matching leaf name, and reports "not
  checked" when it cannot be.** Unlike the title, openEQUELLA declares no
  identifier path -- a schema declares a name path and a description path and
  nothing else -- so `resolveIdentifierPath` matches the schema's REAL paths on
  the leaf `identifier`, ties going to the top-level section the declared name
  path lives in. At BYU-Idaho that yields `MWDL/identifier`, the literal it used
  to hardcode. Where nothing matches, the batch gets **one warning saying the
  check did not run and why**, never an empty warning list. That distinction is
  the whole point: **a check that reports success without running is the bug
  this codebase has now had twice** -- first `MWDL/identifier` against a column
  the extractor never produced, then `MWDL/title` at any institution but this
  one. Both reported "no duplicates" by never having looked.
- **Stored desktop credentials were a clean break at v3, not a migration.** v2
  keyed entries by the literal ids `production` and `test` -- the names of two
  addresses this tool no longer ships. `loadAll`'s existing "unrecognised shape
  -> empty" path discards them with no rekeying step, and Setup shows a
  one-sentence notice explaining the blank form, because a silently empty Setup
  reads as a broken app. Migration was the only option that could lose what it
  existed to protect, and it would have faithfully preserved credentials the
  operator was resetting anyway.
- **The instance list ships EMPTY, and each site carries a "live" flag
  defaulting to ON.** Deleting BYU-Idaho's two hardcoded addresses left the
  banner shouting red on every configured site, and a warning that fires on
  everything stops being a warning. The flag is per-instance configuration; the
  banner reads it rather than inferring from an id that no longer exists. Note
  the banner shows the operator's own label for the site, uppercased, not the
  word PRODUCTION.
- **A collection template is just a profile JSON** in `templates/`. Supporting a
  new collection is configuration, never code -- a code pack per collection
  would need a developer each time. `dateNear`, `datePair` and `compose` are
  generic sources; nothing in the code knows what an obituary is.
- **Read prose, not numbers, from OCR.** Scanned obituaries state the death date
  in both a numeric header and a sentence. OCR destroyed the header on 7 of 10
  files while every spelled-out date survived -- letters carry more redundancy
  than digits. Reading the prose took recovery from 3 of 10 to 9 of 10.
- **A session can only be ended by the provider that holds it, and the desktop
  builds a new one per IPC call.** `UsernamePasswordAuth.logout()` PUTs
  `/api/auth/logout` with its own cookie jar; a provider that never signed in
  makes no request at all. So in password mode every desktop handler call
  signs in again -- one live server session per call -- and before
  `src/desktop/session.ts`'s registry there was nothing left to log out.
  Building a provider from the stored credential to log out would have signed
  in FIRST and then ended that brand-new session, leaving the real one alive;
  the CLI reached the same conclusion and declined (`LogoutDeps.auth`). The
  registry keeps every provider reachable by instance id so Forget and quit can
  end the sessions that actually exist. **Reusing one provider per instance
  would also stop the leak, and is deliberately NOT done**: one long-lived
  session would serve every later request, and a session openEQUELLA has since
  expired is answered as the guest with 200 and empty data, never a 401.
- **One item may hold several files, and openEQUELLA keeps their order.**
  Proven live on content-test, 2026-11-11, and checked by the operator in
  openEQUELLA's own interface: one staging area, several `PUT`s, one
  `POST /api/item` listing N attachments creates one item whose attachments
  appear in the order sent, each with the client-supplied uuid. That is the
  whole mechanism of a folder row. **The order is ONE decision, recorded in
  the spreadsheet's reserved `attachment order` column** and frozen into the
  manifest by `plan`, so plan, Review and run cannot disagree. `plan` refuses a
  row whose column does not name exactly the folder's files; blank means
  natural name order (`folderFiles.ts#orderFiles`), which puts `1972-73` BEFORE
  `1972` because digits sort before `Vol`. How the column gets filled went
  through three decisions on 2026-11-16, and the history matters: rename-only
  (13 Nov) -> "Option C", patterns CHECK only -> **part numbers ORDER** (a real
  volume crosses a year boundary, so a year in a name says nothing about
  sequence). Reviewing and changing the order was the operator's explicit
  requirement, and there are two ways: the desktop Review screen's ↑/↓
  (`applyFolderOrders`, written into the job just before the run, as
  duplicate choices are; moot for a row that will not upload) and the cell in
  Excel. **The builder writes the cell ONLY where part order differs from
  name order** -- an always-written list went stale on any rename and plan
  refused the folder. `core/attachmentOrder.ts` owns the cell's format and
  `reorderFiles`, the one matching rule the upload and the renderer share. **`extract/sequenceChecks.ts` is deliberately
  NEUTRAL** -- `{part}`, `{group}`, `{year}` plus per-template `labels` for the
  messages (Snake River Echoes: issue / volume) -- renamed from journal terms
  BEFORE the first release so no template is ever written in a journal-only
  form; the next collection's shape is unknown, so nothing beyond the
  vocabulary was generalised. A file of another group or two files claiming
  one part HOLD the folder back (left out of the spreadsheet); unnumbered
  files, gaps and dates running backwards -- in a folder or across the run of
  groups -- are NOTES. It NEVER moves a file: a misnamed file in the right
  folder is indistinguishable from a right name in the wrong one. The checks
  run at extract time because only the extractor has the template; a
  hand-made spreadsheet is unchecked, and the docs say so. On the real
  38-volume batch, after the operator's fixes, the log is one line: Vol 27's
  unnumbered commemorative issue, attached last.
- **An item's stable address is `/items/{uuid}/0/`, and its file's is
  `/items/{uuid}/0/{file}`** -- `0` meaning the latest version; they redirect
  to the item page and to `/file/{uuid}/{version}/{file}`, and survive later
  edits. `/file/{uuid}/0/...` answers **500** and `/items/{uuid}/latest/`
  **404** (content-test, 2026-11-17). An HTML file attachment is served as
  `text/html` and its relative CSS and JS load, so an item can be a web page.
  **A `#page=N` fragment survives the redirect** to `/file/...`, and Chrome's
  PDF viewer opens at that page (production, 2026-12-01) -- which is what
  the series search's result links rely on.
- **An item can be edited IN PLACE.** `PUT /api/item/{uuid}/{v}/?file={staging}`
  with the item's own bean replaces the files and keeps the uuid, the version
  and every attachment uuid (2026-11-17). With **no** `file` parameter the
  same PUT reorders attachments, or adds a `{ type: 'url' }` one first,
  without touching the files, and openEQUELLA's item page lists attachments
  in the order sent (2026-11-18). Send no `file` at all then: what was
  checked is its absence, never an empty `?file=`.
- **`/api/search` returns an item's `status` ONLY when `info` includes
  `detail`.** `info=basic` gives uuid, version, name, description and links,
  and nothing else (content-test, 2026-11-18). The index asked for
  `basic,attachment`, so no item carried a status, and the first live preview
  listed **0 volumes**, filing all 116,086 items in the collection as "not in
  the series". 2,759 tests could not see it, because the mock sent `status`
  whatever `info` asked for. The mock now models `info`, and a listing whose
  items carry no status is refused rather than read as "nothing listed".
- **`showall=true` returns DELETED items too.** It is mandatory (see the
  duplicate-check bullet), so every reader of a search must filter by status
  itself. The index lists only `live`, `draft`, `moderating` and `review`; a
  deleted index item is never updated in place; and the volume-link step
  never edits a deleted or archived volume. On content-test the Snake River
  Echoes series is 36 draft volumes beside **77 deleted copies** -- the
  "eight duplicated volumes" expected before the live run were deleted
  copies, and nothing is held back once status is read. Volumes 10 and 11
  exist only as deleted items, which is why the preview names gaps.
- **A search page is at most 50 items.** `length` over 50 answers **500**,
  *"Length must be less than or equal to 50"* (content-test, 2026-11-18). The
  Snake River Echoes volumes share their collection with 116,086 other items,
  so reading it whole is 2,322 requests, about 15-25 minutes. That is why the
  batch record exists.
- **Free-text `q` depends on WHO ASKS; a `where` prefix does not.**
  `q=SRE_*` returned 115 items to an anonymous session and **38 to the
  signed-in operator -- all deleted, every live volume missing**
  (content-test, 2026-11-18). A full anonymous read of the collection matched
  the anonymous `q` exactly, and that proved nothing about the signed-in
  user: **a check run as one identity does not establish behaviour for
  another.** `where=/xml/MWDL/title LIKE 'Snake River%'` returned the same 74
  items to both, every volume among them. A LIKE that STARTS with a wildcard
  is refused -- **500**, *"Like queries must not start with wildcard"* -- so
  only a prefix can be expressed, and a `where` LIKE on
  `/xml/item/attachments/attachment/file` matched nothing. Hence the
  template's `index.titleStartsWith`, sent on the schema's declared name
  path: a `%` in it is refused, a `_` allowed (it can only widen the read).
- **A description is one or two paragraphs -- 1,000 characters -- and a
  section that never ends is not one.** The first live folder batch
  (2026-11-17) uploaded 4,000-character passages from the middle of a
  journal's articles: no template was chosen, a mid-article 'Description'
  heading matched, the section never ended, and the old code KEPT what the
  cap reached, flagged. A flag did not stop it reaching the catalogue. Now a
  section with no ending is rejected (noted, next source), a section or
  opening is cut to a whole sentence within `limitFor(column)` and NOTED --
  never flagged, or `eligible.ts` would let a model replace a trimmed real
  abstract -- the model is told the limit and refused whole over it, and
  `plan` warns about a long description -- typed by hand too -- without
  cutting it. A label, table cell or property is cut only on an explicit
  `maxLength`: they fill name lists too. **The operator's own wording is never
  cut**, and neither is generated prose.
- **A draft is SUBMITTED; "Make live" is something else.** openEQUELLA's bulk
  action *Make live* is reactivate, for ARCHIVED items only: on production,
  2026-11-30, it failed on every Snake River Echoes draft with *"The item is
  required to be in one of [archived] for this operation"*, and the bulk list
  offers no submit. A draft goes live through `POST
  /api/item/{uuid}/{version}/action/submit` -- CONFIRMED on content-test,
  2026-12-01: a starter-kit draft in Special Collections (no moderation
  workflow) read back `live`, and a signed-out GET saw `status: live` and
  opened its file. In a collection with a workflow it would go into
  moderation instead (not measured), which is why the tool reads each item
  back rather than assume. Running "Publish a past batch…" on the same
  record afterwards asked nothing and reported it already published.
- **Signed-out search lists DRAFTS, titles included.** Measured 2026-11-30 on
  both sites: an anonymous `/api/search2` returned draft items (on
  content-test, obituary drafts with names). Anything built for the public
  must filter to `live` itself, and the exposure is worth raising with the
  openEQUELLA administrator.
- **The front end sends `Access-Control-Allow-Origin` TWICE** on `/api/*`
  (openEQUELLA's own `CorsInterceptor` plus the Apache in front), which
  browsers reject -- so a page on another site cannot call the API directly
  from the browser. `/items/...` file URLs carry it once, and send no
  `X-Frame-Options`, so an item page can be framed (content-test, 2026-11-30).
- **Shared owners are not ACLs.** The legacy `currentItem.addSharedOwner(...)`
  script sets collaborators (`item/collaborativeowners/collaborator`), which is
  a different mechanism from access control. Out of scope for v1.

## Conventions

- TypeScript on Node. Core logic in `src/core/` must stay free of CLI and MCP
  concerns so both front ends are thin wrappers.
- **The MCP layer never streams file bytes.** It plans, validates, launches, and
  monitors. Uploading belongs to the runner process.
- Never commit real spreadsheets, `.env` files, or media.
- **Every person in a test, a fixture, a comment or a doc is invented.** The
  jury data uses botanical surnames (Aster, Birch, Cedar, Juniper, Rowan, Thorn,
  Wren); the alumni-obituary examples use Larkspar/Larkspur, Fennel, Linden,
  Bracken, Teasel, Sorrel, Alder, Clover, Willow and Hawthorn. **They are
  pseudonyms and must stay that way, and so must the dates, towns and causes of
  death beside them** — a real death date under an invented name still
  identifies someone. This rule is written here because it was broken — not
  once but repeatedly: the real names of ten deceased people, with birth and
  death dates, towns and causes of death, reached the tests, the README, the
  specs and the source comments during the obituary work. Three scrubs
  (`84edbef`, `c9dd956`, and the dates one after them) each missed something,
  and a fourth on 2026-10-02 still found two real birth-and-death date pairs in
  the tree. The repository was public throughout, so history had to be
  rewritten (see Status). Working from a real batch is
  fine; typing what you saw into the repository is not.
- **Nothing reachable from `src/desktop/ui/` may import `node:*` or `electron`.**
  The renderer is sandboxed. Such an import does not fail loudly — it kills the
  whole module graph and the window renders blank, with nothing on the terminal.
  This happened: `ui/extract/controller.ts` imported a core module that reached
  `node:fs` three hops down, and all 590 tests still passed, because vitest runs
  in Node. `tests/desktop/rendererPurity.test.ts` now walks the import graph and
  fails the build instead. If the renderer needs something a Node-dependent
  module computes, compute it in the main process and send it over IPC.
- **Mutation testing has a trap here: source files are CRLF in the working
  copy.** A `perl` or `sed` pattern containing `\n` silently matches nothing,
  so the mutation never applies, the suite comes back green, and the result is
  indistinguishable from a well-covered test. This has produced a false "all
  passing" twice. Apply mutations with the Edit tool and confirm the file
  actually changed before believing a green run. The same CRLF issue already
  broke multi-line `node -e` string replaces once.
- **`noUnusedLocals` is NOT enabled.** `tsconfig.json` sets `strict` and
  `noUncheckedIndexedAccess` only. Do not rely on the typecheck to find a dead
  import — it will not. Stated here because a plan and several task briefs
  asserted otherwise.
- **Any input whose `input` event triggers a re-render must call
  `ui/dom.ts#keepCaret`.** Screens render by replacing `innerHTML`, so the input
  is destroyed and recreated on every keystroke; without it the field loses
  focus after one character, or types backwards if it re-focuses without
  restoring the caret. Both shipped for months unnoticed.
- **An escape applied on the way out must be removed on the way in, and the two
  halves live in one module.** The extractor writes document text into a CSV the
  operator opens in Excel, which executes a cell beginning `=`, `+`, `-` or `@`
  — so those values are guarded with an apostrophe. But `plan` reads that same
  spreadsheet back and uploads what it finds, so guarding without unguarding
  would write a character that was never in the document into a permanent
  catalogue record: a data-integrity bug bought with a security fix, in a tool
  whose whole purpose is faithful records. `src/core/formulaGuard.ts` therefore
  owns both directions and the trigger list they share, and
  `unguardFormula(guardFormula(v)) === v` is pinned for every shape they
  distinguish — including a value that already began with an apostrophe, which
  has to be escaped too or the reader cannot tell the guard from the data. The
  test that matters is the round trip through `writeCsv` → `readSheet`, because
  it asserts what openEQUELLA would actually receive.
- **An edit copies the record whole and changes what it names; a control that
  governs part of a value says which part.** Both halves were violated at once
  in the shipped profile editor, and neither was visible in 2069 tests.
  `setDefault` rebuilt a `Column` from a list of fields it meant to keep, so it
  dropped the three it had never been told about — destroying the shipped
  obituary template's `as: birth_date` alias and leaving a profile
  `parseProfile` would refuse to load. The columns screen showed one source per
  column and wrote back a one-element list, so choosing from the dropdown
  deleted every later tier and **silently switched the language model off**.
  A list of fields to preserve is wrong again the day a field is added; a copy
  is not. And where a control genuinely cannot govern the whole value yet, the
  screen must NAME what it is leaving alone rather than count it — a hint
  pointing at an expansion that does not exist is a claim to retract later.
- **Never put a `style` attribute in rendered markup. The CSP blocks it
  silently.** `index.html` sets `default-src 'self'` with no `style-src`, so
  Chromium refuses inline styles — *"Refused to apply inline style because it
  violates …"* — while leaving the attribute visibly present in the DOM. Set
  the property through the DOM API instead (`el.style.width = …`), which CSP
  does not block. **Do not add `'unsafe-inline'`**: this app renders
  operator-supplied spreadsheet and document text into the DOM, so the policy
  is load-bearing. The progress bar broke on exactly this and shipped broken
  from v0.1.0 through two releases and a production run — and not as a dead
  bar. `.progress-bar__fill` had no width in CSS, so `width: auto` filled the
  track: operators were shown a **completed** bar for the whole of every run.
- **Never build an instance URL with `new URL('/path', base)`.** An absolute
  path replaces the base's path outright, so `https://host/oeq` silently
  becomes `https://host/oauth/...`. openEQUELLA is commonly deployed under a
  path prefix. Use `instanceEndpoint(baseUrl, path)` from
  `src/core/instanceUrl.ts`. This was wrong at ten sites at once, including
  `client.ts`, through which every API request passes.
- **A build script must fail loudly when a required asset is missing.**
  `copy-ui-assets.mjs` swallowed every error with `.catch(() => {})`, so a
  build missing `index.html` completed successfully and opened a **blank
  window** — this project's known catastrophic failure, which cost a full
  session to diagnose once already, with the build configured to hide it.
- **Do not assert semantically meaningless ordering in tests.** Cookie order in
  a `Cookie` header is the live example: RFC 6265 says a server must not depend
  on it, so asserting it couples the test to an iteration order that may change
  harmlessly. Compare a sorted set of whole pairs — not `toContain`, which
  passes for `AWSALB=lb; Path=/` and would drop the guard against echoing
  cookie attributes back.
- **`resolve()` is synchronous and `src/core/extract/` never touches the
  network. The model pass is separate FOR THAT REASON and must stay so.** The
  design framed the model as "one more source in the union", which is right for
  configuration and wrong for execution: making `resolve` async ripples through
  `buildRow`, `extract.ts` and `extractHandlers.ts` and drags network concerns
  into the extractor whose offline-ness is what lets an operator build a
  spreadsheet without signing in to anything. `{ ai: true }` is therefore a
  MARKER — `resolve` returns empty for it — and `core/ai/fill.ts` reads the
  finished rows afterwards. Two further things fall out of that order and are
  only available there: the rule is evaluated on the COMPLETED row, and the
  confirmation needs a count that does not exist until tiers 1–3 have run.
- **A model may fill an empty cell or replace a FLAGGED one, never one a source
  was sure of** — and "flagged" is structural, not a judgement. It means a
  source attached a note to that cell (`row.flagged[path]`), so a tier that
  starts flagging itself becomes model-replaceable with nobody having to
  remember, and `eligible.ts` cannot drift out of step with the sources. A
  re-derived opinion about which values "look uncertain" is a second judgement
  free to disagree with the one the operator is reading in `_notes`. Note the
  live consequence on the shipped obituary template: `compose` attaches no note,
  so a partially composed description (`Born 1907-11-13` and nothing else) is a
  stated value and is never sent. **Measured on a real batch of ten documents,
  2026-08-14: the model fired on 1 of 10 rows**, because `compose` produced a
  value for the other nine. That is the rule working as designed, not the feature
  failing, and it is the number to expect.
- **A language model fabricates checkable facts, the prompt does not stop it, and
  a flag is not a guard — so a generated value is verified against the document
  before it is written, and one carrying an unsupported claim is refused whole.**
  Established by running the feature against a real batch on 2026-08-14 — ten
  scanned obituaries, `llama3.2:3b` served locally by Ollama. (Ten generated
  descriptions and the 1-of-10 eligibility figure above are not in conflict:
  the shipped template sends almost nothing, so getting ten outputs to read means
  the scratch evaluation profile Task 13 of the plan prescribes — never a
  loosened rule.) **2 of 10 generated descriptions asserted facts the source
  documents do not contain**: an
  affiliated institution neither document mentions, and in one case a full death
  date for a document that states no date of any kind. The shipped prompt says,
  in as many words, *"Use only what the document states. Do not invent names,
  dates, places or events"*, and the profile instruction says to include the
  affiliation clause only where the document supports it. **Neither held.** It is
  not a misreading either: that document was processed **three times at
  temperature 0 and produced three different death dates**, so what is happening
  is the generation of a plausibly shaped value to fill a slot. Everything
  downstream behaved correctly — the cell was flagged, `_source` read `ai`, and
  the note told the operator to check — and that is exactly what made the point.
  In a collection with no moderation workflow, a fabricated date a reviewer skims
  past is permanent and indistinguishable from a real one. `verify.ts` therefore
  runs between a usable reply and a written cell, never after, and `fill.ts`
  discards the WHOLE value when any checkable claim fails: this tool does not
  edit generated prose, and a half-removed sentence reads as complete while
  meaning something different. **Built from invented fixtures only, then run
  against those ten real documents it had never seen: 2 of 2 fabrications
  refused, 8 of 8 supported descriptions kept, zero false rejections.** The
  checks derive from the profile's own configuration — a `presence` source's
  trigger list is an operator saying which claims this collection cares about —
  and from the document's own text. **Nothing in it knows anything about any
  collection**, which is what makes it survive at another institution; a list of
  colleges would be the hardcoded assumption an entire release was spent
  removing. **What it buys is bounded, and saying so is part of the fact.** It
  catches a claim the document does not support. It cannot tell whether a
  supported date is attached to the right person — a model can still say
  something false using only true tokens — and it does not read prose at all,
  because paraphrase is legitimate description and checking it would have
  rejected the eight good ones. Every model-written cell stays flagged for that
  reason.
- **The prompt is not the lever; model capability is, and verification covers
  the residue.** The same ten documents were re-run on 2026-08-16 with
  `llama3.1:8b` on a GPU. **8 of 8 written outputs followed the house style**,
  where `llama3.2:3b` managed about three of eight — the rest prepended names,
  gave an age where a death date belongs, or wrote prose sentences naming a
  hospital. Nothing about the instruction changed between the runs, **so do not
  elaborate the prompt against a weak model** — the house-style failures were
  never the wording's fault, and rewriting it would have been work aimed at a
  problem that was not there. And capability is not the guard either: **the same
  two documents defeated both models** —
  one states no date of any kind, the other never mentions the institution it
  claimed — and both were refused both times, which is the argument for
  verification rather than better prompting. Nothing ungrounded reached the
  spreadsheet, confirmed by an independent audit against the sources. **State
  the caveat wherever the result is stated:** that run passed the date checks
  partly because `llama3.1:8b` answers in ISO format. Ten documents, one
  collection, one language, is evidence, not coverage.
- **The verifier reads English month names and numeric date forms ONLY, and
  says so rather than blaming the document.** `Falleció el 6 de enero de 1916`
  states a day and `verify.ts` sees only the year, so a correct day-precision
  description of it is refused. Refusing is the safe direction and stays; the
  wording is what had to change, because *"the document states no such date"* is
  a claim about the document when all that is known is that no date **this tool
  can read** supports the value. Stated, never silent — in `verify.ts`, in
  `MONTH_NAMES` in `src/core/extract/dates.ts` (the one array both recognisers
  are built from), in the README and in `docs/INSTALL.md`. Adding a language is
  adding its month names there and its numeral words to `verify.ts`'s `SMALL`;
  note the three-letter stem must stay distinct, since both patterns abbreviate
  on it.
- **Consent must be CARRIED, not re-derived.** `extractRun` used to resolve the
  model endpoint from its own read of the store and send, holding no evidence
  anyone had agreed. The renderer's read and the main process's read agreed on
  what an unreadable store MEANT and were making different OBSERVATIONS — a
  throw meant "no model, carry on without asking" on one side and "no model,
  send nothing" on the other — so a transient IPC failure on the renderer's
  read, which is exactly when no dialog is shown, produced a full hosted send.
  `modelApproved` is now a condition of resolving the endpoint at all, and
  absent means no. Any decision a human makes on one side of a boundary must
  cross it as data; the far side must never reconstruct it.
- **Redact before truncating.** Cutting a message to length and then redacting
  leaves the redactor a fragment to match, it matches nothing, and a prefix
  walks out — up to 163 characters of a 164-character key. A leak-walker that
  searches for the whole secret is blind to this, and one asserted
  `provider.ts` was clean while it was leaking; `tests/ai/provider.test.ts` now
  searches for every prefix. The same order applies to any cause chain: an error
  object this code did not build cannot be redacted from the outside, which is
  why `OpenAiCompatibleProvider` attaches no `cause` at all.
- **A bearer key does not cross plain http unless the host is this machine.**
  Exactly that one combination is refused — http, plus a key, plus a non-loopback
  host. `normaliseInstanceUrl` is deliberately NOT reused for a model address:
  it refuses all http, loopback included, because openEQUELLA's sign-in sends
  the password (a JSON body since late 2026, the query string before), and that
  is a rule about openEQUELLA which does not transfer. Reusing it would ban `http://localhost:11434/v1`, which is what every
  local runtime serves and what the local half of this design rests on.
- **`_notes` never reaches openEQUELLA** — `plan.ts` skips every column
  `schema.ts#isAnnotationHeader` recognises (any header starting with `_`)
  while building the manifest. That is what makes it safe to quote
  discarded model output there, and it is also why `aiProvenance` exists: the
  spreadsheet flags are invisible to every future reader of the catalogue, so a
  profile that wants the disclosure to survive must name an ordinary metadata
  column to hold it.
- **`ExtractedRow.aiWritten` exists so a counter can subtract expected model
  writes BY IDENTITY.** Both surfaces counted "rows needing review" as
  `notes.length > 0`, which was right while every note meant something had gone
  wrong; every model write is flagged without exception, so one enabled column
  turns that into "400 of 400 need review" and buries the row that genuinely
  failed. `aiWritten[path].note` is the exact string that was pushed, so the
  subtraction is set membership. Matching the prose instead is wrong in both
  directions: a reworded note silently stops being subtracted, and a real
  failure that happens to mention a model ("not sent to the model -- this file
  has no text to read") starts being.
- **A reply truncated at `max_tokens` is a FAILURE, not a value.** `finish_reason:
  'length'` has to be checked before the content, because a cut-off reply is a
  perfectly well-formed non-empty string: it sails through every emptiness check,
  through `cleanReply` as `ok`, and into a permanent catalogue record ending
  mid-sentence, carrying the ordinary "please check this" note and nothing
  anywhere saying it was cut. Only the explicit value counts — several backends
  omit the field, and treating absence as truncation fails every call against
  them.

## Process

- **Read the PR review comments before merging.** Automated review has
  commented on every PR in this repository since #1 and nobody read any of it
  until 2026-08-13. There were **17 comments; seven were real defects**, one of
  them user-visible and shipping since v0.1.0. They cost nothing to find.
- **A review finding is usually narrower than the problem it points at.** Both
  confirmed instances: the path-prefix comment named 2 sites, there were 10;
  the cookie-order comment named 1 assertion, there were 4. Treat a finding as
  a sample of a class, not an inventory — grep for the pattern before fixing
  the line.
- **Check that a refutation is valid before abandoning a hypothesis.** The
  load-balancer cookie theory was raised, then dropped because a probe showed
  both variants empty — but that run's sign-in status was never visible, and if
  the sign-in itself failed both would read guest and the test proves nothing.
  It was the right answer, discarded on evidence that could not support the
  conclusion, and rediscovered an hour later.
- **A commit pushed after its PR is merged is stranded.** It is invisible to
  `git branch --merged`, which reports ancestry rather than whether the work
  arrived. This repo has lost commits that way twice. **Before deleting any
  branch, diff its content against `main`**, and after merging a PR, check
  whether anything landed on the branch since.
- **Hand-testing finds what the suite cannot.** One screenshot of an empty
  dropdown produced six defects with all 1236 tests passing throughout. Every
  serious fault in this project has lived at a boundary the tests do not
  cross — the browser, the real schema, the DOM, the packaged build, the
  seam between two halves of the program, and now the live server's idea of
  what a successful response means.

## Working notes

- A Playwright profile with a live SSO session may exist under the session
  scratchpad. openEQUELLA's `JSESSIONID` is session-scoped, so it does not
  survive a browser restart — re-login is interactive each time.
- `schema/swagger.json` has been captured from the live instance and is
  committed. It confirmed the staging upload endpoints and that a
  client-supplied attachment uuid is accepted (`AttachmentBean.uuid`), but it
  does not settle everything: `AttachmentBean` has no `filename`/`type`
  property at all, because the spec doesn't model openEQUELLA's polymorphic
  attachment subtypes. Whether this tool's `{ type: 'file', filename, ... }`
  payload shape is correct is still unverified and is exactly what the live
  smoke test in the README exists to confirm. See the header comment in
  `src/core/client.ts` for the full CONFIRMED/UNVERIFIED breakdown.
- It also **refuted two assumptions the entire test suite agreed with**: the
  staging area is a `?file=` query parameter (not a body field), and
  `GET /search` defaults `showall=false`, which made the duplicate pre-flight
  blind to the drafts this tool creates. Both are fixed.
- OAuth endpoints are **not** under `basePath: /api`, so swagger.json does not
  describe them. Verified by probe: `/oauth/authorise` is canonical (British
  spelling); `/oauth/authorize` 302-redirects to it. The registered
  `redirectUrl` is the site root, and the server strips its trailing slash.
- `OEQ_SCHEMA_UUID` is recorded in the manifest but **never sent anywhere**.
  Don't chase it. (It used to be true that schema validation always read the
  local `schema/_entity.xml`. It no longer is: the desktop fetches the chosen
  collection's schema and caches it per instance, and `runPreflight` reads it
  from the API. `plan` and `extract` still read `--schema-file`.)
- **`plan` and `check` read the schema from different sources**, and can
  disagree — `plan` from the local `--schema-file` export, `runPreflight` from
  the API. A schema edited on the server since the export was taken is the case
  where they diverge. Known seam, deliberately left open on
  `feature/institution-agnostic`. If it is closed, **the API is the authority
  and the local file is the offline fallback**, not the other way round.
- **Extraction must stay offline.** `src/core/extract/` never touches the
  network, which is what lets an operator build a spreadsheet without signing
  in to anything. Moving the schema onto the API threatened that, which is the
  entire reason `schemaCache.ts` exists. With no cache, extraction still runs
  against the bundled export and reports columns as unvalidated — blocking the
  offline half of the tool on a network call nobody asked for would trade a
  real capability for a check.
- **`npm run desktop` fails in the VS Code terminal** with *"does not provide
  an export named 'BrowserWindow'"*, because that shell sets
  `ELECTRON_RUN_AS_NODE=1`, which makes Electron run as plain Node. Clear it
  first: `Remove-Item Env:ELECTRON_RUN_AS_NODE` (PowerShell) or
  `unset ELECTRON_RUN_AS_NODE` (bash). Not a build fault (2026-11-18).
