# Publish a Batch's Drafts — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Submit exactly the drafts one upload created, so that they go live. The tool reads each item's status first, asks for one confirm, and reports what each item actually is afterwards.

**Architecture:**
- **Core (`src/core/publishDrafts.ts`):** works out each target's disposition by reading its status, submits the drafts one at a time, and reads each back.
- **Wording (`src/core/publishWords.ts`):** imports nothing, so the sandboxed renderer can show the same confirm and report text as the CLI.
- **Client:** gains `getItemStatus` and `submitItem`.
- **Front ends:** the CLI `publish` command, and on the desktop "Publish these N drafts…" (Results) and "Publish a past batch…" (Choose).

**Tech Stack:**
- TypeScript, vitest and the mock openEQUELLA server.
- Source files are CRLF, so edit them with the Edit tool.
- Typecheck with `npm run typecheck`.

**Spec:** `docs/superpowers/specs/2026-11-30-publish-drafts-design.md`

**Spec adjustment, made while planning:** the series index item can only be found through a template, because its identifier comes from the template's `index` section. So it is offered wherever a template is given: `publish --template` on the CLI and the "Publish a past batch…" flow on the desktop. Results publishes only the batch's own drafts.

---

### Task 1: Client — `getItemStatus` and `submitItem`, and the mock's submit

**Files:**
- Modify: `src/core/client.ts` (beside `getItemBean`)
- Modify: `tests/helpers/mockServer.ts`, adding a `POST /api/item/{uuid}/{v}/action/submit` route and state for:
  - `submits` (every submit received);
  - `submitBecomes` (`'live'` by default, or `'moderating'`);
  - `failSubmitFor` (uuids to refuse).
- Test: `tests/client.publish.test.ts`

Behaviour:
- `getItemStatus(uuid, version)` returns the record's `status` string. It throws `ApiError` on 404 or on a record that has no `status`.
- `submitItem(uuid, version)` POSTs to `/api/item/{uuid}/{version}/action/submit` with no body and no `message`.
- The mock refuses a submit on a non-draft item, the way openEQUELLA does: 400 with *"The item is required to be in one of [draft] for this operation"*.

- [ ] Write the failing tests: the status is read; submit flips a draft to `submitBecomes`; a refused submit surfaces openEQUELLA's message.
- [ ] Implement; run `npx vitest run tests/client.publish.test.ts`.
- [ ] Commit.

### Task 2: Core — dispositions, submit, read back

**Files:**
- Create: `src/core/publishDrafts.ts`
- Test: `tests/publishDrafts.test.ts`

```ts
export interface PublishTarget { uuid: string; version: number; label: string }
export interface PublishPlan {
  drafts: PublishTarget[];
  already: (PublishTarget & { status: string })[];   // live, moderating, review
  leftAlone: (PublishTarget & { status: string })[]; // deleted, archived, ..., or 'unreadable: <reason>'
}
export interface PublishOutcome {
  live: PublishTarget[];
  moderating: PublishTarget[];   // moderating or review after submit
  notPublished: (PublishTarget & { status: string; error?: string })[];
}
export function targetsFromRecord(record: BatchRecord): PublishTarget[];
export function targetsFromManifest(manifest: Manifest): PublishTarget[];   // entries with itemUuid
export async function planPublish(client: Pick<OeqClient, 'getItemStatus'>, targets: readonly PublishTarget[]): Promise<PublishPlan>;
export async function publishDrafts(client: Pick<OeqClient, 'getItemStatus' | 'submitItem'>, drafts: readonly PublishTarget[]): Promise<PublishOutcome>;
```

Rules:
- Statuses are read sequentially, as `linkVolumes` reads them.
- An unreadable item is left alone, never submitted.
- `publishDrafts` re-reads every item after its submit. Placement follows that read, not the submit's answer: a submit that "succeeded" but left a draft goes into `notPublished`.
- A failed submit records its message (`describeReason`) and moves on to the next item.

- [ ] Write the failing tests:
  - drafts / already / left alone (deleted, archived, unreadable);
  - submit then read back as live;
  - read back as moderating;
  - a failed submit is named and the next item still runs;
  - a deleted item is never submitted (assert `submits`).
- [ ] Implement; run the tests.
- [ ] Commit.

### Task 3: Wording — the one confirm and report

**Files:**
- Create: `src/core/publishWords.ts`. It imports nothing; renderer purity covers it.
- Test: `tests/publishWords.test.ts`

`publishQuestion({ site, drafts, already, leftAlone, indexItem })` must name:
- the site;
- the number of drafts, plus "and the series index item" when it is included;
- that **they become public immediately if the collection has no moderation step, or go into moderation if it has one**;
- how many are left alone, and why.

`publishReport(outcome, plan)` gives one line per group, naming every item that was not published, with its status and the error.

- [ ] Write the failing tests on the exact phrases above.
- [ ] Implement.
- [ ] Commit.

### Task 4: The index item, from a template

**Files:**
- Create: `findIndexTarget(client, collectionUuid, profile, fallbackSchemaUuid)` in `src/core/publishDrafts.ts`. It returns `PublishTarget | null` and goes through `resolveIndexSchema` → `indexRecord(profile.index, schema)` → `findExistingIndex`.
  - `kind: 'one'` → a target labelled "the series index item".
  - `none` / `unavailable` → `null`.
  - `many` → throw. The same refusal as the index upload: a guess is not an option.
- Test: in `tests/publishDrafts.test.ts`.

- [ ] Write the failing tests: found, not found, two found → refused.
- [ ] Implement.
- [ ] Commit.

### Task 5: CLI `publish`

**Files:**
- Create: `src/cli/publish.ts` (`checkPublishFlags`, `publishAction`)
- Modify: `src/cli/index.ts` (register the `publish` command)
- Test: `tests/cli/publish.test.ts`

The command takes `--from-record <file...>` | `--manifest <file>` (exactly one), plus `[--template <path>]` and `[--yes]`.
- A record or manifest of another site is refused before any request (`readBatchRecordsFor` / `sameSite`).
- Sign in, then `assertNotGuest`.
- Plan the dispositions and print the question. Without `--yes`, read y/N from stdin; an injectable `confirm` is the test seam.
- Publish, then print the report. Exit 1 when anything was not published.

- [ ] Write the failing tests: flag rules; refusal of another site's record; the end-to-end run against the mock (drafts submitted, the live one skipped, the deleted one untouched, exit code); answering N submits nothing.
- [ ] Implement.
- [ ] Commit.

### Task 6: Desktop

**Files:**
- Modify:
  - `src/desktop/ipc.ts`: `publishPreview({ instanceId, source, templateId? })` → `{ publishId, question, drafts, already, leftAlone }`, and `publishRun({ publishId })` → `{ report, failed }`. `source` is `{ manifestPath } | { recordPaths }`.
  - `src/desktop/preload.cts`.
  - A new `src/desktop/publishHandlers.ts`. It holds the plan by id in the main process, as `indexHandlers` holds a build, so the run submits exactly what was previewed.
- Modify:
  - the Results screen: "Publish these N drafts…" when the run made drafts;
  - the Choose screen: "Publish a past batch…", which chooses records, then an optional template, then confirms;
  - `app.ts`.
- Test: the handler tests (preview, then run, against the mock) and the screen markup tests.

- [ ] Write the failing tests.
- [ ] Implement.
- [ ] Run the full suite, the typecheck and `build:desktop`.
- [ ] Commit.

### Task 7: Hand test, docs, review

- [ ] Hand test in the dev build over CDP, against a scratch `--user-data-dir` and the mock server, or content-test as agreed.
- [ ] Update CLAUDE.md (Status, a Key domain fact: *"Make live" is reactivate; a draft is submitted*), the handoff, the README CLI section and `docs/INSTALL.md`.
- [ ] Run a code review and /simplify, and fix what they find.
- [ ] Push.
- [ ] **Live proof: STOP and ask the operator** before publishing content-test's drafts.
