import { describe, it, expect } from 'vitest';
import { DECLINED, publishQuestion, publishReport, type PlanView } from '../src/core/publishWords.js';

const t = (uuid: string) => ({ label: `FQ_${uuid}.pdf`, kind: 'batch' as const });
const index = { label: 'the series index item', kind: 'index' as const };
const SITE = 'Production (https://oeq.example.edu)';

const plan = (over: Partial<PlanView> = {}): PlanView => ({
  drafts: [t('a'), t('b')],
  already: [t('c')],
  leftAlone: [{ label: 'FQ_d.pdf', status: 'deleted' }],
  unreadable: [],
  ...over,
});

describe('publishQuestion', () => {
  it('names the site, the count, and that they go public at once where nothing moderates them', () => {
    const q = publishQuestion(SITE, plan());
    expect(q).toContain('Publish 2 drafts on Production (https://oeq.example.edu)?');
    expect(q).toMatch(/public immediately if the collection has no moderation step/);
    expect(q).toMatch(/into moderation if it has one/);
  });

  it('says what is left alone, and why, in plain English', () => {
    expect(publishQuestion(SITE, plan())).toContain('1 is already published and left as it is.');
    expect(publishQuestion(SITE, plan())).toContain('1 is left alone: FQ_d.pdf (deleted).');
    expect(publishQuestion(SITE, plan({ already: [t('c'), t('e')] }))).toContain(
      '2 are already published and left as they are.',
    );
  });

  it('names what could not be read, and that it will not be touched', () => {
    expect(publishQuestion(SITE, plan({ unreadable: [{ label: 'FQ_u.pdf', status: 'could not be read (403)' }] }))).toContain(
      '1 could not be read and will not be touched: FQ_u.pdf (could not be read (403)).',
    );
  });

  it('names the series index item by its kind, never by counting', () => {
    expect(publishQuestion(SITE, plan({ drafts: [t('a'), index] }))).toContain('Publish 1 draft and the series index item on');
    expect(publishQuestion(SITE, plan({ drafts: [index] }))).toContain('Publish the series index item on');
    expect(publishQuestion(SITE, plan({ drafts: [t('a')], already: [], leftAlone: [] }))).toContain('Publish 1 draft on');
  });
});

describe('publishReport', () => {
  const texts = (r: ReturnType<typeof publishReport>) => r.lines.map((l) => l.text);

  it('says what each item IS now, tagging the line that failed', () => {
    const r = publishReport(plan(), {
      live: [t('a'), t('b')],
      moderating: [t('c')],
      notPublished: [{ label: 'FQ_d.pdf', status: 'draft', error: 'openEQUELLA said: 500' }],
    });
    expect(r.lines).toEqual([
      { text: 'Live now: 2.', failure: false },
      { text: 'In moderation: 1 (the collection has a moderation step; they go live when approved).', failure: false },
      { text: 'Not published: 1 -- FQ_d.pdf: still draft (openEQUELLA said: 500).', failure: true },
    ]);
    expect(r.failed).toBe(true);
  });

  it('is a failure when an item could not be read beforehand, even if every draft went live', () => {
    const r = publishReport(plan({ unreadable: [{ label: 'FQ_u.pdf', status: 'could not be read (403)' }] }), {
      live: [t('a')],
      moderating: [],
      notPublished: [],
    });
    expect(r.failed).toBe(true);
    expect(r.lines[1]).toEqual({ text: 'Not checked: 1 could not be read -- FQ_u.pdf (could not be read (403)).', failure: true });
  });

  it('is not a failure when everything went live', () => {
    expect(publishReport(plan(), { live: [t('a')], moderating: [], notPublished: [] })).toEqual({
      lines: [{ text: 'Live now: 1.', failure: false }],
      failed: false,
    });
  });

  it('with no outcome, says why nothing will be published', () => {
    const r = publishReport(plan({ drafts: [], already: [t('a'), t('b')] }), null);
    expect(texts(r)).toEqual(['No drafts to publish: 2 already published, 1 left alone (FQ_d.pdf (deleted)).']);
    expect(r.failed).toBe(false);
  });

  it('with no outcome, is a FAILURE when an item could not be read: nobody checked it', () => {
    const r = publishReport(plan({ drafts: [], already: [], leftAlone: [], unreadable: [{ label: 'FQ_u.pdf', status: 'x' }] }), null);
    expect(r.failed).toBe(true);
    expect(texts(r)[1]).toMatch(/^Not checked: 1 could not be read/);
  });

  it('says plainly when the run published nothing', () => {
    expect(texts(publishReport(plan(), { live: [], moderating: [], notPublished: [] }))).toEqual([DECLINED]);
  });
});
