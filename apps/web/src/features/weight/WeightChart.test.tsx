import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { WeightChart } from './WeightChart';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const points = [
  { date: '2026-11-01', weightKg: 80, bodyFatPct: 26 },
  { date: '2026-11-08', weightKg: 79.5, bodyFatPct: 25.6 },
  { date: '2026-11-15', weightKg: 79, bodyFatPct: 25.2 },
];

it('body fat: the axis stays in percent with pounds, no goal line', async () => {
  const { container } = render(
    <I18nProvider>
      <WeightChart
        fat
        points={points}
        trend={[26, 25.8, 25.5]}
        start="2026-10-30"
        today="2026-11-16"
        units="us"
        target={null}
        label="Body fat chart"
        selected={null}
        onSelect={vi.fn()}
        onEdit={vi.fn()}
      />
    </I18nProvider>,
  );
  await screen.findByRole('img', { name: 'Body fat chart' });
  const axis = [...container.querySelectorAll('.wchart__axis li')].map((li) =>
    Number(li.textContent),
  );
  expect(Math.min(...axis)).toBeGreaterThan(20);
  expect(Math.max(...axis)).toBeLessThan(30);
  expect(container.querySelector('.wchart__goal')).toBeNull();
  expect(container.querySelector('.wchart__holes')).not.toBeNull();
});

it('body fat: the goal is a percentage with pounds too (OCT-1240)', async () => {
  const { container } = render(
    <I18nProvider>
      <WeightChart
        fat
        points={points}
        trend={[26, 25.8, 25.5]}
        start="2026-10-30"
        today="2026-11-16"
        units="us"
        target={20}
        label="Body fat chart"
        selected={null}
        onSelect={vi.fn()}
        onEdit={vi.fn()}
      />
    </I18nProvider>,
  );
  await screen.findByText('Goal 20%');
  expect(container.querySelector('.wchart__goal')).not.toBeNull();
  const axis = [...container.querySelectorAll('.wchart__axis li')].map((li) =>
    Number(li.textContent),
  );
  expect(Math.min(...axis)).toBeLessThanOrEqual(20);
  expect(Math.max(...axis)).toBeLessThanOrEqual(30);
});

it('the mouse moves from the plot onto the tip without closing it (OCT-1273)', async () => {
  const onSelect = vi.fn();
  const { container } = render(
    <I18nProvider>
      <WeightChart
        points={points}
        trend={null}
        start="2026-10-30"
        today="2026-11-16"
        units="metric"
        target={null}
        label="Weight chart"
        selected="2026-11-08"
        onSelect={onSelect}
        onEdit={vi.fn()}
      />
    </I18nProvider>,
  );
  const plot = await screen.findByRole('img', { name: 'Weight chart' });
  const tip = container.querySelector('.wchart__tip')!;
  fireEvent.pointerOut(plot, { pointerType: 'mouse', relatedTarget: tip });
  expect(onSelect).not.toHaveBeenCalled();
  fireEvent.pointerOut(tip, {
    pointerType: 'mouse',
    relatedTarget: document.body,
  });
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(null);
});
