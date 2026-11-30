// src/core/publishWords.ts
// Imports nothing: the sandboxed renderer shows the same words as the CLI.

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

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const list = (items: readonly (Named & { status: string })[]) =>
  items.map((i) => `${i.label} (${i.status})`).join('; ');

export function publishQuestion(p: {
  /**
   * The site as the surface knows it: the desktop has the operator's label
   * and the address ("Production (https://content.example.edu)"), the CLI
   * only the configured address. The rest of the question is one copy.
   */
  site: string;
  drafts: readonly Named[];
  already: readonly Named[];
  leftAlone: readonly (Named & { status: string })[];
  /** Items whose status could not be read: named, never touched. */
  unreadable: readonly (Named & { status: string })[];
  /** Whether the series index item is among `drafts`, named on its own. */
  indexItem: boolean;
}): string {
  const batchDrafts = p.indexItem ? p.drafts.length - 1 : p.drafts.length;
  const what =
    batchDrafts === 0 && p.indexItem
      ? 'the series index item'
      : count(batchDrafts, 'draft', 'drafts') + (p.indexItem ? ' and the series index item' : '');
  const parts = [
    `Publish ${what} on ${p.site}?`,
    'They become public immediately if the collection has no moderation step, or go into moderation if it has one.',
  ];
  if (p.already.length > 0) {
    const one = p.already.length === 1;
    parts.push(`${count(p.already.length, 'is', 'are')} already published and left as ${one ? 'it is' : 'they are'}.`);
  }
  if (p.leftAlone.length > 0) {
    parts.push(`${count(p.leftAlone.length, 'is', 'are')} left alone: ${list(p.leftAlone)}.`);
  }
  if (p.unreadable.length > 0) {
    parts.push(`${p.unreadable.length} could not be read and will not be touched: ${list(p.unreadable)}.`);
  }
  return parts.join(' ');
}

/**
 * Why nothing will be published, when no item is a draft -- and a FAILURE
 * when any item could not be read: nobody looked at those, so "nothing to
 * publish" would be a claim about items nobody checked.
 */
export function nothingToPublish(p: {
  already: readonly unknown[];
  leftAlone: readonly (Named & { status: string })[];
  unreadable: readonly (Named & { status: string })[];
}): { line: string; failed: boolean } {
  const parts = [`No drafts to publish: ${p.already.length} already published`];
  if (p.leftAlone.length > 0) parts.push(`${p.leftAlone.length} left alone (${list(p.leftAlone)})`);
  if (p.unreadable.length > 0) parts.push(`${p.unreadable.length} could not be read (${list(p.unreadable)})`);
  return { line: `${parts.join(', ')}.`, failed: p.unreadable.length > 0 };
}

/**
 * What each item IS after the run, and whether that is a failure: anything
 * not published, or any item that could not be read beforehand (`unreadable`,
 * from the plan -- never checked, so never reported as handled).
 */
export function publishReport(
  o: {
    live: readonly Named[];
    moderating: readonly Named[];
    notPublished: readonly (Named & { status: string; error?: string })[];
  },
  unreadable: readonly (Named & { status: string })[] = [],
): { lines: string[]; failed: boolean } {
  const lines = outcomeLines(o);
  if (unreadable.length > 0) lines.push(`Not checked: ${unreadable.length} could not be read -- ${list(unreadable)}.`);
  return {
    lines: lines.length > 0 ? lines : ['Nothing was published.'],
    failed: o.notPublished.length > 0 || unreadable.length > 0,
  };
}

function outcomeLines(o: {
  live: readonly Named[];
  moderating: readonly Named[];
  notPublished: readonly (Named & { status: string; error?: string })[];
}): string[] {
  const lines: string[] = [];
  if (o.live.length > 0) lines.push(`Live now: ${o.live.length}.`);
  if (o.moderating.length > 0) {
    lines.push(
      `In moderation: ${o.moderating.length} (the collection has a moderation step; they go live when approved).`,
    );
  }
  if (o.notPublished.length > 0) {
    const each = o.notPublished
      .map((n) => `${n.label}: ${n.status === 'draft' ? 'still draft' : n.status}${n.error ? ` (${n.error})` : ''}`)
      .join('; ');
    lines.push(`Not published: ${o.notPublished.length} -- ${each}.`);
  }
  return lines;
}
