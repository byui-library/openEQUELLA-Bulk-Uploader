# Publish a batch's drafts — design

Date: 2026-11-30. Approved by the operator the same day.

## Why

The Snake River Echoes series was uploaded to production as drafts on
2026-11-20: 39 items (38 volumes and the "Volume 1–25 Index" PDF), plus the
series index item. It has to go live before the planned LIMB Gallery search
can be public. The operator tried openEQUELLA's bulk action **"Make live"**.
It failed on every item with *"The item is required to be in one of
[archived] for this operation"*. That action is openEQUELLA's **reactivate**,
which only brings back an archived item. A draft has to be **submitted**
(`POST /api/item/{uuid}/{version}/action/submit`), and the operator's bulk
list offers no submit. This tool has never called it.

**Unconfirmed until the proof run below:** in a collection with no moderation
workflow, submitting a draft makes it live straight away. In a collection
*with* a workflow, the same call puts the item into moderation instead. The
tool reports which happened. It never assumes.

## What it publishes

Exactly the items one upload created, and nothing found by searching. The
source is one of:

- **A batch record** (`<sheet stem>.<site host>.index.json`). It is kept
  beside the spreadsheet and survives later runs. This is the route for a
  past batch; the Snake River Echoes production run kept one.
- **A run's manifest** (the desktop's `job.json`). It is replaced at the next
  plan, so it is used only on Results, straight after a run.

Both give each item's uuid and version. A record of another site is refused,
as `readBatchRecordsFor` already refuses one for the index.

## The steps

1. **Read each item's current status** from openEQUELLA (`GET
   /api/item/{uuid}/{version}/`, its `status`). Statuses are re-read here,
   never taken from the record, because the record says what the item was
   when it was created.
   - `draft`: will be submitted.
   - `live`, `moderating` or `review`: already published or on its way;
     skipped and counted.
   - Anything else (`deleted`, `archived`, `suspended`, `rejected`, or an
     unreadable item): **never touched**, named with its status.
2. **Confirm.** The confirm names the site, the number of drafts, and that
   they become **public immediately if the collection has no moderation
   step**. It also says how many will be left alone, and why. Nothing is
   sent before the operator agrees.
3. **Submit** each draft, one at a time, with no message.
4. **Re-read each item** and report what it is NOW: live, moderating, or
   still draft (named, with openEQUELLA's message where the submit failed).
   The report states what happened, not what was asked for.

## The index item

The series index item is separate from the batch, so it is not in the
record. When the operator publishes a batch, the tool also looks for the
series index item the same way the index build does (`findExistingIndex`),
and offers it as one more line in the same confirm. It is never published on
its own initiative.

Its identifier comes from a template's `index` section, so it can only be
found where a template is given. That means `publish --template` on the CLI
and the "Publish a past batch…" flow on the desktop, which asks for one.
Results publishes the batch's own drafts only. (Adjusted while planning,
2026-11-30.)

## Surfaces

- **CLI:** `oeq-upload publish --from-record <file>` or `--manifest <file>`,
  plus `--yes` to skip the prompt in a script. The prompt is the same text
  the desktop shows.
- **Desktop, Results:** after a run whose items are drafts, **"Publish these
  N drafts…"**.
- **Desktop, Choose:** **"Publish a past batch…"** opens a file chooser for a
  batch record.

## Proving it

1. Unit tests against the mock server: status read, skip rules, submit,
   re-read, a failed submit, and a deleted item that is never touched.
2. **content-test first.** This publishes its 36 Snake River Echoes drafts,
   and the operator is asked before it runs. Confirm signed out afterwards
   that a guest sees them.
3. **Production.** The operator runs it, signing in themselves, from the
   batch record `extracted Production.content.byui.edu.index.json`. Confirm
   signed out afterwards that a guest sees 38 volumes, the Volume 1–25 Index
   and the index item as live, and can open a PDF.

## Out of scope

- Unpublishing.
- Choosing individual items.
- Any collection's moderation settings.
