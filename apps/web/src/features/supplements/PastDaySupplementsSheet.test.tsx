import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { dayProgress, type Dose, type Supplement } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { nowOn } from './format';
import { PastDaySupplementsSheet } from './PastDaySupplementsSheet';

const DAY = '2026-11-12';
const supp = (id: number, p: Partial<Supplement> = {}): Supplement => ({
  id,
  name: `S${id}`,
  doseAmount: 2000,
  doseUnit: 'iu',
  timesPerDay: 1,
  note: null,
  barcode: null,
  position: id,
  activeFrom: '2026-11-01',
  stoppedOn: null,
  rev: 1,
  ...p,
});
const dose = (
  n: number,
  supplementId: number,
  hhmm: string,
  p: Partial<Dose> = {},
): Dose => ({
  clientId: `d${n}`,
  supplementId,
  date: DAY,
  takenAt: `${DAY}T${hhmm}:00`,
  doseAmount: 1,
  doseUnit: 'capsule',
  deleted: false,
  ...p,
});
const SUPPS = [
  supp(1),
  supp(2, { timesPerDay: 2, doseAmount: 1, doseUnit: 'capsule' }),
  supp(3, { timesPerDay: null, doseAmount: 3, doseUnit: 'mg' }),
];
const DOSES = [
  dose(1, 2, '20:30'),
  dose(2, 2, '08:15', { doseAmount: null, doseUnit: null }),
  dose(3, 2, '12:00', { deleted: true }),
];

function show(online = true) {
  const onAdd = vi.fn();
  const onRemove = vi.fn();
  render(
    <I18nProvider>
      <PastDaySupplementsSheet
        open
        onClose={() => {}}
        day={DAY}
        supplements={SUPPS}
        doses={DOSES}
        progress={dayProgress(SUPPS, DOSES, DAY)}
        online={online}
        onAdd={onAdd}
        onRemove={onRemove}
      />
    </I18nProvider>,
  );
  return { onAdd, onRemove };
}

const row = (name: string) =>
  screen.getByRole('button', { name: `Add a dose: ${name}` }).closest('li')!;

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

describe('PastDaySupplementsSheet (OCT-144 5.5)', () => {
  it('rows: the dose of the last mark, the plan, the times; the current dose only without marks', async () => {
    show();
    await screen.findByRole('dialog', {
      name: 'Supplements\u00a0· November 12',
    });
    expect(screen.getByText('2 of 3 doses')).toBeTruthy();
    expect(row('S1').textContent).toContain('2,000\u00a0IU');
    // The last mark (20:30) has its dose; the deleted one is not counted.
    expect(row('S2').textContent).toMatch(
      /1\u00a0capsule\u00a0· 2 of 2\u00a0· 8:15\sAM, 8:30\sPM/,
    );
    expect(row('S3').textContent).toContain('3\u00a0mg\u00a0· as needed');
  });

  it('«−» removes the latest mark, «+» adds one; «−» is off without marks', async () => {
    const { onAdd, onRemove } = show();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Remove a dose: S2' }),
    );
    expect(onRemove).toHaveBeenCalledWith(DOSES[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Add a dose: S1' }));
    expect(onAdd).toHaveBeenCalledWith(SUPPS[0]);
    const minus = screen.getByRole('button', { name: 'Remove a dose: S1' });
    expect(minus.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(minus);
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('offline both buttons are off and the note says why', async () => {
    const { onAdd, onRemove } = show(false);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Remove a dose: S2' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add a dose: S2' }));
    expect(onAdd).not.toHaveBeenCalled();
    expect(onRemove).not.toHaveBeenCalled();
    expect(
      screen.getByText('You can edit past days once you are back online.'),
    ).toBeTruthy();
  });
});

describe('nowOn', () => {
  it('puts the current local time on the given day', () => {
    const now = new Date(2026, 11, 3, 21, 45, 10);
    const at = new Date(nowOn('2026-11-30', now));
    expect([at.getFullYear(), at.getMonth(), at.getDate()]).toEqual([
      2026, 10, 30,
    ]);
    expect([at.getHours(), at.getMinutes()]).toEqual([21, 45]);
  });
});
