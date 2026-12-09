import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import type { MeResponse } from '@oct/shared';
import { SessionContext } from '../../app/SessionContext';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { nativePhoto, PhotoAccessDenied } from '../../native/camera';
import { ToastProvider } from '../../ui/Toast/Toast';
import { renderLoaded } from '../../test-utils';
import { CaptureProvider, useCapture } from './CaptureContext';
import { prepareImage } from './prepareImage';

vi.mock('../../native/flag', () => ({ NATIVE: true }));
vi.mock('../../native/camera', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../native/camera')>()),
  nativePhoto: vi.fn(),
}));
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

async function setup(path = '/') {
  const location = memoryLocation({ path, record: true });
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
          <Router hook={location.hook} searchHook={location.searchHook}>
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
  vi.mocked(nativePhoto).mockReset().mockResolvedValue(jpeg);
  // The upload is not what these tests check: it fails without a server.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('offline');
    }),
  );
  URL.createObjectURL = () => 'blob:photo';
  URL.revokeObjectURL = () => {};
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('CaptureProvider in the app (OCT-733)', () => {
  it.each([
    ['Camera', 'camera'],
    ['Library', 'gallery'],
  ])(
    '%s takes the photo from the OS, then the web flow',
    async (name, source) => {
      const location = await setup();
      const inputs = ['capture-camera', 'capture-pick'].map((id) =>
        vi.spyOn(screen.getByTestId(id), 'click'),
      );
      fireEvent.click(screen.getByRole('button', { name }));
      await waitFor(() => expect(prepareImage).toHaveBeenCalledWith(jpeg));
      expect(nativePhoto).toHaveBeenCalledWith(source);
      expect(location.history).toContain('/meal/new');
      for (const click of inputs) expect(click).not.toHaveBeenCalled();
    },
  );

  it('closing the camera does nothing', async () => {
    vi.mocked(nativePhoto).mockResolvedValue(null);
    const location = await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Camera' }));
    await waitFor(() => expect(nativePhoto).toHaveBeenCalled());
    expect(prepareImage).not.toHaveBeenCalled();
    expect(location.history).toEqual(['/']);
  });

  it('a refused access says where to turn it on', async () => {
    vi.mocked(nativePhoto).mockRejectedValue(new PhotoAccessDenied());
    await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Library' }));
    expect(
      await screen.findByText(/Turn it on in your phone’s Settings/),
    ).toBeTruthy();
    expect(prepareImage).not.toHaveBeenCalled();
  });

  it('the capture link opens the camera once and leaves Today clean', async () => {
    const location = await setup('/?capture');
    await waitFor(() => expect(prepareImage).toHaveBeenCalled());
    expect(nativePhoto).toHaveBeenCalledTimes(1);
    expect(nativePhoto).toHaveBeenCalledWith('camera');
    // Replaced: Back from the photo goes to Today, not to the link again.
    expect(location.history).toEqual(['/', '/meal/new']);
  });
});
