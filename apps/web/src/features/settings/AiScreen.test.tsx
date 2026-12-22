import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type {
  AiConsentsResponse,
  AiStatus,
  MeResponse,
  OwnAi,
} from '@oct/shared';
import { readConsents } from '../../data/aiConsents';
import { readDeviceAi } from '../../data/deviceAi';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { AiScreen } from './AiScreen';

const user = { id: 5, role: 'user', locale: 'en' } as MeResponse;
const OWN = 'openai-compatible:llm.example.com:8080';
const CONSENTS: AiConsentsResponse = {
  consents: [
    { providerKey: 'google', grantedAt: Date.UTC(2026, 10, 1) },
    { providerKey: OWN, grantedAt: Date.UTC(2026, 10, 2) },
  ],
  server: {
    providerKey: 'google',
    provider: 'google',
    host: null,
    local: false,
  },
};

type Call = { url: string; method: string; body?: unknown };
const STATUS: AiStatus = {
  recognition: 'ready',
  interview: 'ready',
  providerName: 'Google Gemini',
  baseUrlHost: null,
  refineLimit: null,
  userKeysDisabledNotice: false,
  serverAdminOnly: false,
};

/** /api/ai/own* answers; any other call goes to the consents mock. */
type OwnAnswer = (
  call: Call,
) => [unknown, number?] | Promise<[unknown, number?]>;
const noKey: OwnAnswer = () => [null];
const status = (s: Partial<AiStatus> = {}) => ({ ...STATUS, ...s });

function serve(
  body: AiConsentsResponse,
  deleteStatus = 204,
  own: OwnAnswer = noKey,
  aiStatus: AiStatus = STATUS,
) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const url = String(input);
      if (url === '/api/ai/status') return Response.json(aiStatus);
      if (url.startsWith('/api/ai/own')) {
        const call = {
          url,
          method,
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        };
        ownCalls.push(call);
        const [answer, code = 200] = await own(call);
        return Response.json(answer, { status: code });
      }
      calls.push({ url, method });
      if (method === 'DELETE')
        return deleteStatus === 204
          ? new Response(null, { status: 204 })
          : Response.json(
              { error: { code: 'internal', message: 'x' } },
              { status: deleteStatus },
            );
      return Response.json(body);
    }),
  );
  return calls;
}

let ownCalls: Call[] = [];

const wrap = () =>
  render(
    <I18nProvider>
      <ToastProvider>
        <AiScreen user={user} />
      </ToastProvider>
    </I18nProvider>,
  );

async function revoke(name: string) {
  fireEvent.click(
    await screen.findByRole('button', { name: `Revoke ${name}` }),
  );
  const dialog = await screen.findByRole('alertdialog');
  expect(within(dialog).getByText(`Revoke consent for ${name}?`)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Revoke' }));
}

beforeEach(() => {
  ownCalls = [];
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('AiScreen (OCT-178 §1)', () => {
  it('revoke: DELETE with the encoded key, the row goes, the copy follows', async () => {
    const calls = serve(CONSENTS);
    wrap();
    await revoke('llm.example.com:8080');
    expect(await screen.findByText('Consent revoked')).toBeTruthy();
    expect(calls.at(-1)).toEqual({
      url: `/api/ai/consents/${encodeURIComponent(OWN)}`,
      method: 'DELETE',
    });
    expect(screen.queryByText('llm.example.com:8080')).toBeNull();
    expect(screen.getByText('Google Gemini')).toBeTruthy();
    expect(readConsents(user.id)?.consents.map((c) => c.providerKey)).toEqual([
      'google',
    ]);
  });

  it('revoke moves focus to the next «Revoke», then to the group title', async () => {
    serve(CONSENTS);
    wrap();
    await revoke('Google Gemini');
    await screen.findByText('Consent revoked');
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Revoke llm.example.com:8080' }),
    );
    await revoke('llm.example.com:8080');
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { name: 'Consents' }),
      ),
    );
  });

  describe('«Body composition data» (ADR-0071 §2)', () => {
    const withBody = (body: boolean | null): AiConsentsResponse => ({
      ...CONSENTS,
      consents: [{ ...CONSENTS.consents[0]!, body }, CONSENTS.consents[1]!],
    });
    /** The server: GET answers `state.now`, POST answers `postStatus` and is recorded. */
    function serveBody(now: AiConsentsResponse, postStatus = 204) {
      const state = { now, posts: [] as unknown[] };
      serve(now);
      const rest = globalThis.fetch;
      vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
        if (String(input) !== '/api/ai/consents') return rest(input, init);
        if (init?.method !== 'POST') return Response.json(state.now);
        state.posts.push(JSON.parse(String(init.body)));
        return postStatus === 204
          ? new Response(null, { status: 204 })
          : Response.json(
              { error: { code: 'internal', message: 'x' } },
              { status: postStatus },
            );
      });
      return state;
    }
    const NAME = 'Body composition data: Google Gemini';
    const find = () => screen.findByRole('switch', { name: NAME });
    const checked = () =>
      screen.getByRole('switch', { name: NAME }).getAttribute('aria-checked');

    it('shows only for a provider already asked about', async () => {
      serveBody(withBody(null));
      wrap();
      await screen.findByText('Google Gemini');
      expect(screen.queryByRole('switch', { name: /^Body/ })).toBeNull();
      cleanup();
      serveBody(withBody(false));
      wrap();
      await find();
      expect(screen.getAllByRole('switch', { name: /^Body/ })).toHaveLength(1);
    });

    it('turns off and on, the copy follows', async () => {
      const state = serveBody(withBody(true));
      wrap();
      fireEvent.click(await find());
      await waitFor(() => expect(checked()).toBe('false'));
      expect(readConsents(user.id)?.consents[0]?.body).toBe(false);
      state.now = withBody(false);
      fireEvent.click(await find());
      await waitFor(() => expect(checked()).toBe('true'));
      expect(readConsents(user.id)?.consents[0]?.body).toBe(true);
      expect(state.posts).toEqual([
        { providerKey: 'google', body: false },
        { providerKey: 'google', body: true },
      ]);
    });

    it('turning on a consent revoked on another device sends nothing and shows the new list', async () => {
      const state = serveBody(withBody(false));
      wrap();
      const toggle = await find();
      state.now = { ...CONSENTS, consents: [CONSENTS.consents[1]!] };
      fireEvent.click(toggle);
      await waitFor(() =>
        expect(screen.queryByText('Google Gemini')).toBeNull(),
      );
      expect(state.posts).toEqual([]);
    });

    it('a failed POST keeps the switch and the copy', async () => {
      serveBody(withBody(true), 500);
      wrap();
      fireEvent.click(await find());
      expect(await screen.findByText(/Something went wrong/)).toBeTruthy();
      expect(checked()).toBe('true');
      expect(readConsents(user.id)?.consents[0]?.body).toBe(true);
    });

    it('offline it answers with a toast', async () => {
      localStorage.setItem(
        `oct.aiConsents.${user.id}`,
        JSON.stringify(withBody(true)),
      );
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      const state = serveBody(withBody(true));
      wrap();
      fireEvent.click(await find());
      expect(await screen.findByText('Needs a connection')).toBeTruthy();
      expect(state.posts).toEqual([]);
    });

    it('revoke moves focus to the next «Revoke», not to a switch', async () => {
      serveBody({
        ...CONSENTS,
        consents: CONSENTS.consents.map((c) => ({ ...c, body: true })),
      });
      wrap();
      await revoke('Google Gemini');
      await screen.findByText('Consent revoked');
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Revoke llm.example.com:8080' }),
      );
    });
  });

  it('a failed DELETE keeps the row and the copy', async () => {
    serve(CONSENTS, 500);
    wrap();
    await revoke('Google Gemini');
    expect(await screen.findByText(/Something went wrong/)).toBeTruthy();
    expect(screen.getByText('Google Gemini')).toBeTruthy();
    expect(readConsents(user.id)?.consents).toHaveLength(2);
  });

  it('a local server model: a row without «Revoke»; no consents: the empty line', async () => {
    serve({
      consents: [],
      server: {
        providerKey: 'openai-compatible:192.168.1.20',
        provider: 'openai-compatible',
        host: '192.168.1.20',
        local: true,
      },
    });
    wrap();
    expect(await screen.findByText('Local model 192.168.1.20')).toBeTruthy();
    expect(screen.getByText('Your data stays on your network')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Revoke/ })).toBeNull();
    cleanup();
    serve({ consents: [], server: null });
    wrap();
    expect(
      await screen.findByText(/You haven’t allowed any provider yet/),
    ).toBeTruthy();
  });

  it('offline: the copy, the note, «Revoke» answers with a toast; the switch works', async () => {
    serve(CONSENTS);
    wrap();
    await screen.findByText('Google Gemini');
    cleanup();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const calls = serve(CONSENTS);
    wrap();
    expect(
      await screen.findByText(/revoking consent needs a connection/),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Revoke Google Gemini' }),
    );
    expect(await screen.findByText('Needs a connection')).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();

    fireEvent.click(screen.getByRole('switch', { name: 'AI on this device' }));
    expect(readDeviceAi(user.id)).toBe(false);
    expect(screen.getByText('AI is off on this device')).toBeTruthy();
    await waitFor(() => expect(calls).toEqual([]));
  });
});

describe('AiScreen: own API key (OCT-178 §2–4)', () => {
  const KEY = 'sk-proj-secret-9xQ2';
  const SAVED: NonNullable<OwnAi> = {
    provider: 'openai',
    model: 'gpt-5-mini',
    baseUrl: null,
    keyLast4: '9xQ2',
    keyUnreadable: false,
    reportModel: null,
    serverFallback: true,
    state: 'ok',
    checkedAt: Date.UTC(2026, 10, 27),
  };
  const failed = (code: string, details?: unknown): [unknown, number] => [
    { error: { code, message: 'x', details } },
    code === 'ai_check_failed'
      ? 422
      : code === 'ai_base_url_private'
        ? 400
        : 403,
  ];
  const field = (name: string) =>
    screen.getByLabelText(name) as HTMLInputElement;
  const type = (name: string, value: string) =>
    fireEvent.change(field(name), { target: { value } });

  /** Own key, OpenAI, a key and a model typed in by hand. */
  async function fillForm() {
    fireEvent.click(
      await screen.findByRole('radio', { name: /My own API key/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: /Provider/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'OpenAI' }));
    type('API key', KEY);
    fireEvent.click(screen.getByRole('button', { name: /^Model(?! for)/ }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Enter the name manually' }),
    );
    type('Model name', 'gpt-5-mini');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() =>
      expect(screen.queryByLabelText('Model name')).toBeNull(),
    );
  }

  it('saves after a passing check: PUT with the draft, then only the last 4', async () => {
    serve(CONSENTS, 204, ({ method, url }) =>
      url.endsWith('/models')
        ? [{ models: [] }]
        : method === 'PUT'
          ? [SAVED]
          : [null],
    );
    wrap();
    expect(
      (await screen.findByRole('radio', { name: /Through the server/ }))
        .ariaChecked,
    ).toBe('true');
    // Only the one paying for the AI picks the report model (ADR-0059 §5).
    expect(screen.queryByText('Model for reports')).toBeNull();
    await fillForm();
    expect(
      screen.getByRole('button', { name: /^Model for reports/ }),
    ).toBeTruthy();
    // Saving is the check: no separate «Check» for a draft.
    expect(screen.queryByRole('button', { name: 'Check' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('Key saved. AI now uses your key'),
    ).toBeTruthy();
    expect(ownCalls.find((c) => c.method === 'PUT')?.body).toEqual({
      provider: 'openai',
      model: 'gpt-5-mini',
      apiKey: KEY,
      reportModel: null,
    });
    expect(screen.getByText('Set · …9xQ2')).toBeTruthy();
    expect(
      screen.getByRole('radio', { name: /My own API key/ }).ariaChecked,
    ).toBe('true');
    expect(document.body.innerHTML).not.toContain(KEY);
  });

  it('422: «Not saved», no «Save anyway», nothing stored', async () => {
    serve(CONSENTS, 204, ({ method, url }) =>
      url.endsWith('/models')
        ? [{ models: [] }]
        : method === 'PUT'
          ? failed('ai_check_failed', {
              state: 'auth_error',
              details: { status: 401 },
            })
          : [null],
    );
    wrap();
    await fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('Not saved: Key or access error'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save anyway' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete key' })).toBeNull();
    expect(localStorage.getItem(`oct.ownAi.${user.id}`)).toBe('null');
  });

  it('a late first load keeps the draft the user already changed', async () => {
    let release!: () => void;
    const held = new Promise<[unknown]>((r) => (release = () => r([null])));
    serve(CONSENTS, 204, ({ method }) => (method === 'GET' ? held : [null]));
    wrap();
    fireEvent.click(
      await screen.findByRole('radio', { name: /My own API key/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: /Provider/ }));
    fireEvent.click(screen.getByRole('radio', { name: /^OpenAI-compatible/ }));
    type('Address', 'https://10.0.0.5/v1');
    await waitFor(() => expect(ownCalls).toHaveLength(1));
    release();
    await waitFor(() =>
      expect(localStorage.getItem(`oct.ownAi.${user.id}`)).toBe('null'),
    );
    expect(field('Address').value).toBe('https://10.0.0.5/v1');
  });

  it('400 ai_base_url_private shows at the address field', async () => {
    serve(CONSENTS, 204, ({ method, url }) =>
      url.endsWith('/models')
        ? [{ models: [] }]
        : method === 'PUT'
          ? failed('ai_base_url_private')
          : [null],
    );
    wrap();
    fireEvent.click(
      await screen.findByRole('radio', { name: /My own API key/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: /Provider/ }));
    fireEvent.click(screen.getByRole('radio', { name: /^OpenAI-compatible/ }));
    type('Address', 'https://10.0.0.5/v1');
    fireEvent.click(screen.getByRole('button', { name: /^Model(?! for)/ }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Enter the name manually' }),
    );
    type('Model name', 'llama');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() =>
      expect(screen.queryByLabelText('Model name')).toBeNull(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(field('Address').getAttribute('aria-invalid')).toBe('true'),
    );
  });

  it('delete: confirm, DELETE, back to «Through the server»', async () => {
    serve(CONSENTS, 204, ({ method }) =>
      method === 'DELETE' ? [null] : [SAVED],
    );
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete key' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(
      await screen.findByText('Key deleted. AI works through the server'),
    ).toBeTruthy();
    expect(ownCalls.at(-1)?.method).toBe('DELETE');
    expect(
      screen.getByRole('radio', { name: /Through the server/ }).ariaChecked,
    ).toBe('true');
    expect(screen.queryByText('Your key')).toBeNull();
  });

  it('the server backup switch: PATCH serverFallback, the note follows (ADR-0052 §2)', async () => {
    serve(CONSENTS, 204, ({ method, body }) =>
      method === 'PATCH' ? [{ ...SAVED, ...(body as object) }] : [SAVED],
    );
    wrap();
    const label = 'If my AI is down, use the server’s AI';
    const toggle = await screen.findByRole('switch', { name: label });
    expect(toggle.ariaChecked).toBe('true');
    expect(
      screen.getByText(/goes once to the server’s AI \(Google Gemini\)/),
    ).toBeTruthy();
    fireEvent.click(toggle);
    expect(await screen.findByText(/Off: if your provider fails/)).toBeTruthy();
    expect(ownCalls.at(-1)).toMatchObject({
      method: 'PATCH',
      body: { serverFallback: false },
    });
    expect(screen.getByRole('switch', { name: label }).ariaChecked).toBe(
      'false',
    );
  });

  it('the fallback consent row is labeled as the fallback', async () => {
    serve({
      ...CONSENTS,
      fallback: {
        ...CONSENTS.server!,
        providerKey: OWN,
        provider: 'openai-compatible',
      },
    });
    wrap();
    expect(
      await screen.findByText(/Fallback, through the server · since/),
    ).toBeTruthy();
  });

  it('a saved key: «Through the server» still names the server AI', async () => {
    serve(CONSENTS, 204, () => [SAVED]);
    wrap();
    await screen.findByRole('button', { name: 'Delete key' });
    expect(
      screen.getByRole('radio', { name: /Through the server/ }).textContent,
    ).toContain('Google Gemini\u00a0· set up by the admin');
  });

  it('arrows move the choice; leaving a saved key asks, cancel keeps it', async () => {
    serve(CONSENTS, 204, noKey);
    wrap();
    const server = await screen.findByRole('radio', {
      name: /Through the server/,
    });
    const own = screen.getByRole('radio', { name: /My own API key/ });
    expect([server.tabIndex, own.tabIndex]).toEqual([0, -1]);
    server.focus();
    fireEvent.keyDown(server, { key: 'ArrowDown' });
    expect(own.ariaChecked).toBe('true');
    expect(document.activeElement).toBe(own);
    expect([server.tabIndex, own.tabIndex]).toEqual([-1, 0]);
    fireEvent.keyDown(own, { key: 'ArrowUp' });
    expect(server.ariaChecked).toBe('true');
    expect(document.activeElement).toBe(server);

    cleanup();
    serve(CONSENTS, 204, () => [SAVED]);
    wrap();
    await screen.findByRole('button', { name: 'Delete key' });
    const saved = screen.getByRole('radio', { name: /My own API key/ });
    saved.focus();
    fireEvent.keyDown(saved, { key: 'ArrowRight' });
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(saved.ariaChecked).toBe('true');
    expect(document.activeElement).toBe(saved);
    expect(ownCalls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  it('a bad saved address does not break the screen', async () => {
    serve(CONSENTS, 204, () => [
      { ...SAVED, provider: 'openai-compatible', baseUrl: 'not a url' },
    ]);
    wrap();
    expect(
      await screen.findByRole('button', { name: 'Delete key' }),
    ).toBeTruthy();
  });

  it('403 on save: the banner, no «My own API key»', async () => {
    serve(CONSENTS, 204, ({ method, url }) =>
      url.endsWith('/models')
        ? [{ models: [] }]
        : method === 'PUT'
          ? failed('ai_user_keys_disabled')
          : [null],
    );
    wrap();
    await fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('The admin turned off personal keys'),
    ).toBeTruthy();
    expect(screen.getByText(/Your key was deleted/)).toBeTruthy();
    expect(screen.queryByRole('radio', { name: /My own API key/ })).toBeNull();
    expect(screen.queryByText('Your key')).toBeNull();
  });

  it('the «keys turned off» notice; status is read before GET /api/ai/own clears it', async () => {
    serve(
      CONSENTS,
      204,
      () => failed('ai_user_keys_disabled'),
      status({ userKeysDisabledNotice: true }),
    );
    wrap();
    expect(
      await screen.findByText('The admin turned off personal keys'),
    ).toBeTruthy();
    await waitFor(() =>
      expect(
        screen.queryByRole('radio', { name: /My own API key/ }),
      ).toBeNull(),
    );
  });

  it('the server on the admin’s ChatGPT subscription: «only the admin» on «Through the server»', async () => {
    serve(
      { ...CONSENTS, server: null },
      204,
      noKey,
      status({
        recognition: 'not_configured',
        interview: 'not_configured',
        serverAdminOnly: true,
      }),
    );
    wrap();
    expect(
      await screen.findByText('Server AI is only available to the admin'),
    ).toBeTruthy();
  });
});
