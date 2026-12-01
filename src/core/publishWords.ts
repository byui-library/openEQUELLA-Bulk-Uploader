// src/core/publishWords.ts
// Imports nothing that reaches node:*: the sandboxed renderer shows the same words as the CLI.
import { plural } from './seriesIndex/words.js';

/**
 * The one confirm and the one report for publishing a batch's drafts. ONE
 * copy, shown by both surfaces, so they cannot say different things about the
 * same act.
 *
 * The confirm names everything the publish does and everything it leaves
 * alone. It does not claim the items go live: whether they do or go into
 * moderation is the collection's setting, which this tool does not know, so
 * both outcomes are named -- a confirm that understates what it confirms
 * collects consent for something other than what happens.
 */

interface Named {
  label: string;
}
type Statused = Named & { status: string };

/** A target: one of the batch's items, or the series index item. */
interface Target extends Named {
  kind: 'batch' | 'index';
}

/** What `planBatch` found, as far as anything needs to SAY it. */
export interface PlanView {
  drafts: readonly Target[];
  already: readonly Named[];
  leftAlone: readonly Statused[];
  unreadable: readonly Statused[];
}

/** What `publishDrafts` reports, as far as anything needs to say it. */
export interface OutcomeView {
  live: readonly Named[];
  moderating: readonly Named[];
  notPublished: readonly (Statused & { error?: string })[];
}

/** One line of a report. `failure` lines go to stderr on the CLI and make the run fail. */
export interface ReportLine {
  text: string;
  failure: boolean;
}

/** Said when the operator declines the question. */
export const DECLINED = 'Nothing was published.';

const list = (items: readonly Statused[]) => items.map((i) => `${i.label} (${i.status})`).join('; ');

export function publishQuestion(
  /**
   * The site as the surface knows it: the desktop has the operator's label
   * and the address ("Production (https://content.example.edu)"), the CLI
   * only the configured address. The rest of the question is one copy.
   */
  site: string,
  plan: PlanView,
): string {
  const batch = plan.drafts.filter((d) => d.kind === 'batch').length;
  const index = plan.drafts.some((d) => d.kind === 'index');
  const what =
    batch === 0 && index
      ? 'the series index item'
      : plural(batch, 'draft', 'drafts') + (index ? ' and the series index item' : '');
  const parts = [
    `Publish ${what} on ${site}?`,
    'They become public immediately if the collection has no moderation step, or go into moderation if it has one.',
  ];
  if (plan.already.length > 0) {
    const one = plan.already.length === 1;
    parts.push(`${plural(plan.already.length, 'is', 'are')} already published and left as ${one ? 'it is' : 'they are'}.`);
  }
  if (plan.leftAlone.length > 0) {
    parts.push(`${plural(plan.leftAlone.length, 'is', 'are')} left alone: ${list(plan.leftAlone)}.`);
  }
  if (plan.unreadable.length > 0) {
    parts.push(`${plan.unreadable.length} could not be read and will not be touched: ${list(plan.unreadable)}.`);
  }
  return parts.join(' ');
}

/**
 * What happened -- or, with no `outcome`, why nothing will (the plan has no
 * draft) -- and whether that is a FAILURE. Anything not published fails; so
 * does any item that could not be read beforehand: nobody checked it, so it
 * is never reported as handled.
 */
export function publishReport(plan: PlanView, outcome: OutcomeView | null): { lines: ReportLine[]; failed: boolean } {
  const lines: ReportLine[] = [];
  if (outcome === null) {
    const alone = plan.leftAlone.length > 0 ? `, ${plan.leftAlone.length} left alone (${list(plan.leftAlone)})` : '';
    lines.push({ text: `No drafts to publish: ${plan.already.length} already published${alone}.`, failure: false });
  } else {
    if (outcome.live.length > 0) lines.push({ text: `Live now: ${outcome.live.length}.`, failure: false });
    if (outcome.moderating.length > 0) {
      lines.push({
        text: `In moderation: ${outcome.moderating.length} (the collection has a moderation step; they go live when approved).`,
        failure: false,
      });
    }
    if (outcome.notPublished.length > 0) {
      const each = outcome.notPublished
        .map((n) => `${n.label}: ${n.status === 'draft' ? 'still draft' : n.status}${n.error ? ` (${n.error})` : ''}`)
        .join('; ');
      lines.push({ text: `Not published: ${outcome.notPublished.length} -- ${each}.`, failure: true });
    }
    if (lines.length === 0) lines.push({ text: DECLINED, failure: false });
  }
  if (plan.unreadable.length > 0) {
    lines.push({ text: `Not checked: ${plan.unreadable.length} could not be read -- ${list(plan.unreadable)}.`, failure: true });
  }
  return { lines, failed: lines.some((l) => l.failure) };
}
