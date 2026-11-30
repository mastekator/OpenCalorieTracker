import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import type { MeResponse } from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { renderLoaded } from '../../test-utils';
import { CaptureProvider, useCapture } from './CaptureContext';
import { prepareImage } from './prepareImage';

vi.mock('../../demo/flag', () => ({ DEMO: true }));
// The sample picker is gated on MODE at module load: demo only while importing, the API client stays real.
vi.hoisted(() => vi.stubEnv('MODE', 'demo'));
vi.unstubAllEnvs();
vi.mock('./prepareImage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./prepareImage')>()),
  prepareImage: vi.fn(),
}));

const jpeg = new Blob(['jpeg'], { type: 'image/jpeg' });

function Probe() {
  const capture = useCapture();
  return (
    <>
      <button onClick={capture.camera}>Camera</button>
      <button onClick={capture.pick}>Library</button>
    </>
  );
}

let states: unknown[] = [];

async function setup() {
  const location = memoryLocation({ path: '/', record: true });
  states = [];
  const hook = () => {
    const [at, navigate] = location.hook();
    return [
      at,
      (to: string, options?: { replace?: boolean; state?: unknown }) => {
        states.push(options?.state);
        navigate(to, options);
      },
    ] as [string, (to: string, options?: { state?: unknown }) => void];
  };
  await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <SessionContext.Provider
          value={{
            user: { id: 7 } as MeResponse,
            refresh: async () => {},
            signedIn: async () => {},
            logout: async () => {},
          }}
        >
          <Router hook={hook} searchHook={location.searchHook}>
            <CaptureProvider>
              <Probe />
            </CaptureProvider>
          </Router>
        </SessionContext.Provider>
      </ToastProvider>
    </I18nProvider>,
  );
  return location;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.mocked(prepareImage).mockReset().mockResolvedValue(jpeg);
  URL.createObjectURL = () => 'blob:photo';
  URL.revokeObjectURL = () => {};
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('CaptureProvider in the demo (OCT-608)', () => {
  it('the camera opens the sample photos; a sample uploads under its name and is recognized', async () => {
    const fetch = vi.fn(async (path: string, init?: RequestInit) =>
      path === '/api/photos' && init
        ? new Response('{"photoId":"abc"}', {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
          })
        : new Response(new Blob(['sample'])),
    );
    vi.stubGlobal('fetch', fetch);
    const location = await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Camera' }));
    fireEvent.click(await screen.findByRole('button', { name: /Breakfast/ }));
    await waitFor(() =>
      expect(location.history.at(-1)).toBe('/meal/new?photo=abc'),
    );
    expect(fetch.mock.calls[0]![0]).toBe('/demo/fried-eggs-toast.jpg');
    const body = fetch.mock.calls[1]![1]!.body as File;
    expect(body.name).toBe('sample-breakfast.jpg');
  });

  it('the user own photo opens manual entry with it and the demo note, nothing is uploaded', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const location = await setup();
    const input = screen.getByTestId('capture-pick');
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: 'Library' }));
    fireEvent.click(
      await screen.findByRole('button', { name: /Use your own photo/ }),
    );
    expect(click).toHaveBeenCalled();
    fireEvent.change(input, {
      target: { files: [new File(['raw'], 'IMG_1.jpg')] },
    });
    await waitFor(() => expect(location.history.at(-1)).toBe('/meal/new/edit'));
    expect(states.at(-1)).toEqual({ manual: 'demo', photo: jpeg });
    expect(fetch).not.toHaveBeenCalled();
  });
});
