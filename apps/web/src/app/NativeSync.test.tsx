import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { navigate } from 'wouter/use-browser-location';
import type { Meal, MeResponse } from '@oct/shared';
import { openUserDb } from '../data/db';
import { clearLocal, setLastUser } from '../data/user';
import { PILAF } from '../features/kitchen/fixtures';
import { LOCALE_STORAGE_KEY } from '../i18n';
import { setServerUrl } from '../native/server';
import { App } from './App';
import { isDirty } from './dirty';

const sync = vi.hoisted(() => ({
  stopHealth: vi.fn(),
  stopReminders: vi.fn(),
  startHealth: vi.fn(),
  startReminders: vi.fn(),
  tap: () => {},
}));
vi.mock('../native/flag', () => ({ NATIVE: true }));
vi.mock('../native/health', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../native/health')>()),
  startHealthSync: sync.startHealth,
}));
vi.mock('../native/reminders', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../native/reminders')>()),
  startReminderSync: sync.startReminders,
  listenReminderTaps: (open: () => void) => {
    sync.tap = open;
    return () => {};
  },
}));

const me = {
  id: 1348,
  email: 'anna@example.com',
  name: null,
  role: 'user',
  locale: 'en',
  theme: 'system',
  units: 'metric',
  normDisclaimerHidden: false,
  passwordFromConfig: false,
  methods: ['password'],
  enabledMethods: ['password'],
} satisfies MeResponse;

const meal: Meal = {
  id: 5,
  clientId: 'm5',
  eatenAt: '2026-11-12T08:00:00.000Z',
  tzOffsetMin: 0,
  localDate: '2026-11-12',
  mealType: 'dinner',
  photo: null,
  recalcOffer: false,
  items: [
    {
      name: 'Buckwheat',
      grams: 200,
      unit: 'g',
      kcal: 250,
      proteinG: 10,
      fatG: 4,
      carbsG: 50,
      source: 'manual',
      aiProvider: null,
      aiModel: null,
      confidence: null,
      recipeId: null,
      barcode: null,
      illustration: 'grains',
      illustrationManual: false,
    },
  ],
  kcal: 250,
  proteinG: 10,
  fatG: 4,
  carbsG: 50,
};

const weight = () => screen.findByLabelText('Weight of Buckwheat');
const started = () => [
  sync.startHealth.mock.calls.length,
  sync.startReminders.mock.calls.length,
];
const stopped = () => [
  sync.stopHealth.mock.calls.length,
  sync.stopReminders.mock.calls.length,
];

function open(path: string) {
  history.replaceState(null, '', path);
  render(<App />);
}

beforeEach(async () => {
  sync.startHealth.mockReturnValue(sync.stopHealth);
  sync.startReminders.mockReturnValue(sync.stopReminders);
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  await setServerUrl('https://oct.example.com');
  setLastUser(me);
  const db = await openUserDb(me.id);
  await db.put('kv', me, 'me');
  await db.put('meals', meal);
  await db.put('recipes', PILAF);
  db.close();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }),
  );
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  localStorage.clear();
  history.replaceState(null, '', '/');
  await clearLocal(me.id);
});

it('Health and reminders sync on the meal and cooking screens, started once (OCT-1348)', async () => {
  open('/meal/m5');
  await weight();
  await waitFor(() => expect(started()).toEqual([1, 1]));

  act(() => navigate('/'));
  await screen.findAllByText('Settings');
  act(() => navigate(`/kitchen/${PILAF.id}/cook`));
  await screen.findByText('Step 1 of 3');
  act(() => navigate('/meal/m5'));
  await weight();
  expect(started()).toEqual([1, 1]);
  expect(stopped()).toEqual([0, 0]);

  cleanup();
  expect(stopped()).toEqual([1, 1]);
});

it('a reminder tapped over unsaved edits asks before opening the camera', async () => {
  open('/meal/m5');
  fireEvent.change(await weight(), { target: { value: '400' } });
  await waitFor(() => expect(isDirty()).toBe(true));

  act(() => sync.tap());
  expect(await screen.findByText('Save changes?')).toBeTruthy();
  expect(location.pathname).toBe('/meal/m5');
  fireEvent.click(screen.getByRole('button', { name: 'Stay' }));
  expect(((await weight()) as HTMLInputElement).value).toBe('400');

  act(() => sync.tap());
  fireEvent.click(await screen.findByRole('button', { name: 'Don’t save' }));
  await waitFor(() => expect(location.pathname).toBe('/'));
});
