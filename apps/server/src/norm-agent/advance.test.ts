import { describe, expect, it } from 'vitest';
import {
  addDays,
  bodyBasis,
  calculateNorm,
  nextField,
  NO_DIET,
  weightFromKg,
  type InterviewDraft,
  type InterviewTurn,
  type Profile,
} from '@oct/shared';
import { advanceInterview } from './advance.js';

const today = '2026-11-13';
// A question keeps the model's text in every turn; when it is left out has its own tests.
const userText = 'Is that ok?';
const metric = { units: 'metric' as const, today, userText };
const us = { units: 'us' as const, today, userText };

const emptyProfile: Profile = {
  sex: null,
  birthDate: null,
  heightCm: null,
  weightKg: null,
  activity: null,
  goal: null,
  targetWeightKg: null,
  deadline: null,
};
// The diet question is covered by its own tests; elsewhere it is already asked.
const draftOf = (
  profile: Partial<Profile> = {},
  dietAsked = true,
): InterviewDraft => ({
  profile: { ...emptyProfile, ...profile },
  unknown: [],
  paceWarned: null,
  dietAsked,
});
const adult: Partial<Profile> = {
  sex: 'male',
  birthDate: '1996-01-01',
  heightCm: 180,
  weightKg: 90,
  activity: 'moderate',
};
const turn = (
  extracted: InterviewTurn['extracted'],
  reply = 'Next?',
): InterviewTurn => ({ extracted, reply });

describe('advanceInterview', () => {
  it('takes several fields at once and asks the next one (AC-5.3, AC-5.4)', () => {
    const r = advanceInterview(
      draftOf(),
      turn({
        sex: 'male',
        ageYears: 34,
        height: { value: 182, unit: 'unspecified' },
        weight: { value: 85, unit: 'unspecified' },
      }),
      metric,
    );
    expect(r.draft.profile).toMatchObject({
      sex: 'male',
      birthDate: '1992-11-13',
      heightCm: 182,
      weightKg: 85,
    });
    expect(r.state).toBe('active');
    expect(r.messages).toEqual([
      { kind: 'text', text: 'Next?', ask: 'activity' },
    ]);
  });

  it('asks kg or lb for "180" in metric instead of saving it (AC-5.3a)', () => {
    const r = advanceInterview(
      draftOf(),
      turn({ weight: { value: 180, unit: 'unspecified' } }),
      metric,
    );
    expect(r.draft.profile.weightKg).toBeNull();
    expect(r.messages).toEqual([
      { kind: 'text', text: 'Next?' },
      {
        kind: 'unit_check',
        field: 'weightKg',
        value: 180,
        asUnit: 'lb',
        converted: 81.6,
      },
    ]);
  });

  it('asks lb or kg for "70" in US units', () => {
    const r = advanceInterview(
      draftOf(),
      turn({ weight: { value: 70, unit: 'unspecified' } }),
      us,
    );
    expect(r.messages[1]).toMatchObject({
      kind: 'unit_check',
      asUnit: 'kg',
      converted: 154.3,
    });
  });

  it('converts feet and pounds in metric settings on the server', () => {
    const r = advanceInterview(
      draftOf(),
      turn({
        height: { value: 72, unit: 'in' },
        weight: { value: 190, unit: 'lb' },
      }),
      metric,
    );
    expect(r.draft.profile.heightCm).toBeCloseTo(182.88, 6);
    expect(r.draft.profile.weightKg).toBeCloseTo(86.183, 3);
    expect(r.messages).toHaveLength(1);
  });

  it('rejects an out-of-range height and keeps the old one (AC-5.5)', () => {
    const r = advanceInterview(
      draftOf({ heightCm: 180 }),
      turn({ height: { value: 300, unit: 'unspecified' } }),
      metric,
    );
    expect(r.draft.profile.heightCm).toBe(180);
    expect(r.messages[1]).toEqual({
      kind: 'invalid',
      field: 'heightCm',
      min: 100,
      max: 250,
    });
    expect(r.messages[0]).not.toHaveProperty('ask');
  });

  it('takes the latest answer on a contradiction (E-5.3)', () => {
    const r = advanceInterview(
      draftOf({ birthDate: '2001-01-01' }),
      turn({ ageYears: 52 }),
      metric,
    );
    expect(r.draft.profile.birthDate).toBe('1974-11-13');
  });

  it('stops at 16 years (AC-4.2)', () => {
    const r = advanceInterview(draftOf(), turn({ ageYears: 16 }), metric);
    expect(r.state).toBe('minor');
    expect(r.messages).toEqual([
      { kind: 'text', text: 'Next?' },
      { kind: 'minor' },
    ]);
  });

  it('asks target and deadline only for lose/gain', () => {
    const lose = advanceInterview(
      draftOf(adult),
      turn({ goal: 'lose' }),
      metric,
    );
    expect(lose.messages[0]).toMatchObject({ ask: 'targetWeightKg' });
    const target = advanceInterview(
      lose.draft,
      turn({ targetWeight: { value: 80, unit: 'kg' } }),
      metric,
    );
    expect(target.messages[0]).toMatchObject({ ask: 'deadline' });
  });

  it('rejects a lose target above the current weight', () => {
    const r = advanceInterview(
      draftOf({ ...adult, goal: 'lose' }),
      turn({ targetWeight: { value: 95, unit: 'kg' } }),
      metric,
    );
    expect(r.draft.profile.targetWeightKg).toBeNull();
    expect(r.messages[1]).toEqual({
      kind: 'invalid',
      field: 'targetWeightKg',
      max: 90,
    });
  });

  it('drops an earlier target that a corrected weight puts on the wrong side', () => {
    const r = advanceInterview(
      draftOf({
        ...adult,
        goal: 'lose',
        targetWeightKg: 80,
        deadline: addDays(today, 90),
      }),
      turn({ weight: { value: 78, unit: 'kg' } }),
      metric,
    );
    expect(r.draft.profile).toMatchObject({
      weightKg: 78,
      targetWeightKg: null,
      deadline: null,
    });
    expect(r.messages[1]).toEqual({
      kind: 'invalid',
      field: 'targetWeightKg',
      max: 78,
    });
  });

  it('warns about a fast pace once, then shows the summary (AC-5.1a)', () => {
    const deadline = addDays(today, 70);
    const first = advanceInterview(
      draftOf({ ...adult, goal: 'lose', targetWeightKg: 80 }),
      turn({ deadline }),
      metric,
    );
    expect(first.state).toBe('active');
    expect(first.messages[1]).toEqual({
      kind: 'pace',
      level: 'fast',
      deadline,
      safeDeadline: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    const keep = advanceInterview(first.draft, turn({}), metric);
    expect(keep.state).toBe('summary');
    expect(keep.messages[1]).toMatchObject({ kind: 'summary' });
  });

  it('shows the summary with the norm from calculateNorm', () => {
    const r = advanceInterview(
      draftOf(adult),
      turn({ goal: 'maintain' }),
      metric,
    );
    const profile = { ...emptyProfile, ...adult, goal: 'maintain' as const };
    expect(r.state).toBe('summary');
    expect(r.messages).toEqual([
      { kind: 'text', text: 'Next?' },
      {
        kind: 'summary',
        draft: profile,
        norm: calculateNorm(profile, today),
        diet: NO_DIET,
        medical: false,
      },
    ]);
  });

  it('uses the default pace when the deadline is unknown', () => {
    const r = advanceInterview(
      draftOf({ ...adult, goal: 'lose', targetWeightKg: 80 }),
      turn({ deadline: 'unknown' }),
      metric,
    );
    expect(r.draft.unknown).toEqual(['deadline']);
    expect(r.state).toBe('summary');
    const summary = r.messages[1];
    expect(summary?.kind === 'summary' && summary.norm.pace?.source).toBe(
      'default',
    );
  });

  it('keeps an unknown deadline without a target weight (OCT-1254)', () => {
    const step = (
      draft: InterviewDraft,
      extracted: InterviewTurn['extracted'],
    ) => advanceInterview(draft, turn(extracted), metric);
    const target = { value: 80, unit: 'kg' as const };
    const start = draftOf({ ...adult, goal: 'lose' });

    const both = step(start, { targetWeight: 'unknown', deadline: 'unknown' });
    expect(both.draft.unknown).toEqual(['targetWeightKg', 'deadline']);
    expect(both.state).toBe('summary');
    const named = step(both.draft, { targetWeight: target });
    expect(named.draft.unknown).toEqual(['deadline']);
    expect(named.state).toBe('summary');

    // In either order.
    const date = step(start, { deadline: 'unknown' });
    expect(date.messages).toEqual([
      { kind: 'text', text: 'Next?', ask: 'targetWeightKg' },
    ]);
    const noWeight = step(date.draft, { targetWeight: 'unknown' });
    expect(noWeight.draft.unknown).toEqual(['deadline', 'targetWeightKg']);

    // A date named before the weight cannot be kept: it is asked for once there is a weight.
    const dated = step(both.draft, { deadline: addDays(today, 200) });
    expect(dated.draft.profile.deadline).toBeNull();
    expect(step(dated.draft, { targetWeight: target }).messages).toEqual([
      { kind: 'text', text: 'Next?', ask: 'deadline' },
    ]);

    // Another goal starts over.
    const gain = step(both.draft, { goal: 'gain' });
    expect(gain.draft.unknown).toEqual([]);
    expect(gain.messages).toEqual([
      { kind: 'text', text: 'Next?', ask: 'targetWeightKg' },
    ]);
  });

  it('ignores fields the current goal does not allow and norm numbers in the reply', () => {
    const before = draftOf({ ...adult, goal: 'maintain' });
    const r = advanceInterview(
      { ...before, profile: { ...before.profile, activity: null } },
      turn(
        {
          targetWeight: { value: 70, unit: 'kg' },
          deadline: addDays(today, 100),
        },
        'Your norm is 1200 kcal.',
      ),
      metric,
    );
    expect(r.draft.profile).toEqual({ ...before.profile, activity: null });
    expect(r.messages).toEqual([
      { kind: 'text', text: 'Your norm is 1200 kcal.', ask: 'activity' },
    ]);
  });

  it('keeps out-of-range values out of the draft', () => {
    const before = draftOf(adult);
    const r = advanceInterview(
      before,
      turn({
        weight: { value: 500, unit: 'kg' },
        ageYears: 140,
        birthDate: null,
      }),
      metric,
    );
    expect(r.draft.profile).toEqual(before.profile);
    expect(r.messages.filter((m) => m.kind === 'invalid')).toHaveLength(2);
  });

  it.each([300000, -300000, 101, -1])(
    'marks age %i invalid instead of throwing',
    (ageYears) => {
      const before = draftOf({ sex: 'female' });
      const r = advanceInterview(before, turn({ ageYears }), metric);
      expect(r.draft.profile).toEqual(before.profile);
      expect(r.messages.slice(1)).toEqual([
        { kind: 'invalid', field: 'birthDate', min: '1926-11-13', max: today },
      ]);
      expect(nextField(r.draft)).toBe('birthDate');
    },
  );

  describe('the text of the model when nothing is left to ask (OCT-1254)', () => {
    const lose = { ...adult, goal: 'lose' as const };
    const kg = (value: number) => ({ value, unit: 'kg' as const });
    const kinds = (
      draft: InterviewDraft,
      extracted: InterviewTurn['extracted'],
      text = 'An answer',
    ) =>
      advanceInterview(draft, turn(extracted), {
        ...metric,
        userText: text,
        basis: bodyBasis(
          [{ date: today, weightKg: 90, bodyFatPct: 25 }],
          today,
        ),
      }).messages.map((m) => m.kind);
    const noDate = (profile: Partial<Profile>, dietAsked = false) => ({
      ...draftOf(profile, dietAsked),
      unknown: ['deadline' as const],
    });

    it.each<[string, InterviewDraft, InterviewTurn['extracted'], string[]]>([
      [
        'the goal and no date in one message',
        draftOf(adult, false),
        {
          goal: 'lose',
          targetWeight: kg(73),
          targetFatPct: 15,
          deadline: 'unknown',
        },
        ['goal_check'],
      ],
      [
        'another weight, no date since before',
        noDate({ ...lose, targetWeightKg: 73, targetFatPct: 15 }),
        { targetWeight: kg(79) },
        ['goal_check', 'diet_question'],
      ],
      [
        'an unknown target weight',
        draftOf(lose, false),
        { targetWeight: 'unknown' },
        ['diet_question'],
      ],
      [
        'the activity last, no date since before',
        noDate({ ...lose, activity: null, targetWeightKg: 80 }, true),
        { activity: 'light' },
        ['summary'],
      ],
      [
        'a fast pace',
        draftOf({ ...lose, targetWeightKg: 80 }),
        { deadline: addDays(today, 70) },
        ['pace'],
      ],
    ])('is left out: %s', (_, draft, extracted, shown) => {
      expect(kinds(draft, extracted)).toEqual(shown);
      expect(kinds(draft, extracted, 'This, but is it ok?')).toEqual([
        'text',
        ...shown,
      ]);
    });

    it.each<[string, InterviewDraft, InterviewTurn['extracted'], string[]]>([
      [
        'the message gives nothing',
        draftOf({ ...adult, goal: 'maintain' }),
        {},
        ['text', 'summary'],
      ],
      [
        'only restrictions',
        draftOf({ ...adult, goal: 'maintain' }),
        { diet: { type: 'vegan' } } as InterviewTurn['extracted'],
        ['text', 'summary'],
      ],
      [
        'a target weight that "maintain" ignores',
        draftOf({ ...adult, goal: 'maintain' }),
        { targetWeight: kg(80) },
        ['text', 'summary'],
      ],
      [
        'the deadline is open',
        draftOf(lose, false),
        { targetWeight: kg(80) },
        ['text'],
      ],
      [
        'a value is rejected',
        noDate(lose),
        { targetWeight: kg(95) },
        ['text', 'invalid'],
      ],
    ])('stays: %s', (_, draft, extracted, shown) => {
      expect(kinds(draft, extracted)).toEqual(shown);
    });
  });

  describe('body fat goal (ADR-0071 §3)', () => {
    // 90 kg at 25 %: 67.5 kg lean, 15 % keeps it at 79.4 kg.
    const basis = bodyBasis(
      [{ date: today, weightKg: 90, bodyFatPct: 25 }],
      today,
    )!;
    const body = { ...metric, basis };
    const lose = { ...adult, goal: 'lose' as const };
    const kg = (value: number) => ({ value, unit: 'kg' as const });
    const kinds = (r: { messages: { kind: string }[] }) =>
      r.messages.map((m) => m.kind);
    const checkOf = (r: ReturnType<typeof advanceInterview>) => {
      const m = r.messages.find((x) => x.kind === 'goal_check');
      if (m?.kind !== 'goal_check') throw new Error('no goal check');
      return m;
    };

    it('takes 73 kg and 15 % at once, shows the check once and keeps the diet question', () => {
      const r = advanceInterview(
        draftOf(adult, false),
        turn({ goal: 'lose', targetWeight: kg(73), targetFatPct: 15 }),
        body,
      );
      expect(r.draft.profile).toMatchObject({
        targetWeightKg: 73,
        targetFatPct: 15,
      });
      expect(kinds(r)).toEqual(['text', 'goal_check']);
      expect(r.messages[0]).toMatchObject({ ask: 'deadline' });
      expect(checkOf(r)).toMatchObject({
        goal: { targetWeightKg: 73, targetFatPct: 15 },
        basis,
        check: { mismatch: 'lean_loss', weightAtFat: { kg: 79, offer: true } },
        date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        ask: 'deadline',
      });

      const diet = advanceInterview(
        r.draft,
        turn({ deadline: 'unknown' }),
        body,
      );
      expect(kinds(diet)).toEqual(['text', 'diet_question']);
      const end = advanceInterview(diet.draft, turn({}), body);
      expect(kinds(end)).toEqual(['text', 'summary']);
      expect(end.messages[1]).toMatchObject({
        draft: { targetWeightKg: 73, targetFatPct: 15 },
        basis,
      });
    });

    it('stops at a check with something to decide before the diet question', () => {
      const r = advanceInterview(
        {
          ...draftOf({ ...lose, targetWeightKg: 73 }, false),
          unknown: ['deadline'],
        },
        turn({ targetFatPct: 15 }),
        body,
      );
      expect(kinds(r)).toEqual(['text', 'goal_check']);
      expect(checkOf(r)).not.toHaveProperty('ask');
      expect(r.draft.dietAsked).toBe(false);
      const kept = advanceInterview(r.draft, turn({}), body);
      expect(kinds(kept)).toEqual(['text', 'diet_question']);
      // Another weight is another pair; this one agrees, so nothing to stop for.
      const other = advanceInterview(
        r.draft,
        turn({ targetWeight: kg(79) }),
        body,
      );
      expect(kinds(other)).toEqual(['text', 'goal_check', 'diet_question']);
      expect(checkOf(other).check.mismatch).toBeNull();
    });

    it.each([
      ['metric', 90, 25, 73, 15],
      ['metric', 78, 22.3, 73, 15],
      ['us', 85, 22, 72.6, 15],
      ['us', 101.3, 31.7, 80, 22.4],
      ['us', 64, 33, 55, 25],
    ] as const)(
      'the offered values settle it: %s, %f kg at %f %%, to %f kg and %f %%',
      (units, weightKg, bodyFatPct, targetWeightKg, targetFatPct) => {
        const ctx = {
          units,
          today,
          userText,
          basis: bodyBasis([{ date: today, weightKg, bodyFatPct }], today),
        };
        const first = advanceInterview(
          { ...draftOf({ ...lose, weightKg }), unknown: ['deadline'] },
          turn({ targetWeight: kg(targetWeightKg), targetFatPct }),
          ctx,
        );
        const { mismatch, weightAtFat, fatAtWeight } = checkOf(first).check;
        expect(mismatch).not.toBeNull();
        expect(weightAtFat?.offer).toBe(true);
        // As the button says it: a whole number of the user's unit.
        const value = Math.round(weightFromKg(weightAtFat!.kg, units));
        const byWeight = advanceInterview(
          first.draft,
          turn({
            targetWeight: { value, unit: units === 'us' ? 'lb' : 'kg' },
          }),
          ctx,
        );
        expect(checkOf(byWeight).check.mismatch).toBeNull();
        if (!fatAtWeight?.offer) return;
        const byFat = advanceInterview(
          first.draft,
          turn({ targetFatPct: fatAtWeight.pct }),
          ctx,
        );
        expect(checkOf(byFat).check.mismatch).toBeNull();
      },
    );

    it('sends the dates of a lean mass gain that is too fast', () => {
      const gain = draftOf({
        ...adult,
        goal: 'gain',
        targetWeightKg: 98,
        deadline: '2027-01-13',
      });
      const r = advanceInterview(gain, turn({ targetFatPct: 22 }), body);
      expect(kinds(r)).toEqual(['text', 'goal_check']);
      const { fast } = checkOf(r);
      expect(fast).toMatchObject({
        by: '2027-01-13',
        later: expect.stringMatching(/^2027-/),
      });
      // «By {later}» is taken as is, and the same pair is not checked again.
      const later = advanceInterview(
        r.draft,
        turn({ deadline: fast!.later }),
        body,
      );
      expect(later.draft.profile.deadline).toBe(fast!.later);
      expect(kinds(later)).not.toContain('goal_check');
    });

    describe('a deadline named after the goal (OCT-1328)', () => {
      const say = (
        draft: InterviewDraft,
        extracted: InterviewTurn['extracted'],
      ) => advanceInterview(draft, turn(extracted), body);
      const goalFirst = (goal: 'lose' | 'gain', weight: number, fat: number) =>
        say(draftOf({ ...adult, goal }), {
          targetWeight: kg(weight),
          targetFatPct: fat,
        });

      it('warns once per deadline that makes the gain too fast', () => {
        const first = goalFirst('gain', 92, 25);
        expect(checkOf(first).check.fastLeanGain).toBe(false);
        expect(checkOf(first)).toMatchObject({ ask: 'deadline' });

        const soon = say(first.draft, { deadline: '2026-12-01' });
        expect(kinds(soon)).toEqual(['text', 'goal_check']);
        const { check, fast } = checkOf(soon);
        expect(check.fastLeanGain).toBe(true);
        expect(fast).toMatchObject({ by: '2026-12-01' });
        expect(kinds(say(soon.draft, {}))).not.toContain('goal_check');

        const other = say(soon.draft, { deadline: '2026-12-03' });
        expect(checkOf(other).fast).toMatchObject({ by: '2026-12-03' });

        const later = say(soon.draft, { deadline: fast!.later });
        expect(kinds(later)).toEqual(['text', 'summary']);
        // Back to the date already warned about.
        const back = say(later.draft, { deadline: '2026-12-01' });
        expect(kinds(back)).not.toContain('goal_check');
      });

      it('does not repeat the check when the deadline is fine', () => {
        const { draft } = goalFirst('gain', 92, 25);
        expect(kinds(say(draft, { deadline: '2027-06-01' }))).toEqual([
          'text',
          'summary',
        ]);
      });

      it('checks a weight loss once', () => {
        const { draft } = goalFirst('lose', 79, 15);
        expect(kinds(say(draft, { deadline: '2026-12-01' }))).not.toContain(
          'goal_check',
        );
      });

      it('takes a pair whose key starts another one as new', () => {
        for (const goalChecked of ['92|20.5', '92|20.5|2026-12-01']) {
          const draft = {
            ...draftOf({ ...adult, goal: 'gain', targetWeightKg: 92 }),
            goalChecked,
          };
          expect(kinds(say(draft, { targetFatPct: 20 }))).toContain(
            'goal_check',
          );
        }
      });
    });

    it('refuses a goal at or above the current body fat and keeps the old one', () => {
      const r = advanceInterview(
        draftOf({ ...lose, targetFatPct: 18 }),
        turn({ targetFatPct: 25 }),
        body,
      );
      expect(r.draft.profile.targetFatPct).toBe(18);
      expect(r.messages[1]).toEqual({
        kind: 'invalid',
        field: 'targetFatPct',
        max: 25,
      });
    });

    it('refuses a goal out of range and rounds to 0.1', () => {
      const r = advanceInterview(draftOf(), turn({ targetFatPct: 2 }), metric);
      expect(r.messages[1]).toEqual({
        kind: 'invalid',
        field: 'targetFatPct',
        min: 3,
        max: 60,
      });
      expect(
        advanceInterview(draftOf(), turn({ targetFatPct: 15.04 }), metric).draft
          .profile.targetFatPct,
      ).toBe(15);
    });

    it('a goal already reached is no error while it stays the same', () => {
      const r = advanceInterview(
        draftOf({ ...lose, targetFatPct: 26 }),
        turn({ goal: 'lose', targetFatPct: 26 }),
        body,
      );
      expect(r.draft.profile.targetFatPct).toBe(26);
      expect(kinds(r)).not.toContain('invalid');
    });

    it('works without readings: any goal, no numbers to compare', () => {
      const r = advanceInterview(
        { ...draftOf(lose), unknown: ['targetWeightKg'] },
        turn({ targetFatPct: 30 }),
        metric,
      );
      expect(kinds(r)).toEqual(['text', 'goal_check', 'summary']);
      expect(checkOf(r)).toMatchObject({
        basis: null,
        check: { target: null, mismatch: null },
        date: null,
      });
      expect(r.messages[2]).not.toHaveProperty('basis');
    });

    it('goes with "maintain", without a target weight', () => {
      const r = advanceInterview(
        draftOf(adult),
        turn({ goal: 'maintain', targetFatPct: 18 }),
        body,
      );
      expect(kinds(r)).toEqual(['text', 'goal_check', 'summary']);
      expect(checkOf(r).check.target).toMatchObject({ kg: 90 });
      expect(r.draft.profile).toMatchObject({
        targetWeightKg: null,
        targetFatPct: 18,
      });
    });

    it('checks the same pair again after the direction changed', () => {
      const first = advanceInterview(
        { ...draftOf(lose), unknown: ['targetWeightKg'] },
        turn({ targetFatPct: 18 }),
        body,
      );
      expect(kinds(first)).toContain('goal_check');
      const again = advanceInterview(
        first.draft,
        turn({ goal: 'maintain' }),
        body,
      );
      expect(again.draft.profile.targetFatPct).toBe(18);
      expect(checkOf(again).goal.goal).toBe('maintain');
    });

    it('drops a kept goal that does not fit the new direction, unless a new one comes', () => {
      const gain = draftOf({ ...adult, goal: 'gain', targetFatPct: 27 });
      const r = advanceInterview(gain, turn({ goal: 'lose' }), body);
      expect(r.draft.profile.targetFatPct).toBeNull();
      expect(r.messages.slice(1)).toEqual([
        { kind: 'invalid', field: 'targetFatPct', max: 25 },
      ]);
      const both = advanceInterview(
        gain,
        turn({ goal: 'lose', targetFatPct: 15 }),
        body,
      );
      expect(both.draft.profile.targetFatPct).toBe(15);
      expect(kinds(both)).not.toContain('invalid');
      const worse = advanceInterview(
        gain,
        turn({ goal: 'lose', targetFatPct: 26 }),
        body,
      );
      expect(worse.draft.profile.targetFatPct).toBeNull();
      expect(kinds(worse)).toEqual(['text', 'invalid']);
    });

    it('a minor gets no check', () => {
      const r = advanceInterview(
        draftOf({ ...lose, birthDate: '2010-01-01' }),
        turn({ targetFatPct: 15 }),
        body,
      );
      expect(kinds(r)).toEqual(['text', 'minor']);
    });
  });

  describe('diet question (ADR-0029 §4)', () => {
    const maintain = { ...adult, goal: 'maintain' as const };
    const diet = (d: object) => ({
      type: null,
      avoid: null,
      custom: null,
      medical: null,
      none: null,
      ...d,
    });

    it('asks once after the norm fields, then shows the summary', () => {
      const asked = advanceInterview(
        draftOf(adult, false),
        turn({ goal: 'maintain' }),
        metric,
      );
      expect(asked.state).toBe('active');
      expect(asked.messages).toEqual([
        { kind: 'text', text: 'Next?' },
        { kind: 'diet_question' },
      ]);
      expect(asked.draft.dietAsked).toBe(true);
      // An answer without restrictions: none, and no second question.
      const r = advanceInterview(asked.draft, turn({}), metric);
      expect(r.state).toBe('summary');
      expect(r.messages[1]).toMatchObject({ diet: NO_DIET, medical: false });
    });

    it('is not asked when restrictions are already saved', () => {
      const saved = { type: 'vegan' as const, avoid: [], custom: null };
      const r = advanceInterview(
        draftOf(adult, true),
        turn({ goal: 'maintain' }),
        { ...metric, savedDiet: saved },
      );
      expect(r.state).toBe('summary');
      expect(r.messages[1]).toMatchObject({ diet: saved });
      // Unchanged in the chat: apply keeps whatever the profile holds then.
      expect(r.draft.diet).toBeUndefined();
    });

    it('adds a partial answer to the saved restrictions', () => {
      const saved = {
        type: 'vegan' as const,
        avoid: ['halal' as const],
        custom: 'no kiwi',
      };
      const r = advanceInterview(
        draftOf(maintain, true),
        turn({ diet: diet({ avoid: ['gluten_free'] }) }),
        { ...metric, savedDiet: saved },
      );
      expect(r.draft.diet).toEqual({ ...saved, avoid: ['gluten_free'] });
      expect(r.messages[1]).toMatchObject({ diet: r.draft.diet });
    });

    it('takes "no" as none and keeps an answer with restrictions', () => {
      const asked = { ...draftOf(maintain, true), diet: NO_DIET };
      const no = advanceInterview(
        { ...asked, diet: { type: 'vegan', avoid: [], custom: null } },
        turn({ diet: diet({ none: true }) }),
        metric,
      );
      expect(no.messages[1]).toMatchObject({ diet: NO_DIET, medical: false });

      const yes = advanceInterview(
        asked,
        turn({
          diet: diet({
            type: 'vegetarian',
            avoid: ['gluten_free', 'lactose_free', 'gluten_free'],
            custom: ' peanut allergy ',
            medical: true,
          }),
        }),
        metric,
      );
      expect(yes.messages[1]).toMatchObject({
        diet: {
          type: 'vegetarian',
          avoid: ['lactose_free', 'gluten_free'],
          custom: 'peanut allergy',
        },
        medical: true,
      });
      // Later parts add to the earlier answer; medical stays.
      const more = advanceInterview(
        yes.draft,
        turn({ diet: diet({ avoid: ['halal'] }) }),
        metric,
      );
      expect(more.draft.diet).toEqual({
        type: 'vegetarian',
        avoid: ['halal'],
        custom: 'peanut allergy',
      });
      expect(more.draft.dietMedical).toBe(true);
    });

    it('cuts an over-long custom answer instead of dropping it', () => {
      const r = advanceInterview(
        draftOf(maintain, true),
        turn({
          diet: diet({
            type: 'vegan',
            avoid: ['halal'],
            custom: 'x'.repeat(150),
            medical: true,
          }),
        }),
        metric,
      );
      expect(r.draft.diet).toEqual({
        type: 'vegan',
        avoid: ['halal'],
        custom: 'x'.repeat(100),
      });
      expect(r.messages[1]).toMatchObject({
        diet: r.draft.diet,
        medical: true,
      });
    });

    it('drops a restriction answer that fails dietSchema', () => {
      const r = advanceInterview(
        draftOf(maintain, false),
        turn({ diet: diet({ type: 'carnivore', medical: true }) }),
        metric,
      );
      // Nothing for apply to write; the medical flag alone changes no profile.
      expect(r.draft.diet).toBeUndefined();
      expect(r.messages[1]).toEqual({ kind: 'diet_question' });
    });
  });
});
