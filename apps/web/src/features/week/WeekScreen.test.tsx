import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import type { BurnedChartStyle, DayTotals, EnergyDay } from '@oct/shared';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { WeekView } from './WeekScreen';

vi.mock('../../data/DataContext', () => ({}));

afterEach(cleanup);

const DAYS: DayTotals[] = ['09', '10', '11', '12', '13', '14', '15'].map(
  (d, i) => ({
    date: `2026-11-${d}`,
    kcal: i < 4 ? 2000 : 0,
    proteinG: 0,
    fatG: 0,
    carbsG: 0,
    meals: i < 4 ? 1 : 0,
  }),
);
const BURNED: EnergyDay[] = [{ date: '2026-11-10', activeKcal: 400 }];

function View({
  burned,
  onChartStyle,
  initial = null,
}: {
  burned?: EnergyDay[];
  onChartStyle: (s: BurnedChartStyle) => void;
  initial?: BurnedChartStyle | null;
}) {
  const [style, setStyle] = useState(initial);
  return (
    <WeekView
      mode="week"
      date="2026-11-09"
      today="2026-11-12"
      days={DAYS}
      norm={null}
      onPeriod={() => {}}
      onMode={() => {}}
      onOpenDay={() => {}}
      onSetNorm={() => {}}
      burned={burned}
      chartStyle={style}
      onChartStyle={(s) => {
        onChartStyle(s);
        setStyle(s);
      }}
    />
  );
}

const show = (props: Partial<Parameters<typeof View>[0]> = {}) => {
  const onChartStyle = vi.fn();
  return renderLoaded(
    <I18nProvider>
      <Router hook={memoryLocation().hook}>
        <View onChartStyle={onChartStyle} {...props} />
      </Router>
    </I18nProvider>,
  ).then(() => onChartStyle);
};

describe('WeekView chart style (OCT-164)', () => {
  it('has no «Style» button without burned data', async () => {
    await show({ burned: [] });
    expect(screen.queryByRole('button', { name: /Chart style/ })).toBeNull();
  });

  it('applies a pick at once and hands it over to save', async () => {
    const onChartStyle = await show({ burned: BURNED });
    expect(document.querySelector('.kchart__down')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Chart style: Inside the bar' }),
    );
    fireEvent.click(await screen.findByRole('radio', { name: /Mirror/ }));
    expect(onChartStyle).toHaveBeenCalledWith('mirror');
    expect(document.querySelector('.kchart__down')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Chart style: Mirror' }),
    ).toBeTruthy();
  });

  it('draws a view this build does not know in the bar', async () => {
    await show({ burned: BURNED, initial: 'lines' });
    expect(
      screen.getByRole('button', { name: 'Chart style: Inside the bar' }),
    ).toBeTruthy();
    expect(document.querySelector('.kchart__burned')).toBeTruthy();
  });
});
