import type { DayState, Macros, ReportData, ReviewText } from '@oct/shared';
import type { useT } from '../../i18n';
import type { ReportMode } from './period';

/** Items of each AI list and frequent dishes that go out (OCT-153 §4). */
const SHOWN = 3;

/**
 * What leaves the device when sharing (ADR-0030 §6, AC-4.6): built field by field,
 * so the weight, its card and the profile can't slip in.
 */
export function shareView(data: ReportData, text: ReviewText | null) {
  return {
    from: data.from,
    to: data.to,
    days: data.days.map((d) => ({ date: d.date, state: d.state })),
    daysWithMeals: data.summary.daysWithMeals,
    norm: data.norm && data.norm.kcal,
    average: data.summary.average,
    eaten: data.summary.eaten.kcal,
    budget: data.summary.budget && data.summary.budget.kcal,
    happened: text ? text.happened.slice(0, SHOWN) : [],
    dishes: data.dishes.frequent.slice(0, SHOWN).map((d) => ({
      name: d.name,
      times: d.times,
      kcalPerServing: d.kcalPerServing,
    })),
    toTry: text ? text.toTry.slice(0, SHOWN) : [],
  };
}

export type ShareView = ReturnType<typeof shareView>;
export type ShareFormat = Pick<ReturnType<typeof useT>, 't' | 'num'>;

export const countOf = (view: ShareView, state: DayState) =>
  view.days.filter((d) => d.state === state).length;

/** «31 days · 28 with entries · target 2,100 kcal». */
export const shareMeta = (view: ShareView, { t, num }: ShareFormat) =>
  [
    t('report.meta', { count: view.days.length, n: view.daysWithMeals }),
    view.norm && t('report.share.norm', { n: num(view.norm) }),
  ]
    .filter(Boolean)
    .join(' · ');

export const macroLine = (avg: Macros, { t, num }: ShareFormat) =>
  t('report.share.macros_line', {
    p: num(avg.proteinG),
    f: num(avg.fatG),
    c: num(avg.carbsG),
  });

/** The same report as plain text (OCT-153 4.3); no AI — no «What happened» and «What to try». */
export function reportText(
  view: ShareView,
  title: string,
  mode: ReportMode,
  fmt: ShareFormat,
) {
  const { t, num } = fmt;
  const blocks: string[][] = [
    [t('report.share.title_line', { period: title }), shareMeta(view, fmt)],
  ];
  if (view.average) {
    const total =
      view.budget === null
        ? num(view.eaten)
        : t('report.share.of', { x: num(view.eaten), y: num(view.budget) });
    const lines = [
      t('report.share.kcal_line', {
        avg: num(view.average.kcal),
        period: t(`report.share.per.${mode}`),
        total,
      }),
      macroLine(view.average, fmt),
    ];
    if (view.norm)
      lines.push(
        t('report.share.days_line', {
          in: num(countOf(view, 'in')),
          above: num(countOf(view, 'above')),
          below: num(countOf(view, 'below')),
          none: num(countOf(view, 'none')),
        }),
      );
    blocks.push(lines);
  }
  if (view.happened.length)
    blocks.push([
      t('report.ai.happened'),
      ...view.happened.map((s) => `• ${s}`),
    ]);
  if (view.dishes.length)
    blocks.push([
      t('report.share.dishes'),
      ...view.dishes.map(
        (d) =>
          `• ${t('report.share.dish_line', { name: d.name, count: d.times, kcal: num(d.kcalPerServing) })}`,
      ),
    ]);
  if (view.toTry.length)
    blocks.push([
      t('report.ai.to_try'),
      ...view.toTry.map((s, i) => `${i + 1}. ${s}`),
    ]);
  blocks.push([t('report.disclaimer'), `— ${t('common.appName')}`]);
  return blocks.map((b) => b.join('\n')).join('\n\n');
}
