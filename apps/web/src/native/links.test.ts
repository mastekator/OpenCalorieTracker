import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseDeepLink } from './links';

const app = vi.hoisted(() => ({
  loaded: vi.fn(),
  platform: 'android',
  launch: 'opencalorietracker://capture' as string | undefined,
  listeners: [] as ((e: { url: string }) => void)[],
}));
vi.mock('@capacitor/app', () => {
  app.loaded();
  return {
    App: {
      getLaunchUrl: async () => (app.launch ? { url: app.launch } : undefined),
      addListener: async (_: string, fn: (e: { url: string }) => void) => {
        app.listeners.push(fn);
        return { remove: async () => {} };
      },
    },
  };
});
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => app.platform },
}));

describe('parseDeepLink', () => {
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
    'opencalorietracker://auth?code=x',
    'opencalorietracker://connect',
    'opencalorietracker://connect?url=',
    'opencalorietracker://connect?url=http%3A%2F%2Ffood.example.com',
    'opencalorietracker://connect?url=https%3A%2F%2F%5Bbad',
    'https://capture',
    'not a link',
  ])('ignores %s', (raw) => expect(parseDeepLink(raw)).toBeNull());
});

describe('listenDeepLinks', () => {
  beforeEach(() => {
    vi.resetModules();
    app.listeners = [];
    app.platform = 'android';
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

  it('handles the launch link once, then each link while running', async () => {
    vi.stubEnv('MODE', 'native');
    const { on, stop, listenDeepLinks } = await listen();
    expect(on).toHaveBeenCalledExactlyOnceWith({ kind: 'capture' });
    stop();

    // Routes mounted again: the launch link is not taken a second time.
    const again = vi.fn();
    listenDeepLinks(again);
    await vi.waitFor(() => expect(app.listeners).toHaveLength(2));
    app.listeners[1]!({ url: 'opencalorietracker://auth?code=x' });
    app.listeners[1]!({
      url: 'opencalorietracker://connect?url=food.example.com',
    });
    expect(again).toHaveBeenCalledExactlyOnceWith({
      kind: 'connect',
      url: 'https://food.example.com',
    });
    // The stopped listener hears nothing.
    app.listeners[0]!({ url: 'opencalorietracker://capture' });
    expect(on).toHaveBeenCalledTimes(1);
  });

  it('on iOS takes the launch link only from the kept appUrlOpen', async () => {
    vi.stubEnv('MODE', 'native');
    app.platform = 'ios';
    const { on } = await listen();
    expect(on).not.toHaveBeenCalled();
  });
});
