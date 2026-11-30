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
  /** The site's label and address, e.g. "Production (https://content.example.edu)". */
  site: string;
  drafts: readonly Named[];
  already: readonly Named[];
  leftAlone: readonly (Named & { status: string })[];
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
  if (p.already.length > 0) parts.push(`${count(p.already.length, 'already published is', 'already published are')} skipped.`);
  if (p.leftAlone.length > 0) {
    parts.push(`${count(p.leftAlone.length, 'is', 'are')} left alone: ${list(p.leftAlone)}.`);
  }
  return parts.join(' ');
}

export function publishReport(o: {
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
  return lines.length > 0 ? lines : ['Nothing was published.'];
}
