import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { PullRefresh } from './PullRefresh';

afterEach(cleanup);

const touch = (type: string, x: number, y: number) =>
  fireEvent(
    window,
    Object.assign(new Event(type, { cancelable: true }), {
      touches: type === 'touchend' ? [] : [{ clientX: x, clientY: y }],
    }),
  );
const drag = (dx: number, dy: number) => {
  touch('touchstart', 100, 100);
  touch('touchmove', 100 + dx / 2, 100 + dy / 2);
  touch('touchmove', 100 + dx, 100 + dy);
  touch('touchend', 0, 0);
};

it('a pull down past the threshold refreshes once and shows the label while it runs', async () => {
  let done!: () => void;
  const onRefresh = vi.fn(() => new Promise<void>((r) => (done = r)));
  const { findByText, queryByRole } = render(
    <PullRefresh
      onRefresh={onRefresh}
      label="Refreshing, Apple Health too"
      busyLabel="Refreshing…"
    />,
  );
  drag(0, 200);
  await findByText('Refreshing, Apple Health too');
  drag(0, 200);
  expect(onRefresh).toHaveBeenCalledTimes(1);
  await act(async () => done());
  expect(queryByRole('status')).toBeNull();
});

it('not for a short pull, a sideways move, or over an open dialog', () => {
  const onRefresh = vi.fn(async () => {});
  render(<PullRefresh onRefresh={onRefresh} busyLabel="Refreshing…" />);
  drag(0, 60);
  drag(200, 150);
  const dialog = document.body.appendChild(document.createElement('dialog'));
  dialog.setAttribute('open', '');
  drag(0, 200);
  dialog.remove();
  expect(onRefresh).not.toHaveBeenCalled();
});
