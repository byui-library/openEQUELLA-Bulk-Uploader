// src/desktop/ui/publishPanel.ts
// Renderer-only: imports nothing that reaches node:* (rendererPurity.test.ts).
import type { TemplateSummary } from '../../core/extract/templates.js';
import { escapeHtml } from './dom.js';

/**
 * Publishing a batch's drafts, as Results and Choose show it. The question the
 * operator agrees to and the report of what happened are core's
 * (core/publishWords.ts), worded once for both surfaces; this only lays them out.
 */

export interface PublishState {
  busy: boolean;
  /** What each item IS after the run, or why nothing was published. */
  lines: string[] | null;
  /** Anything not published: the lines are shown as an alert. */
  failed: boolean;
  error: string | null;
}

export const idlePublish = (): PublishState => ({ busy: false, lines: null, failed: false, error: null });

/** "Publish a past batch…" after its records are chosen. */
export interface PastBatch {
  records: string[];
  /** Templates with an index section; null while loading. */
  templates: TemplateSummary[] | null;
  /** '' = include no series index item. */
  templateId: string;
}

export function publishOutcomeMarkup(s: PublishState): string {
  if (s.busy) return '<p class="muted" role="status">Checking and publishing&hellip;</p>';
  const error = s.error ? `<p class="error" role="alert">${escapeHtml(s.error)}</p>` : '';
  const lines =
    s.lines === null
      ? ''
      : `<ul${s.failed ? ' class="warning-group" role="alert"' : ''}>` +
        s.lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('') +
        '</ul>';
  return error + lines;
}

export function pastBatchMarkup(past: PastBatch, s: PublishState): string {
  const options =
    past.templates === null
      ? '<p class="muted">Loading templates&hellip;</p>'
      : `<label for="publish-past-template">Also publish the series index item named by</label>
        <select id="publish-past-template">
          <option value=""${past.templateId === '' ? ' selected' : ''}>No series index item</option>
          ${past.templates
            .map(
              (t) =>
                `<option value="${escapeHtml(t.id)}"${t.id === past.templateId ? ' selected' : ''}>${escapeHtml(t.label)}</option>`,
            )
            .join('')}
        </select>`;
  return `
    <fieldset>
      <legend>Publish a past batch</legend>
      <p>The items these batch records list -- nothing else is touched:</p>
      ${past.records.map((r) => `<p class="path">${escapeHtml(r)}</p>`).join('')}
      ${options}
      <p class="hint">
        Each item is read from openEQUELLA first. Only current drafts are published;
        you are asked once, naming them, before anything changes.
      </p>
      <div class="button-row">
        <button id="publish-past-run" type="button" ${s.busy ? 'disabled' : ''}>Check and publish&hellip;</button>
        <button id="publish-past-close" type="button" class="secondary" ${s.busy ? 'disabled' : ''}>Close</button>
      </div>
      ${publishOutcomeMarkup(s)}
    </fieldset>`;
}
