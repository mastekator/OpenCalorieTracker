import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import type { ReportDataV2, Units } from '@oct/shared';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { exportDoc, reportText, type ExportFormat } from './export/exportDoc';
import { BY_WEIGHT } from './fixtures';
import { ReportNumbers } from './ReportNumbers';
import { templateReview, useReviewFormat } from './templateReview';
import { WeightPeriodCard } from './WeightPeriodCard';
import { WeightWhyCard } from './WeightWhyCard';

afterEach(cleanup);

const plain = (s: string | null | undefined) =>
  (s ?? '').replaceAll('\u00a0', ' ');

/** Every place of the report that shows the change by trend, as text. */
async function shown(data: ReportDataV2, units: Units) {
  const got = { takeaway: '', export: '' };
  function Texts() {
    const f = useReviewFormat(units);
    const x: ExportFormat = { ...f, units, title: 'October', mode: 'month' };
    got.takeaway = plain(templateReview(data, f).takeaway);
    got.export = plain(
      reportText(exportDoc(data, null, { personal: true }, x), x),
    );
    return null;
  }
  const noop = vi.fn();
  const { container } = await renderLoaded(
    <I18nProvider>
      <Texts />
      <WeightWhyCard
        data={data}
        text={null}
        units={units}
        today="2026-11-16"
        onEnableWeight={noop}
        onOpenWeight={noop}
        onSetGoal={noop}
        onProfile={noop}
      />
      <ReportNumbers
        data={data}
        mode="month"
        units={units}
        onOpenDay={noop}
        weight={
          <WeightPeriodCard
            data={data}
            weighings={[]}
            units={units}
            today="2026-11-16"
            onOpenWeight={noop}
            onSetGoal={noop}
          />
        }
      />
    </I18nProvider>,
  );
  const text = (selector: string) =>
    plain(container.querySelector(selector)?.textContent);
  return {
    ...got,
    why: text('.weight-why'),
    row: text('[data-section="weight"] summary'),
    card: text('[data-section="weight"] section'),
  };
}

const withEnds = (
  data: ReportDataV2,
  startKg: number,
  endKg: number,
): ReportDataV2 => ({
  ...data,
  weight: { ...data.weight!, startKg, endKg, change: endKg - startKg },
});

describe('the weight change equals the shown trend ends (OCT-1419)', () => {
  it.each([
    // Rounded on its own the change is 0.0 here.
    ['metric', 87.15, 87.14, '87.2 → 87.1', '−0.1', 'kg'],
    ['metric', 87.44, 87.06, '87.4 → 87.1', '−0.3', 'kg'],
    // 192.06 → 192.04 lb.
    ['us', 87.117, 87.108, '192.1 → 192.0', '−0.1', 'lb'],
    ['us', 87.5, 87.1, '192.9 → 192.0', '−0.9', 'lb'],
  ] as const)('%s %f → %f', async (units, from, to, ends, delta, unit) => {
    const change = `${delta} ${unit}`;
    const slower = await shown(withEnds(BY_WEIGHT.slower, from, to), units);
    expect(slower.card).toContain(`By trend${delta}${unit}${ends}`);
    expect(slower.card).toContain(`by trend it’s ${change}`);
    expect(slower.row).toBe(`Weight${change}`);
    expect(slower.takeaway).toContain(`Weight: ${change} by trend`);
    expect(slower.why).toContain(`By trend${change}`);
    expect(slower.export).toContain(`By trend: ${change}`);
    expect(slower.export).toContain(
      `${ends.replace(' →', ` ${unit} →`)} ${unit}`,
    );
    cleanup();

    const faster = await shown(withEnds(BY_WEIGHT.faster, from, to), units);
    expect(faster.takeaway).toContain(change);
    expect(faster.why).toContain(change);
    expect(faster.export).toContain(change);
  });

  it('an old snapshot without the ends shows its own change', async () => {
    const { startKg, endKg, ...weight } = BY_WEIGHT.slower.weight!;
    void [startKg, endKg];
    const data = { ...BY_WEIGHT.slower, weight: { ...weight, change: -0.74 } };
    const { row, takeaway } = await shown(data, 'metric');
    expect(row).toBe('Weight−0.7 kg');
    expect(takeaway).toContain('Weight: −0.7 kg by trend');
  });

  it('«well below the calories» is decided on the exact numbers', async () => {
    // Both are shown as −0.5 kg, but only the second is past the −0.5 kg limit: −0.49 and −0.51.
    const card = async (from: number, to: number) => {
      const data = withEnds(BY_WEIGHT.slower, from, to);
      data.weight!.diary = { expectedKg: 0, missedKcalPerDay: null };
      const text = (await shown(data, 'metric')).card;
      cleanup();
      return text;
    };
    const above = await card(87.15, 86.66);
    const below = await card(87.24, 86.73);
    for (const text of [above, below])
      expect(text).toContain('by trend it’s −0.5 kg');
    expect(above).toContain('weight follows calories');
    expect(below).not.toContain('weight follows calories');
  });
});
