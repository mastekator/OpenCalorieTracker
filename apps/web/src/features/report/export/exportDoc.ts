import {
  sharesOf,
  type DayState,
  type Finding,
  type Likelihood,
  type ReportData,
  type ReportDataV2,
  type ReviewText,
  type ReviewTextV2,
  type Units,
  withoutActivity,
} from '@oct/shared';
import { NB } from '../../weight/format';
import { activityView } from '../activityView';
import { capital, dateFormat, utc } from '../format';
import type { ReportMode } from '../period';
import { metaLine, personalLine } from '../ReportHeader';
import { seriesItems } from '../SeriesList';
import {
  reviewLists,
  signedPp,
  templateReview,
  type ReviewFormat,
} from '../templateReview';
import { weightWhy, type WeightWhyItem } from '../weightWhy';
import { SEP } from '../../../i18n/translate';

export interface Stat {
  value: string;
  label: string;
  /** Filled part of the bar, 0–1. */
  ratio: number;
}

/** A piece of an exported report; a text, a picture and pages are made of the same blocks (ADR-0059 §6). */
export type Block =
  | { type: 'head'; title: string; meta: string; personal: string | null }
  | {
      type: 'takeaway';
      title: string;
      text: string;
      note: string | null;
      stats: Stat[];
    }
  | {
      type: 'calendar';
      /** A title of its own, on a frame of the story series. */
      head?: { title: string; meta: string | null };
      days: { date: string; state: DayState }[];
      /** Without a norm there are two states: has entries or not. */
      norm: boolean;
      /** Low cells, and the series in two columns: a long period on a page of the PDF. */
      compact?: boolean;
      /** Weekdays, runs and empty days, as under the screen's calendar. */
      series: { state: DayState; text: string }[];
    }
  | {
      type: 'why';
      title: string;
      bars: { label: string; value: string; ratio: number }[];
      text: string | null;
      items: WeightWhyItem[];
      step: string | null;
    }
  | {
      type: 'list';
      kind: 'good' | 'improve' | 'gap' | 'dot' | 'number';
      title: string;
      items: { text: string; step: string | null }[];
    }
  | {
      type: 'table';
      id: 'kcal' | 'weight' | 'macros' | 'above' | 'dishes' | 'meals';
      title: string;
      rows: [label: string, value: string][];
      note: string | null;
    }
  | {
      type: 'activity';
      title: string;
      sum: string;
      bars: { label: string; value: string; ratio: number }[];
      note: string;
      /** The plain text's only line. */
      line: string;
    }
  | { type: 'note'; text: string };

export type ReportText = ReviewText | ReviewTextV2 | null;

export interface ExportFormat extends ReviewFormat {
  units: Units;
  /** The period as in the report's head, «October 2026». */
  title: string;
  mode: ReportMode;
}

/** Items of each list and frequent dishes of an old report (OCT-153 §4). */
const OLD_SHOWN = 3;
const MACROS = [
  ['protein', 'proteinG'],
  ['fat', 'fatG'],
  ['carbs', 'carbsG'],
] as const;
const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'] as const;

/** Made before ADR-0059 (E-2.3), as on the screen. */
const isOld = (data: ReportData, text: ReportText) =>
  data.v === 1 || (!!text && !('v' in text));

/** The report holds the weight, activity or the line about the user, so there is something to switch off. */
export const hasPersonal = (data: ReportData, text: ReportText) =>
  data.v === 2 &&
  !isOld(data, text) &&
  (data.weight !== null ||
    !!data.activity ||
    data.weightBlock.verdict !== 'none' ||
    Object.keys(data.personal ?? {}).length > 0);

/** The same report as if the weight, activity and the profile were never in it. */
function impersonal(source: ReportDataV2): ReportDataV2 {
  const data = withoutActivity(source);
  // 'body' is the body composition (ADR-0065 §5): as personal as the weight.
  const findings = data.findings.filter(
    (x) => x.topic !== 'weight' && x.topic !== 'body',
  );
  const first = (kind: Finding['kind']) =>
    findings.find((x) => x.kind === kind)?.id;
  return {
    ...data,
    findings,
    weight: null,
    weightBlock: { verdict: 'none', why: 'off' },
    takeaway: first('improve') ?? first('good') ?? null,
    personal: null,
  };
}

const ratioOf = (a: number, b: number) => (b > 0 ? Math.min(1, a / b) : 0);

function head(data: ReportData, f: ExportFormat): Block {
  return {
    type: 'head',
    title: f.title,
    meta: metaLine(data, f),
    personal: personalLine(data, f.units, f),
  };
}

function calendar(
  data: ReportData,
  series: ReturnType<typeof seriesItems> = [],
): Block {
  return {
    type: 'calendar',
    days: data.days.map((d) => ({ date: d.date, state: d.state })),
    norm: !!data.norm,
    series: series.map(({ state, text }) => ({ state, text })),
  };
}

function stats({ summary, norm, days }: ReportData, f: ExportFormat): Stat[] {
  const { average, daysWithMeals } = summary;
  if (!average || !norm) return [];
  const inNorm = days.filter((d) => d.state === 'in').length;
  return [
    {
      value: f.num(average.kcal),
      label: f.t('report.three.kcal', { n: f.num(norm.kcal) }),
      ratio: ratioOf(average.kcal, norm.kcal),
    },
    {
      value: f.t('report.three.of', {
        k: f.num(inNorm),
        n: f.num(daysWithMeals),
      }),
      label: f.t('report.three.days'),
      ratio: ratioOf(inNorm, daysWithMeals),
    },
    {
      value: `${f.num(average.proteinG)}${NB}${f.t('unit.g')}`,
      label: f.t('report.three.protein', { n: f.num(norm.proteinG) }),
      ratio: ratioOf(average.proteinG, norm.proteinG),
    },
  ];
}

function why(
  data: ReportDataV2,
  text: ReviewTextV2 | null,
  f: ExportFormat,
): Block[] {
  const w = weightWhy(data, text, f);
  if (!w) return [];
  const max = Math.max(...w.bars.map((b) => Math.abs(b.kg)));
  return [
    {
      type: 'why',
      title: w.title,
      bars: w.bars.map((b) => ({
        label: b.label,
        value: f.signed(b.kg),
        ratio: ratioOf(Math.abs(b.kg), max),
      })),
      text: w.text,
      items: w.items,
      step: w.step,
    },
  ];
}

/** «83 / 124»; the number alone without a norm. */
const against = (value: number, norm: number | undefined, f: ExportFormat) =>
  norm ? `${f.num(value)} / ${f.num(norm)}` : f.num(value);

function tables(data: ReportData, f: ExportFormat): Block[] {
  const { t, num } = f;
  const { summary, norm, weight: w, mealTimes } = data;
  const { average, eaten, budget } = summary;
  const kcal = (n: number) => `${num(n)}${NB}${t('today.kcal')}`;
  const count = (state: DayState) =>
    num(data.days.filter((d) => d.state === state).length);
  const dayLabel = dateFormat(f.locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const out: Block[] = [];
  const table = (
    id: Extract<Block, { type: 'table' }>['id'],
    title: string,
    rows: ([string, string] | false)[],
    note: string | null = null,
  ) => {
    const kept = rows.filter((r) => r !== false);
    if (kept.length) out.push({ type: 'table', id, title, rows: kept, note });
  };

  if (average)
    table(
      'kcal',
      t('report.kcal.title'),
      [
        [t('report.kcal.avg'), against(average.kcal, norm?.kcal, f)],
        [
          t(`report.kcal.total.${f.mode}`),
          budget
            ? t('report.share.of', { x: num(eaten.kcal), y: kcal(budget.kcal) })
            : kcal(eaten.kcal),
        ],
        !!norm && [
          t('report.share.below_in_above'),
          `${count('below')} / ${count('in')} / ${count('above')}`,
        ],
      ],
      data.normChanged ? t('report.norm_changed') : null,
    );
  // An old report never takes the weight out (OCT-153, AC-4.6).
  if (w && data.v === 2)
    table('weight', t('report.weight.title'), [
      w.startKg != null &&
        w.endKg != null && [
          t('report.share.trend'),
          `${f.weight(w.startKg)} → ${f.weight(w.endKg)}`,
        ],
      !!w.preliminary &&
        w.change !== null && [
          t('report.weight.by_trend'),
          t('report.weight.preliminary', { change: f.signed(w.change) }),
        ],
      !!w.diary && [t('report.share.expected'), f.signed(w.diary.expectedKg)],
      !!w.count && [t('report.share.weighings'), num(w.count)],
      // Body composition (ADR-0065 §5); an impersonal share has no weightBlock.body.
      ...(data.weightBlock.body
        ? ([
            [
              t('report.weight.body_fat'),
              t('report.weight.pp', {
                pp: signedPp(data.weightBlock.body.fatPp, f.locale),
              }),
            ],
            [
              t('report.weight.fat_mass'),
              f.signed(data.weightBlock.body.fatMassKg),
            ],
            [
              t('report.weight.lean_mass'),
              f.signed(data.weightBlock.body.leanMassKg),
            ],
          ] as [string, string][])
        : []),
    ]);
  if (data.v === 2 && data.activity) {
    const a = activityView(data.activity, f);
    const max = Math.max(...a.bars.map((b) => b.value));
    out.push({
      type: 'activity',
      title: t('checkin.act'),
      sum: a.sum,
      bars: a.bars.map((b) => ({
        label: b.label,
        value: b.text,
        ratio: ratioOf(b.value, max),
      })),
      // Too few days: the row's value on the screen.
      note: a.days ?? `${capital(a.value)}.`,
      line: a.line,
    });
  }
  if (average)
    table(
      'macros',
      t('report.macro.title'),
      MACROS.map(([macro, key]) => [
        t(`macro.${macro}`),
        `${against(average[key], norm?.[key], f)}${NB}${t('unit.g')}`,
      ]),
    );
  if (norm)
    table(
      'above',
      t('report.above.title'),
      data.days
        .filter((d) => d.state === 'above')
        .map((d) => [capital(dayLabel.format(utc(d.date))), kcal(d.kcal)]),
    );
  table(
    'dishes',
    t('report.dishes.title'),
    data.dishes.frequent.map((d) => [
      d.name,
      `${t('report.dishes.times', { count: d.times })}${SEP}${kcal(d.totalKcal)}`,
    ]),
  );
  if (average) {
    const shares = sharesOf(mealTimes);
    const row = (label: string, k: number, p = 0): [string, string] => [
      label,
      `${num(k)}${NB}${t('report.meals.share', { p: num(p) })}`,
    ];
    const hour = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
    table(
      'meals',
      t('report.meals.title'),
      [
        ...MEAL_TYPES.flatMap((type) => {
          const k = mealTimes.byType[type];
          return k === null
            ? []
            : [row(t(`meal.type.${type}`), k, shares?.[type])];
        }),
        ...(mealTimes.drinks
          ? [row(t('drink_list.title'), mealTimes.drinks, shares?.drinks)]
          : []),
      ],
      [
        mealTimes.peakHour !== null &&
          t('report.meals.peak', {
            from: hour(mealTimes.peakHour),
            to: hour(mealTimes.peakHour + 1),
          }),
        mealTimes.late.meals > 0 &&
          t('report.meals.late', {
            count: mealTimes.late.meals,
            k: num(mealTimes.late.kcal / mealTimes.late.meals),
          }),
      ]
        .filter(Boolean)
        .join(' ') || null,
    );
  }
  return out;
}

/** What an old report always shared: built field by field, so the weight can't slip in (AC-4.6). */
function oldDoc(
  data: ReportData,
  text: ReviewText | null,
  f: ExportFormat,
): Block[] {
  const { t } = f;
  const list = (
    kind: 'dot' | 'number',
    title: string,
    items: string[] = [],
  ): Block[] =>
    items.length
      ? [
          {
            type: 'list',
            kind,
            title,
            items: items
              .slice(0, OLD_SHOWN)
              .map((s) => ({ text: s, step: null })),
          },
        ]
      : [];
  return [
    { ...head(data, f), personal: null } as Block,
    calendar(data),
    ...tables(data, f).filter(
      (b) => b.type === 'table' && (b.id === 'kcal' || b.id === 'macros'),
    ),
    ...list('dot', t('report.ai.happened'), text?.happened),
    ...list(
      'dot',
      t('report.share.dishes'),
      data.dishes.frequent.map((d) =>
        t('report.share.dish_line', {
          name: d.name,
          count: d.times,
          kcal: f.num(d.kcalPerServing),
        }),
      ),
    ),
    ...list('number', t('report.ai.to_try'), text?.toTry),
    { type: 'note', text: t('report.disclaimer') },
  ];
}

/**
 * Everything an export says, in the screen's order (ADR-0059 §6): the same templates and numbers.
 * `personal: false` leaves out the weight, activity, the line about the user and the AI's texts. Never a name, an email or a photo:
 * the snapshot has none.
 */
export function exportDoc(
  source: ReportData,
  text: ReportText,
  { personal }: { personal: boolean },
  f: ExportFormat,
): Block[] {
  if (source.v === 1 || isOld(source, text))
    return oldDoc(source, text && 'happened' in text ? text : null, f);
  const { t } = f;
  // The AI saw the weight and the profile: any of its texts may speak of them.
  const v2 = personal && text && 'v' in text ? text : null;
  const data = personal ? source : impersonal(source);
  const { good, improve, gaps, even } = reviewLists(data, v2, f);
  const list = (
    kind: 'good' | 'improve' | 'gap',
    items: Pick<ReviewTextV2['good'][number], 'text' | 'step'>[],
    title = t(`report.share.${kind}`),
  ): Block[] =>
    items.length
      ? [
          {
            type: 'list',
            kind,
            title,
            items: items.map((x) => ({ text: x.text, step: x.step })),
          },
        ]
      : [];
  return [
    head(data, f),
    {
      type: 'takeaway',
      title: t('report.hero'),
      text: (v2 ?? templateReview(data, f)).takeaway,
      note: data.lowIntake ? t('report.low_intake') : null,
      stats: stats(data, f),
    },
    calendar(data, seriesItems(data, f)),
    ...why(data, v2, f),
    ...list('good', good),
    ...(even
      ? // With the check of «good», as on the screen.
        list(
          'good',
          [{ text: t('report.even'), step: null }],
          t('report.share.improve'),
        )
      : list('improve', improve)),
    ...list('gap', gaps),
    ...tables(data, f),
    { type: 'note', text: t('report.disclaimer') },
  ];
}

export const likelihoodOf = (value: Likelihood, f: ReviewFormat) =>
  f.t(`report.why.${value}`);

function blockText(block: Block, f: ExportFormat): string[] {
  const { t, num } = f;
  const step = (s: string | null) =>
    s ? [`  → ${t('report.why.step')}: ${s}`] : [];
  switch (block.type) {
    case 'head':
      return [
        t('report.share.title_line', { period: block.title }),
        block.meta,
        ...(block.personal ? [block.personal] : []),
      ];
    case 'takeaway':
      return [
        block.title,
        block.text,
        ...(block.note ? [block.note] : []),
        ...block.stats.map((s) => `• ${s.value} ${s.label}`),
      ];
    case 'calendar': {
      const series = block.series.map((s) => `• ${s.text}`);
      if (!block.norm) return series;
      const count = (state: DayState) =>
        num(block.days.filter((d) => d.state === state).length);
      return [
        t('report.share.days_line', {
          in: count('in'),
          above: count('above'),
          below: count('below'),
          none: count('none'),
        }),
        ...series,
      ];
    }
    case 'why':
      return [
        block.title,
        ...block.bars.map((b) => `${b.label}: ${b.value}`),
        ...(block.text ? [block.text] : []),
        ...block.items.map(
          (it) =>
            `• ${it.title ? `${it.title}${it.likelihood ? ` (${likelihoodOf(it.likelihood, f).toLowerCase()})` : ''}. ` : ''}${it.text}`,
        ),
        ...step(block.step),
      ];
    case 'list':
      return [
        block.title,
        ...block.items.flatMap((it, i) => [
          `${block.kind === 'number' ? `${i + 1}.` : '•'} ${it.text}`,
          ...step(it.step),
        ]),
      ];
    case 'table':
      return [
        block.title,
        ...block.rows.map(([label, value]) => `• ${label}: ${value}`),
        ...(block.note ? [block.note] : []),
      ];
    case 'activity':
      return [block.line];
    case 'note':
      return [block.text, `— ${t('common.appName')}`];
  }
}

/** The report as plain text, for a chat. */
export const reportText = (blocks: Block[], f: ExportFormat) =>
  blocks
    .map((b) => blockText(b, f).join('\n'))
    .filter(Boolean)
    .join('\n\n');
