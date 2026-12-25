import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listenBack } from './back';

const mocks = vi.hoisted(() => ({
  addListener: vi.fn(),
  requestDialogClose: vi.fn(),
}));
vi.mock('@capacitor/app', () => ({ App: { addListener: mocks.addListener } }));
vi.mock('../ui/useModalDialog', () => ({
  requestDialogClose: mocks.requestDialogClose,
}));

describe('listenBack', () => {
  const back = vi.spyOn(history, 'back').mockImplementation(() => {});
  beforeEach(() => vi.stubEnv('MODE', 'native'));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  async function press(dialogOpen: boolean, canGoBack: boolean) {
    mocks.requestDialogClose.mockReturnValue(dialogOpen);
    await listenBack();
    const [event, on] = mocks.addListener.mock.calls[0]!;
    expect(event).toBe('backButton');
    on({ canGoBack });
  }

  it('leaves history alone while a dialog is open', async () => {
    await press(true, true);
    expect(back).not.toHaveBeenCalled();
  });

  it('goes back without a dialog', async () => {
    await press(false, true);
    expect(back).toHaveBeenCalledOnce();
  });

  it('does nothing when there is nowhere to go', async () => {
    await press(false, false);
    expect(back).not.toHaveBeenCalled();
  });

  it('does not listen outside the native build', async () => {
    vi.stubEnv('MODE', 'production');
    await listenBack();
    expect(mocks.addListener).not.toHaveBeenCalled();
  });
});
