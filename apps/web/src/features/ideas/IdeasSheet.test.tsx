import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState, type ComponentProps } from 'react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { FORM, FRIDGE_IDEA, IDEAS, LEFT, manyIdeas, own } from './fixtures';
import { IdeasSheet } from './IdeasSheet';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

const OUTDATED =
  'Your request has changed. These ideas are for the previous one.';

const show = (props: Partial<ComponentProps<typeof IdeasSheet>> = {}) => {
  const onLog = vi.fn();
  render(
    <I18nProvider>
      <IdeasSheet
        open
        onClose={() => {}}
        remaining={LEFT}
        own={own()}
        form={FORM}
        onForm={() => {}}
        onLog={onLog}
        onLogIdea={() => {}}
        onRecipe={() => {}}
        ai={{ state: 'idle' }}
        ideas={[]}
        stale={false}
        onRetry={() => {}}
        onAddFood={() => {}}
        onMore={() => {}}
        onUpdate={() => {}}
        {...props}
      />
    </I18nProvider>,
  );
  return onLog;
};

describe('IdeasSheet (OCT-783 D–F)', () => {
  it('what is left on top, own dishes with «Left after» and an overshoot as «+N»; «Log» passes the dish', async () => {
    const onLog = show();
    expect((await screen.findByText(/^Left 540/)).textContent).toBe(
      'Left 540\u00a0kcal\u00a0· P\u00a045\u00a0· F\u00a012\u00a0· C\u00a060\u00a0g',
    );
    expect(screen.getByText('Your recipe')).toBeTruthy();
    expect(screen.getByText('+15').className).toBe('ideas__over');
    expect(screen.queryByText(/up to 900/)).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Log: Cheese omelette' }),
    );
    expect(onLog.mock.calls[0]![0].name).toBe('Cheese omelette');
  });

  it('one row of filters: the meal chip opens the meal menu; the wish has no visible label', async () => {
    const onForm = vi.fn();
    show({ onForm });
    const meal = (await screen.findByRole('combobox', {
      name: 'Meal',
    })) as HTMLSelectElement;
    expect(meal.value).toBe('dinner');
    fireEvent.change(meal, { target: { value: 'lunch' } });
    expect(onForm).toHaveBeenCalledWith({ ...FORM, mealType: 'lunch' });
    const wish = screen.getByRole('textbox', { name: 'Wish' });
    expect(wish.getAttribute('placeholder')).toMatch(/^A wish: /);
    expect(screen.getByText('Wish').className).toContain('sr-only');
  });

  it('AI idea: «Log» and «To recipes» pass the idea (ADR-0054 §4)', async () => {
    const onLogIdea = vi.fn();
    const onRecipe = vi.fn();
    show({ ai: { state: 'ok' }, ideas: IDEAS, onLogIdea, onRecipe });
    const name = IDEAS[1]!.name;
    fireEvent.click(
      await screen.findByRole('button', { name: `Log: ${name}` }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: `To recipes: ${name}` }),
    );
    expect(onLogIdea).toHaveBeenCalledWith(IDEAS[1]);
    expect(onRecipe).toHaveBeenCalledWith(IDEAS[1]);
  });

  it('kcal-only norm: no macros; over 900 left: the one-meal line', async () => {
    show({ remaining: { kcal: 1450 }, own: own({ kcal: 1450 }) });
    expect((await screen.findByText(/^Left 1,450/)).textContent).toBe(
      'Left 1,450\u00a0kcal',
    );
    expect(screen.getByText(/up to 900/)).toBeTruthy();
    expect(screen.queryByText(/P\u00a030/)).toBeNull();
  });

  it('no own dishes: no block; the wish is capped at 200 and folds the block while typing', async () => {
    show({ own: [] });
    const wish = (await screen.findByRole('textbox', {
      name: 'Wish',
    })) as HTMLInputElement;
    expect(wish.maxLength).toBe(200);
    expect(screen.queryByText('From your dishes')).toBeNull();
    cleanup();
    show();
    fireEvent.focus(await screen.findByRole('textbox', { name: 'Wish' }));
    expect(screen.queryByText('From your dishes')).toBeNull();
  });

  it('AI ideas: kcal and P/F/C, «Left after» with «+N», ingredients, steps, the protein badge; «More ideas»', async () => {
    const onMore = vi.fn();
    show({ own: [], ai: { state: 'ok' }, ideas: IDEAS, onMore });
    expect(
      await screen.findByText('AI ideas · new dishes you’d like'),
    ).toBeTruthy();
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.getAllByText('Most protein')).toHaveLength(1);
    expect(screen.getByText(/^408/).closest('p')!.textContent).toBe(
      '408\u00a0kcal\u00a0· P\u00a044\u00a0· F\u00a05\u00a0· C\u00a047\u00a0g',
    );
    expect(screen.getByText('+4').className).toBe('ideas__over');
    expect(screen.getByText(/^Chicken breast 140/)).toBeTruthy();
    expect(screen.getByText(/^No cooking: mix/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'More ideas' }));
    expect(onMore).toHaveBeenCalled();
  });

  it('protein over the rest reads «+N» without the overshoot colour', async () => {
    const ideas = [
      { ...IDEAS[1]!, left: { ...IDEAS[1]!.left!, proteinG: -12 } },
    ];
    show({ own: [], ai: { state: 'ok' }, ideas });
    expect((await screen.findByText('+12')).className).toBe('');
  });

  it('kcal-only norm: AI ideas without P/F/C and without the badge', async () => {
    const ideas = IDEAS.map((i) => ({ ...i, left: { kcal: i.left!.kcal } }));
    show({ remaining: { kcal: 540 }, own: [], ai: { state: 'ok' }, ideas });
    expect((await screen.findByText(/^408/)).closest('p')!.textContent).toBe(
      '408\u00a0kcal',
    );
    expect(screen.queryByText('Most protein')).toBeNull();
    expect(screen.queryByText(/P\u00a0/)).toBeNull();
  });

  it('fridge chip: none without a fridge, off with a hint when empty; on asks with the budget kept, «Fit today’s budget» only then', async () => {
    show();
    await screen.findByText(/^Left 540/);
    expect(screen.queryByRole('checkbox', { name: /From fridge/ })).toBeNull();
    cleanup();

    show({ fridge: 0 });
    const off = await screen.findByRole('checkbox', {
      name: 'From fridge\u00a0· 0',
    });
    expect((off as HTMLButtonElement).disabled).toBe(true);
    expect(
      screen.getByText('From fridge — add items in the Kitchen'),
    ).toBeTruthy();
    cleanup();

    const onForm = vi.fn();
    show({ fridge: 9, onForm });
    expect(
      screen.queryByRole('checkbox', { name: 'Fit today’s budget' }),
    ).toBeNull();
    fireEvent.click(
      await screen.findByRole('checkbox', { name: 'From fridge\u00a0· 9' }),
    );
    expect(onForm.mock.calls[0]![0]).toMatchObject({
      fridge: true,
      rest: true,
      chips: [],
    });
    cleanup();

    show({ fridge: 9, onForm, form: { ...FORM, fridge: true } });
    fireEvent.click(
      await screen.findByRole('checkbox', { name: 'Fit today’s budget' }),
    );
    expect(onForm.mock.calls[1]![0]).toMatchObject({
      fridge: true,
      rest: false,
    });
  });

  it('from the Kitchen: «Fit today’s budget» off, on only with a norm and 100 kcal left; no norm keeps the fridge on (OCT-791 P)', async () => {
    const KITCHEN = { ...FORM, fridge: true, rest: false };
    const chip = (name: string) =>
      screen.findByRole('checkbox', { name }) as Promise<HTMLButtonElement>;
    show({ fridge: 9, form: KITCHEN, remaining: { kcal: 99 } });
    expect((await chip('Fit today’s budget')).disabled).toBe(true);
    expect(
      (await chip('Fit today’s budget')).getAttribute('aria-checked'),
    ).toBe('false');
    cleanup();

    show({ fridge: 9, form: KITCHEN, remaining: { kcal: 100 } });
    expect((await chip('Fit today’s budget')).disabled).toBe(false);
    cleanup();

    show({ fridge: 9, form: KITCHEN, remaining: undefined });
    expect((await chip('Fit today’s budget')).disabled).toBe(true);
    expect((await chip('From fridge\u00a0· 9')).disabled).toBe(true);
    expect(screen.queryByText(/^Left \d/)).toBeNull();
  });

  it('from the Kitchen: «Your recipes: everything at home\u00a0· N» instead of own dishes, opens «Can cook»', async () => {
    const onOpen = vi.fn();
    show({
      fridge: 9,
      form: { ...FORM, fridge: true, rest: false },
      own: [],
      canCook: { names: ['Pilaf', 'Omelette'], onOpen },
    });
    const row = await screen.findByText('Your recipes: everything at home · 2');
    expect(screen.getByText('Pilaf, Omelette')).toBeTruthy();
    expect(screen.queryByText('From your dishes')).toBeNull();
    fireEvent.click(row);
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it('fridge idea: per serving, servings in total, fridge icon, «not at home», «Log a serving», the lock line', async () => {
    const onLogIdea = vi.fn();
    show({
      form: { ...FORM, fridge: true },
      ai: { state: 'ok' },
      ideas: [FRIDGE_IDEA],
      onLogIdea,
    });
    expect((await screen.findByText(/^2 servings · 754/)).textContent).toBe(
      '2 servings\u00a0· 754\u00a0kcal in total',
    );
    expect(screen.getAllByRole('img', { name: 'At home' })).toHaveLength(2);
    expect(screen.getByText('not at home')).toBeTruthy();
    expect(
      screen.getByText(/^The provider gets the fridge items/),
    ).toBeTruthy();
    expect(
      screen.getByText('AI ideas · one meal, from your foods'),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', {
        name: `Log a serving: ${FRIDGE_IDEA.name}`,
      }),
    );
    expect(screen.getByText('Log a serving')).toBeTruthy();
    expect(onLogIdea).toHaveBeenCalledWith(FRIDGE_IDEA);
  });

  it('no fridge chip (closed or not loaded): another chip keeps «From fridge» on', async () => {
    const onForm = vi.fn();
    const form = { ...FORM, fridge: true, rest: false, whose: 1 };
    show({ form, onForm });
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Quick' }));
    expect(onForm).toHaveBeenCalledWith({ ...form, chips: ['quick'] });
  });

  it('another fridge chosen: «fridge is empty» about the one before goes away', async () => {
    const asked = { ...FORM, fridge: true, whose: 1 };
    show({
      asked,
      form: { ...asked, whose: 'mine' },
      ai: { state: 'error', code: 'fridge_empty' },
      stale: true,
    });
    await screen.findByRole('button', { name: 'Update ideas' });
    expect(screen.queryByRole('button', { name: 'Add foods' })).toBeNull();
  });

  it('stale ideas get a note, «Update ideas» and Return in the wish ask again', async () => {
    const onUpdate = vi.fn();
    show({ ai: { state: 'ok' }, ideas: IDEAS, stale: true, onUpdate });
    const note = await screen.findByText(OUTDATED);
    expect(note.getAttribute('role')).toBe('status');
    expect(note.className).toBe('ideas__hint');
    expect(screen.queryByRole('button', { name: 'More ideas' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Update ideas' }));
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Wish' }), {
      key: 'Enter',
    });
    expect(onUpdate).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['fresh ideas', { ideas: IDEAS }],
    ['no ideas yet', { ideas: [], stale: true }],
    ['updating', { ideas: [], ai: { state: 'busy' as const } }],
  ])('%s: no note about the previous request', async (_, props) => {
    show({ ai: { state: 'ok' }, ...props });
    await screen.findByRole('region', { name: 'AI ideas' });
    expect(screen.queryByText(OUTDATED)).toBeNull();
    for (const line of screen.getAllByRole('status'))
      expect(!line.textContent).toBe(line.className === 'sr-only');
  });

  it.each([
    [{ state: 'busy' }, 'Coming up with 3 ideas…', false],
    [
      { state: 'error', code: 'ai_unavailable' },
      'The AI provider is unavailable. Try later',
      true,
    ],
    [
      { state: 'error', code: 'ai_quota_exceeded' },
      'The AI provider’s limit is reached. Try later',
      true,
    ],
    [
      { state: 'error', code: 'weird' },
      'Something went wrong. Try again',
      true,
    ],
    [
      { state: 'error', code: 'ai_invalid_response' },
      /^Couldn’t come up with ideas/,
      true,
    ],
    [{ state: 'error', code: 'empty' }, /^Couldn’t fit the budget/, false],
    [
      { state: 'error', code: 'fridge_empty' },
      'The fridge is empty — add some foods first',
      false,
    ],
    [{ state: 'offline' }, /^Needs internet/, true],
    [{ state: 'declined' }, /permission/, true],
    [{ state: 'low' }, /^Too little left for a meal — under 100/, false],
  ] as const)(
    '%o: its text, «Try again» when it helps; own dishes stay',
    async (ai, text, retry) => {
      const onRetry = vi.fn();
      show({ ai, onRetry });
      expect(await screen.findByText(text)).toBeTruthy();
      expect(screen.getByText('From your dishes')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'More ideas' })).toBeNull();
      const button = screen.queryByRole('button', { name: 'Try again' });
      expect(!!button).toBe(retry);
      if (button) fireEvent.click(button);
      expect(onRetry).toHaveBeenCalledTimes(retry ? 1 : 0);
    },
  );

  it('«fridge_empty»: «Add foods» instead of «Try again» (OCT-873)', async () => {
    const onAddFood = vi.fn();
    show({ ai: { state: 'error', code: 'fridge_empty' }, onAddFood });
    fireEvent.click(await screen.findByRole('button', { name: 'Add foods' }));
    expect(onAddFood).toHaveBeenCalledOnce();
  });
});

describe('«More ideas» under the shown ones (OCT-1345)', () => {
  // The parent keeps the props: `set` changes them, as the hook does.
  const live = async (props: Partial<ComponentProps<typeof IdeasSheet>>) => {
    const ui = (p: Partial<ComponentProps<typeof IdeasSheet>>) => (
      <I18nProvider>
        <IdeasSheet
          open
          onClose={() => {}}
          remaining={LEFT}
          own={[]}
          form={FORM}
          onForm={() => {}}
          onLog={() => {}}
          onLogIdea={() => {}}
          onRecipe={() => {}}
          ai={{ state: 'ok' }}
          ideas={IDEAS}
          stale={false}
          onRetry={() => {}}
          onAddFood={() => {}}
          onMore={() => {}}
          onUpdate={() => {}}
          {...p}
        />
      </I18nProvider>
    );
    const { rerender } = render(ui(props));
    await screen.findByText(/^Left 540/);
    return (next: typeof props) => rerender(ui({ ...props, ...next }));
  };
  const more = () => screen.getByRole('button', { name: 'More ideas' });
  // The last one: the note about outdated ideas comes before the cards.
  const said = () =>
    screen.getAllByRole('status').findLast((e) => e.tagName === 'P')!
      .textContent;

  it('loading: the ideas can be logged, «More ideas» keeps the focus and does nothing; then says how many came', async () => {
    const onMore = vi.fn();
    const onLogIdea = vi.fn();
    const set = await live({ onMore, onLogIdea });
    expect(said()).toBe('');
    more().focus();
    set({ ai: { state: 'busy' } });
    expect(said()).toBe('Coming up with 3 ideas…');
    expect(document.activeElement).toBe(more());
    fireEvent.click(more());
    expect(onMore).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', { name: `Log: ${IDEAS[0]!.name}` }),
    );
    expect(onLogIdea).toHaveBeenCalledWith(IDEAS[0]);
    set({ ai: { state: 'ok', added: 1 }, ideas: manyIdeas(4) });
    expect(said()).toBe('1 idea added');
  });

  it.each([
    [{ state: 'error', code: 'ai_unavailable' }, /unavailable/],
    [{ state: 'error', code: 'ai_quota_exceeded' }, /limit is reached/],
    [{ state: 'error', code: 'ai_invalid_response' }, /^Couldn’t come up/],
    [{ state: 'offline' }, /^Needs internet/],
    [{ state: 'declined' }, /permission/],
  ] as const)(
    '%o: the message in the footer, «More ideas» turns into «Try again» and keeps the focus',
    async (ai, text) => {
      const onRetry = vi.fn();
      const onMore = vi.fn();
      const set = await live({ onRetry, onMore });
      const button = more();
      button.focus();
      set({ ai });
      expect(
        screen.getByText(text).closest('.sheet__footer')!.contains(button),
      ).toBe(true);
      expect(screen.getAllByRole('article')).toHaveLength(3);
      // The same button, and the only one.
      expect(screen.getByRole('button', { name: 'Try again' })).toBe(button);
      expect(document.activeElement).toBe(button);
      fireEvent.click(button);
      expect(onRetry).toHaveBeenCalledOnce();
      expect(onMore).not.toHaveBeenCalled();
      set({ ai: { state: 'busy' } });
      expect(screen.queryByText(text)).toBeNull();
      expect(more()).toBe(button);
      expect(document.activeElement).toBe(button);
    },
  );

  it('«fridge_empty»: «Add foods» in the footer, «More ideas» stays', async () => {
    const onAddFood = vi.fn();
    await live({ ai: { state: 'error', code: 'fridge_empty' }, onAddFood });
    const add = screen.getByRole('button', { name: 'Add foods' });
    expect(add.closest('.sheet__footer')!.contains(more())).toBe(true);
    fireEvent.click(add);
    expect(onAddFood).toHaveBeenCalledOnce();
  });

  it('what is left changed under a focused «More ideas»: «Update ideas» keeps the focus', async () => {
    const set = await live({});
    more().focus();
    set({ stale: true });
    expect(document.activeElement!.textContent).toBe('Update ideas');
  });

  it('failed and stale: only «Update ideas», the focus goes to the heading of the block', async () => {
    const onUpdate = vi.fn();
    const set = await live({
      ai: { state: 'error', code: 'ai_unavailable' },
      stale: true,
      onUpdate,
    });
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    const update = screen.getByRole('button', { name: 'Update ideas' });
    update.focus();
    fireEvent.click(update);
    expect(onUpdate).toHaveBeenCalledOnce();
    set({ ai: { state: 'busy' }, ideas: [], stale: false });
    expect(document.activeElement!.textContent).toBe('AI ideas');
  });

  it('nothing new: says so over «More ideas»', async () => {
    await live({ ai: { state: 'error', code: 'empty' } });
    expect(
      screen
        .getByText(/^No other ideas found/)
        .closest('.sheet__footer')!
        .contains(more()),
    ).toBe(true);
    expect(screen.getAllByRole('article')).toHaveLength(3);
  });

  it('«More ideas» up to 12 ideas, then a hint that takes its focus', async () => {
    const set = await live({ ideas: manyIdeas(12) });
    more().focus();
    set({ ideas: manyIdeas(13) });
    expect(screen.queryByRole('button', { name: 'More ideas' })).toBeNull();
    expect(document.activeElement!.textContent).toBe(
      'To see other ideas, change the options.',
    );
  });
});

describe('no ideas, the form changed (OCT-1346)', () => {
  const update = () => screen.queryByRole('button', { name: 'Update ideas' });
  const wish = () => screen.findByRole('textbox', { name: 'Wish' });

  it('«Update ideas» in the footer, Return in the wish asks too; «Try again» stays in the message', async () => {
    const onUpdate = vi.fn();
    const onRetry = vi.fn();
    show({ ai: { state: 'offline' }, stale: true, onUpdate, onRetry });
    fireEvent.keyDown(await wish(), { key: 'Enter' });
    expect(onUpdate).toHaveBeenCalledOnce();
    expect(update()!.closest('.sheet__footer')).toBeTruthy();
    // The message is not repeated in the footer.
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it.each([
    ['not changed', { state: 'error', code: 'empty' }],
    ['loading', { state: 'busy' }],
  ] as const)('%s: no footer, Return does nothing', async (_name, ai) => {
    const onUpdate = vi.fn();
    show({ ai, onUpdate });
    fireEvent.keyDown(await wish(), { key: 'Enter' });
    expect(onUpdate).not.toHaveBeenCalled();
    expect(document.querySelector('.sheet__footer')).toBeNull();
  });

  it('still offline after «Update ideas»: the message stays, the button goes, the focus is on the heading', async () => {
    const Live = () => {
      const [stale, setStale] = useState(true);
      return (
        <I18nProvider>
          <IdeasSheet
            open
            onClose={() => {}}
            remaining={LEFT}
            own={[]}
            form={FORM}
            onForm={() => {}}
            onLog={() => {}}
            onLogIdea={() => {}}
            onRecipe={() => {}}
            ai={{ state: 'offline' }}
            ideas={[]}
            stale={stale}
            onRetry={() => {}}
            onAddFood={() => {}}
            onMore={() => {}}
            onUpdate={() => setStale(false)}
          />
        </I18nProvider>
      );
    };
    render(<Live />);
    await wish();
    update()!.focus();
    fireEvent.click(update()!);
    expect(update()).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(document.activeElement!.textContent).toBe('AI ideas');
  });
});
