import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseDeepLink } from './links';

const app = vi.hoisted(() => ({
  loaded: vi.fn(),
  getLaunchUrl: vi.fn(),
  listeners: [] as ((e: { url: string }) => void)[],
}));
vi.mock('@capacitor/app', () => {
  app.loaded();
  return {
    App: {
      getLaunchUrl: app.getLaunchUrl,
      addListener: async (_: string, fn: (e: { url: string }) => void) => {
        app.listeners.push(fn);
        return { remove: async () => {} };
      },
    },
  };
});

describe('parseDeepLink', () => {
  it('reads the e2e Health seed links only with a known set', () => {
    expect(
      parseDeepLink('opencalorietracker://e2e/health?seed=weighings'),
    ).toEqual({ kind: 'e2eHealth', seed: 'weighings' });
    expect(
      parseDeepLink('opencalorietracker://e2e/health?seed=nope'),
    ).toBeNull();
    expect(
      parseDeepLink('opencalorietracker://e2e/other?seed=clear'),
    ).toBeNull();
  });

  it('reads capture and connect', () => {
    expect(parseDeepLink('opencalorietracker://capture')).toEqual({
      kind: 'capture',
    });
    expect(
      parseDeepLink('opencalorietracker://connect?url=food.example.com%2F'),
    ).toEqual({ kind: 'connect', url: 'https://food.example.com' });
    expect(
      parseDeepLink(
        'opencalorietracker://connect?url=http%3A%2F%2F192.168.1.20%3A3000',
      ),
    ).toEqual({ kind: 'connect', url: 'http://192.168.1.20:3000' });
  });

  it.each([
    ['https://food.example.com/x?y=1#z', 'https://food.example.com'],
    ['http://192.168.1.20:3000/path', 'http://192.168.1.20:3000'],
  ])('keeps only the origin of %s', (url, origin) =>
    expect(
      parseDeepLink(
        `opencalorietracker://connect?url=${encodeURIComponent(url)}`,
      ),
    ).toEqual({ kind: 'connect', url: origin }),
  );

  it.each([
    'opencalorietracker://auth?code=x',
    'opencalorietracker://connect',
    'opencalorietracker://connect?url=',
    'opencalorietracker://connect?url=http%3A%2F%2Ffood.example.com',
    'opencalorietracker://connect?url=https%3A%2F%2F%5Bbad',
    'opencalorietracker://connect?url=https%3A%2F%2Fmy-server.com%40evil.com%2Fx',
    'opencalorietracker://connect?url=https%3A%2F%2Fuser%3Apass%40food.example.com',
    'opencalorietracker://connect?url=http%3A%2F%2Fuser%40192.168.1.20%3A3000',
    'https://capture',
    'not a link',
  ])('ignores %s', (raw) => expect(parseDeepLink(raw)).toBeNull());

  it('reads links in an Android WebView before 130', () => {
    const Url = URL;
    vi.stubGlobal(
      'URL',
      class extends Url {
        override get host() {
          return this.protocol.startsWith('http') ? super.host : '';
        }
      },
    );
    try {
      expect(parseDeepLink('opencalorietracker://capture')).toEqual({
        kind: 'capture',
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('listenDeepLinks', () => {
  beforeEach(() => {
    vi.resetModules();
    app.listeners = [];
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  const listen = async () => {
    const { listenDeepLinks } = await import('./links');
    const on = vi.fn();
    const stop = listenDeepLinks(on);
    await vi.waitFor(() => expect(app.listeners.length).toBeGreaterThan(0));
    return { on, stop, listenDeepLinks };
  };

  it('outside the app build never loads the plugin', async () => {
    const { listenDeepLinks } = await import('./links');
    listenDeepLinks(vi.fn())();
    await Promise.resolve();
    expect(app.loaded).not.toHaveBeenCalled();
  });

  it('takes every link from appUrlOpen, the launch one included', async () => {
    vi.stubEnv('MODE', 'native');
    const { on, stop } = await listen();
    // The launch link arrives as the kept appUrlOpen; reading it again would open the camera twice.
    app.listeners[0]!({ url: 'opencalorietracker://capture' });
    app.listeners[0]!({ url: 'opencalorietracker://auth?code=x' });
    app.listeners[0]!({
      url: 'opencalorietracker://connect?url=food.example.com',
    });
    expect(on.mock.calls).toEqual([
      [{ kind: 'capture' }],
      [{ kind: 'connect', url: 'https://food.example.com' }],
    ]);
    expect(app.getLaunchUrl).not.toHaveBeenCalled();
    // The stopped listener hears nothing.
    stop();
    app.listeners[0]!({ url: 'opencalorietracker://capture' });
    expect(on).toHaveBeenCalledTimes(2);
  });
});
