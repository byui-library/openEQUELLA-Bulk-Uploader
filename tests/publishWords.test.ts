import { describe, it, expect } from 'vitest';
import { nothingToPublish, publishQuestion, publishReport } from '../src/core/publishWords.js';

const t = (uuid: string, label = `FQ_${uuid}.pdf`) => ({ uuid, version: 1, label });

describe('publishQuestion', () => {
  const base = {
    site: 'Production (https://oeq.example.edu)',
    drafts: [t('a'), t('b')],
    already: [{ ...t('c'), status: 'live' }],
    leftAlone: [{ ...t('d'), status: 'deleted' }],
    unreadable: [],
    indexItem: false,
  };

  it('names the site, the count, and that they go public at once where nothing moderates them', () => {
    const q = publishQuestion(base);
    expect(q).toContain('Publish 2 drafts on Production (https://oeq.example.edu)?');
    expect(q).toMatch(/public immediately if the collection has no moderation step/);
    expect(q).toMatch(/into moderation if it has one/);
  });

  it('says what is left alone, and why, in plain English', () => {
    const q = publishQuestion(base);
    expect(q).toContain('1 is already published and left as it is.');
    expect(q).toContain('1 is left alone: FQ_d.pdf (deleted).');
    expect(publishQuestion({ ...base, already: [base.already[0]!, { ...t('e'), status: 'live' }] })).toContain(
      '2 are already published and left as they are.',
    );
  });

  it('names what could not be read, and that it will not be touched', () => {
    expect(publishQuestion({ ...base, unreadable: [{ ...t('u'), status: 'could not be read (403)' }] })).toContain(
      '1 could not be read and will not be touched: FQ_u.pdf (could not be read (403)).',
    );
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
    expect(
      publishReport({
        live: [t('a'), t('b')],
        moderating: [t('c')],
        notPublished: [{ ...t('d'), status: 'draft', error: 'openEQUELLA said: 500' }],
      }),
    ).toEqual({
      lines: [
        'Live now: 2.',
        'In moderation: 1 (the collection has a moderation step; they go live when approved).',
        'Not published: 1 -- FQ_d.pdf: still draft (openEQUELLA said: 500).',
      ],
      failed: true,
    });
  });

  it('is a failure when an item could not be read beforehand, even if every draft went live', () => {
    const r = publishReport({ live: [t('a')], moderating: [], notPublished: [] }, [{ ...t('u'), status: 'could not be read (403)' }]);
    expect(r.failed).toBe(true);
    expect(r.lines).toContain('Not checked: 1 could not be read -- FQ_u.pdf (could not be read (403)).');
  });

  it('is not a failure when everything went live', () => {
    expect(publishReport({ live: [t('a')], moderating: [], notPublished: [] })).toEqual({ lines: ['Live now: 1.'], failed: false });
  });

  it('says plainly when there was nothing to publish', () => {
    expect(publishReport({ live: [], moderating: [], notPublished: [] }).lines).toEqual(['Nothing was published.']);
  });
});

describe('nothingToPublish', () => {
  it('explains, and is not a failure, when every item was read', () => {
    expect(nothingToPublish({ already: [1, 2], leftAlone: [{ label: 'FQ_d.pdf', status: 'deleted' }], unreadable: [] })).toEqual({
      line: 'No drafts to publish: 2 already published, 1 left alone (FQ_d.pdf (deleted)).',
      failed: false,
    });
  });

  it('is a FAILURE when any item could not be read: nobody checked it', () => {
    const r = nothingToPublish({ already: [], leftAlone: [], unreadable: [{ label: 'FQ_u.pdf', status: 'could not be read (403)' }] });
    expect(r.failed).toBe(true);
    expect(r.line).toContain('1 could not be read');
  });
});
