import {
  addDays,
  addYears,
  ageYears,
  nextField,
  birthDateError,
  bodyFatPctSchema,
  calculateNorm,
  CM_PER_INCH,
  deadlineError,
  dietSchema,
  fastGain,
  goalCheck,
  monthsToGoal,
  NO_DIET,
  DIET_CUSTOM_MAX,
  type Diet,
  profileSchema,
  round1,
  targetFatError,
  targetWeightError,
  unitRanges,
  weightFromKg,
  weightToKg,
  type AssistantMessage,
  type BodyBasis,
  type InterviewDraft,
  type InterviewField,
  type InterviewState,
  type InterviewTurn,
  type MeasureField,
  type Profile,
  type Units,
} from '@oct/shared';

type Kind = 'height' | 'weight';
type Unit = 'cm' | 'in' | 'kg' | 'lb';

const SYSTEM_UNIT: Record<Kind, Record<Units, Unit>> = {
  height: { metric: 'cm', us: 'in' },
  weight: { metric: 'kg', us: 'lb' },
};
const OTHER_UNIT: Record<Unit, Unit> = {
  cm: 'in',
  in: 'cm',
  kg: 'lb',
  lb: 'kg',
};

// shortcut: fixed adult bands decide when an unlabeled number is probably the other unit
// ("weigh 180" in metric); tune them if users report wrong unit questions.
const PLAUSIBLE: Record<Kind, { min: number; max: number }> = {
  height: { min: 130, max: 220 },
  weight: { min: 35, max: 150 },
};

/** Value in cm or kg, rounded in the entered unit like the form does (ADR-0014 §2). */
const toBase = (value: number, unit: Unit) => {
  if (unit === 'in') return Math.round(value) * CM_PER_INCH;
  if (unit === 'cm') return round1(value);
  return weightToKg(value, unit === 'lb' ? 'us' : 'metric');
};

/** cm or kg shown in the user's system: whole inches, else 0.1. */
const display = (base: number, kind: Kind, units: Units) =>
  kind === 'weight'
    ? weightFromKg(base, units)
    : units === 'us'
      ? Math.round(base / CM_PER_INCH)
      : round1(base);

const inBand = (base: number, kind: Kind) =>
  base >= PLAUSIBLE[kind].min && base <= PLAUSIBLE[kind].max;

type Measure = { value: number; unit: Unit | 'unspecified' };

/** Explicit unit → converted; unlabeled → the user's system, unless it only makes sense in the other one. */
const resolve = (m: Measure, kind: Kind, units: Units) => {
  if (m.unit !== 'unspecified') return { base: toBase(m.value, m.unit) };
  const own = SYSTEM_UNIT[kind][units];
  const base = toBase(m.value, own);
  const alt = toBase(m.value, OTHER_UNIT[own]);
  if (!inBand(base, kind) && inBand(alt, kind))
    return {
      check: {
        value: m.value,
        asUnit: OTHER_UNIT[own],
        converted: display(alt, kind, units),
      },
    };
  return { base };
};

export interface AdvanceResult {
  draft: InterviewDraft;
  state: InterviewState;
  messages: AssistantMessage[];
}

/**
 * One dialog step (ADR-0015 §3): checks what the model extracted, converts units,
 * updates the draft and decides what the user sees next. No model, no database.
 */
export function advanceInterview(
  draft: InterviewDraft,
  turn: InterviewTurn,
  {
    units,
    today,
    userText,
    savedDiet = NO_DIET,
    basis = null,
  }: {
    units: Units;
    today: string;
    /** The user's message this turn answers. */
    userText: string;
    savedDiet?: Diet;
    /** Current body composition; the consent limits only what the model gets, not this check. */
    basis?: BodyBasis | null;
  },
): AdvanceResult {
  const e = turn.extracted;
  const p: Profile = { ...draft.profile };
  let unknown = draft.unknown.slice();
  const notes: AssistantMessage[] = [];
  const ranges = unitRanges(units);

  const invalid = (field: InterviewField, range: object = {}) =>
    notes.push({ kind: 'invalid', field, ...range });

  /** Range-checked cm/kg for a measure, or null when it was reported back. */
  const measure = (field: MeasureField, kind: Kind, m: Measure) => {
    const r = resolve(m, kind, units);
    if (r.check) {
      notes.push({ kind: 'unit_check', field, ...r.check });
      return null;
    }
    if (profileSchema.shape[field].safeParse(r.base).success) return r.base;
    invalid(field, ranges[kind]);
    return null;
  };

  if (e.sex) p.sex = e.sex;

  const invalidBirthDate = () =>
    invalid('birthDate', { min: addYears(today, -100), max: today });
  // Checked before addYears: an absurd age ("300000") makes an invalid date and throws.
  const ageOk = e.ageYears == null || (e.ageYears >= 0 && e.ageYears <= 100);
  if (!e.birthDate && !ageOk) invalidBirthDate();
  const birthDate =
    e.birthDate ??
    (e.ageYears != null && ageOk ? addYears(today, -e.ageYears) : null);
  if (birthDate) {
    if (birthDateError(birthDate, today)) invalidBirthDate();
    else p.birthDate = birthDate;
  }

  if (e.height)
    p.heightCm = measure('heightCm', 'height', e.height) ?? p.heightCm;
  if (e.weight)
    p.weightKg = measure('weightKg', 'weight', e.weight) ?? p.weightKg;
  if (e.activity) p.activity = e.activity;

  const goalChanged = !!e.goal && e.goal !== p.goal;
  if (e.goal && goalChanged) {
    // Target and deadline belong to the old goal.
    p.goal = e.goal;
    p.targetWeightKg = null;
    p.deadline = null;
    unknown = [];
  }

  if (e.targetWeight && (p.goal === 'lose' || p.goal === 'gain')) {
    if (e.targetWeight === 'unknown') {
      p.targetWeightKg = null;
      p.deadline = null;
      if (!unknown.includes('targetWeightKg')) unknown.push('targetWeightKg');
    } else {
      const kg = measure('targetWeightKg', 'weight', e.targetWeight);
      if (kg !== null) {
        p.targetWeightKg = kg;
        unknown = unknown.filter((f) => f !== 'targetWeightKg');
      }
    }
  }

  // On the result, not the new target only: a corrected weight can flip an earlier target too.
  if (targetWeightError(p)) {
    const weight = display(p.weightKg!, 'weight', units);
    invalid(
      'targetWeightKg',
      p.goal === 'lose' ? { max: weight } : { min: weight },
    );
    p.targetWeightKg = null;
    p.deadline = null;
  }

  if (e.deadline && (p.goal === 'lose' || p.goal === 'gain')) {
    if (e.deadline === 'unknown') {
      // Kept without a target too: naming the weight later must not ask for the date again.
      p.deadline = null;
      if (!unknown.includes('deadline')) unknown.push('deadline');
    } else if (p.targetWeightKg === null) {
      // A date needs a target (profileSchema), so it is dropped and asked for after the weight.
      unknown = unknown.filter((f) => f !== 'deadline');
    } else if (deadlineError(e.deadline, today)) {
      invalid('deadline', { min: addDays(today, 14), max: addYears(today, 2) });
    } else {
      p.deadline = e.deadline;
      unknown = unknown.filter((f) => f !== 'deadline');
    }
  }

  // Only on a change, like PUT /profile: a goal already reached must not fail on every message.
  const oldFat = p.targetFatPct;
  const fatTooHigh = () =>
    invalid('targetFatPct', { max: round1(basis!.fatPct) });
  let fatRefused = false;
  if (e.targetFatPct != null) {
    const targetFatPct = round1(e.targetFatPct);
    if (!bodyFatPctSchema.safeParse(targetFatPct).success) {
      fatRefused = true;
      invalid('targetFatPct', {
        min: bodyFatPctSchema.minValue!,
        max: bodyFatPctSchema.maxValue!,
      });
    } else if (targetFatPct !== oldFat) {
      if (targetFatError({ ...p, targetFatPct }, basis)) {
        fatRefused = true;
        fatTooHigh();
      } else p.targetFatPct = targetFatPct;
    }
  }
  // The kept goal may not fit the new direction.
  if (goalChanged && p.targetFatPct === oldFat && targetFatError(p, basis)) {
    p.targetFatPct = null;
    if (!fatRefused) fatTooHigh();
  }

  const next: InterviewDraft = { ...draft, profile: p, unknown };
  // The same numbers mean something else for another goal.
  if (goalChanged) delete next.goalChecked;
  if (e.diet) {
    const d = e.diet;
    // The draft holds only restrictions changed in this chat; the rest come from the profile as it is now.
    const cur = draft.diet ?? savedDiet;
    // Null parts keep what was said before; a bad value drops the whole answer.
    const parsed = d.none
      ? { success: true as const, data: NO_DIET }
      : dietSchema.safeParse({
          type: d.type ?? cur.type,
          avoid: d.avoid ?? cur.avoid,
          custom: d.custom?.slice(0, DIET_CUSTOM_MAX) ?? cur.custom,
        });
    if (parsed.success) {
      next.diet = parsed.data;
      next.dietAsked = true;
    }
    if (d.medical) next.dietMedical = true;
  }
  const reply = (ask?: InterviewField): AssistantMessage =>
    ask
      ? { kind: 'text', text: turn.reply, ask }
      : { kind: 'text', text: turn.reply };
  const active = (...messages: AssistantMessage[]): AdvanceResult => ({
    draft: next,
    state: 'active',
    messages,
  });

  if (p.birthDate && ageYears(p.birthDate, today) < 18)
    return {
      draft: next,
      state: 'minor',
      messages: [reply(), { kind: 'minor' }],
    };
  if (notes.length) return active(reply(), ...notes);

  // With nothing left to ask, the model still asks again what the user answered "I don't know"
  // (OCT-1254). A card follows, so its text is left out, unless it may answer a question.
  const forGoal = p.goal === 'lose' || p.goal === 'gain';
  const answered = [
    e.sex,
    e.birthDate,
    e.ageYears,
    e.height,
    e.weight,
    e.activity,
    e.goal,
    e.targetFatPct,
    // Ignored for "maintain", so there the model's text may be the only reaction.
    forGoal ? e.targetWeight : null,
    forGoal ? e.deadline : null,
  ].some((v) => v != null);
  const beforeCard = answered && !userText.includes('?') ? [] : [reply()];

  const ask = nextField(next);
  const norm = calculateNorm(p, today);

  // Once per pair of goals (ADR-0071 §3), as soon as the required fields are there. A gain can
  // become too fast with a deadline named later, so such a deadline is checked once too.
  const pairKey = `${p.targetWeightKg}|${p.targetFatPct}`;
  const check = goalCheck(p, basis, monthsToGoal(p, today), units);
  const goalKey =
    check.fastLeanGain && p.deadline ? `${pairKey}|${p.deadline}` : pairKey;
  const shown =
    next.goalChecked === goalKey ||
    (goalKey === pairKey && next.goalChecked?.startsWith(`${pairKey}|`));
  const checked: Extract<AssistantMessage, { kind: 'goal_check' }>[] = [];
  if (norm.status === 'ok' && p.targetFatPct != null && !shown) {
    next.goalChecked = goalKey;
    const { goal, sex, targetWeightKg, targetFatPct } = p;
    const safe = calculateNorm({ ...p, deadline: null }, today);
    const fast = fastGain(p, basis, check, today);
    checked.push({
      kind: 'goal_check',
      goal: { goal, sex, targetWeightKg, targetFatPct },
      basis,
      check,
      date: (safe.status === 'ok' && safe.pace?.etaDate) || null,
      ...(fast && { fast }),
      ...(ask && ask !== 'diet' && { ask }),
    });
  }
  if (ask && ask !== 'diet') return active(reply(ask), ...checked);

  // Something to decide: stop here once, as with the pace. The diet question is still to come.
  if (checked.length && (check.mismatch || check.lowFat || check.fastLeanGain))
    return active(...beforeCard, ...checked);

  if (ask === 'diet') {
    // Asked once; an answer without restrictions leaves the diet as it was.
    next.dietAsked = true;
    return active(...beforeCard, ...checked, { kind: 'diet_question' });
  }
  if (norm.status !== 'ok') return active(reply());

  const pace = norm.pace;
  const paceKey = `${p.targetWeightKg}|${p.deadline}`;
  if (
    pace?.source === 'deadline' &&
    (pace.level === 'fast' || pace.level === 'danger') &&
    next.paceWarned !== paceKey
  ) {
    next.paceWarned = paceKey;
    return active(...beforeCard, ...checked, {
      kind: 'pace',
      level: pace.level,
      deadline: p.deadline!,
      safeDeadline: pace.safeDeadline,
    });
  }

  return {
    draft: next,
    state: 'summary',
    messages: [
      ...beforeCard,
      ...checked,
      {
        kind: 'summary',
        draft: p,
        norm,
        diet: next.diet ?? savedDiet,
        medical: !!next.dietMedical,
        ...(basis && { basis }),
      },
    ],
  };
}
