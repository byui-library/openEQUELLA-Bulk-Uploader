import { describe, it, expect } from 'vitest';
import { publishQuestion, publishReport } from '../src/core/publishWords.js';

const t = (uuid: string, label = `FQ_${uuid}.pdf`) => ({ uuid, version: 1, label });

describe('publishQuestion', () => {
  const base = {
    site: 'Production (https://oeq.example.edu)',
    drafts: [t('a'), t('b')],
    already: [{ ...t('c'), status: 'live' }],
    leftAlone: [{ ...t('d'), status: 'deleted' }],
    indexItem: false,
  };

  it('names the site, the count, and that they go public at once where nothing moderates them', () => {
    const q = publishQuestion(base);
    expect(q).toContain('Publish 2 drafts on Production (https://oeq.example.edu)?');
    expect(q).toMatch(/public immediately if the collection has no moderation step/);
    expect(q).toMatch(/into moderation if it has one/);
  });

  it('says what is left alone, and why', () => {
    const q = publishQuestion(base);
    expect(q).toContain('1 already published is skipped.');
    expect(q).toContain('1 is left alone: FQ_d.pdf (deleted).');
  });

  it('names the series index item when it is included', () => {
    expect(publishQuestion({ ...base, drafts: [t('a'), t('idx')], indexItem: true })).toContain(
      'Publish 1 draft and the series index item on',
    );
    // The batch already published: only the index item is left to publish.
    expect(publishQuestion({ ...base, drafts: [t('idx')], indexItem: true })).toContain(
      'Publish the series index item on',
    );
  });

  it('is singular for one', () => {
    expect(publishQuestion({ ...base, drafts: [t('a')], already: [], leftAlone: [] })).toContain('Publish 1 draft on');
  });
});

describe('publishReport', () => {
  it('says what each item IS now, naming every one that was not published', () => {
    const lines = publishReport({
      live: [t('a'), t('b')],
      moderating: [t('c')],
      notPublished: [{ ...t('d'), status: 'draft', error: 'openEQUELLA said: 500' }],
    });
    expect(lines).toEqual([
      'Live now: 2.',
      'In moderation: 1 (the collection has a moderation step; they go live when approved).',
      'Not published: 1 -- FQ_d.pdf: still draft (openEQUELLA said: 500).',
    ]);
  });

  it('says plainly when there was nothing to publish', () => {
    expect(publishReport({ live: [], moderating: [], notPublished: [] })).toEqual(['Nothing was published.']);
  });
});
