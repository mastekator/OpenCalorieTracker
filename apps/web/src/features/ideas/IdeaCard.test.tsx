import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { MealIdea } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { FRIDGE_IDEA, IDEAS, NAMED_IDEA } from './fixtures';
import { IdeaCard } from './IdeaCard';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

const show = async (idea: MealIdea) => {
  const { container } = render(
    <I18nProvider>
      <IdeaCard
        idea={idea}
        kcalOnly={false}
        onLog={() => {}}
        onRecipe={() => {}}
      />
    </I18nProvider>,
  );
  await screen.findByRole('heading', { name: idea.name });
  return (sel: string) => container.querySelector(sel)?.textContent ?? null;
};

describe('IdeaCard, «Log»', () => {
  it.each([
    ['en', FRIDGE_IDEA, 'Log a serving'],
    ['en', IDEAS[0]!, 'Log'],
    ['ru', FRIDGE_IDEA, 'Записать порцию'],
    ['ru', IDEAS[0]!, 'Записать'],
  ])('%s: its name starts with its text', async (locale, idea, text) => {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    await show(idea);
    expect(
      screen.getByRole('button', { name: `${text}: ${idea.name}` }).textContent,
    ).toBe(text);
  });
});

describe('IdeaCard, the named dish (ADR-0069 §5)', () => {
  it('scaled: «As you asked» instead of «Most protein», usual kcal rounded', async () => {
    const text = await show({ ...NAMED_IDEA, topProtein: true });
    expect(screen.getByText('As you asked')).toBeTruthy();
    expect(screen.queryByText('Most protein')).toBeNull();
    expect(text('.idea__note')).toBe(
      'Smaller serving to fit · usual is 550 kcal',
    );
    expect(text('.idea__miss')).toBeNull();
  });

  it('usual serving over what is left: the over line', async () => {
    const text = await show({
      ...NAMED_IDEA,
      named: { usualKcal: 620, scaled: false, overKcal: 420.4 },
    });
    expect(text('.idea__note')).toBe(
      'Usual serving · 420 kcal over what’s left',
    );
  });

  it('fits: no serving line; an ordinary idea: neither badge nor line', async () => {
    let text = await show({
      ...NAMED_IDEA,
      named: { usualKcal: 438, scaled: false, overKcal: null },
    });
    expect(text('.idea__note')).toBeNull();
    cleanup();
    text = await show(IDEAS[0]!);
    expect(text('.idea__note')).toBeNull();
    expect(screen.queryByText('As you asked')).toBeNull();
  });

  it('«Missing: …» lists the ingredients not at home, in order', async () => {
    const text = await show(FRIDGE_IDEA);
    expect(text('.idea__miss')).toBe('Missing: Lemon');
  });
});
