import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLayoutEffect, useState } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { SLOW_TIMEOUT_MS } from '../../api/client';
import { I18nProvider } from '../../i18n';
import { PhotoViewer } from './PhotoViewer';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const PREVIEW = '/api/photos/p1?size=preview';
const FULL = '/api/photos/p1?size=full';

type Props = { full?: string | null; loadAtOnce?: boolean };

function Harness({ full = FULL, loadAtOnce }: Props) {
  const [open, setOpen] = useState(false);
  // After the photo is in the page, before the passive effects of the same render.
  useLayoutEffect(() => {
    if (loadAtOnce)
      document.querySelector('.viewer__full')?.dispatchEvent(new Event('load'));
  }, [open, full, loadAtOnce]);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      <PhotoViewer
        open={open}
        onClose={() => setOpen(false)}
        preview={PREVIEW}
        full={full}
        title="Lunch, today 13:10"
        alt="Meal photo: Lunch, today 13:10"
      />
    </>
  );
}

const tree = (props: Props) => (
  <I18nProvider>
    <Harness {...props} />
  </I18nProvider>
);

async function open(full?: string | null, loadAtOnce?: boolean) {
  view = render(tree({ full, loadAtOnce }));
  const opener = await screen.findByRole('button', { name: 'Open' });
  opener.focus();
  fireEvent.click(opener);
  return opener;
}

let view: ReturnType<typeof render>;
const fullImg = () => document.querySelector('.viewer__full')!;
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

const srcs = () =>
  [...document.querySelectorAll('.viewer img')].map((i) =>
    i.getAttribute('src'),
  );

describe('PhotoViewer', () => {
  it('shows the preview, then the full photo once it loads', async () => {
    await open();
    expect(srcs()).toEqual([PREVIEW, FULL]);
    expect(screen.getByRole('status').getAttribute('aria-label')).toBe(
      'Loading the full photo',
    );
    fireEvent.load(document.querySelector('.viewer__full')!);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('img').getAttribute('src')).toBe(FULL);
  });

  it('keeps the preview with a note and «Try again» when the full photo fails', async () => {
    await open();
    fireEvent.error(document.querySelector('.viewer__full')!);
    expect(srcs()).toEqual([PREVIEW]);
    expect(screen.getByRole('alert').textContent).toContain(
      'The full photo didn’t load',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    // Another address: a browser would join the new <img> to a hung request of the same one.
    expect(srcs()).toEqual([PREVIEW, `${FULL}&retry=1`]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('retries once by itself when back online', async () => {
    await open();
    fireEvent.error(document.querySelector('.viewer__full')!);
    fireEvent(window, new Event('online'));
    expect(srcs()).toEqual([PREVIEW, `${FULL}&retry=1`]);
    fireEvent.error(document.querySelector('.viewer__full')!);
    fireEvent(window, new Event('online'));
    expect(srcs()).toEqual([PREVIEW]);
  });

  it('shows a photo that loads before the effects of its render (OCT-1456)', async () => {
    await open(FULL, true);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('img').getAttribute('src')).toBe(FULL);
    // The same for another photo in the open viewer.
    const next = '/api/photos/p2?size=full';
    view.rerender(tree({ full: next, loadAtOnce: true }));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('img').getAttribute('src')).toBe(next);
  });

  it('a photo that hangs ends as an error, and «Try again» loads it (OCT-1456)', async () => {
    const opener = await open();
    vi.useFakeTimers();
    // Closed in time and opened again: the wait starts over.
    fireEvent.click(screen.getByRole('button', { name: 'Close photo' }));
    fireEvent.click(opener);
    wait(SLOW_TIMEOUT_MS - 1000);
    fireEvent.click(screen.getByRole('button', { name: 'Close photo' }));
    wait(SLOW_TIMEOUT_MS);
    fireEvent.click(opener);
    wait(SLOW_TIMEOUT_MS - 1);
    expect(screen.queryByRole('alert')).toBeNull();
    wait(1);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(srcs()).toEqual([PREVIEW]);

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    fireEvent.load(fullImg());
    wait(SLOW_TIMEOUT_MS);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('another photo in the open viewer gets its own wait and automatic retry', async () => {
    await open('blob:queued');
    vi.useFakeTimers();
    fireEvent.error(fullImg());
    fireEvent(window, new Event('online'));
    // Its owner's address goes as it is.
    expect(srcs()).toEqual([PREVIEW, 'blob:queued']);
    wait(SLOW_TIMEOUT_MS - 1);
    view.rerender(tree({ full: FULL }));
    wait(SLOW_TIMEOUT_MS - 1);
    expect(screen.queryByRole('alert')).toBeNull();
    wait(1);
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent(window, new Event('online'));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status')).toBeTruthy();
  });

  it('without a full photo nothing is waited for', async () => {
    await open(null);
    vi.useFakeTimers();
    wait(SLOW_TIMEOUT_MS * 2);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not ask for a full photo the storage setting deleted', async () => {
    await open(null);
    expect(srcs()).toEqual([PREVIEW]);
    expect(screen.getByRole('note').textContent).toContain(
      'The full photo was deleted',
    );
  });

  it('focuses «×», closes on Esc and returns focus to the opener', async () => {
    const opener = await open();
    const close = screen.getByRole('button', { name: 'Close photo' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(document.querySelector('.viewer img')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('closes on a tap beside the photo, not on the photo', async () => {
    await open();
    fireEvent.click(document.querySelector('.viewer__full')!);
    expect(document.querySelector('.viewer img')).not.toBeNull();
    fireEvent.click(document.querySelector('.viewer__stage')!);
    expect(document.querySelector('.viewer img')).toBeNull();
  });
});
