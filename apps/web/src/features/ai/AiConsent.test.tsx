import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { z } from 'zod';
import type { MeResponse } from '@oct/shared';
import { api } from '../../api/client';
import { SessionContext } from '../../app/SessionContext';
import { hasConsent, readConsents } from '../../data/aiConsents';
import { setDeviceAi } from '../../data/deviceAi';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import {
  AiConsentProvider,
  resetBodyPostponed,
  resetFallbackDeclined,
  useAiConsent,
} from './AiConsent';

const user = { id: 7 } as MeResponse;
const AI = '/api/ai/x';
const CONSENTS = '/api/ai/consents';
const details = {
  providerKey: 'google',
  provider: 'google',
  aiSource: 'server',
};
const json = (status: number, body: unknown) =>
  new Response(body === null ? null : JSON.stringify(body), { status });
const denied = () =>
  json(403, { error: { code: 'ai_consent_required', details } });

/** `ai` answers the AI calls in order; GET and POST /api/ai/consents are answered here. */
function serve(...ai: (() => Response)[]) {
  let calls = 0;
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === CONSENTS)
      return init?.method === 'POST'
        ? json(204, null)
        : json(200, { consents: [], server: null });
    return ai[calls++]!();
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
const aiCalls = (fetch: ReturnType<typeof serve>) =>
  fetch.mock.calls.filter(([url]) => url === AI).length;

/** A button that makes one AI call and shows how it ended. */
function Caller({ id }: { id: string }) {
  const withConsent = useAiConsent();
  const [result, setResult] = useState('');
  return (
    <>
      <button
        type="button"
        onClick={() =>
          withConsent('photo', () => api(AI, z.object({ ok: z.boolean() })))
            .then(() => setResult('ok'))
            .catch((err: Error) => setResult(err.message))
        }
      >
        {`call ${id}`}
      </button>
      <output>{result && `${id}: ${result}`}</output>
    </>
  );
}

const wrap = (children: ReactNode) =>
  renderLoaded(
    <I18nProvider>
      <SessionContext.Provider
        value={{
          user,
          refresh: async () => {},
          signedIn: async () => {},
          logout: async () => {},
        }}
      >
        <AiConsentProvider>{children}</AiConsentProvider>
      </SessionContext.Provider>
    </I18nProvider>,
  );

beforeEach(() => {
  resetFallbackDeclined();
  localStorage.clear();
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('useAiConsent', () => {
  it('403 → the sheet → Allow → POST consent → the call repeats and succeeds', async () => {
    const fetch = serve(denied, () => json(200, { ok: true }));
    await wrap(<Caller id="a" />);
    fireEvent.click(screen.getByRole('button', { name: 'call a' }));
    expect(await screen.findByText('Send data to Google Gemini?')).toBeTruthy();
    expect(screen.getByText('Gemini free tier')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    expect(await screen.findByText('a: ok')).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith(
      CONSENTS,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ providerKey: 'google' }),
      }),
    );
    expect(aiCalls(fetch)).toBe(2);
    expect(hasConsent(user.id, 'google')).toBe(true);
  });

  it('Not now → the 403 goes to the caller, no second AI call', async () => {
    const fetch = serve(denied, () => json(200, { ok: true }));
    await wrap(<Caller id="a" />);
    fireEvent.click(screen.getByRole('button', { name: 'call a' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(await screen.findByText('a: ai_consent_required')).toBeTruthy();
    expect(aiCalls(fetch)).toBe(1);
    expect(fetch).not.toHaveBeenCalledWith(
      CONSENTS,
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('two calls that hit the 403 together share one sheet and one answer', async () => {
    const fetch = serve(
      denied,
      denied,
      () => json(200, { ok: true }),
      () => json(200, { ok: true }),
    );
    await wrap(
      <>
        <Caller id="a" />
        <Caller id="b" />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'call a' }));
    fireEvent.click(screen.getByRole('button', { name: 'call b' }));
    await waitFor(() => expect(aiCalls(fetch)).toBe(2));
    expect(
      await screen.findAllByRole('button', { name: 'Allow' }),
    ).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    expect(await screen.findByText('a: ok')).toBeTruthy();
    expect(await screen.findByText('b: ok')).toBeTruthy();
    expect(
      fetch.mock.calls.filter(
        ([url, init]) => url === CONSENTS && init?.method === 'POST',
      ),
    ).toHaveLength(1);
  });

  it('AI off on this device → no AI request at all, the caller reads «not configured»', async () => {
    setDeviceAi(user.id, false);
    const fetch = serve(() => json(200, { ok: true }));
    await wrap(<Caller id="a" />);
    fireEvent.click(screen.getByRole('button', { name: 'call a' }));
    expect(await screen.findByText('a: ai_not_configured')).toBeTruthy();
    expect(aiCalls(fetch)).toBe(0);
  });

  it('keeps a copy of the consents per user, loaded on start', async () => {
    serve();
    await act(() => wrap(null));
    await waitFor(() => expect(readConsents(user.id)).not.toBeNull());
    expect(readConsents(8)).toBeNull();
  });
});

describe('aiConsents copy', () => {
  it('reads an unreadable copy as none', () => {
    localStorage.setItem(`oct.aiConsents.${user.id}`, '{bad');
    expect(readConsents(user.id)).toBeNull();
    expect(hasConsent(user.id, 'google')).toBe(false);
  });
});

describe('the fallback model (ADR-0052 §7)', () => {
  const google = {
    providerKey: 'google',
    provider: 'google',
    host: null,
    local: false,
  };
  const openai = { ...google, providerKey: 'openai', provider: 'openai' };

  /** The consents copy on the device and from GET; `ai` answers the AI calls in order. */
  function serveCopy(copy: object, ai: (() => Response)[], postFails?: string) {
    localStorage.setItem(`oct.aiConsents.${user.id}`, JSON.stringify(copy));
    let calls = 0;
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === CONSENTS) {
        if (init?.method !== 'POST') return json(200, copy);
        return String(init.body).includes(`"${postFails}"`)
          ? json(500, { error: { code: 'internal' } })
          : json(204, null);
      }
      return ai[calls++]!();
    });
    vi.stubGlobal('fetch', fetch);
    return fetch;
  }
  const posted = (fetch: ReturnType<typeof serveCopy>) =>
    fetch.mock.calls
      .filter(([url, init]) => url === CONSENTS && init?.method === 'POST')
      .map(([, init]) => JSON.parse(String(init!.body)).providerKey);
  const ok = () => json(200, { ok: true });

  it('Not now → the action goes on, not asked again on this page', async () => {
    const fetch = serveCopy(
      {
        consents: [{ providerKey: 'google', grantedAt: 1 }],
        server: google,
        fallback: openai,
      },
      [ok, ok],
    );
    await wrap(<Caller id="a" />);
    fireEvent.click(screen.getByRole('button', { name: 'call a' }));
    expect(await screen.findByText('Allow the fallback, OpenAI?')).toBeTruthy();
    expect(aiCalls(fetch)).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(await screen.findByText('a: ok')).toBeTruthy();
    cleanup();
    await wrap(<Caller id="b" />);
    fireEvent.click(screen.getByRole('button', { name: 'call b' }));
    expect(await screen.findByText('b: ok')).toBeTruthy();
    expect(screen.queryByText('Allow the fallback, OpenAI?')).toBeNull();
    expect(posted(fetch)).toEqual([]);
  });

  it('Allow on the fallback sheet → POST the fallback, then the action', async () => {
    const fetch = serveCopy(
      {
        consents: [{ providerKey: 'google', grantedAt: 1 }],
        server: google,
        fallback: openai,
      },
      [ok],
    );
    await wrap(<Caller id="a" />);
    fireEvent.click(screen.getByRole('button', { name: 'call a' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Allow' }));
    expect(await screen.findByText('a: ok')).toBeTruthy();
    expect(posted(fetch)).toEqual(['openai']);
    expect(hasConsent(user.id, 'openai')).toBe(true);
  });

  it('no main consent yet: the 403 sheet names the fallback, Allow stores both', async () => {
    const fetch = serveCopy(
      { consents: [], server: google, fallback: openai },
      [denied, ok],
    );
    await wrap(<Caller id="a" />);
    fireEvent.click(screen.getByRole('button', { name: 'call a' }));
    expect(await screen.findByText('If it’s down')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    expect(await screen.findByText('a: ok')).toBeTruthy();
    expect(posted(fetch)).toEqual(['google', 'openai']);
  });

  it('the fallback POST fails: the action still runs, the copy lacks it', async () => {
    const fetch = serveCopy(
      { consents: [], server: google, fallback: openai },
      [denied, ok],
      'openai',
    );
    await wrap(<Caller id="a" />);
    fireEvent.click(screen.getByRole('button', { name: 'call a' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Allow' }));
    expect(await screen.findByText('a: ok')).toBeTruthy();
    expect(aiCalls(fetch)).toBe(2);
    expect(hasConsent(user.id, 'google')).toBe(true);
    expect(hasConsent(user.id, 'openai')).toBe(false);
  });

  it('a local fallback or one already allowed is not asked about', async () => {
    serveCopy(
      {
        consents: [{ providerKey: 'google', grantedAt: 1 }],
        server: google,
        fallback: { ...openai, local: true },
      },
      [ok],
    );
    await wrap(<Caller id="a" />);
    fireEvent.click(screen.getByRole('button', { name: 'call a' }));
    expect(await screen.findByText('a: ok')).toBeTruthy();
    expect(readConsents(user.id)?.fallback?.local).toBe(true);
  });
});

describe('data with an answer of its own: body composition (ADR-0071 §2)', () => {
  const google = {
    providerKey: 'google',
    provider: 'google',
    host: null,
    local: false,
  };
  const openai = { ...google, providerKey: 'openai', provider: 'openai' };
  const granted = (providerKey: string, body?: boolean | null) => ({
    providerKey,
    grantedAt: 1,
    body,
  });
  const TITLE = 'Add body composition data?';
  const ok = () => json(200, { ok: true });

  type Served = {
    /** The copy on this device; `fresh` is what GET answers, null: it fails. */
    copy: object;
    fresh?: object | null;
    ai?: (() => Response)[];
    postFails?: string;
    post?: Promise<void>;
  };
  function serveBody({ copy, fresh = copy, ai = [], ...rest }: Served) {
    localStorage.setItem(`oct.aiConsents.${user.id}`, JSON.stringify(copy));
    let calls = 0;
    const posts: unknown[] = [];
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === CONSENTS && init?.method === 'POST') {
        posts.push(JSON.parse(String(init.body)));
        await rest.post;
        return String(init.body).includes(`"${rest.postFails}"`)
          ? json(500, { error: { code: 'internal' } })
          : json(204, null);
      }
      if (url === CONSENTS)
        return fresh
          ? json(200, fresh)
          : json(500, { error: { code: 'internal' } });
      return (ai[calls++] ?? ok)();
    });
    vi.stubGlobal('fetch', fetch);
    return { fetch, posts };
  }

  /** Sends one message; `n` counts the finished ones. */
  function Chat({ hasFat = true }: { hasFat?: boolean }) {
    const withConsent = useAiConsent();
    const [log, setLog] = useState<string[]>([]);
    const add = (s: string) => setLog((l) => [...l, s]);
    return (
      <>
        <button
          type="button"
          onClick={() =>
            withConsent('agent', () => api(AI, z.object({ ok: z.boolean() })), {
              data: 'body',
              ask: hasFat,
            }).then(
              () => add('ok'),
              (err: Error) => add(err.message),
            )
          }
        >
          send
        </button>
        <output>{log.join(' ')}</output>
      </>
    );
  }
  const send = () => fireEvent.click(screen.getByText('send'));
  const click = async (name: string) =>
    fireEvent.click(await screen.findByRole('button', { name }));
  const sent = (log: string) => screen.findByText(log);
  const noSheet = () => expect(screen.queryByRole('dialog')).toBeNull();

  beforeEach(() => resetBodyPostponed());

  describe('activity in the report (ADR-0079 §5)', () => {
    const ASK = 'Include activity?';
    const DENIED = 'ai_consent_required';
    const allowed = (key: string, activity?: boolean | null) => ({
      ...granted(key, null),
      activity,
    });
    const google1 = { server: google, consents: [allowed('google', null)] };

    /** Creates one report; `ask`: there are counted days. */
    function Report({ ask = true }: { ask?: boolean }) {
      const withConsent = useAiConsent();
      const [log, setLog] = useState<string[]>([]);
      const add = (s: string) => setLog((l) => [...l, s]);
      return (
        <>
          <button
            type="button"
            onClick={() =>
              withConsent(
                'report',
                () => api(AI, z.object({ ok: z.boolean() })),
                { data: 'activity', ask },
              ).then(
                () => add('ok'),
                (err: { code: string }) => add(err.code),
              )
            }
          >
            send
          </button>
          <output>{log.join(' ')}</output>
        </>
      );
    }
    const stored = () =>
      readConsents(user.id)!.consents.map((c) => [c.providerKey, c.activity]);

    it.each([
      ['Send', true],
      ['Don’t send', false],
    ])('«%s» is stored for both, not asked again', async (name, activity) => {
      const { posts, fetch } = serveBody({
        copy: {
          server: google,
          fallback: openai,
          consents: [allowed('google', null), allowed('openai', null)],
        },
      });
      await wrap(<Report />);
      send();
      expect(await screen.findByText(ASK)).toBeTruthy();
      expect(screen.getByText('OpenAI')).toBeTruthy();
      expect(aiCalls(fetch)).toBe(0);
      await click(name);
      await sent('ok');
      expect(posts).toEqual([
        { providerKey: 'google', activity },
        { providerKey: 'openai', activity },
      ]);
      expect(stored()).toEqual([
        ['google', activity],
        ['openai', activity],
      ]);
      send();
      await sent('ok ok');
      expect(posts).toHaveLength(2);
    });

    it('closing stores nothing and makes no call; the next try asks again', async () => {
      const { posts, fetch } = serveBody({ copy: google1 });
      await wrap(<Report />);
      send();
      await screen.findByText(ASK);
      await click('Close');
      await sent(DENIED);
      noSheet();
      send();
      await screen.findByText(ASK);
      expect(posts).toEqual([]);
      expect(aiCalls(fetch)).toBe(0);
    });

    it.each<[string, object, boolean]>([
      ['no counted days', google1, false],
      [
        'a local model',
        { consents: [], server: { ...google, local: true } },
        true,
      ],
      [
        'the fallback refused',
        {
          server: google,
          fallback: openai,
          consents: [allowed('google', null), allowed('openai', false)],
        },
        true,
      ],
      [
        'an older server',
        { server: google, consents: [granted('google')] },
        true,
      ],
    ])('%s: not asked', async (_, copy, ask) => {
      const { posts } = serveBody({ copy });
      await wrap(<Report ask={ask} />);
      send();
      await sent('ok');
      noSheet();
      expect(posts).toEqual([]);
    });

    it('the main model allowed it: only the fallback is asked about', async () => {
      const { posts } = serveBody({
        copy: {
          server: google,
          fallback: openai,
          consents: [allowed('google', true), allowed('openai', null)],
        },
      });
      await wrap(<Report />);
      send();
      await screen.findByText(ASK);
      expect(screen.queryByText('Google Gemini')).toBeNull();
      await click('Send');
      await sent('ok');
      expect(posts).toEqual([{ providerKey: 'openai', activity: true }]);
    });

    it('not stored: the report goes on, the next one asks again', async () => {
      serveBody({ copy: google1, postFails: 'google' });
      await wrap(<Report />);
      send();
      await click('Send');
      await sent('ok');
      expect(stored()).toEqual([['google', null]]);
      send();
      expect(await screen.findByText(ASK)).toBeTruthy();
    });

    it('revoked on another device while the sheet was open: «Send» does not bring it back', async () => {
      const served = { copy: google1, fresh: { ...google1 } };
      const { posts } = serveBody(served);
      await wrap(<Report />);
      send();
      await screen.findByText(ASK);
      served.fresh.consents = [];
      await click('Send');
      await sent('ok');
      expect(posts).toEqual([]);
    });

    it('the first consent names it, even without counted days, and stores a yes', async () => {
      const { posts } = serveBody({
        copy: { consents: [], server: google },
        ai: [denied],
      });
      await wrap(<Report ask={false} />);
      send();
      expect(
        await screen.findByText(/goal and active calories by day/),
      ).toBeTruthy();
      await click('Allow');
      await sent('ok');
      expect(posts).toEqual([{ providerKey: 'google', activity: true }]);
      expect(stored()).toEqual([['google', true]]);
    });

    it('a refusal on the fallback: the first consent does not name it', async () => {
      const { posts } = serveBody({
        copy: {
          server: google,
          fallback: openai,
          consents: [allowed('openai', false)],
        },
        ai: [denied],
      });
      await wrap(<Report />);
      send();
      await screen.findByText('Send data to Google Gemini?');
      expect(screen.queryByText(/active calories/)).toBeNull();
      await click('Allow');
      await sent('ok');
      expect(posts).toEqual([{ providerKey: 'google' }]);
    });
  });

  describe('the first consent', () => {
    it('names body composition and the fallback, Allow stores both with body', async () => {
      const { posts } = serveBody({
        copy: { consents: [], server: google, fallback: openai },
        ai: [denied],
      });
      await wrap(<Chat />);
      send();
      expect(await screen.findByText('Body composition data')).toBeTruthy();
      expect(screen.getByText('If it’s down')).toBeTruthy();
      await click('Allow');
      await sent('ok');
      expect(posts).toEqual([
        { providerKey: 'google', body: true },
        { providerKey: 'openai', body: true },
      ]);
      expect(readConsents(user.id)!.consents.map((c) => c.body)).toEqual([
        true,
        true,
      ]);
      send();
      await sent('ok ok');
      expect(posts).toHaveLength(2);
    });

    it('main not allowed, the fallback allowed but not asked: one sheet names both', async () => {
      const { posts } = serveBody({
        copy: {
          consents: [granted('openai', null)],
          server: google,
          fallback: openai,
        },
        ai: [denied],
      });
      await wrap(<Chat />);
      send();
      expect(
        await screen.findByText('Send data to Google Gemini?'),
      ).toBeTruthy();
      expect(screen.getByText('OpenAI')).toBeTruthy();
      await click('Allow');
      await sent('ok');
      expect(posts).toEqual([
        { providerKey: 'google', body: true },
        { providerKey: 'openai', body: true },
      ]);
    });

    it.each([
      [
        'the fallback refused',
        {
          consents: [granted('openai', false)],
          server: google,
          fallback: openai,
        },
      ],
      ['the consents did not load', null],
    ])('%s: the plain sheet, stored without body', async (_, fresh) => {
      const { posts } = serveBody({
        copy: { consents: [], server: google },
        fresh,
        ai: [denied],
      });
      await wrap(<Chat />);
      send();
      expect(
        await screen.findByText('Send data to Google Gemini?'),
      ).toBeTruthy();
      expect(screen.queryByText('Body composition data')).toBeNull();
      await click('Allow');
      await sent('ok');
      expect(posts).toEqual([{ providerKey: 'google' }]);
    });

    it('other AI calls keep the plain sheet', async () => {
      serveBody({ copy: { consents: [], server: google }, ai: [denied] });
      await wrap(<Caller id="a" />);
      fireEvent.click(screen.getByRole('button', { name: 'call a' }));
      expect(
        await screen.findByText('Send data to Google Gemini?'),
      ).toBeTruthy();
      expect(screen.queryByText('Body composition data')).toBeNull();
    });
  });

  describe('the provider is already allowed', () => {
    const both = {
      consents: [granted('google', null), granted('openai')],
      server: google,
      fallback: openai,
    };

    it.each([
      ['Allow', true],
      ['Continue without it', false],
    ])('«%s» is stored for both and not asked again', async (name, body) => {
      const { fetch, posts } = serveBody({ copy: both });
      await wrap(<Chat />);
      send();
      expect(await screen.findByText(TITLE)).toBeTruthy();
      expect(screen.getByText('If it’s down')).toBeTruthy();
      expect(aiCalls(fetch)).toBe(0);
      await click(name);
      await sent('ok');
      expect(posts).toEqual([
        { providerKey: 'google', body },
        { providerKey: 'openai', body },
      ]);
      resetBodyPostponed(); // as after a reload: the stored answer alone must be enough
      send();
      await sent('ok ok');
      expect(posts).toHaveLength(2);
    });

    it('closing stores nothing; asked again only after a reload', async () => {
      const { posts } = serveBody({ copy: both });
      await wrap(<Chat />);
      send();
      await screen.findByText(TITLE);
      await click('Close');
      await sent('ok');
      send();
      await sent('ok ok');
      expect(posts).toEqual([]);
      resetBodyPostponed();
      send();
      expect(await screen.findByText(TITLE)).toBeTruthy();
    });

    it.each([
      ['no body fat readings', both, false],
      [
        'a local model',
        { consents: [], server: { ...google, local: true } },
        true,
      ],
      [
        'the main model refused',
        { ...both, consents: [granted('google', false), granted('openai')] },
        true,
      ],
      [
        'the fallback refused',
        { ...both, consents: [granted('google'), granted('openai', false)] },
        true,
      ],
    ])('%s: not asked', async (_, copy, hasFat) => {
      const { posts } = serveBody({ copy });
      await wrap(<Chat hasFat={hasFat} />);
      send();
      await sent('ok');
      noSheet();
      expect(posts).toEqual([]);
    });

    it('a local main model: only the fallback is asked about', async () => {
      const { posts } = serveBody({
        copy: {
          consents: [granted('openai', null)],
          server: { ...google, local: true },
          fallback: openai,
        },
      });
      await wrap(<Chat />);
      send();
      expect(await screen.findByText(TITLE)).toBeTruthy();
      expect(screen.queryByText('Google Gemini')).toBeNull();
      await click('Allow');
      await sent('ok');
      expect(posts).toEqual([{ providerKey: 'openai', body: true }]);
    });

    it('the fallback allowed on its own sheet is then asked about with the main one', async () => {
      const copy = { ...both, consents: [granted('google', null)] };
      const { fetch, posts } = serveBody({ copy });
      await wrap(<Chat />);
      send();
      expect(
        await screen.findByText('Allow the fallback, OpenAI?'),
      ).toBeTruthy();
      fetch.mockImplementation(async (url, init) => {
        if (url !== CONSENTS) return ok();
        if (init?.method !== 'POST') return json(200, both);
        posts.push(JSON.parse(String(init.body)));
        return json(204, null);
      });
      await click('Allow');
      expect(await screen.findByText(TITLE)).toBeTruthy();
      await click('Allow');
      await sent('ok');
      expect(posts).toEqual([
        { providerKey: 'openai' },
        { providerKey: 'google', body: true },
        { providerKey: 'openai', body: true },
      ]);
    });

    it('stored for one of the two only: the message goes, not asked again', async () => {
      const { posts } = serveBody({ copy: both, postFails: 'google' });
      await wrap(<Chat />);
      send();
      await screen.findByText(TITLE);
      await click('Allow');
      await sent('ok');
      send();
      await sent('ok ok');
      expect(posts).toHaveLength(2);
      const [main, spare] = readConsents(user.id)!.consents;
      expect([main!.body, spare!.body]).toEqual([null, true]);
    });

    it('the consents did not load: the message goes, the next one asks', async () => {
      const { fetch, posts } = serveBody({ copy: both, fresh: null });
      await wrap(<Chat />);
      send();
      await sent('ok');
      noSheet();
      fetch.mockImplementation(async (url) =>
        url === CONSENTS ? json(200, both) : ok(),
      );
      send();
      expect(await screen.findByText(TITLE)).toBeTruthy();
      expect(posts).toEqual([]);
    });

    it('revoked on another device: not asked about body, the consent stays revoked', async () => {
      const { fetch, posts } = serveBody({ copy: both });
      await wrap(<Chat />);
      // The copy still has the consent, the server no longer does.
      fetch.mockImplementation(async (url) =>
        url === CONSENTS
          ? json(200, { consents: [], server: google })
          : denied(),
      );
      send();
      expect(
        await screen.findByText('Send data to Google Gemini?'),
      ).toBeTruthy();
      expect(screen.queryByText(TITLE)).toBeNull();
      await click('Not now');
      await sent('ai_consent_required');
      expect(posts).toEqual([]);
      expect(hasConsent(user.id, 'google')).toBe(false);
    });

    it('while the answer is stored neither the buttons nor closing change it', async () => {
      let stored = () => {};
      const { fetch, posts } = serveBody({
        copy: { consents: [granted('google', null)], server: google },
        post: new Promise((resolve) => (stored = resolve)),
      });
      await wrap(<Chat />);
      send();
      await screen.findByText(TITLE);
      await click('Allow');
      const skip = screen.getByRole<HTMLButtonElement>('button', {
        name: 'Continue without it',
      });
      expect(skip.disabled).toBe(true);
      await click('Close');
      expect(aiCalls(fetch)).toBe(0);
      stored();
      await sent('ok');
      expect(posts).toEqual([{ providerKey: 'google', body: true }]);
      expect(readConsents(user.id)!.consents[0]!.body).toBe(true);
    });
  });
});
