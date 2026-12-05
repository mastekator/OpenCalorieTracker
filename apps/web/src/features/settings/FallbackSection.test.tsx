import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { AdminAiStatus } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ProviderStatus } from '../../ui/ProviderStatus/ProviderStatus';
import { ToastProvider } from '../../ui/Toast/Toast';
import { AiProviderScreen } from './AiProviderScreen';

const primary: AdminAiStatus = {
  provider: 'google',
  providerName: 'Google Gemini',
  model: 'gemini-2.5-flash',
  keySet: true,
  baseUrlHost: null,
  source: 'admin',
  keyLast4: 'a91f',
  keyUnreadable: false,
  savedInactive: false,
  rev: 3,
  allowUserKeys: true,
  userKeysLocked: false,
  userKeyCount: 0,
  chatgpt: null,
  refineLimit: null,
  testPhotoCount: 9,
  fallback: null,
  state: 'ok',
  checkedAt: Date.now(),
};
const fallback: NonNullable<AdminAiStatus['fallback']> = {
  provider: 'openai',
  providerName: 'OpenAI',
  model: 'gpt-4.1-mini',
  baseUrlHost: null,
  source: 'admin',
  keyLast4: '7c2e',
  keyUnreadable: false,
  savedInactive: false,
  state: 'ok',
  checkedAt: Date.now(),
};
const withFallback: AdminAiStatus = {
  ...primary,
  fallback,
  fallbackStats: {
    switches24h: 0,
    last: null,
    ownViaServer24h: 0,
    primaryPausedUntil: null,
  },
};

type Call = { method: string; url: string; body: unknown };
/** The status for GET, `answer` for the fallback routes; records each call. */
function server(
  status: AdminAiStatus,
  answer: (call: Call) => [unknown, number?] = () => [withFallback],
) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const call = {
        method: init?.method ?? 'GET',
        url,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      };
      calls.push(call);
      const [body, code = 200] = url.startsWith('/api/admin/ai/fallback')
        ? answer(call)
        : url === '/api/admin/ai'
          ? [status]
          : url.endsWith('/models')
            ? [{ models: [{ id: 'gpt-4.1-mini', vision: true }] }]
            : [[]];
      return Response.json(body, { status: code });
    }),
  );
  return calls;
}
const error = (code: string, details?: unknown): [unknown, number] => [
  { error: { code, details } },
  code === 'ai_check_failed' ? 422 : 409,
];

async function mount() {
  render(
    <I18nProvider>
      <ToastProvider>
        <AiProviderScreen />
      </ToastProvider>
    </I18nProvider>,
  );
  await screen.findByRole('heading', { name: 'Fallback model' });
}

/** Opens the empty form and fills it with OpenAI, a key and a model. */
async function fill() {
  fireEvent.click(screen.getByRole('button', { name: /Add a fallback model/ }));
  const providers = screen.getAllByRole('button', { name: /^Provider/ });
  fireEvent.click(providers.at(-1)!);
  fireEvent.click(await screen.findByRole('radio', { name: 'OpenAI' }));
  fireEvent.change(screen.getAllByLabelText('API key').at(-1)!, {
    target: { value: 'sk-test-7c2e' },
  });
  const models = screen.getAllByRole('button', { name: /^Model/ });
  fireEvent.click(models.at(-1)!);
  fireEvent.click(await screen.findByRole('radio', { name: /gpt-4.1-mini/ }));
}

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Fallback model block', () => {
  it('empty: one action row and the hint', async () => {
    server(primary);
    await mount();
    expect(
      screen.getByRole('button', { name: /Add a fallback model/ }),
    ).toBeTruthy();
    expect(screen.getByText(/If the main model hits a limit/)).toBeTruthy();
  });

  it('no main model: the row is disabled, «connect the main model first»', async () => {
    server({
      ...primary,
      provider: null,
      model: null,
      source: null,
      rev: null,
      state: 'not_configured',
    });
    await mount();
    expect(screen.getByText('Add a fallback model')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /Add a fallback model/ }),
    ).toBeNull();
    expect(screen.getByText('Connect the main model first.')).toBeTruthy();
  });

  it('kept without a main model: «only used when a main model is set», still deletable', async () => {
    server({
      ...withFallback,
      provider: null,
      model: null,
      source: null,
      rev: null,
      state: 'not_configured',
    });
    await mount();
    expect(
      screen.getByText('The fallback is only used when a main model is set.'),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Delete fallback model' }),
    ).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Fallback' })).toBeNull();
  });

  it('the provider sheet marks the main provider and has no ChatGPT', async () => {
    server(primary);
    await mount();
    fireEvent.click(
      screen.getByRole('button', { name: /Add a fallback model/ }),
    );
    fireEvent.click(
      screen.getAllByRole('button', { name: /^Provider/ }).at(-1)!,
    );
    expect(
      await screen.findByRole('radio', {
        name: /Google Gemini.*Same as the main one/,
      }),
    ).toBeTruthy();
    expect(screen.queryByRole('radio', { name: /ChatGPT/ })).toBeNull();
    expect(screen.getByText(/ChatGPT subscription isn’t offered/)).toBeTruthy();
  });

  it('save: PUT with the draft, then «Saved» and the Fallback card', async () => {
    const calls = server(primary);
    await mount();
    await fill();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('Saved. The fallback is checked and ready.'),
    ).toBeTruthy();
    expect(calls.find((c) => c.method === 'PUT')).toMatchObject({
      url: '/api/admin/ai/fallback',
      body: {
        provider: 'openai',
        apiKey: 'sk-test-7c2e',
        model: 'gpt-4.1-mini',
      },
    });
    expect(screen.getByRole('region', { name: 'Fallback' })).toBeTruthy();
    expect(screen.getByText('No switches yet')).toBeTruthy();
  });

  it('409 ai_fallback_same: «same as the main model», not saved', async () => {
    server(primary, () => error('ai_fallback_same'));
    await mount();
    await fill();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText(/Same as the main model — use another key/),
    ).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Fallback' })).toBeNull();
  });

  it('422 no_vision: «doesn’t accept photos», no «Save anyway»', async () => {
    server(primary, () => error('ai_check_failed', { state: 'no_vision' }));
    await mount();
    await fill();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText(/This model doesn’t accept photos/),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save anyway' })).toBeNull();
  });

  it('delete asks first, then DELETE; the empty block comes back', async () => {
    const calls = server(withFallback, ({ method }) => [
      method === 'DELETE' ? primary : withFallback,
    ]);
    await mount();
    fireEvent.click(
      screen.getByRole('button', { name: 'Delete fallback model' }),
    );
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(
      await screen.findByRole('button', { name: /Add a fallback model/ }),
    ).toBeTruthy();
    expect(calls.at(-1)).toMatchObject({
      method: 'DELETE',
      url: '/api/admin/ai/fallback',
    });
  });

  it('env: locked rows, no delete', async () => {
    server({
      ...withFallback,
      fallback: { ...fallback, source: 'env', keyLast4: null },
    });
    await mount();
    expect(
      screen.queryByRole('button', { name: 'Delete fallback model' }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('the card’s «Check now» posts the fallback check', async () => {
    const calls = server(withFallback);
    await mount();
    const card = screen.getByRole('region', { name: 'Fallback' });
    fireEvent.click(card.querySelector<HTMLButtonElement>('button')!);
    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({
        method: 'POST',
        url: '/api/admin/ai/fallback/check',
      }),
    );
  });
});

describe('Status of two models', () => {
  const mountStatus = async (s: AdminAiStatus) => {
    render(
      <I18nProvider>
        <ProviderStatus status={s} />
      </I18nProvider>,
    );
    await screen.findByText('Main');
  };

  it('paused main: «Paused until …», counters on the fallback', async () => {
    const until = new Date(2030, 0, 1, 14, 37).getTime();
    vi.spyOn(Date, 'now').mockReturnValue(until - 60_000);
    await mountStatus({
      ...withFallback,
      fallbackStats: {
        switches24h: 14,
        last: { at: until - 300_000, reason: 'quota' },
        ownViaServer24h: 3,
        primaryPausedUntil: until,
      },
    });
    vi.restoreAllMocks();
    expect(
      screen.getByText(/^Paused until .*37.* — requests go to the fallback\.$/),
    ).toBeTruthy();
    const card = screen.getByRole('region', { name: 'Fallback' });
    expect(card.textContent).toContain('Switches in 24 hours: 14');
    expect(card.textContent).toMatch(/Last switch: .+, reason: limit/);
    expect(card.textContent).toContain(
      'Personal keys via the server in 24 hours: 3',
    );
  });

  it('a pause in the past is not shown; zero own keys still are', async () => {
    await mountStatus({
      ...withFallback,
      fallbackStats: {
        switches24h: 0,
        last: null,
        ownViaServer24h: 0,
        primaryPausedUntil: Date.now() - 1000,
      },
    });
    expect(screen.queryByText(/Paused until/)).toBeNull();
    expect(screen.getByText('No switches yet')).toBeTruthy();
    expect(
      screen.getByText(/Personal keys via the server in 24 hours/),
    ).toBeTruthy();
  });

  it('broken fallback: the key error and its consequence', async () => {
    await mountStatus({
      ...withFallback,
      fallback: { ...fallback, state: 'auth_error' },
    });
    expect(
      screen.getByText(/The provider rejected the key\. Until/),
    ).toBeTruthy();
  });

  it('no fallback: one card, no role label', () => {
    render(
      <I18nProvider>
        <ProviderStatus status={primary} />
      </I18nProvider>,
    );
    expect(screen.queryByText('Main')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Fallback' })).toBeNull();
  });
});
