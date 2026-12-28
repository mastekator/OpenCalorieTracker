import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react';
import type { Diet, Recipe, RecipeCheck } from '@oct/shared';
import { ApiError } from '../../api/client';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { en } from '../../i18n/locales/en';
import ru from '../../i18n/locales/ru';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import {
  CHEESECAKE,
  checkOf,
  GLUTEN_FREE,
  OTHER_PILAF,
  PILAF,
} from './fixtures';
import { RecipeView } from './RecipeScreen';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

type Check = NonNullable<Parameters<typeof RecipeView>[0]['check']>;
const tree = (
  check?: Partial<Check>,
  recipe: Recipe = PILAF,
  online = true,
) => (
  <I18nProvider>
    <ToastProvider>
      <RecipeView
        recipe={recipe}
        today="2026-11-19"
        online={online}
        onLog={async () => {}}
        check={check && { diet: GLUTEN_FREE, stored: null, ...check }}
      />
    </ToastProvider>
  </I18nProvider>
);
const button = () =>
  screen.queryByRole('button', { name: /^Check against my restrictions/ });
const press = () => fireEvent.click(button()!);
const FOUND = checkOf(PILAF, {
  'Long-grain rice': ['gluten'],
  Cumin: 'unclear',
});
/** An answer the test gives when it wants to. */
const pending = () => {
  let answer!: (c: RecipeCheck) => void;
  let fail!: (e: unknown) => void;
  const onCheck = vi.fn(
    () =>
      new Promise<RecipeCheck>((ok, no) => {
        answer = ok;
        fail = no;
      }),
  );
  return {
    onCheck,
    answer: (c: RecipeCheck) => act(async () => answer(c)),
    fail: (e: unknown) => act(async () => fail(e)),
  };
};

describe('the check of a recipe (OCT-1305)', () => {
  it('no button without restrictions, AI or ingredients; nothing is asked by itself', async () => {
    const onCheck = vi.fn();
    const { rerender } = await renderLoaded(tree());
    expect(button()).toBeNull();
    rerender(tree({}));
    expect(button()).toBeNull();
    rerender(tree({ onCheck }, { ...PILAF, ingredients: [] }));
    expect(button()).toBeNull();
    rerender(tree({ onCheck }));
    expect(button()).toBeTruthy();
    expect(onCheck).not.toHaveBeenCalled();
  });

  it('one request while it waits, the recipe stays usable, the focus goes to the result', async () => {
    const { onCheck, answer } = pending();
    await renderLoaded(tree({ onCheck }));
    button()!.focus();
    press();
    const busy = screen.getByRole('button', { name: /^Checking the names/ });
    fireEvent.click(busy);
    expect(onCheck).toHaveBeenCalledOnce();
    expect(screen.getByText('Ingredients · 8')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Log a serving' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }));
    busy.focus();
    await answer(FOUND);
    const title = screen.getByRole('heading', {
      name: 'Possible conflicts: 1',
    });
    expect(document.activeElement).toBe(title);
    expect(title.closest('[role=status]')).toBeTruthy();
    expect(button()).toBeNull();
  });

  it('marks are in the row of their ingredient, a repeated one too, counted once', async () => {
    const recipe = {
      ...PILAF,
      ingredients: [
        ...PILAF.ingredients,
        { ...PILAF.ingredients[0]!, name: 'long-grain RICE' },
      ],
    };
    await renderLoaded(tree({ stored: FOUND }, recipe));
    expect(screen.getByText('Possible conflicts: 1')).toBeTruthy();
    expect(screen.getByText('Couldn’t check: 1')).toBeTruthy();
    const notes = screen.getAllByRole('note', { name: /May contain: gluten/ });
    expect(notes.map((n) => n.closest('li')!.textContent)).toEqual([
      expect.stringContaining('Long-grain rice'),
      expect.stringContaining('long-grain RICE'),
    ]);
    expect(
      screen.getByText('Unclear from the name').closest('li')!.textContent,
    ).toContain('Cumin');
  });

  it('three names at most, then how many more', async () => {
    const names = PILAF.ingredients.slice(0, 5).map((i) => i.name);
    const marks = Object.fromEntries(names.map((n) => [n, ['gluten']]));
    await renderLoaded(tree({ stored: checkOf(PILAF, marks) }));
    expect(
      screen.getByText('Long-grain rice, Pork shoulder, Carrots and 2 more'),
    ).toBeTruthy();
  });

  it('nothing found is no guarantee; all unclear is not «nothing found»', async () => {
    const { rerender } = await renderLoaded(tree({ stored: checkOf(PILAF) }));
    expect(screen.getByText('No obvious conflicts found')).toBeTruthy();
    expect(screen.getByText(/^This is no guarantee/)).toBeTruthy();
    expect(screen.getByText(/^Only the names were checked/)).toBeTruthy();
    const unclear = Object.fromEntries(
      PILAF.ingredients.map((i) => [i.name, 'unclear' as const]),
    );
    rerender(tree({ stored: checkOf(PILAF, unclear) }));
    expect(screen.getByText('The names don’t say enough')).toBeTruthy();
    expect(screen.queryByText('No obvious conflicts found')).toBeNull();
    expect(screen.getByText(/^Only the names were checked/)).toBeTruthy();
  });

  it('Kosher and Halal: the note says what was looked for', async () => {
    const diet: Diet = { ...GLUTEN_FREE, avoid: ['kosher', 'halal'] };
    await renderLoaded(tree({ diet, stored: checkOf(PILAF, {}, diet) }));
    expect(screen.getByText(/For Kosher, .* For Halal, /)).toBeTruthy();
  });

  it('other ingredients or restrictions: no old result; other grams keep it', async () => {
    const onCheck = vi.fn();
    const props = { stored: FOUND, onCheck };
    const { rerender } = await renderLoaded(tree(props));
    const grams = PILAF.ingredients.map((i) => ({ ...i, grams: 1 }));
    rerender(tree(props, { ...PILAF, ingredients: grams.reverse() }));
    expect(screen.getByText('Possible conflicts: 1')).toBeTruthy();

    const fewer = { ...PILAF, ingredients: PILAF.ingredients.slice(1) };
    rerender(tree(props, fewer));
    expect(screen.queryByText(/Possible conflicts|May contain/)).toBeNull();
    expect(button()!.textContent).toContain('The ingredients have changed');
    rerender(tree({ ...props, onCheck: undefined }, fewer));
    expect(button()).toBeNull();

    rerender(tree({ ...props, diet: { ...GLUTEN_FREE, type: 'vegan' } }));
    expect(screen.queryByText(/Possible conflicts|May contain/)).toBeNull();
    expect(button()!.textContent).toContain('Your restrictions have changed');
  });

  it('offline: a result shows, a new check does not start and says why', async () => {
    const onCheck = vi.fn();
    const { rerender } = await renderLoaded(
      tree({ stored: FOUND, onCheck }, PILAF, false),
    );
    expect(screen.getByText('Possible conflicts: 1')).toBeTruthy();
    rerender(tree({ onCheck }, PILAF, false));
    expect(button()!.getAttribute('aria-disabled')).toBe('true');
    expect(button()!.textContent).toContain('once you’re online');
    press();
    expect(onCheck).not.toHaveBeenCalled();
  });

  it('without AI a result that still holds shows', async () => {
    await renderLoaded(tree({ stored: FOUND }));
    expect(screen.getByText('Possible conflicts: 1')).toBeTruthy();
  });

  it('an error is an alert with «Try again», not a result', async () => {
    const { onCheck, answer, fail } = pending();
    await renderLoaded(tree({ onCheck }));
    button()!.focus();
    press();
    await fail(new ApiError(504, 'ai_quota_exceeded'));
    expect(screen.getByRole('alert').textContent).toContain(
      'Couldn’t check the recipe',
    );
    expect(screen.queryByText(/No obvious conflicts/)).toBeNull();
    const again = screen.getByRole('button', { name: 'Try again' });
    expect(document.activeElement).toBe(again);
    fireEvent.click(again);
    expect(onCheck).toHaveBeenCalledTimes(2);
    await answer(checkOf(PILAF));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('No obvious conflicts found')).toBeTruthy();
  });

  it.each(['ai_consent_required', 'demo_unavailable'])(
    '%s: back to the button, no error',
    async (code) => {
      const onCheck = vi
        .fn()
        .mockRejectedValue(new ApiError(403, code as never));
      await renderLoaded(tree({ onCheck }));
      press();
      await waitFor(() => expect(button()).toBeTruthy());
      expect(screen.queryByRole('alert')).toBeNull();
    },
  );

  it('the texts never promise anything (AC-B.5)', () => {
    const texts = JSON.stringify([en.recipe.check, ru.recipe!.check]);
    expect(texts).not.toMatch(/safe|suitable|безопасн|подход/i);
  });
});

describe('the check of another person’s recipe (OCT-1318)', () => {
  const line = () =>
    screen.queryByText(/hasn’t been checked against your dietary/);
  const newer = {
    ...OTHER_PILAF,
    ingredients: OTHER_PILAF.ingredients.slice(1),
  };

  it('the line stays until there is a result and returns when it is stale', async () => {
    const { onCheck, answer, fail } = pending();
    const { rerender } = await renderLoaded(tree({ onCheck }, OTHER_PILAF));
    expect(line()).toBeTruthy();
    expect(button()!.textContent).toContain('The author won’t know');
    press();
    expect(line()).toBeTruthy();
    await fail(new ApiError(429, 'ai_quota_exceeded'));
    expect(line()).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await answer(checkOf(OTHER_PILAF));
    expect(screen.getByText('No obvious conflicts found')).toBeTruthy();
    expect(line()).toBeNull();
    rerender(tree({ onCheck }, newer));
    expect(line()).toBeTruthy();
    expect(button()!.textContent).toContain('The ingredients have changed');
  });

  it('nothing to press without AI, a permission or ingredients: only the line', async () => {
    const { rerender } = await renderLoaded(tree({}, OTHER_PILAF));
    expect(line()).toBeTruthy();
    expect(button()).toBeNull();
    const plain = { ...CHEESECAKE, personId: 1, author: 'Anna' };
    rerender(tree({ onCheck: vi.fn() }, plain));
    expect(line()).toBeTruthy();
    expect(button()).toBeNull();
    rerender(tree(undefined, OTHER_PILAF));
    expect(line()).toBeNull();
  });

  it('offline: the button says why, a stored result stays', async () => {
    const onCheck = vi.fn();
    const { rerender } = await renderLoaded(
      tree({ onCheck }, OTHER_PILAF, false),
    );
    press();
    expect(onCheck).not.toHaveBeenCalled();
    expect(line()).toBeTruthy();
    rerender(
      tree({ onCheck, stored: checkOf(OTHER_PILAF) }, OTHER_PILAF, false),
    );
    expect(screen.getByText('No obvious conflicts found')).toBeTruthy();
    expect(line()).toBeNull();
  });

  it('all names unclear: no advice to change them', async () => {
    const stored = checkOf(
      OTHER_PILAF,
      Object.fromEntries(
        PILAF.ingredients.map((i) => [i.name, 'unclear' as const]),
      ),
    );
    await renderLoaded(tree({ stored }, OTHER_PILAF));
    expect(screen.getByText(/Look at the ingredients yourself/)).toBeTruthy();
    expect(screen.queryByText(/Make the names clearer/)).toBeNull();
  });

  it('a check dropped with the access does not come back from memory', async () => {
    const { onCheck, answer } = pending();
    const { rerender } = await renderLoaded(tree({ onCheck }, OTHER_PILAF));
    press();
    const found = checkOf(OTHER_PILAF);
    await answer(found);
    rerender(tree({ onCheck, stored: found }, OTHER_PILAF));
    expect(line()).toBeNull();
    rerender(tree({ onCheck }, OTHER_PILAF));
    expect(line()).toBeTruthy();
  });
});
