import { describe, it, expect } from 'vitest';
import { idlePublish, pastBatchMarkup, publishOutcomeMarkup } from '../../../src/desktop/ui/publishPanel.js';

describe('publishOutcomeMarkup', () => {
  it('is empty before anything has happened', () => {
    expect(publishOutcomeMarkup(idlePublish())).toBe('');
  });

  it('says it is working', () => {
    expect(publishOutcomeMarkup({ ...idlePublish(), busy: true })).toMatch(/Checking and publishing/);
  });

  it('lists what each item is now, as an alert when anything failed', () => {
    const ok = publishOutcomeMarkup({ ...idlePublish(), lines: ['Live now: 2.'] });
    expect(ok).toContain('<li>Live now: 2.</li>');
    expect(ok).not.toContain('role="alert"');
    const bad = publishOutcomeMarkup({ ...idlePublish(), lines: ['Not published: 1 -- <x>.'], failed: true });
    expect(bad).toContain('role="alert"');
    expect(bad).toContain('&lt;x&gt;');
  });

  it('shows an error escaped', () => {
    expect(publishOutcomeMarkup({ ...idlePublish(), error: 'Sign in <again>' })).toContain('Sign in &lt;again&gt;');
  });
});

describe('pastBatchMarkup', () => {
  const past = {
    records: ['C:/SRE/extracted Production.oeq.index.json'],
    templates: [{ id: 'snake-river-echoes', label: 'Snake River Echoes' }],
    templateId: '',
  };

  it('names the chosen records and offers the series index item by template, none by default', () => {
    const html = pastBatchMarkup(past, idlePublish());
    expect(html).toContain('C:/SRE/extracted Production.oeq.index.json');
    expect(html).toMatch(/<option value="" selected>No series index item<\/option>/);
    expect(html).toContain('<option value="snake-river-echoes">Snake River Echoes</option>');
    expect(html).toMatch(/<button id="publish-past-run" type="button"\s*>Check and publish&hellip;<\/button>/);
  });

  it('cannot be run twice at once', () => {
    expect(pastBatchMarkup(past, { ...idlePublish(), busy: true })).toMatch(/id="publish-past-run"[^>]*disabled/);
  });

  it('says the templates are still loading', () => {
    expect(pastBatchMarkup({ ...past, templates: null }, idlePublish())).toMatch(/Loading templates/);
  });
});
