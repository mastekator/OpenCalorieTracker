import { describe, expect, it } from 'vitest';
import type { MealType } from '@oct/shared';
import {
  DEFAULT_REMINDERS,
  MAX_REMINDERS,
  planReminders,
  readReminders,
  saveReminders,
  type Reminders,
} from './reminders';

// Wednesday, 10:00 local time
const now = new Date(2026, 11, 9, 10, 0);
const on: Reminders = { ...DEFAULT_REMINDERS, on: true };
const none = new Set<MealType>();
const hhmm = (d: Date) => d.toTimeString().slice(0, 5);

describe('planReminders (OCT-738)', () => {
  it('off: nothing', () => {
    expect(planReminders(DEFAULT_REMINDERS, now, none)).toEqual([]);
  });

  it('7 days ahead on the chosen weekdays, past times today skipped, sorted', () => {
    const plan = planReminders(on, now, none);
    // breakfast Mon–Fri: today 08:30 has passed → Thu, Fri, Mon, Tue = 4
    const breakfast = plan.filter((p) => p.meal === 'breakfast');
    expect(breakfast.map((p) => p.at.getDay())).toEqual([4, 5, 1, 2]);
    expect(breakfast.every((p) => hhmm(p.at) === '08:30')).toBe(true);
    // lunch and dinner every day: 7 each; snack off
    expect(plan.filter((p) => p.meal === 'lunch')).toHaveLength(7);
    expect(plan.filter((p) => p.meal === 'dinner')).toHaveLength(7);
    expect(plan.some((p) => p.meal === 'snack')).toBe(false);
    expect(plan.map((p) => +p.at)).toEqual(
      plan.map((p) => +p.at).sort((a, b) => a - b),
    );
    expect(plan[0]).toMatchObject({ meal: 'lunch' });
    expect(plan[0]?.at.getDate()).toBe(9);
  });

  it('a meal logged today: no reminder today, the next days stay', () => {
    const plan = planReminders(on, now, new Set<MealType>(['lunch']));
    const lunch = plan.filter((p) => p.meal === 'lunch');
    expect(lunch).toHaveLength(6);
    expect(lunch[0]?.at.getDate()).toBe(10);
    expect(plan.find((p) => p.meal === 'dinner')?.at.getDate()).toBe(9);
  });

  it('never more than 28, ids unique and stable', () => {
    const all: Reminders = {
      on: true,
      meals: Object.fromEntries(
        Object.keys(DEFAULT_REMINDERS.meals).map((m) => [
          m,
          { on: true, time: '23:00', days: [0, 1, 2, 3, 4, 5, 6] },
        ]),
      ) as Reminders['meals'],
    };
    const plan = planReminders(all, now, none);
    expect(plan).toHaveLength(MAX_REMINDERS);
    expect(new Set(plan.map((p) => p.id)).size).toBe(MAX_REMINDERS);
    expect(planReminders(all, now, none).map((p) => p.id)).toEqual(
      plan.map((p) => p.id),
    );
  });
});

describe('reminder settings', () => {
  it('default until saved; saved per user', async () => {
    expect(await readReminders(1)).toEqual(DEFAULT_REMINDERS);
    await saveReminders(1, on);
    expect((await readReminders(1)).on).toBe(true);
    expect((await readReminders(2)).on).toBe(false);
  });
});
