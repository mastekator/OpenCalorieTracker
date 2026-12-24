import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import {
  bodyBasis,
  calculateNorm,
  fastGain,
  goalCheck,
  monthsToGoal,
  type AgentResponse,
  type AssistantMessage,
  type ChatMessage,
  type InterviewState,
  type Profile,
  type Units,
} from '@oct/shared';
import { api, ApiError, type ClientErrorCode } from '../../api/client';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { ToastProvider } from '../../ui/Toast/Toast';
import { AgentChat } from './AgentChat';

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  api: vi.fn(),
}));
const apiMock = vi.mocked(api);

const today = '2026-11-13';
const empty: Profile = {
  sex: null,
  birthDate: null,
  heightCm: null,
  weightKg: null,
  activity: null,
  goal: null,
  targetWeightKg: null,
  deadline: null,
};
const full: Profile = {
  sex: 'male',
  birthDate: '1992-05-02',
  heightCm: 182,
  weightKg: 85,
  activity: 'moderate',
  goal: 'maintain',
  targetWeightKg: null,
  deadline: null,
};
const norm = calculateNorm(full, today);
if (norm.status !== 'ok') throw new Error('fixture must give a norm');

const reply = (
  messages: ChatMessage[],
  state: InterviewState = 'active',
): AgentResponse => ({
  messages,
  state,
  draft: { profile: full, unknown: [], paceWarned: null },
  userTurns: 1,
});
const user = (text: string): ChatMessage => ({
  role: 'user',
  kind: 'text',
  text,
});
const summary: ChatMessage[] = [
  { role: 'assistant', kind: 'text', text: 'Done, I have everything.' },
  { role: 'assistant', kind: 'summary', draft: full, norm },
];
const applied = { profile: full, manual: null, rev: 7 };

/** Fake server: GET answers `opening`, POSTs go to the handlers by path. */
function serve(
  opening: ChatMessage[],
  post: Record<string, (body: { text?: string; retry?: true }) => unknown> = {},
  state: InterviewState = 'active',
) {
  apiMock.mockImplementation(async (path, _schema, options) => {
    if (!options?.method) return reply(opening, state);
    const handler =
      post[`${options.method === 'POST' ? '' : `${options.method} `}${path}`];
    if (!handler) throw new Error(`unexpected ${options.method} ${path}`);
    return handler(options.body as { text?: string });
  });
}

async function setup(props: Partial<Parameters<typeof AgentChat>[0]> = {}) {
  const onApplied = vi.fn();
  const onManual = vi.fn();
  const onClose = vi.fn();
  const onForm = vi.fn();
  await renderLoaded(
    <I18nProvider>
      <AgentChat
        open
        onClose={onClose}
        units="metric"
        today={today}
        manualKcal={null}
        disclaimerHidden={false}
        onApplied={onApplied}
        onManual={onManual}
        onForm={onForm}
        {...props}
      />
    </I18nProvider>,
  );
  return { onApplied, onManual, onClose, onForm };
}

const send = (text: string) => {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
  fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
};

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  apiMock.mockReset();
});

describe('AgentChat (container)', () => {
  it('runs the dialog from the opening to the summary and applies it', async () => {
    serve([{ role: 'assistant', kind: 'opening', known: empty }], {
      '/api/norm-agent/messages': ({ text }) =>
        text === 'Male'
          ? reply([
              user('Male'),
              {
                role: 'assistant',
                kind: 'text',
                text: 'Noted <b>male</b>, see <a href="https://evil.example">this</a>',
                ask: 'birthDate',
              },
            ])
          : reply([user(text!), ...summary], 'summary'),
      '/api/norm-agent/apply': () => applied,
    });
    const { onApplied } = await setup();

    // 9.1: disclaimer, greeting and the first question with its capsules.
    expect(await screen.findByText(/This is an estimate/)).toBeTruthy();
    expect(
      screen.getByText('Which formula should I use — male or female?'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Male' }));

    // The capsule sends its own text and goes away.
    expect(apiMock).toHaveBeenCalledWith(
      '/api/norm-agent/messages',
      expect.anything(),
      { method: 'POST', body: { text: 'Male' } },
    );
    expect(screen.queryByRole('button', { name: 'Female' })).toBeNull();

    // The model reply is plain text: no markup, no link.
    const markup =
      'Noted <b>male</b>, see <a href="https://evil.example">this</a>';
    expect(await screen.findByText(markup)).toBeTruthy();
    expect(document.querySelector('.chat-feed a, .chat-feed b')).toBeNull();

    // Free text still works: the field gives way to the text box.
    fireEvent.click(screen.getByRole('button', { name: 'Answer in text' }));
    send('34, 182 cm, 85 kg, moderate, maintain');
    expect(
      await screen.findByText('Check that everything’s right'),
    ).toBeTruthy();
    // 9.4: the composer is gone while the summary is shown.
    expect(screen.queryByRole('textbox')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Apply goal' }));
    await waitFor(() => expect(onApplied).toHaveBeenCalledWith(applied));
  });

  it('asks before replacing a manual goal (9.5)', async () => {
    serve(summary, { '/api/norm-agent/apply': () => applied }, 'summary');
    const { onApplied } = await setup({ manualKcal: 2100 });

    fireEvent.click(await screen.findByRole('button', { name: 'Apply goal' }));
    expect(
      screen.getByText(`Apply ${norm.kcal.toLocaleString('en')} kcal goal?`),
    ).toBeTruthy();
    expect(
      screen.getByText('Your manual goal of 2,100 kcal will be replaced.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(apiMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Apply goal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(onApplied).toHaveBeenCalledWith(applied));
  });

  it('keeps the summary when applying fails (9.14)', async () => {
    serve(
      summary,
      {
        '/api/norm-agent/apply': () => {
          throw new ApiError(0, 'network');
        },
      },
      'summary',
    );
    const { onApplied } = await setup();

    fireEvent.click(await screen.findByRole('button', { name: 'Apply goal' }));
    expect(await screen.findByText('Couldn’t apply the goal')).toBeTruthy();
    expect(screen.getByText('Check that everything’s right')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(onApplied).not.toHaveBeenCalled();
  });

  it('greets a filled profile with what it has (9.6)', async () => {
    serve([{ role: 'assistant', kind: 'opening', known: full }]);
    await setup({ disclaimerHidden: true });

    expect(
      await screen.findByText(
        /^I have: male formula, 34 years, 182 cm, 85 kg, activity — [a-z]/,
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/This is an estimate/)).toBeNull();
    expect(screen.getByRole('button', { name: 'All correct' })).toBeTruthy();
  });

  it.each<[string, Partial<Profile>, string]>([
    [
      'en',
      { goal: 'lose', targetWeightKg: 76, targetFatPct: 15 },
      'goal — lose to 76 kg and 15% body fat.',
    ],
    [
      'en',
      { goal: 'gain', targetWeightKg: 90, targetFatPct: 15.5 },
      'goal — gain to 90 kg and 15.5% body fat.',
    ],
    [
      'en',
      { goal: 'maintain', targetFatPct: 24 },
      'goal — maintain weight, 24% body fat.',
    ],
    ['en', { goal: 'lose', targetFatPct: 15 }, 'goal — lose to 15% body fat.'],
    [
      'en',
      { goal: 'lose', targetWeightKg: 76, targetFatPct: null },
      'goal — lose to 76 kg.',
    ],
    ['en', { goal: 'maintain' }, 'goal — maintain.'],
    [
      'ru',
      { goal: 'lose', targetWeightKg: 76, targetFatPct: 15.5 },
      'цель\u00a0— похудеть до 76\u00a0кг и 15,5\u00a0% жира.',
    ],
    [
      'ru',
      { goal: 'gain', targetWeightKg: 90, targetFatPct: 15 },
      'цель\u00a0— набрать до 90\u00a0кг и 15\u00a0% жира.',
    ],
    [
      'ru',
      { goal: 'maintain', targetFatPct: 24 },
      'цель\u00a0— держать вес, 24\u00a0% жира.',
    ],
    ['ru', { goal: 'gain', targetWeightKg: 90 }, 'до 90\u00a0кг.'],
  ])('names the saved goal (OCT-1326): %s %j', async (locale, goal, text) => {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    serve([
      { role: 'assistant', kind: 'opening', known: { ...full, ...goal } },
    ]);
    await setup({ disclaimerHidden: true });
    const message = await screen.findByText(/^(I have|У меня записано): /);
    expect(message.textContent).toContain(
      locale === 'en' ? text.replace(' kg', '\u00a0kg') : text,
    );
  });

  it('greets with saved restrictions and offers to change them (OCT-704)', async () => {
    serve([
      {
        role: 'assistant',
        kind: 'opening',
        known: full,
        diet: { type: 'vegetarian', avoid: ['gluten_free'], custom: null },
      },
    ]);
    await setup({ disclaimerHidden: true });

    expect(
      await screen.findByText(/, diet — vegetarian, gluten-free\./),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Different restrictions' }),
    ).toBeTruthy();
  });

  it('asks the diet question with quick answers sent as text (OCT-704)', async () => {
    const sent: string[] = [];
    serve([{ role: 'assistant', kind: 'diet_question' }], {
      '/api/norm-agent/messages': (body) => {
        sent.push(body.text!);
        return reply([], 'active');
      },
    });
    await setup();

    expect(
      await screen.findByText(/^Do you have any dietary restrictions/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Vegetarian' }));
    await waitFor(() => expect(sent).toEqual(['Vegetarian']));
  });

  describe('goal check (OCT-1244)', () => {
    type Check = Extract<AssistantMessage, { kind: 'goal_check' }>;
    const check = (
      p: Partial<Profile>,
      fat: number | null,
      units: Units = 'metric',
      extra: Partial<Check> = {},
    ): ChatMessage => {
      const goal: Profile = { ...full, goal: 'lose', ...p };
      const basis = bodyBasis(
        [{ date: today, weightKg: goal.weightKg!, bodyFatPct: fat }],
        today,
      );
      const result = goalCheck(goal, basis, monthsToGoal(goal, today), units);
      const fast = fastGain(goal, basis, result, today);
      return {
        role: 'assistant',
        kind: 'goal_check',
        goal,
        basis,
        check: result,
        date: null,
        ...(fast && { fast }),
        ...extra,
      };
    };
    const text = () => document.body.textContent!.replaceAll('\u00a0', ' ');
    const capsules = () =>
      [...document.querySelectorAll('.chat-reply')].map((b) =>
        b.textContent!.replaceAll('\u00a0', ' '),
      );
    const gain = {
      goal: 'gain',
      targetWeightKg: 95,
      targetFatPct: 18,
      deadline: '2027-01-13',
    } as const;

    it.each([
      // 85 kg at 22 %: 66.3 kg lean.
      [
        'lean loss',
        { targetWeightKg: 73, targetFatPct: 15 },
        22,
        'metric',
        ['Use 78 kg', 'Use 9%', 'Keep as is'],
        'You’d lose lean mass too',
      ],
      [
        'lean gain',
        { targetWeightKg: 80, targetFatPct: 15 },
        22,
        'metric',
        ['Use 17%', 'Use 78 kg', 'Keep as is'],
        'Lean mass would have to grow',
      ],
      [
        'pounds',
        { targetWeightKg: 73, targetFatPct: 15 },
        22,
        'us',
        ['Use 172 lb', 'Use 9%', 'Keep as is'],
        'You’d lose lean mass too',
      ],
      [
        'low fat',
        { targetWeightKg: 71.3, targetFatPct: 7 },
        22,
        'metric',
        ['Keep as is'],
        'Body fat this low can harm your health',
      ],
      [
        'fast gain',
        gain,
        18,
        'metric',
        [expect.stringMatching(/^By .*2027$/), 'Keep as is'],
        'Lean mass usually grows more slowly',
      ],
      [
        'nothing to decide',
        { targetWeightKg: 78, targetFatPct: 15 },
        22,
        'metric',
        [],
        'Losing 7 kg',
      ],
    ] as const)('%s', async (_name, p, fat, units, buttons, says) => {
      serve([check(p, fat, units)]);
      await setup({ units });
      await screen.findByText(/^Lean mass is everything except fat/);
      expect(capsules()).toEqual(buttons);
      expect(text()).toContain(says);
      expect(text()).toContain('Home scales estimate body fat roughly');
    });

    it('a button sends its text; only the last message has buttons', async () => {
      const sent: string[] = [];
      const m = check({ targetWeightKg: 73, targetFatPct: 15 }, 22);
      serve([m], {
        '/api/norm-agent/messages': (body) => {
          sent.push(body.text!);
          return reply([
            user(body.text!),
            { role: 'assistant', kind: 'diet_question' },
          ]);
        },
      });
      await setup();
      fireEvent.click(await screen.findByRole('button', { name: /^Use 78/ }));
      await screen.findByText(/^Do you have any dietary restrictions/);
      expect(sent.map((s) => s.replaceAll('\u00a0', ' '))).toEqual([
        'Use 78 kg',
      ]);
      expect(text()).toContain('You’d lose lean mass too');
      expect(capsules()).not.toContain('Use 9%');
    });

    it('keeps the field and the quick answers of the question before it', async () => {
      serve([
        { role: 'assistant', kind: 'text', text: 'By what date?' },
        check({ targetWeightKg: 73, targetFatPct: 15 }, 22, 'metric', {
          ask: 'deadline',
        }),
      ]);
      await setup();
      await screen.findByText('By what date?');
      expect(capsules()).toEqual(['Use 78 kg', 'Use 9%', 'I don’t know']);
      expect(screen.getAllByLabelText('Deadline').length).toBeTruthy();
    });

    it('without readings says the progress cannot be counted', async () => {
      serve([
        check({ targetWeightKg: 73, targetFatPct: 15 }, null, 'metric', {
          date: '2027-05-20',
        }),
      ]);
      await setup();
      await screen.findByText(/^Without body fat readings/);
      expect(text()).toContain('progress to 15%');
      expect(text()).toContain('At a safe pace, 73 kg by about May 20, 2027.');
      expect(capsules()).toEqual([]);
    });

    it('opens a message without the dates of a fast gain', async () => {
      serve([check(gain, 18, 'metric', { fast: undefined })]);
      await setup();
      await screen.findByText(/^Up to .* a month is typical/);
      expect(capsules()).toEqual(['Keep as is']);
    });

    it.each([
      [{ max: 22 }, 'the target body fat must be below 22%'],
      [{ min: 3, max: 60 }, 'Target body fat should be 3% to 60%'],
    ])('tells why the body fat goal is refused: %o', async (range, says) => {
      serve([
        {
          role: 'assistant',
          kind: 'invalid',
          field: 'targetFatPct',
          ...range,
        },
      ]);
      await setup();
      await waitFor(() => expect(text()).toContain(says));
    });
  });

  it('keeps the quick answer to the question asked before a goal check (ADR-0071 §3)', async () => {
    const basis = null;
    const goal = { ...full, goal: 'lose' as const, targetFatPct: 15 };
    serve([
      { role: 'assistant', kind: 'text', text: 'Which weight?' },
      {
        role: 'assistant',
        kind: 'goal_check',
        goal,
        basis,
        check: goalCheck(goal, basis, null, 'metric'),
        date: null,
        ask: 'targetWeightKg',
      },
    ]);
    await setup();
    expect(await screen.findByText('Which weight?')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'I don’t know' })).toBeTruthy();
  });

  it('a filled profile without a deadline is confirmed first, the deadline comes next (OCT-302)', async () => {
    const lose = { ...full, goal: 'lose' as const, targetWeightKg: 72 };
    serve([{ role: 'assistant', kind: 'opening', known: lose }], {
      '/api/norm-agent/messages': ({ text }) =>
        reply([
          user(text!),
          {
            role: 'assistant',
            kind: 'text',
            text: 'By what date do you want to reach 72 kg?',
            ask: 'deadline',
          },
        ]),
    });
    await setup({ disclaimerHidden: true });

    expect(await screen.findByText(/^I have: male formula/)).toBeTruthy();
    expect(screen.queryByText(/male, 34, 182 and 85/)).toBeNull();
    expect(screen.queryByText(/By what date/)).toBeNull();
    screen.getByRole('button', { name: 'My weight changed' });
    screen.getByRole('button', { name: 'Different goal' });
    fireEvent.click(screen.getByRole('button', { name: 'All correct' }));
    expect(
      await screen.findByText('By what date do you want to reach 72 kg?'),
    ).toBeTruthy();
  });

  it('one required field missing: the greeting and that question, no list (OCT-302)', async () => {
    serve([
      { role: 'assistant', kind: 'opening', known: { ...full, sex: null } },
    ]);
    await setup({ disclaimerHidden: true });

    expect(await screen.findByText(/male, 34, 182 and 85/)).toBeTruthy();
    expect(
      screen.getByText('Which formula should I use — male or female?'),
    ).toBeTruthy();
    expect(screen.queryByText(/^I have:/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'All correct' })).toBeNull();
  });

  it('asks about units in words (9.7)', async () => {
    serve([
      {
        role: 'assistant',
        kind: 'unit_check',
        field: 'weightKg',
        value: 180,
        asUnit: 'lb',
        converted: 81.6,
      },
    ]);
    await setup();

    expect(
      await screen.findByText('Is 180 in pounds? That’s about 81.6 kg.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Yes, pounds' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'No, kilograms' })).toBeTruthy();
  });

  it('under 18: the field is off and the capsule leads to the manual goal (9.8)', async () => {
    serve([user('16'), { role: 'assistant', kind: 'minor' }], {}, 'minor');
    const { onManual } = await setup();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Set my own goal' }),
    );
    expect(onManual).toHaveBeenCalled();
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).disabled).toBe(
      true,
    );
  });

  it('shows «Assistant is typing» while waiting for the reply', async () => {
    let answer: (r: AgentResponse) => void = () => {};
    serve([{ role: 'assistant', kind: 'opening', known: empty }], {
      '/api/norm-agent/messages': () =>
        new Promise((resolve) => (answer = resolve)),
    });
    await setup();

    await screen.findByRole('button', { name: 'Male' });
    send('male');
    expect(screen.getByRole('status').textContent).toBe('Assistant is typing');
    answer(
      reply([user('male'), { role: 'assistant', kind: 'text', text: 'Ok' }]),
    );
    expect(await screen.findByText('Ok')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

const opening: ChatMessage[] = [
  { role: 'assistant', kind: 'opening', known: empty },
];
const fail = (code: ConstructorParameters<typeof ApiError>[1]) => () => {
  throw new ApiError(code === 'network' ? 0 : 502, code);
};

describe('AgentChat errors and exits (OCT-91)', () => {
  it('retries a failed turn without a second copy of the message (9.9)', async () => {
    const handler = vi
      .fn()
      .mockImplementationOnce(fail('ai_invalid_response'))
      .mockImplementationOnce(() =>
        reply([{ role: 'assistant', kind: 'text', text: 'Got it' }]),
      );
    serve(opening, { '/api/norm-agent/messages': handler });
    await setup();
    await screen.findByRole('button', { name: 'Male' });

    send('male, 34');
    expect(
      await screen.findByText('Something went wrong, please try again'),
    ).toBeTruthy();
    expect(screen.getByText('male, 34')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Got it')).toBeTruthy();
    expect(handler).toHaveBeenLastCalledWith({ retry: true });
    expect(screen.getAllByText('male, 34')).toHaveLength(1);
    expect(
      screen.queryByText('Something went wrong, please try again'),
    ).toBeNull();
  });

  it.each([
    'ai_unavailable',
    'ai_not_configured',
    'ai_consent_required', // «Not now» in the consent sheet (OCT-178 2.4)
  ] as const)(
    '%s: the form instead of the field, with the draft (9.10)',
    async (code) => {
      serve(opening, { '/api/norm-agent/messages': fail(code) });
      const { onForm } = await setup();
      await screen.findByRole('button', { name: 'Male' });

      send('male');
      fireEvent.click(
        await screen.findByRole('button', { name: 'Fill in the form' }),
      );
      expect(screen.getByText('The AI isn’t available right now')).toBeTruthy();
      expect(screen.queryByRole('textbox')).toBeNull();
      expect(onForm).toHaveBeenCalledWith(full);
    },
  );

  it.each([
    [
      'own_key',
      'ai_unavailable',
      'Your key doesn’t work, so I can’t reply. Check the key in Settings → AI, or set your goal with the form.',
      'auth_error',
    ],
    ['own_key', 'ai_unavailable', 'The AI isn’t available right now'],
    [
      'own_key',
      'ai_quota_exceeded',
      'Your key’s limit is used up. We’ll continue once it resets — or set your goal with the form.',
    ],
    ['server', 'ai_unavailable', 'Server AI is unavailable'],
    [
      'server',
      'ai_quota_exceeded',
      'The AI provider’s limit is reached. Try later',
    ],
    [
      undefined,
      'ai_quota_exceeded',
      'The AI provider’s limit is reached. Try later',
    ],
  ])(
    '%s %s: «%s» (ADR-0031 §2)',
    async (aiSource, code, text, reason?: string) => {
      serve(opening, {
        '/api/norm-agent/messages': () => {
          throw new ApiError(503, code as ClientErrorCode, {
            aiSource,
            reason,
          });
        },
      });
      const { onForm } = await setup();
      await screen.findByRole('button', { name: 'Male' });

      send('male');
      expect(await screen.findByText(text)).toBeTruthy();
      expect(screen.getByText('male')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Fill in the form' }));
      expect(onForm).toHaveBeenCalledWith(full);
      const settings = screen.queryByRole('button', { name: 'AI settings' });
      expect(!!settings).toBe(!!reason);
      if (settings) {
        fireEvent.click(settings);
        expect(location.pathname).toBe('/settings/ai');
        history.replaceState(null, '', '/');
      }
    },
  );

  it('agent_closed: only the form and a fresh start', async () => {
    serve(opening, { '/api/norm-agent/messages': fail('agent_closed') });
    await setup();
    await screen.findByRole('button', { name: 'Male' });

    send('male');
    expect(
      await screen.findByRole('button', { name: 'Go to the form' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start over' })).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('a message that never reached the server goes back into the field', async () => {
    serve(opening, {
      '/api/norm-agent/messages': (body) =>
        fail(body.retry ? 'agent_not_ready' : 'network')(),
    });
    await setup();
    await screen.findByRole('button', { name: 'Male' });

    send('male, 34');
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    await waitFor(() =>
      expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
        'male, 34',
      ),
    );
    expect(
      screen.queryByText('male, 34', { selector: '.chat-msg--user' }),
    ).toBeNull();
    expect(
      screen.queryByText('Something went wrong, please try again'),
    ).toBeNull();
  });

  it('offline: the chat bar, the field off; back online it works again (9.11)', async () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    serve(opening, { '/api/norm-agent/messages': fail('network') });
    await setup();
    await screen.findByRole('button', { name: 'Male' });

    onLine.mockReturnValue(false);
    send('male');
    window.dispatchEvent(new Event('offline'));
    expect(await screen.findByText('Offline · chat saved')).toBeTruthy();
    const field = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(field.disabled).toBe(true);
    expect(field.placeholder).toBe('The assistant can’t reply offline');
    expect(
      screen.queryByText('Something went wrong, please try again'),
    ).toBeNull();

    onLine.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    await waitFor(() =>
      expect(
        (screen.getByRole('textbox') as HTMLTextAreaElement).disabled,
      ).toBe(false),
    );
    expect(screen.queryByText('Offline · chat saved')).toBeNull();
    onLine.mockRestore();
  });

  it('offers the form after 20 messages; «Continue here» hides the offer (9.12)', async () => {
    serve([user('again'), { role: 'assistant', kind: 'limit' }]);
    const { onForm } = await setup();

    expect(
      await screen.findByText(/This is taking a while in chat/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Go to the form' }));
    expect(onForm).toHaveBeenCalledWith(full);
    fireEvent.click(screen.getByRole('button', { name: 'Continue here' }));
    expect(screen.queryByRole('button', { name: 'Go to the form' })).toBeNull();
    expect(screen.getByRole('textbox')).toBeTruthy();
  });

  it('«Start over» clears the dialog and leaves the profile alone (9.13)', async () => {
    let feed: ChatMessage[] = [
      user('male'),
      { role: 'assistant', kind: 'text', text: 'Noted' },
    ];
    apiMock.mockImplementation(async (path, _schema, options) => {
      if (!options?.method) return reply(feed);
      if (options.method === 'DELETE' && path === '/api/norm-agent') {
        feed = opening;
        return undefined;
      }
      throw new Error(`unexpected ${options.method} ${path}`);
    });
    await setup();
    expect(await screen.findByText('Noted')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(
      screen.getByText(
        'The chat will be cleared. Your profile and goal stay the same.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));

    expect(await screen.findByRole('button', { name: 'Male' })).toBeTruthy();
    expect(screen.queryByText('Noted')).toBeNull();
    expect(apiMock.mock.calls.map(([path]) => path)).not.toContain(
      '/api/profile',
    );
  });

  it('a failed «Start over» keeps the dialog and shows a toast (9.13)', async () => {
    apiMock.mockImplementation(async (_path, _schema, options) => {
      if (!options?.method)
        return reply([
          user('male'),
          { role: 'assistant', kind: 'text', text: 'Noted' },
        ]);
      throw new ApiError(0, 'network');
    });
    await renderLoaded(
      <I18nProvider>
        <ToastProvider>
          <AgentChat
            open
            onClose={vi.fn()}
            units="metric"
            today={today}
            manualKcal={null}
            disclaimerHidden={false}
            onApplied={vi.fn()}
            onManual={vi.fn()}
            onForm={vi.fn()}
          />
        </ToastProvider>
      </I18nProvider>,
    );
    expect(await screen.findByText('Noted')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    expect(
      await screen.findByText('Something went wrong, please try again'),
    ).toBeTruthy();
    expect(screen.getByText('Noted')).toBeTruthy();
  });
});

describe('AgentChat answer dock (OCT-984)', () => {
  const ask = (field: keyof Profile): ChatMessage => ({
    role: 'assistant',
    kind: 'text',
    text: `Ask ${field}`,
    ask: field,
  });
  /** Every POST answered with `next`; the texts sent are collected. */
  function chat(first: ChatMessage[], next: ChatMessage[] = [ask('activity')]) {
    const sent: string[] = [];
    serve(first, {
      '/api/norm-agent/messages': ({ text }) => {
        sent.push(text!);
        return reply([user(text!), ...next]);
      },
    });
    return sent;
  }
  const type = (name: string, value: string) =>
    fireEvent.change(screen.getByRole('textbox', { name }), {
      target: { value },
    });
  const sendDock = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

  it('sends metric height and weight with their units, the next field takes the focus', async () => {
    const sent = chat([ask('heightCm')], [ask('weightKg')]);
    await setup();
    expect(await screen.findByRole('group', { name: 'Height' })).toBeTruthy();
    // Empty: nothing to send.
    expect(
      (screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    type('Height', '180');
    sendDock();
    await screen.findByRole('group', { name: 'Weight' });
    expect(sent).toEqual(['180 cm']);
    expect(document.activeElement).toBe(
      screen.getByRole('textbox', { name: 'Weight' }),
    );
    type('Weight', '85,5');
    sendDock();
    await waitFor(() => expect(sent).toEqual(['180 cm', '85.5 kg']));
  });

  it('sends US height in feet and inches and weight in pounds', async () => {
    const sent = chat([ask('heightCm')], [ask('targetWeightKg')]);
    await setup({ units: 'us' });
    await screen.findByRole('group', { name: 'Height' });
    type('Height, feet', '5');
    type('Height, inches', '11');
    sendDock();
    await screen.findByRole('group', { name: 'Target weight' });
    // «I don't know» stays for the target.
    expect(screen.getByRole('button', { name: 'I don’t know' })).toBeTruthy();
    type('Target weight', '187.4');
    sendDock();
    await waitFor(() => expect(sent).toEqual(['5′ 11″', '187.4 lb']));
  });

  it('shows an out-of-range value under the field and keeps it, nothing is sent', async () => {
    const sent = chat([ask('weightKg')]);
    await setup();
    await screen.findByRole('group', { name: 'Weight' });
    type('Weight', '500');
    sendDock();
    expect(screen.getByRole('alert').textContent).toBe('Weight: 30 to 300 kg');
    const input = screen.getByRole('textbox', { name: 'Weight' });
    expect((input as HTMLInputElement).value).toBe('500');
    expect(document.activeElement).toBe(input);
    expect(sent).toEqual([]);
    // A new value clears the error.
    type('Weight', '50');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('answers the birth date in Russian as a long date, or only the age', async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'ru');
    const sent = chat(
      [
        {
          role: 'assistant',
          kind: 'opening',
          known: { ...empty, sex: 'male' },
        },
      ],
      [ask('birthDate')],
    );
    await setup();
    await screen.findByText(/Когда вы родились\?/);
    fireEvent.change(
      screen.getByLabelText('Дата рождения', { selector: 'input' }),
      {
        target: { value: '1990-03-12' },
      },
    );
    expect(screen.getByText(/^Дата рождения · 36 лет$/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));
    await waitFor(() => expect(sent).toEqual(['12 марта 1990']));

    // The capsule only switches the field.
    fireEvent.click(
      await screen.findByRole('button', { name: 'Указать только возраст' }),
    );
    expect(sent).toHaveLength(1);
    type('Возраст', '34');
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));
    await waitFor(() => expect(sent).toEqual(['12 марта 1990', '34 года']));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Указать дату' }),
    );
    expect(
      screen.getByLabelText('Дата рождения', { selector: 'input' }),
    ).toBeTruthy();
  });

  it('after `invalid` shows the field again with the value that failed', async () => {
    const sent = chat(
      [ask('weightKg')],
      [
        {
          role: 'assistant',
          kind: 'invalid',
          field: 'weightKg',
          min: 30,
          max: 300,
        },
      ],
    );
    await setup();
    await screen.findByRole('group', { name: 'Weight' });
    type('Weight', '85');
    sendDock();
    await screen.findByText('Weight should be 30 to 300 kg.');
    expect(
      (screen.getByRole('textbox', { name: 'Weight' }) as HTMLInputElement)
        .value,
    ).toBe('85');
    expect(sent).toEqual(['85 kg']);
  });

  it('«My weight changed» opens the weight from the profile and sends it with the capsule text', async () => {
    const sent = chat([{ role: 'assistant', kind: 'opening', known: full }]);
    await setup();
    fireEvent.click(
      await screen.findByRole('button', { name: 'My weight changed' }),
    );
    expect(sent).toEqual([]);
    const input = screen.getByRole('textbox', { name: 'Weight' });
    expect((input as HTMLInputElement).value).toBe('85');
    type('Weight', '84');
    sendDock();
    await waitFor(() => expect(sent).toEqual(['My weight changed: 84 kg']));
  });

  it('keeps the value and the text when switching to text and back', async () => {
    const sent = chat([ask('heightCm')]);
    await setup();
    await screen.findByRole('group', { name: 'Height' });
    type('Height', '180');
    fireEvent.click(screen.getByRole('button', { name: 'Answer in text' }));
    const box = screen.getByRole('textbox', {
      name: 'Answer in your own words',
    });
    expect(document.activeElement).toBe(box);
    fireEvent.change(box, { target: { value: 'about 180' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enter a number' }));
    expect(
      (screen.getByRole('textbox', { name: 'Height' }) as HTMLInputElement)
        .value,
    ).toBe('180');
    fireEvent.click(screen.getByRole('button', { name: 'Answer in text' }));
    expect(
      (
        screen.getByRole('textbox', {
          name: 'Answer in your own words',
        }) as HTMLTextAreaElement
      ).value,
    ).toBe('about 180');
    send('about 180');
    await waitFor(() => expect(sent).toEqual(['about 180']));
  });

  it('fades the field while waiting and offline', async () => {
    serve([ask('heightCm')], {
      '/api/norm-agent/messages': () => new Promise(() => {}),
    });
    await setup();
    await screen.findByRole('group', { name: 'Height' });
    type('Height', '180');
    sendDock();
    const input = await screen.findByRole('textbox', { name: 'Height' });
    expect((input as HTMLInputElement).readOnly).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  describe('on a phone: the wheel', () => {
    beforeEach(() =>
      vi.stubGlobal('matchMedia', (q: string) => ({
        matches: q === '(pointer: coarse)',
      })),
    );
    afterEach(() => vi.unstubAllGlobals());
    const sendButton = (name: string | RegExp) =>
      screen.getByRole('button', { name }) as HTMLButtonElement;

    it('Send is off until the wheel moves, then sends the same text as the field', async () => {
      const sent = chat([ask('heightCm')], [ask('weightKg')]);
      await setup();
      await screen.findByRole('group', { name: 'Height' });
      expect(screen.queryByRole('textbox', { name: 'Height' })).toBeNull();
      expect(sendButton('Scroll the wheel').disabled).toBe(true);
      fireEvent.keyDown(screen.getByRole('spinbutton', { name: 'Height' }), {
        key: 'ArrowUp',
      });
      fireEvent.click(sendButton('Send: 171 cm'));
      await screen.findByRole('group', { name: 'Weight' });
      expect(sent).toEqual(['171 cm']);
      expect(document.activeElement).toBe(
        screen.getByRole('spinbutton', { name: 'Weight' }),
      );
      // Tapping the middle row takes the start value.
      fireEvent.click(screen.getByText('70'));
      fireEvent.click(sendButton('Send: 70 kg'));
      await waitFor(() => expect(sent).toEqual(['171 cm', '70 kg']));
    });

    it('«My weight changed» puts the wheel on the weight, Send is on at once', async () => {
      const sent = chat([{ role: 'assistant', kind: 'opening', known: full }]);
      await setup();
      fireEvent.click(
        await screen.findByRole('button', { name: 'My weight changed' }),
      );
      const whole = screen.getByRole('spinbutton', { name: 'Weight' });
      expect(whole.getAttribute('aria-valuenow')).toBe('85');
      fireEvent.click(sendButton('Send: 85 kg'));
      await waitFor(() => expect(sent).toEqual(['My weight changed: 85 kg']));
    });

    it('keeps the wheel value through text and back', async () => {
      chat([ask('heightCm')]);
      await setup();
      await screen.findByRole('group', { name: 'Height' });
      fireEvent.keyDown(screen.getByRole('spinbutton', { name: 'Height' }), {
        key: 'ArrowDown',
      });
      fireEvent.click(screen.getByRole('button', { name: 'Answer in text' }));
      fireEvent.click(screen.getByRole('button', { name: 'Enter a number' }));
      expect(sendButton('Send: 169 cm').disabled).toBe(false);
    });

    it('Android keeps the date field, the wheel stays for numbers', async () => {
      vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
        'Mozilla/5.0 (Linux; Android 14) Chrome/124 Mobile',
      );
      chat([ask('birthDate')]);
      await setup();
      await screen.findByRole('group', { name: 'Date of birth' });
      expect(screen.queryByRole('spinbutton')).toBeNull();
      expect(
        screen.getByLabelText('Date of birth', { selector: 'input' }),
      ).toBeTruthy();
      vi.restoreAllMocks();
    });
  });
});
