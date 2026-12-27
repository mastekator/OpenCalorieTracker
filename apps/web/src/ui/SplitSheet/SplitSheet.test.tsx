import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import type { MealItemInput, Person } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { SplitSheet, type Sending } from './SplitSheet';

const pizza: MealItemInput = {
  name: 'Pizza',
  grams: 400,
  kcal: 1001,
  proteinG: 44,
  fatG: 36,
  carbsG: 124,
  source: 'manual',
};
const quick = (kcal: number): MealItemInput => ({
  source: 'quick',
  name: '',
  kcal,
  proteinG: 0,
  fatG: 0,
  carbsG: 0,
});

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

async function setup(items: MealItemInput[], sending?: Sending) {
  const onKeep = vi.fn();
  await renderLoaded(
    <I18nProvider>
      <SplitSheet
        subject="Dinner"
        items={items}
        units="metric"
        onKeep={onKeep}
        sending={sending}
        onClose={() => {}}
      />
    </I18nProvider>,
  );
  return onKeep;
}
const counter = (name: string) => screen.getByRole('spinbutton', { name });
const value = (name: string) => counter(name).getAttribute('aria-valuenow');
const press = (name: string, key: string, times = 1) => {
  for (let i = 0; i < times; i++) fireEvent.keyDown(counter(name), { key });
};
const button = (name: string) =>
  screen.getByRole('button', { name }) as HTMLButtonElement;
const sides = () =>
  [...document.querySelectorAll('.split__side')].map((e) =>
    e.textContent!.replaceAll('\u00a0', ' '),
  );

it('starts in half and shows both sides, adding up to the whole (AC-B.2, AC-B.3)', async () => {
  const onKeep = await setup([pizza]);
  expect([value('Total shares'), value('Mine')]).toEqual(['2', '1']);
  expect(sides()).toEqual([
    'Me501 kcal200 g · 1 of 2',
    'The rest500 kcal200 g · 1 of 2',
  ]);
  expect(button('Fewer: Total shares').disabled).toBe(true);
  expect(button('More: Mine').disabled).toBe(true);
  fireEvent.click(button('Keep my share'));
  expect(onKeep).toHaveBeenCalledWith(2, 1);
});

it('2–12 parts, mine up to one less and following the total down', async () => {
  const onKeep = await setup([pizza]);
  press('Total shares', 'ArrowUp', 20);
  expect(value('Total shares')).toBe('12');
  expect(button('More: Total shares').disabled).toBe(true);
  press('Mine', 'End');
  expect(value('Mine')).toBe('11');
  press('Total shares', 'ArrowDown', 4);
  expect([value('Total shares'), value('Mine')]).toEqual(['8', '7']);
  fireEvent.click(button('Fewer: Mine'));
  press('Mine', 'ArrowLeft', 3);
  expect(sides()[0]).toBe('Me375 kcal150 g · 3 of 8');
  fireEvent.click(button('Keep my share'));
  expect(onKeep).toHaveBeenCalledWith(8, 3);
});

it('stops before a part under 0.1 g and names the dish (E-2)', async () => {
  await setup([pizza, { ...pizza, name: 'Salt', grams: 0.5, kcal: 0 }]);
  press('Total shares', 'End');
  expect(value('Total shares')).toBe('5');
  const reason = screen.getByText(/^No more than 5 shares/);
  expect(reason.textContent).toBe(
    'No more than 5 shares: each would have under 0.1\u00a0g (“Salt”).',
  );
  expect(counter('Total shares').getAttribute('aria-describedby')).toBe(
    reason.id,
  );
});

it('a dish with only kcal has no weight; 1 kcal cannot be split', async () => {
  await setup([quick(501)]);
  expect(sides()).toEqual(['Me251 kcal1 of 2', 'The rest250 kcal1 of 2']);
  cleanup();
  await setup([quick(1)]);
  expect(
    screen.getByText(/^Can’t be split: .* under 1 kcal \(“Quick entry”\)/),
  ).toBeTruthy();
  expect(button('Keep my share').disabled).toBe(true);
  expect(button('More: Total shares').disabled).toBe(true);
  expect(sides()).toEqual([]);
});

describe('sending to a person (OCT-1262)', () => {
  const person = (id: number, name: string): Person => ({
    id,
    name,
    shares: { dishes: true },
    sharesWithMe: { dishes: true },
    lastSharedAt: null,
  });
  const sending = (over: Partial<Sending> = {}): Sending => ({
    people: ['Sasha', 'Mom', 'Kim', 'Lee'].map((n, i) => person(i + 1, n)),
    connected: true,
    partial: false,
    busy: false,
    onSend: vi.fn(),
    onPeople: vi.fn(),
    ...over,
  });
  const names = () => screen.getAllByRole('radio').map((r) => r.textContent);

  it('three people, the rest under «Show all»; the chosen one is named beside their part', async () => {
    const s = sending();
    await setup([pizza], s);
    expect(names()).toHaveLength(4);
    fireEvent.click(button('Show all · 4'));
    expect(names()).toHaveLength(5);
    fireEvent.click(screen.getByRole('radio', { name: 'Lee' }));
    expect(sides()[1]).toMatch(/^Lee500 kcal/);
    // No photo in the meal: no switch, and nothing is asked of the server.
    expect(screen.queryByRole('switch')).toBeNull();
    fireEvent.click(button('Send'));
    expect(s.onSend).toHaveBeenCalledWith({
      person: s.people[3],
      parts: 2,
      mine: 1,
      withPhoto: false,
    });
    fireEvent.click(screen.getByRole('radio', { name: /^Just my share/ }));
    expect(sides()).toHaveLength(1);
    expect(button('Keep my share')).toBeTruthy();
  });

  it('reads the whole-photo warning with the switch, only while the photo is on (AC-B.12)', async () => {
    await setup([pizza], sending({ photo: {}, partial: true }));
    const toggle = screen.getByRole('switch', { name: 'Include photo' });
    const warning = () =>
      document.getElementById(toggle.getAttribute('aria-describedby') ?? '')
        ?.textContent;
    expect(warning()).toMatch(/will see the whole photo/);
    fireEvent.click(toggle);
    expect(warning()).toBeUndefined();
    expect(screen.queryByText(/will see the whole photo/)).toBeNull();
  });

  it('the demo says why there is nobody (AC-I.7)', async () => {
    await setup(
      [pizza],
      sending({ people: [], connected: false, block: 'demo' }),
    );
    expect(
      screen.getByText('Sending isn’t available in the demo'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add a person' })).toBeNull();
    expect(button('Keep my share').disabled).toBe(false);
  });
});
