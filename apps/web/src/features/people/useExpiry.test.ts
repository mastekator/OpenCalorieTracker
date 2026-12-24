import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useExpiry } from './useExpiry';

const START = Date.parse('2026-12-24T12:00:00Z');
const after = (ms: number) => ({
  expiresAt: new Date(START + ms).toISOString(),
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(START);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Draws which offers wait and which have expired, as the cards do. */
function show(offers: { expiresAt: string }[], drawn = () => {}) {
  let draws = 0;
  const { result } = renderHook(() => {
    useExpiry(offers);
    const states = offers.map((o) =>
      Date.parse(o.expiresAt) > Date.now() ? 'waits' : 'expired',
    );
    draws++;
    drawn();
    return states;
  });
  return { states: () => result.current, draws: () => draws };
}
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

it('draws again at each deadline, then stops', () => {
  const { states, draws } = show([after(1000), after(3000)]);
  pass(999);
  expect(states()).toEqual(['waits', 'waits']);
  pass(1);
  expect(states()).toEqual(['expired', 'waits']);
  pass(2000);
  expect(states()).toEqual(['expired', 'expired']);
  expect(vi.getTimerCount()).toBe(0);
  pass(60_000);
  expect(draws()).toBe(3);
});

it('a deadline that passes between the drawing and the effect', () => {
  const { states, draws } = show([after(1000)], () =>
    vi.setSystemTime(START + 1000),
  );
  expect(states()).toEqual(['waits']);
  pass(0);
  expect(states()).toEqual(['expired']);
  expect(vi.getTimerCount()).toBe(0);
  expect(draws()).toBe(2);
});

it('a timer that fires before the deadline is set again', () => {
  const { states } = show([after(1000)]);
  vi.setSystemTime(START - 1);
  pass(1000);
  expect(states()).toEqual(['waits']);
  pass(1);
  expect(states()).toEqual(['expired']);
});

it('no timer when every deadline has passed', () => {
  const { draws } = show([after(0), after(-1000)]);
  expect(vi.getTimerCount()).toBe(0);
  pass(60_000);
  expect(draws()).toBe(1);
});
