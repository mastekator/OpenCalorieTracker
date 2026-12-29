import { describe, expect, it } from 'vitest';
import type { ReportData } from '@oct/shared';
import { en } from '../../../i18n/locales/en';
import { translate, type Key, type Params } from '../../../i18n/translate';
import {
  BY_WEIGHT,
  draftOf,
  DRINKS,
  EVEN,
  REVIEW_RETRO,
  REVIEW_V2,
  WEIGHT_GAP,
  WEEK,
} from '../fixtures';
import { reportSections } from '../ReportNumbers';
import { seriesItems } from '../SeriesList';
import { templateReview } from '../templateReview';
import {
  exportDoc,
  hasPersonal,
  reportText,
  type ExportFormat,
  type ReportText,
} from './exportDoc';

const f: ExportFormat = {
  t: (key: Key, params?: Params) => translate('en', en, key, params),
  num: (n) => String(Math.round(n)),
  locale: 'en',
  weight: (kg) => `${kg.toFixed(1)} kg`,
  signed: (kg) => `${kg.toFixed(1)} kg`,
  weightChange: (w) => `${(w?.change ?? 0).toFixed(1)} kg`,
  units: 'metric',
  title: 'October 2026',
  mode: 'month',
};
const doc = (data: ReportData, text: ReportText, personal = true) =>
  exportDoc(data, text, { personal }, f);
const plain = (data: ReportData, text: ReportText, personal = true) =>
  reportText(doc(data, text, personal), f);

const { slower } = BY_WEIGHT;
const AI = {
  ...REVIEW_V2,
  takeaway: 'AI: you weigh 80 kg',
  good: [{ ref: { finding: 'kcal.in' }, text: 'AI: kcal', step: 'AI: walk' }],
  gaps: [
    { ref: { finding: 'gap.undercount' }, text: 'AI: 80 kg gap', step: null },
  ],
};
const OLD = { ...slower, v: 1, macros: { ...slower.macros, skewed: [] } };
const OLD_TEXT = {
  happened: ['One', 'Two', 'Three', 'Four'],
  weight: 'Down 0.8 kg',
  toTry: ['Plan Saturdays', 'Vegetables', 'Less pasta', 'Walk'],
};

describe('exportDoc (ADR-0059 §6)', () => {
  it('has the drinks as a row of the meals (ADR-0086)', () => {
    const rows = (data: ReportData) =>
      doc(data, null).flatMap((b) =>
        b.type === 'table' && b.id === 'meals' ? b.rows : [],
      );
    expect(rows(DRINKS).at(-1)).toEqual(['Drinks', '90\u00a0kcal\u00a0· 4%']);
    expect(rows(WEEK).map(([label]) => label)).not.toContain('Drinks');
    // The shared numbers are the report's own average, with the drinks.
    const takeaway = doc(DRINKS, null).find((b) => b.type === 'takeaway');
    expect(takeaway).toMatchObject({
      stats: expect.arrayContaining([
        expect.objectContaining({
          value: String(Math.round(DRINKS.summary.average!.kcal)),
        }),
      ]),
    });
  });

  it('an impersonal share has no activity (ADR-0079 §8)', () => {
    const data: ReportData = {
      ...BY_WEIGHT.off,
      activity: {
        level: 'dropped',
        days: 6,
        of: 7,
        averageKcal: 311,
        usualKcal: 477,
        usualDays: 28,
        profileKcal: null,
        step: { kind: 'any' },
      },
      findings: [
        {
          id: 'activity.dropped',
          kind: 'improve',
          topic: 'activity',
          values: { average: 311, usual: 477 },
          score: 0.3,
          details: 'activity',
        },
      ],
      takeaway: 'activity.dropped',
    };
    expect(plain(data, null)).toContain('Less movement than usual');
    expect(plain(data, null, false)).not.toMatch(/movement|311|477/);
    expect(reportSections(data, true)).toContain('activity');
  });

  it('has the weight and the personal line by default, in the screen order', () => {
    const blocks = doc(slower, AI);
    expect(blocks.map((b) => (b.type === 'table' ? b.id : b.type))).toEqual([
      'head',
      'takeaway',
      'calendar',
      'why',
      'list',
      'list',
      'list',
      'kcal',
      'weight',
      'macros',
      'above',
      'dishes',
      'meals',
      'note',
    ]);
    const text = plain(slower, AI);
    expect(text).toContain('Male, 34, 180 cm, 80.2 kg');
    expect(text).toContain('AI: you weigh 80 kg');
    expect(text).toContain('AI: kcal\n  → Next step: AI: walk');
  });

  it('switched off: no weight, no personal line, no word of the AI', () => {
    for (const review of [AI, null])
      for (const data of Object.values(BY_WEIGHT)) {
        const text = plain(data, review, false);
        expect(text).not.toMatch(/\bkg\b|weigh|180|Male|\bAI\b|Next step/i);
        expect(doc(data, review, false).map((b) => b.type)).not.toContain(
          'why',
        );
      }
  });

  it('a preliminary change is marked, and left out of an impersonal share (ADR-0085)', () => {
    const { data } = WEIGHT_GAP.preliminary;
    expect(plain(data, null)).toMatch(/By trend: -0\.\d kg, preliminary/);
    expect(plain(data, null, false)).not.toMatch(/preliminary|\bkg\b/);
  });

  it('switched off: no body composition finding (ADR-0065 §5)', () => {
    const lean = {
      id: 'body.lean_gain',
      kind: 'good',
      topic: 'body',
      values: { fatPp: 0.2, fatKg: 0.3, leanKg: 1.2, totalKg: 1.5 },
      score: 1,
      details: 'weight',
    } as const;
    const data = {
      ...slower,
      findings: [lean, ...slower.findings],
      takeaway: lean.id,
    };
    expect(plain(data, null)).toMatch(/lean/i);
    expect(plain(data, null, false)).not.toMatch(/lean|1\.2/i);
  });

  it('switched off: a finding the AI named only in its weight block is in the lists', () => {
    const finding = slower.findings.find(
      (x) => x.kind === 'improve' && x.topic !== 'weight',
    )!;
    const review = {
      ...AI,
      improve: [],
      weight: {
        items: [
          {
            ref: { finding: finding.id },
            text: 'At 34 and 80 kg this matters',
            step: null,
            likelihood: 'high' as const,
          },
        ],
        step: null,
      },
    };
    expect(templateReview(slower, f).improve[0]!.ref).toEqual({
      finding: finding.id,
    });
    const text = plain(slower, review, false);
    expect(text).toContain(templateReview(slower, f).improve[0]!.text);
    expect(text).not.toMatch(/At 34/);
  });

  it('AC-4.2: the AI returned nothing to improve: the template items, as on the screen', () => {
    const items = templateReview(BY_WEIGHT.off, f).improve;
    expect(items.length).toBeGreaterThan(0);
    expect(doc(BY_WEIGHT.off, { ...REVIEW_RETRO, improve: [] })).toContainEqual(
      {
        type: 'list',
        kind: 'improve',
        title: 'What to improve',
        items: items.map(({ text, step }) => ({ text, step })),
      },
    );
  });

  it('an even period says so, as on the screen', () => {
    const line = 'What to improve\n• A steady period: everything is on target';
    for (const review of [null, { ...REVIEW_RETRO, improve: [] }])
      expect(plain(EVEN, review)).toContain(line);
    expect(plain(EVEN, REVIEW_RETRO)).not.toContain('steady');
  });

  it('has the series of the calendar, with and without the weight', () => {
    const series = seriesItems(slower, f).map((x) => `• ${x.text}`);
    expect(series.length).toBeGreaterThan(0);
    for (const personal of [true, false])
      expect(plain(slower, AI, personal)).toContain(
        `\n${series.join('\n')}\n\n`,
      );
    expect(plain(slower, OLD_TEXT)).not.toContain(series[0]);
  });

  it('turned off in «Data in the report»: nothing to show and nothing to hide', () => {
    expect(plain(WEEK, null)).not.toMatch(/Male|180/);
    expect(plain(BY_WEIGHT.off, null)).not.toMatch(/\bkg\b|weigh/i);
    expect(hasPersonal(BY_WEIGHT.off, null)).toBe(false);
    expect(hasPersonal(slower, null)).toBe(true);
  });

  it('never carries a name, an email or a photo, even if a snapshot did', () => {
    const data = {
      ...slower,
      name: 'Bob',
      email: 'bob@example.com',
      personal: { ...slower.personal, name: 'Bob', photo: 'bob.jpg' },
    };
    expect(JSON.stringify(doc(data, AI))).not.toMatch(/bob/i);
  });

  it('works without the AI: the templates, no steps', () => {
    const text = plain(slower, null);
    expect(text).toContain('Key takeaway');
    expect(text).not.toContain('→ Next step');
  });

  it('an old report keeps the old blocks, without the weight', () => {
    for (const data of [OLD as unknown as ReportData, slower]) {
      const blocks = doc(data, OLD_TEXT);
      expect(blocks.map((b) => b.type)).toEqual([
        'head',
        'calendar',
        'table',
        'table',
        'list',
        'list',
        'list',
        'note',
      ]);
      const text = reportText(blocks, f);
      expect(text).toContain('What happened\n• One\n• Two\n• Three\n\n');
      expect(text).toContain('What to try\n1. Plan Saturdays');
      expect(text).not.toMatch(/Down 0.8|Male|\bkg\b/);
      expect(hasPersonal(data, OLD_TEXT)).toBe(false);
    }
  });

  it('without a norm or entries there are no targets', () => {
    const text = plain(
      draftOf('2026-11-02', [2000, null], { norm: null }),
      null,
    );
    expect(text).not.toMatch(/On target|days on target/);
    expect(
      doc(draftOf('2026-11-02', [null, null]), null).map((b) => b.type),
    ).not.toContain('table');
  });
});
