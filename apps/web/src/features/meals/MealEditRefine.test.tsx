import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type {
  DishItemInput,
  Meal,
  MealInput,
  RecognitionStatus,
  RecognizedDish,
  RefineRequest,
} from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { loadDict } from '../../i18n/translate';
import { renderLoaded, unhurried } from '../../test-utils';
import { useLocation } from 'wouter';
import { askLeave, LeaveGuard } from '../../app/LeaveGuard';
import { ToastProvider } from '../../ui/Toast/Toast';
import { MealEditScreen } from './MealEditScreen';
import { MEAL_EDIT_PATH, SLOW_MS } from './RecognitionScreen';

const noodles: RecognizedDish = {
  name: 'Mie goreng',
  grams: 300,
  kcal: 510,
  proteinG: 14,
  fatG: 21,
  carbsG: 66,
  confidence: 0.6,
};
const egg: RecognizedDish = {
  name: 'Fried egg',
  grams: 50,
  kcal: 98,
  proteinG: 7,
  fatG: 8,
  carbsG: 0,
  confidence: 0.98,
};
const chicken: RecognizedDish = {
  name: 'Chicken',
  grams: 80,
  kcal: 150,
  proteinG: 20,
  fatG: 8,
  carbsG: 0,
  confidence: 0.6,
};

type Call = {
  body: RefineRequest;
  settle: (r: Response | Error) => void;
};
let calls: Call[];

/** /api/ai/refine answers by hand; the history hint finds nothing. */
beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/ai/refine')
        return new Promise<Response>((resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(init.signal!.reason),
          );
          calls.push({
            body: JSON.parse(String(init?.body)),
            settle: (r) => (r instanceof Error ? reject(r) : resolve(r)),
          });
        });
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        dishes?: unknown[];
      };
      return Promise.resolve(
        Response.json((body.dishes ?? []).map(() => null)),
      );
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const answer = (dishes: RecognizedDish[]) =>
  Response.json({ dishes, questions: [], left: null });
const failure = (status: number, code: string) =>
  Response.json({ error: { code } }, { status });

async function setup({
  recognition = 'ready' as RecognitionStatus | undefined,
  photoId = 'p1' as string | undefined,
  dishes = [noodles, egg],
  onSave = vi.fn(async (input: MealInput) => void input),
} = {}) {
  await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <MealEditScreen
          dishes={dishes}
          photoId={photoId}
          units="metric"
          recognition={recognition}
          onSave={onSave}
          onClose={() => {}}
          now={() => new Date(2026, 10, 15, 13, 24)}
        />
      </ToastProvider>
    </I18nProvider>,
  );
  return { onSave };
}

const field = () => screen.getByRole('textbox', { name: 'What should I fix?' });
const button = (name: string) =>
  screen.queryAllByRole('button', { name }).at(-1) as
    HTMLButtonElement | undefined;
const type = (text: string) =>
  fireEvent.change(field(), { target: { value: text } });
const total = () => document.querySelector('.meal-edit__kcal')!.textContent;
const names = () =>
  [...document.querySelectorAll('.dish-row__name')].map((n) => n.textContent);

/** Types, taps «Refine» and answers the request with `res`. */
async function refine(text: string, res: Response) {
  type(text);
  fireEvent.click(button('Refine')!);
  await waitFor(() => expect(calls).toHaveLength(1));
  await act(async () => calls[0]!.settle(res));
}

describe('«What should I fix?» on the edit screen (OCT-261)', () => {
  it('no field without AI set up (table 6)', async () => {
    await setup({ recognition: 'not_configured' });
    expect(
      screen.queryByRole('textbox', { name: 'What should I fix?' }),
    ).toBeNull();
    expect(button('Recognize again')).toBeUndefined();
  });

  it('a model without vision: no «Recognize again», «Refine» goes as text', async () => {
    await setup({ recognition: 'no_vision' });
    expect(button('Recognize again')).toBeUndefined();
    type('there is chicken');
    fireEvent.click(button('Refine')!);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.body.photoId).toBeUndefined();
  });

  it('without a photo: the placeholder asks what was eaten, no «Recognize again»', async () => {
    await setup({ photoId: '', dishes: [] });
    expect(field().getAttribute('placeholder')).toContain(
      'What did you eat or what should I fix?',
    );
    expect(button('Recognize again')).toBeUndefined();
  });

  it('offline: the field takes text, the buttons wait, one «Needs a connection» line (OCT-283)', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await setup();
    type('there is chicken');
    expect(
      screen.getByText('Needs a connection — we’ll send it when you’re online'),
    ).toBeTruthy();
    expect(document.querySelector('.meal-edit__note')).toBeNull();
    expect(button('Refine')!.disabled).toBe(true);
    expect(button('Recognize again')!.disabled).toBe(true);
  });

  it.each([
    ['Refine', 'Refining…'],
    ['Recognize again', 'Recognizing again…'],
  ])(
    '«%s»: «%s» with the sent text, focus on «Cancel», back to the field after cancel (OCT-282)',
    async (start, busyText) => {
      await setup();
      type('there is chicken');
      fireEvent.click(button(start)!);
      await waitFor(() => expect(calls).toHaveLength(1));
      const busy = document.querySelector<HTMLElement>('.refine__busy')!;
      expect(within(busy).getByText(busyText)).toBeTruthy();
      expect(busy.textContent).toContain('“there is chicken”');
      const cancel = within(busy).getByRole('button', { name: 'Cancel' });
      expect(document.activeElement).toBe(cancel);
      fireEvent.click(cancel);
      await waitFor(() => expect(document.activeElement).toBe(field()));
    },
  );

  it('offline in Russian: the same one line', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    localStorage.setItem(LOCALE_STORAGE_KEY, 'ru');
    await loadDict('ru');
    await setup();
    expect(
      screen.getByText('Нужна сеть — отправим, когда появится'),
    ).toBeTruthy();
    expect(document.querySelector('.meal-edit__note')).toBeNull();
  });

  it('offline without AI: the save-on-device note stays the only hint', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await setup({ recognition: 'not_configured' });
    expect(document.querySelector('.meal-edit__note')!.textContent).toBe(
      'We’ll save it on this device and send it once you’re back online.',
    );
  });

  it('busy: the list, Save and the buttons are locked; slow after 10 s; «Cancel» drops a late answer (AC-6.2)', async () => {
    await setup();
    type('there is chicken');
    vi.useFakeTimers();
    fireEvent.click(button('Refine')!);
    await act(async () => {});
    expect(calls).toHaveLength(1);
    expect(screen.getByText('Refining…')).toBeTruthy();
    expect(
      document.querySelector('.meal-edit__list')!.hasAttribute('inert'),
    ).toBe(true);
    expect(button('Save')!.disabled).toBe(true);
    expect(button('Recognize again')!.disabled).toBe(true);
    act(() => vi.advanceTimersByTime(SLOW_MS));
    expect(screen.getByText('Taking longer than usual…')).toBeTruthy();
    fireEvent.click(
      within(document.querySelector<HTMLElement>('.refine__busy')!).getByRole(
        'button',
        { name: 'Cancel' },
      ),
    );
    vi.useRealTimers();
    await act(async () => calls[0]!.settle(answer([chicken])));
    expect(names()).toEqual(['Mie goreng', 'Fried egg']);
    expect(field()).toHaveProperty('value', 'there is chicken');
    expect(button('Save')!.disabled).toBe(false);
  });

  it.each([
    [503, 'ai_unavailable', 'AI is unavailable right now'],
    [429, 'ai_quota_exceeded', 'AI request limit reached. Try again later'],
    [
      422,
      'ai_invalid_response',
      'Couldn’t refine — try wording it differently',
    ],
    [422, 'ai_empty_result', 'AI removed every dish — the list is unchanged'],
  ])(
    '%i %s: «%s», the list and the text stay (AC-2.8)',
    async (status, code, text) => {
      await setup();
      await refine('there is chicken', failure(status, code));
      expect(screen.getByText(text)).toBeTruthy();
      expect(names()).toEqual(['Mie goreng', 'Fried egg']);
      expect(field()).toHaveProperty('value', 'there is chicken');
      // D.5: the banner goes once the text is edited.
      type('there is chicken, 80 g');
      expect(screen.queryByText(text)).toBeNull();
    },
  );

  it.each([
    ['own_key', 503, 'ai_unavailable', 'Your key doesn’t work', 'auth_error'],
    ['own_key', 503, 'ai_unavailable', 'AI is unavailable right now'],
    [
      'own_key',
      429,
      'ai_quota_exceeded',
      'Your key’s limit is used up. The list is unchanged.',
    ],
    ['server', 503, 'ai_unavailable', 'Server AI is unavailable'],
  ])(
    '%s %i %s: «%s» (ADR-0031 §2)',
    async (aiSource, status, code, text, reason?: string) => {
      await setup();
      await refine(
        'there is chicken',
        Response.json(
          { error: { code, details: { aiSource, reason } } },
          { status },
        ),
      );
      expect(screen.getByText(text)).toBeTruthy();
      expect(!!button('AI settings')).toBe(!!reason);
      expect(!!button('Try again')).toBe(code === 'ai_unavailable' && !reason);
    },
  );

  it('«Try again» after «AI unavailable» sends the same request with a new requestId', async () => {
    await setup();
    await refine('there is chicken', failure(503, 'ai_unavailable'));
    fireEvent.click(button('Try again')!);
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]!.body.text).toBe('there is chicken');
    expect(calls[1]!.body.requestId).not.toBe(calls[0]!.body.requestId);
    expect(calls[1]!.body.sessionId).toBe(calls[0]!.body.sessionId);
  });

  it('«Try again» sends the list as it is now: `ref` points into the current list', async () => {
    await setup();
    await refine('there is chicken', failure(503, 'ai_unavailable'));
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Weight of Fried egg' }),
      { target: { value: '60' } },
    );
    fireEvent.click(button('Try again')!);
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]!.body.dishes[1]!.grams).toBe(60);
  });

  it('photo_expired: «Recognize again» goes, «The photo is no longer stored»', async () => {
    await setup();
    fireEvent.click(button('Recognize again')!);
    await waitFor(() => expect(calls).toHaveLength(1));
    await act(async () => calls[0]!.settle(failure(410, 'photo_expired')));
    expect(button('Recognize again')).toBeUndefined();
    expect(
      screen.getAllByText('The photo is no longer stored').length,
    ).toBeGreaterThan(0);
  });

  it('refine_limit_reached: the buttons wait with «Refinement limit reached», no banner; edits by hand work (ADR-0020 §6)', async () => {
    await setup();
    await refine('there is chicken', failure(429, 'refine_limit_reached'));
    expect(
      screen
        .getByText('Refinement limit reached — edit by hand')
        .closest('[role="status"]'),
    ).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    type('one more');
    expect(button('Refine')!.disabled).toBe(true);
    for (const b of screen.getAllByRole('button', { name: 'Recognize again' }))
      expect((b as HTMLButtonElement).disabled).toBe(true);
    const weight = screen.getByRole('textbox', { name: 'Weight of Fried egg' });
    fireEvent.change(weight, { target: { value: '100' } });
    expect(weight).toHaveProperty('value', '100');
    expect(total()).toContain('706');
  });

  it('left: 0 in an answer locks the next request the same way', async () => {
    await setup();
    await refine(
      'there is chicken',
      Response.json({
        dishes: [
          { ...noodles, ref: 'd1' },
          { ...egg, ref: 'd2' },
        ],
        questions: [],
        left: 0,
      }),
    );
    type('one more');
    expect(button('Refine')!.disabled).toBe(true);
    expect(
      screen.getByText('Refinement limit reached — edit by hand'),
    ).toBeTruthy();
  });

  it('«Refine»: marks, kcal shift, «Removed», a cleared field; «Undo» brings back exactly the list before', async () => {
    await setup();
    // A hand edit first: «Undo» must bring it back too (AC-3.3).
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Weight of Fried egg' }),
      {
        target: { value: '100' },
      },
    );
    const before = names();
    const kcalBefore = total();
    await refine(
      'there is chicken',
      answer([
        { ...noodles, grams: 240, kcal: 408, ref: 'd1' },
        { ...chicken, ref: null },
      ]),
    );
    const body = calls[0]!.body;
    expect(body.mode).toBe('refine');
    expect(body.photoId).toBe('p1');
    expect(body.dishes.map((d) => [d.id, d.fixed])).toEqual([
      ['d1', []],
      ['d2', ['grams']],
    ]);
    expect(names()).toEqual(['Mie goreng', 'Chicken']);
    expect(screen.getByText('changed')).toBeTruthy();
    expect(screen.getByText(/^was 300\s+g$/)).toBeTruthy();
    expect(screen.getByText('new')).toBeTruthy();
    expect(screen.getByText('List updated')).toBeTruthy();
    expect(screen.getByText(/Removed: Fried egg/)).toBeTruthy();
    expect(field()).toHaveProperty('value', '');
    fireEvent.click(button('Undo')!);
    expect(names()).toEqual(before);
    expect(document.activeElement).toBe(field());
    expect(total()).toBe(kcalBefore);
    expect(
      (
        screen.getByRole('textbox', {
          name: 'Weight of Fried egg',
        }) as HTMLInputElement
      ).value,
    ).toBe('100');
    expect(screen.queryByText('List updated')).toBeNull();
    expect(screen.queryByText('new')).toBeNull();
  });

  it.each([
    {
      locale: 'en',
      word: 'changed',
      wasIn: 'was in “Siomay”',
      was: 'was Siomay',
      ask: 'What should I fix?',
      send: 'Refine',
      undo: 'Undo',
    },
    {
      locale: 'ru',
      word: 'изменено',
      wasIn: 'было в блюде «Siomay»',
      was: 'было Siomay',
      ask: 'Что поправить?',
      send: 'Уточнить',
      undo: 'Отменить',
    },
  ])(
    'OCT-1461 ($locale): a renamed dish is marked once, folded and open; a part taken out says where it was',
    async ({ locale, word, wasIn, was, ask, send, undo }) => {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
      const siomay = { id: 'a', name: 'Siomay' };
      const parts = [noodles, egg, chicken].map((d) => ({
        ...d,
        partOf: siomay,
      }));
      const step = async (partOf: (typeof siomay | null)[]) => {
        fireEvent.change(screen.getByRole('textbox', { name: ask }), {
          target: { value: 'fix' },
        });
        fireEvent.click(screen.getByRole('button', { name: send }));
        await waitFor(() => expect(calls).toHaveLength(1));
        const { settle } = calls.pop()!;
        const dishes = parts.map((d, i) => ({
          ...d,
          ref: `d${i + 1}`,
          partOf: partOf[i]!,
        }));
        await act(async () => settle(answer(dishes)));
      };
      await setup({ dishes: parts });
      const toggle = (name: string) =>
        document.querySelector<HTMLElement>(
          `.dish-group__toggle[aria-label^="${name}"]`,
        )!;

      const other = { id: 'a', name: 'Batagor' };
      await step([other, other, other]);
      expect(screen.getAllByText(word)).toHaveLength(1);
      expect(screen.getByText(was)).toBeTruthy();
      fireEvent.click(toggle('Batagor'));
      expect(names()).toHaveLength(3);
      expect(screen.getAllByText(word)).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: undo }));
      expect(toggle('Siomay')).toBeTruthy();
      expect(screen.queryByText(word)).toBeNull();
      expect(screen.queryByText(was)).toBeNull();

      await step([siomay, null, siomay]);
      expect(screen.getAllByText(word)).toHaveLength(1);
      expect(
        screen.getByText(wasIn).closest('.dish-row')!.textContent,
      ).toContain('Fried egg');
    },
  );

  it('a weight edit after the step drops the marks and the strip', async () => {
    await setup();
    await refine(
      'there is chicken',
      answer([
        { ...noodles, ref: 'd1' },
        { ...egg, ref: 'd2' },
        { ...chicken, ref: null },
      ]),
    );
    expect(screen.getByText('new')).toBeTruthy();
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Weight of Chicken' }),
      {
        target: { value: '90' },
      },
    );
    expect(screen.queryByText('new')).toBeNull();
    expect(screen.queryByText('List updated')).toBeNull();
  });

  it('«Recognize again» replaces every AI dish, keeps a manual one, sends the hint (AC-1.4, 1.5)', async () => {
    await setup();
    fireEvent.click(button('Add a dish manually')!);
    const enter = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    enter(/^Name/, 'Rye bread');
    enter(/^Weight ·/, '40');
    enter(/^Calories ·/, '100');
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(names()).toContain('Rye bread'));
    type('it is pumpkin');
    fireEvent.click(button('Recognize again')!);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.body).toMatchObject({
      mode: 'again',
      photoId: 'p1',
      text: 'it is pumpkin',
    });
    expect(calls[0]!.body.dishes.map((d) => d.name)).toEqual(['Rye bread']);
    await act(async () =>
      calls[0]!.settle(answer([{ ...egg, grams: 60, kcal: 118 }, chicken])),
    );
    expect(names()).toEqual(['Rye bread', 'Fried egg', 'Chicken']);
    expect(screen.getByText(/Removed: Mie goreng/)).toBeTruthy();
  });

  it('«Recognize again» and its «Try again» send no AI dish, an edited one neither (OCT-289)', async () => {
    await setup();
    fireEvent.change(
      screen.getByRole('textbox', { name: 'Weight of Fried egg' }),
      { target: { value: '60' } },
    );
    fireEvent.click(button('Recognize again')!);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.body.dishes).toEqual([]);
    await act(async () => calls[0]!.settle(failure(503, 'ai_unavailable')));
    fireEvent.click(button('Try again')!);
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]!.body).toMatchObject({ mode: 'again', dishes: [] });
  });

  it('Save after «Refine»: the changed dish goes as AI with the refine session, the text never goes', async () => {
    const { onSave } = await setup();
    await refine(
      'there is chicken',
      answer([
        { ...noodles, grams: 240, kcal: 408, ref: 'd1' },
        { ...egg, ref: 'd2' },
      ]),
    );
    await act(async () => fireEvent.click(button('Save')!));
    const input = onSave.mock.calls[0]![0];
    expect(
      (input.items as DishItemInput[]).map((i) => [i.name, i.grams, i.source]),
    ).toEqual([
      ['Mie goreng', 240, 'ai'],
      ['Fried egg', 50, 'ai'],
    ]);
    expect(JSON.stringify(input)).not.toContain('chicken');
    // The server records the model that answered this session (OCT-888).
    expect(input.refineSessionId).toBe(calls[0]!.body.sessionId);
  });

  it('E-6.1: leaving while refining, «Save and leave» saves the list before the refinement', async () => {
    function Flow({ onSave }: { onSave: (input: MealInput) => void }) {
      const [path, navigate] = useLocation();
      if (path !== MEAL_EDIT_PATH) return <p>Today page</p>;
      return (
        <MealEditScreen
          dishes={[noodles, egg]}
          photoId="p1"
          units="metric"
          recognition="ready"
          onSave={async (input) => {
            onSave(input);
            navigate('/', { replace: true });
          }}
          onClose={() => navigate('/')}
        />
      );
    }
    history.replaceState(null, '', '/');
    history.pushState(null, '', MEAL_EDIT_PATH);
    const onSave = vi.fn();
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <LeaveGuard>
            <Flow onSave={onSave} />
          </LeaveGuard>
        </ToastProvider>
      </I18nProvider>,
    );
    type('there is chicken');
    fireEvent.click(button('Refine')!);
    await waitFor(() => expect(calls).toHaveLength(1));
    fireEvent.click(button('Close')!);
    await act(async () => fireEvent.click(button('Save and leave')!));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(
      (onSave.mock.calls[0]![0] as MealInput).items.map((i) => i.name),
    ).toEqual(['Mie goreng', 'Fried egg']);
    // The late answer lands on nothing.
    await act(async () => calls[0]!.settle(answer([chicken])));
    expect(screen.getByText('Today page')).toBeTruthy();
  });
});

describe('Save with unsent text in «Refine» (OCT-776)', () => {
  const dialog = () => screen.queryByRole('alertdialog');

  it('an empty field: Save saves at once, no question', async () => {
    const { onSave } = await setup();
    type('   ');
    await act(async () => fireEvent.click(button('Save')!));
    expect(dialog()).toBeNull();
    expect(onSave).toHaveBeenCalledOnce();
  });

  it('text: Save turns tonal and asks; «Save without it» saves without the text', async () => {
    const { onSave } = await setup();
    type('there is chicken');
    expect(button('Save')!.className).toContain('tonal');
    fireEvent.click(button('Save')!);
    expect(within(dialog()!).getByText('Refine first?')).toBeTruthy();
    expect(within(dialog()!).getByText('there is chicken')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
    await act(async () =>
      fireEvent.click(
        within(dialog()!).getByRole('button', { name: 'Save without it' }),
      ),
    );
    expect(onSave).toHaveBeenCalledOnce();
    expect(calls).toHaveLength(0);
    expect(JSON.stringify(onSave.mock.calls[0]![0])).not.toContain('chicken');
  });

  it('«Refine» in the question only sends the text, nothing is saved', async () => {
    const { onSave } = await setup();
    type('there is chicken');
    fireEvent.click(button('Save')!);
    fireEvent.click(within(dialog()!).getByRole('button', { name: 'Refine' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.body.text).toBe('there is chicken');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('Cancel keeps the text and saves nothing; ⌘Enter asks the same', async () => {
    const { onSave } = await setup();
    type('there is chicken');
    fireEvent.keyDown(document, { key: 'Enter', metaKey: true });
    expect(within(dialog()!).getByText('Refine first?')).toBeTruthy();
    fireEvent.click(within(dialog()!).getByRole('button', { name: 'Cancel' }));
    expect(field()).toHaveProperty('value', 'there is chicken');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('while refining Save is locked, so no question', async () => {
    await setup();
    type('there is chicken');
    fireEvent.click(button('Refine')!);
    await waitFor(() => expect(calls).toHaveLength(1));
    fireEvent.keyDown(document, { key: 'Enter', metaKey: true });
    expect(dialog()).toBeNull();
  });

  it('offline: Save stays primary, «Refinement not sent» says why, «Save as is» saves', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { onSave } = await setup();
    type('there is chicken');
    expect(button('Save')!.className).not.toContain('tonal');
    fireEvent.click(button('Save')!);
    const d = dialog()!;
    expect(within(d).getByText('Refinement not sent')).toBeTruthy();
    expect(within(d).getByText(/You’re offline/)).toBeTruthy();
    await act(async () =>
      fireEvent.click(within(d).getByRole('button', { name: 'Save as is' })),
    );
    expect(onSave).toHaveBeenCalledOnce();
  });

  it('at the limit: the same sheet with the limit reason', async () => {
    await setup();
    await refine('there is chicken', failure(429, 'refine_limit_reached'));
    type('one more');
    fireEvent.click(button('Save')!);
    expect(
      within(dialog()!).getByText(/The refinement limit is reached/),
    ).toBeTruthy();
  });
});

describe('leaving a saved meal with unsent text (OCT-1578)', () => {
  const PATH = '/meal/m1';
  const meal: Meal = {
    id: 1,
    clientId: 'm1',
    eatenAt: new Date(2026, 10, 12, 19, 55).toISOString(),
    tzOffsetMin: -new Date(2026, 10, 12, 19, 55).getTimezoneOffset(),
    localDate: '2026-11-12',
    mealType: 'dinner',
    photo: null,
    recalcOffer: false,
    items: [
      {
        name: 'Fried egg',
        grams: 50,
        kcal: 98,
        proteinG: 7,
        fatG: 8,
        carbsG: 0,
        confidence: 0.98,
        unit: 'g',
        source: 'ai',
        aiProvider: null,
        aiModel: null,
        recipeId: null,
        barcode: null,
        illustration: 'eggs',
        illustrationManual: false,
      },
    ],
    kcal: 98,
    proteinG: 7,
    fatG: 8,
    carbsG: 0,
  };
  let camera: ReturnType<typeof vi.fn<(answer: string) => void>>;

  async function existing() {
    const onPatch = vi.fn();
    camera = vi.fn();
    function Flow() {
      const [path, navigate] = useLocation();
      return (
        <>
          <button onClick={() => askLeave(camera)}>Camera</button>
          <button onClick={() => navigate('/week')}>Week</button>
          {path !== PATH ? (
            <p>Left</p>
          ) : (
            <MealEditScreen
              meal={meal}
              dishes={[]}
              units="metric"
              recognition="ready"
              onSave={async () => {}}
              onPatch={async (patch) => {
                onPatch(patch);
                navigate('/', { replace: true });
              }}
              onClose={() => navigate('/')}
            />
          )}
        </>
      );
    }
    history.replaceState(null, '', '/');
    history.pushState(null, '', PATH);
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <LeaveGuard>
            <Flow />
          </LeaveGuard>
        </ToastProvider>
      </I18nProvider>,
    );
    return onPatch;
  }
  const dialog = () => screen.queryByRole('alertdialog');
  const press = (name: string) =>
    act(async () => fireEvent.click(within(dialog()!).getByText(name)));
  const left = () => screen.queryByText('Left');
  const done = () => unhurried(() => fireEvent.click(button('Done')!));

  it.each([
    ['«Done»', done],
    ['the cross', () => void fireEvent.click(button('Close')!)],
    ['Esc', () => void fireEvent.keyDown(document, { key: 'Escape' })],
    [
      '⌘Enter',
      () => void fireEvent.keyDown(document, { key: 'Enter', metaKey: true }),
    ],
    ['another screen', () => void fireEvent.click(button('Week')!)],
    ['«Back»', () => history.back()],
  ])('%s asks; Stay goes back to the text', async (_, leave) => {
    const onPatch = await existing();
    type('there is chicken');
    expect(button('Done')).toBeTruthy();
    act(leave);
    await waitFor(() => expect(dialog()).toBeTruthy());
    expect(dialog()!.textContent).toContain('Refine first?');
    expect(dialog()!.textContent).toContain('there is chicken');
    expect(dialog()!.textContent).toContain('The entry won’t change.');
    await press('Stay');
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(field());
    expect(field()).toHaveProperty('value', 'there is chicken');

    act(leave);
    await waitFor(() => expect(dialog()).toBeTruthy());
    await press('Close without it');
    expect(left()).toBeTruthy();
    expect(onPatch).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it('spaces are no text', async () => {
    await existing();
    type('   ');
    done();
    expect(dialog()).toBeNull();
    expect(left()).toBeTruthy();
  });

  it('«Refine» sends it and stays; the camera asks again later', async () => {
    await existing();
    type('there is chicken');
    fireEvent.click(button('Camera')!);
    await press('Refine');
    expect(dialog()).toBeNull();
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.body.text).toBe('there is chicken');
    expect(button('Done')!.disabled).toBe(true);
    await act(async () => calls[0]!.settle(failure(503, 'ai_unavailable')));
    expect(left()).toBeNull();
    expect(camera).not.toHaveBeenCalled();

    fireEvent.click(button('Camera')!);
    await press('Close without it');
    expect(camera).toHaveBeenCalledExactlyOnceWith('discarded');
  });

  it('offline: says why, no «Refine»', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await existing();
    type('there is chicken');
    done();
    expect(dialog()!.textContent).toContain('Refinement not sent');
    expect(dialog()!.textContent).toContain('You’re offline');
    expect(
      within(dialog()!)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Close without it', 'Stay']);
    await press('Close without it');
    expect(left()).toBeTruthy();
  });

  it('at the limit: the limit is the reason', async () => {
    await existing();
    await refine('there is chicken', failure(429, 'refine_limit_reached'));
    done();
    expect(dialog()!.textContent).toContain('The refinement limit is reached.');
    await press('Stay');
    expect(field()).toHaveProperty('value', 'there is chicken');
  });

  it('with an edit too: «Save changes?» says the text goes; the camera asks once', async () => {
    const onPatch = await existing();
    type('there is chicken');
    fireEvent.click(screen.getByRole('radio', { name: 'Lunch' }));
    fireEvent.click(button('Camera')!);
    expect(dialog()!.textContent).toContain('Save changes?');
    expect(dialog()!.textContent).toContain('its text is dropped either way');
    await press('Save and leave');
    expect(onPatch).toHaveBeenCalledOnce();
    expect(dialog()).toBeNull();
    expect(camera).toHaveBeenCalledExactlyOnceWith('saved');
  });
});

describe('a dish with parts (ADR-0084 §6)', () => {
  const partOf = { id: 'bowl', name: 'Noodle bowl' };
  const bowl = [noodles, egg, chicken].map((d) => ({ ...d, partOf }));
  const toggle = (name: RegExp) => screen.getByRole('button', { name });

  it('«the egg separately»: the open dish stays open; «Undo» puts the egg back', async () => {
    await setup({ dishes: bowl });
    fireEvent.click(toggle(/^Noodle bowl,/));
    expect(names()).toEqual(['Mie goreng', 'Fried egg', 'Chicken']);
    await refine(
      'the egg separately',
      answer(
        bowl.map((d, i) => ({
          ...d,
          ref: `d${i + 1}`,
          partOf: d.name === egg.name ? null : partOf,
        })),
      ),
    );
    expect(calls[0]!.body.dishes[0]!.partOf).toEqual(partOf);
    const dish = toggle(/^Noodle bowl,.* 2 parts/);
    expect(dish.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(dish);
    expect(names()).toEqual(['Fried egg']);
    fireEvent.click(button('Undo')!);
    expect(toggle(/^Noodle bowl,.* 3 parts/)).toBeTruthy();
    expect(names()).toEqual([]);
  });

  it('a name set in the sheet goes as the user’s and is saved with the new grouping', async () => {
    const { onSave } = await setup({ dishes: bowl });
    fireEvent.click(toggle(/^Noodle bowl,/));
    fireEvent.click(button('Edit Noodle bowl')!);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), {
      target: { value: 'My bowl' },
    });
    fireEvent.click(button('Done')!);
    const mine = { id: 'bowl', name: 'My bowl' };
    await refine(
      '700 g in total',
      answer(
        bowl.map((d, i) => ({
          ...d,
          ref: `d${i + 1}`,
          grams: [500, 80, 120][i]!,
          partOf: mine,
        })),
      ),
    );
    expect(calls[0]!.body.dishes.map((d) => d.partOf)).toEqual(
      Array(3).fill({ ...mine, fixed: true }),
    );
    expect(toggle(/^My bowl, 700.g/)).toBeTruthy();
    fireEvent.click(button('Save')!);
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const { items } = onSave.mock.calls[0]![0];
    expect(items.map((i) => 'partOf' in i && i.partOf)).toEqual(
      Array(3).fill(mine),
    );
    expect(JSON.stringify(items)).not.toContain('dishNamed');
  });
});
