import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { RangePickerSheet } from './RangePickerSheet';

afterEach(cleanup);

const show = async () => {
  const onDone = vi.fn();
  await renderLoaded(
    <I18nProvider>
      <RangePickerSheet
        open
        from="2026-11-09"
        to="2026-11-15"
        today="2026-11-18"
        onClose={() => {}}
        onDone={onDone}
      />
    </I18nProvider>,
  );
  const day = (name: string) => screen.getByRole('button', { name });
  const done = () =>
    screen.getByRole('button', { name: 'Done' }) as HTMLButtonElement;
  return { onDone, day, done };
};

describe('RangePickerSheet', () => {
  it('takes 3 days and passes the range on Done', async () => {
    const { onDone, day, done } = await show();
    expect(done().disabled).toBe(false);
    fireEvent.click(day('November 1, 2026'));
    expect(done().disabled).toBe(true); // only the start so far
    fireEvent.click(day('November 2, 2026'));
    expect(done().disabled).toBe(true); // 2 days
    fireEvent.click(day('November 1, 2026'));
    fireEvent.click(day('November 3, 2026'));
    expect(done().disabled).toBe(false);
    fireEvent.click(done());
    expect(onDone).toHaveBeenCalledWith('2026-11-01', '2026-11-03');
  });

  it('refuses more than 92 days', async () => {
    const { day, done } = await show();
    fireEvent.click(day('August 1, 2026'));
    fireEvent.click(day('October 31, 2026'));
    expect(done().disabled).toBe(false); // 92 days
    fireEvent.click(day('August 1, 2026'));
    fireEvent.click(day('November 1, 2026'));
    expect(done().disabled).toBe(true); // 93 days
  });

  it('starts over on a tap before the start', async () => {
    const { onDone, day, done } = await show();
    fireEvent.click(day('November 10, 2026'));
    fireEvent.click(day('November 5, 2026'));
    fireEvent.click(day('November 8, 2026'));
    fireEvent.click(done());
    expect(onDone).toHaveBeenCalledWith('2026-11-05', '2026-11-08');
  });

  it('has no future days to pick', async () => {
    const { day } = await show();
    expect((day('November 19, 2026') as HTMLButtonElement).disabled).toBe(true);
    expect((day('November 18, 2026') as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
});
