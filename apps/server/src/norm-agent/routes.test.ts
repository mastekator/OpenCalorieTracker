import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addDays,
  calculateNorm,
  NO_DIET,
  type AgentResponse,
  type Profile,
} from '@oct/shared';
import { serverToday } from '../profile/routes.js';
import { aiSetup, apiError, reply } from '../test/ai.js';

const EMPTY: Profile = {
  sex: null,
  birthDate: null,
  heightCm: null,
  weightKg: null,
  activity: null,
  goal: null,
  targetWeightKg: null,
  deadline: null,
  targetFatPct: null,
};
const ASK = { extracted: {}, reply: 'How tall are you?' };
// Everything for a maintain goal at once: the turn ends in the summary.
const ALL = {
  extracted: {
    sex: 'female',
    ageYears: 30,
    height: { value: 165, unit: 'cm' },
    weight: { value: 70, unit: 'kg' },
    activity: 'light',
    goal: 'maintain',
    diet: { none: true },
  },
  reply: 'Thanks!',
};
const VEGAN = { type: 'vegan', avoid: ['halal'], custom: 'no peanuts' };
const MANUAL = { kcal: 2000, proteinPct: 20, fatPct: 30, carbsPct: 50 };

/** A model answering from `turns` (an Error is thrown); the last turn repeats. */
function scriptedModel(...turns: unknown[]) {
  const doGenerate = vi.fn(async () => {
    const next = turns.length > 1 ? turns.shift() : turns[0];
    if (next instanceof Error) throw next;
    return reply(next);
  });
  return { model: new MockLanguageModelV4({ doGenerate }), doGenerate };
}

let cleanup: (() => Promise<void>) | undefined;
async function setup(model: MockLanguageModelV4 | null) {
  const t = await aiSetup(model);
  cleanup = t.cleanup;
  const call = (method: string, path: string, body?: unknown, as = t.cookie) =>
    t.app.request(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie: as },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const json = async (res: Response | Promise<Response>) => {
    const r = await res;
    expect(r.status).toBe(200);
    return (await r.json()) as AgentResponse;
  };
  const say = (text: string) => call('POST', '/norm-agent/messages', { text });
  const profile = async () =>
    (await (await call('GET', '/profile')).json()) as {
      profile: Profile;
      manual: unknown;
      rev: number;
      diet: unknown;
    };
  const count = (table: string) =>
    t.db.prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get();
  return { ...t, call, json, say, profile, count };
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup?.();
  cleanup = undefined;
});

describe('GET /api/norm-agent', () => {
  it('opens a dialog from the saved profile without calling the model (AC-5.2)', async () => {
    const { model, doGenerate } = scriptedModel(ASK);
    const t = await setup(model);
    const saved = { ...EMPTY, sex: 'male' as const, heightCm: 180 };
    await t.call('PUT', '/profile', { profile: saved, manual: null });

    const first = await t.json(t.call('GET', '/norm-agent'));
    expect(first).toEqual({
      messages: [
        { role: 'assistant', kind: 'opening', known: saved, diet: NO_DIET },
      ],
      draft: {
        profile: saved,
        unknown: [],
        paceWarned: null,
        dietAsked: false,
      },
      state: 'active',
      userTurns: 0,
    });
    expect(await t.json(t.call('GET', '/norm-agent'))).toEqual(first);
    expect(doGenerate).not.toHaveBeenCalled();
  });

  it('shows saved restrictions and does not ask about them (ADR-0029 §4)', async () => {
    const t = await setup(null);
    await t.call('PUT', '/profile', {
      profile: EMPTY,
      manual: null,
      diet: VEGAN,
    });
    const r = await t.json(t.call('GET', '/norm-agent'));
    expect(r.messages).toEqual([
      { role: 'assistant', kind: 'opening', known: EMPTY, diet: VEGAN },
    ]);
    expect(r.draft.dietAsked).toBe(true);
    // Only the greeting shows them: a copy in the draft would outlive later profile edits.
    expect(r.draft.diet).toBeUndefined();
  });

  it('needs a session', async () => {
    const t = await setup(null);
    expect((await t.call('GET', '/norm-agent', undefined, '')).status).toBe(
      401,
    );
  });
});

describe('POST /api/norm-agent/messages', () => {
  it('saves the user message and the reply', async () => {
    const t = await setup(scriptedModel(ASK).model);
    await t.call('GET', '/norm-agent');
    const turn = await t.json(t.say('I am a woman'));
    expect(turn.messages).toEqual([
      { role: 'user', kind: 'text', text: 'I am a woman' },
      {
        role: 'assistant',
        kind: 'text',
        text: 'How tall are you?',
        ask: 'sex',
      },
    ]);
    expect(turn.userTurns).toBe(1);
    const all = await t.json(t.call('GET', '/norm-agent'));
    expect(all.messages.slice(1)).toEqual(turn.messages);
  });

  it('keeps the user message on a model error and retries it (E-5.1)', async () => {
    const { model, doGenerate } = scriptedModel(apiError(500), ASK);
    const t = await setup(model);
    await t.call('GET', '/norm-agent');
    const failed = await t.say('hi');
    expect(failed.status).toBe(503);
    const after = await t.json(t.call('GET', '/norm-agent'));
    expect(after.messages.at(-1)).toEqual({
      role: 'user',
      kind: 'text',
      text: 'hi',
    });

    const retried = await t.json(
      t.call('POST', '/norm-agent/messages', { retry: true }),
    );
    expect(retried.messages).toHaveLength(1);
    expect(retried.userTurns).toBe(1);
    expect(doGenerate).toHaveBeenCalledTimes(2);
    // Nothing left to retry once answered.
    const again = await t.call('POST', '/norm-agent/messages', { retry: true });
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: { code: 'agent_not_ready' } });
  });

  it('rejects empty and over-long text', async () => {
    const t = await setup(scriptedModel(ASK).model);
    await t.call('GET', '/norm-agent');
    expect((await t.say('  ')).status).toBe(400);
    expect((await t.say('x'.repeat(501))).status).toBe(400);
  });

  it('is 409 before GET and without a model', async () => {
    const t = await setup(null);
    expect((await t.say('hi')).status).toBe(409);
    await t.call('GET', '/norm-agent');
    const res = await t.say('hi');
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: { code: 'ai_not_configured' } });
    expect(t.count('agent_messages')).toBe(1);
  });

  it('offers the form once at the 20th message and closes after the 60th (AC-5.9)', async () => {
    const t = await setup(scriptedModel(ASK).model);
    await t.call('GET', '/norm-agent');
    for (let i = 1; i <= 60; i++) {
      const turn = await t.json(t.say(`message ${i}`));
      const limits = turn.messages.filter((m) => m.kind === 'limit');
      expect(limits).toHaveLength(i === 20 ? 1 : 0);
    }
    const res = await t.say('one more');
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: { code: 'agent_closed' } });
  });

  it('closes the dialog for a minor', async () => {
    const t = await setup(
      scriptedModel({ extracted: { ageYears: 15 }, reply: 'Ok' }).model,
    );
    await t.call('GET', '/norm-agent');
    expect((await t.json(t.say('I am 15'))).state).toBe('minor');
    expect((await t.say('actually 30')).status).toBe(409);
  });

  it('allows one turn per user at a time', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        await gate;
        return reply(ASK);
      },
    });
    const t = await setup(model);
    await t.call('GET', '/norm-agent');
    const first = t.say('one');
    await vi.waitFor(() => expect(t.count('agent_messages')).toBe(2));
    for (const res of [
      await t.say('two'),
      await t.call('POST', '/norm-agent/edit'),
      await t.call('POST', '/norm-agent/apply'),
      await t.call('DELETE', '/norm-agent'),
    ]) {
      expect(res.status).toBe(429);
      expect(await res.json()).toEqual({
        error: { code: 'too_many_attempts', details: { retryAfterSec: 5 } },
      });
    }
    release();
    expect((await first).status).toBe(200);
    expect((await t.say('two')).status).toBe(200);
  });
});

describe('body composition and the consent (ADR-0071)', () => {
  // 83.7 kg at 31.3 %: 26.2 kg fat, 57.5 kg lean. None of these is in the profile or the messages.
  const NUMBERS = /31\.3|26\.2|57\.5|leanMass/;
  const turns = [
    // Above the current body fat: `invalid` holds the current value.
    { extracted: { targetFatPct: 40 }, reply: 'Hm.' },
    // Fits: `goal_check` holds the masses.
    {
      extracted: {
        ...ALL.extracted,
        goal: 'lose',
        targetWeight: { value: 60, unit: 'kg' },
        deadline: 'unknown',
        targetFatPct: 20,
      },
      reply: 'Noted.',
    },
    { extracted: {}, reply: 'Done.' },
  ];

  it.each<[string, 0 | 1 | null, boolean]>([
    ['not asked', null, false],
    ['refused', 0, false],
    ['allowed', 1, true],
  ])('%s', async (_, body, sent) => {
    const { model, doGenerate } = scriptedModel(...turns);
    const t = await setup(model);
    await t.call('PUT', '/profile', {
      profile: { ...EMPTY, goal: 'lose', targetFatPct: 17.5 },
      manual: null,
    });
    t.db
      .prepare(
        `INSERT INTO weighings (user_id, date, weight_kg, body_fat_pct, rev, updated_at)
         SELECT id, ?, 83.7, 31.3, 1, 0 FROM users WHERE email = 'admin@example.com'`,
      )
      .run(addDays(serverToday(), -1));
    t.db.prepare('UPDATE ai_consents SET body = ?').run(body);
    await t.call('GET', '/norm-agent');

    const refused = await t.json(t.say('40%'));
    expect(refused.messages.at(-1)).toMatchObject({
      field: 'targetFatPct',
      max: 31.3,
    });
    // The check works for the user either way.
    const checked = await t.json(t.say('60 kg and 20%'));
    expect(checked.messages.at(-1)).toMatchObject({
      kind: 'goal_check',
      basis: { fatPct: 31.3 },
    });
    await t.json(t.say('keep it'));

    const requests = (
      doGenerate.mock.calls as unknown as [{ prompt: unknown }][]
    ).map(([o]) => JSON.stringify(o.prompt));
    expect(requests).toHaveLength(3);
    for (const r of requests)
      if (sent) expect(r).toMatch(/"leanMass\\":57\.5/);
      else expect(r).not.toMatch(NUMBERS);
    // The opening names the saved goal on screen; the model gets it only as a field of the draft (OCT-1326).
    const [first] = doGenerate.mock.calls[0] as unknown as [
      { prompt: { role: string }[] },
    ];
    expect(JSON.stringify(first.prompt[0])).toContain('targetFatPct\\":17.5');
    expect(JSON.stringify(first.prompt.slice(1))).not.toContain('17.5');
    expect(requests[2]).toContain('[showed the goal check]');
    expect(requests[2]).toContain('[said targetFatPct does not fit');
  });

  it('is not sent when the fallback model is not allowed', async () => {
    const { model, doGenerate } = scriptedModel(ASK);
    const t = await setup(model);
    t.db
      .prepare(
        `INSERT INTO weighings (user_id, date, weight_kg, body_fat_pct, rev, updated_at)
         SELECT id, ?, 83.7, 31.3, 1, 0 FROM users WHERE email = 'admin@example.com'`,
      )
      .run(serverToday());
    t.db.prepare('UPDATE ai_consents SET body = 1').run();
    t.db
      .prepare(
        "INSERT INTO ai_consents (user_id, provider_key, granted_at) SELECT id, 'openai-compatible:other.example.com', 0 FROM users",
      )
      .run();
    vi.spyOn(t.ai, 'fallback').mockReturnValue({
      model,
      settings: {
        provider: 'openai-compatible',
        baseUrl: 'https://other.example.com/v1',
        model: 'spare',
      },
    } as never);
    await t.call('GET', '/norm-agent');
    await t.json(t.say('hi'));
    expect(JSON.stringify(doGenerate.mock.calls)).not.toMatch(NUMBERS);
    t.db.prepare('UPDATE ai_consents SET body = 1').run();
    await t.json(t.say('hi'));
    expect(JSON.stringify(doGenerate.mock.calls)).toMatch(NUMBERS);
  });
});

describe('summary, edit, apply', () => {
  it('applies the draft and clears the manual norm (E-3.1)', async () => {
    const t = await setup(scriptedModel(ALL).model);
    await t.call('PUT', '/profile', { profile: EMPTY, manual: MANUAL });
    const saved = await t.profile();
    await t.call('GET', '/norm-agent');

    const early = await t.call('POST', '/norm-agent/apply');
    expect(early.status).toBe(409);
    expect(await early.json()).toEqual({ error: { code: 'agent_not_ready' } });

    const turn = await t.json(t.say('everything'));
    expect(turn.state).toBe('summary');
    expect(turn.messages.at(-1)?.kind).toBe('summary');
    // Leaving without apply changes nothing (AC-5.10).
    expect((await t.profile()).profile).toEqual(EMPTY);

    const res = await t.call('POST', '/norm-agent/apply');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      profile: Profile;
      manual: unknown;
      rev: number;
    };
    expect(body).toEqual(await t.profile());
    expect(body.manual).toBeNull();
    // A new rev, so other devices get the profile on sync (ADR-0011 §3).
    expect(body.rev).toBeGreaterThan(saved.rev);
    expect(body.profile).toMatchObject({
      sex: 'female',
      heightCm: 165,
      weightKg: 70,
      goal: 'maintain',
    });
    // The new weight is today's weighing (AC-9.10).
    expect(t.db.prepare('SELECT date, weight_kg FROM weighings').all()).toEqual(
      [{ date: serverToday(), weight_kg: 70 }],
    );
    // The applied dialog is gone; the next one starts from the new profile.
    expect(t.count('agent_messages')).toBe(0);
    const next = await t.json(t.call('GET', '/norm-agent'));
    expect(next.draft.profile).toEqual(body.profile);
  });

  it('counts the norm with the body fat goal, sends it and keeps it (ADR-0070 §6, ADR-0071 §1)', async () => {
    const { model, doGenerate } = scriptedModel(ALL);
    const t = await setup(model);
    const save = (targetFatPct: number) =>
      t.call('PUT', '/profile', {
        profile: { ...EMPTY, targetFatPct },
        manual: null,
      });
    await save(17.3);
    await t.call('GET', '/norm-agent');
    const summary = (await t.json(t.say('everything'))).messages.at(-1)!;
    expect(doGenerate).toHaveBeenCalled();
    expect(JSON.stringify(doGenerate.mock.calls)).toContain('17.3');
    expect((await t.call('POST', '/norm-agent/apply')).status).toBe(200);
    const { profile } = await t.profile();
    expect(profile.targetFatPct).toBe(17.3);
    const saved = calculateNorm(profile, serverToday());
    expect(summary).toMatchObject({
      kind: 'summary',
      norm: { proteinG: (saved as { proteinG: number }).proteinG },
    });

    // A draft from before the field was added.
    await t.call('GET', '/norm-agent');
    await t.say('everything');
    // The form changed the goal meanwhile: a draft without the key must not touch it.
    t.db.exec('UPDATE profiles SET target_fat_pct = 16.1');
    t.db.exec(
      "UPDATE agent_drafts SET draft = json_remove(draft, '$.profile.targetFatPct')",
    );
    expect((await t.call('POST', '/norm-agent/apply')).status).toBe(200);
    expect((await t.profile()).profile.targetFatPct).toBe(16.1);
  });

  it('applies the target weight and the body fat goal from the chat', async () => {
    const t = await setup(
      scriptedModel({
        ...ALL,
        extracted: {
          ...ALL.extracted,
          goal: 'lose',
          targetWeight: { value: 63, unit: 'kg' },
          deadline: 'unknown',
          targetFatPct: 24,
        },
      }).model,
    );
    await t.call('GET', '/norm-agent');
    expect((await t.json(t.say('63 kg and 24%'))).state).toBe('summary');
    expect((await t.call('POST', '/norm-agent/apply')).status).toBe(200);
    expect((await t.profile()).profile).toMatchObject({
      targetWeightKg: 63,
      targetFatPct: 24,
    });
  });

  it('changes nothing when apply fails (AC-5.12)', async () => {
    const t = await setup(
      scriptedModel({
        ...ALL,
        extracted: { ...ALL.extracted, diet: { type: 'vegetarian' } },
      }).model,
    );
    await t.call('PUT', '/profile', { profile: EMPTY, manual: MANUAL });
    const before = await t.profile();
    await t.call('GET', '/norm-agent');
    await t.say('everything');
    t.db.exec(
      "CREATE TRIGGER fail BEFORE UPDATE ON profiles BEGIN SELECT RAISE(ABORT, 'boom'); END",
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await t.call('POST', '/norm-agent/apply')).status).toBe(500);
    expect(await t.profile()).toEqual(before);
    expect(t.count('weighings')).toBe(0);
    expect((await t.json(t.call('GET', '/norm-agent'))).state).toBe('summary');
  });

  it('asks about restrictions and applies them with the profile', async () => {
    const t = await setup(
      scriptedModel(
        { ...ALL, extracted: { ...ALL.extracted, diet: null } },
        {
          extracted: {
            diet: { ...VEGAN, avoid: ['halal'], medical: true },
          },
          reply: 'Got it.',
        },
      ).model,
    );
    await t.call('PUT', '/profile', { profile: EMPTY, manual: null });
    await t.call('GET', '/norm-agent');
    const asked = await t.json(t.say('everything'));
    expect(asked.state).toBe('active');
    expect(asked.messages.at(-1)).toEqual({
      role: 'assistant',
      kind: 'diet_question',
    });
    const summary = await t.json(t.say('vegan, halal, no peanuts'));
    expect(summary.messages.at(-1)).toMatchObject({
      kind: 'summary',
      diet: VEGAN,
      medical: true,
    });
    expect((await t.profile()).diet).toEqual(NO_DIET);
    expect((await t.call('POST', '/norm-agent/apply')).status).toBe(200);
    const saved = await t.profile();
    expect(saved.diet).toEqual(VEGAN);
    expect(saved.profile.goal).toBe('maintain');
  });

  it('keeps restrictions changed in the profile after the dialog started', async () => {
    const t = await setup(
      scriptedModel({ ...ALL, extracted: { ...ALL.extracted, diet: null } })
        .model,
    );
    await t.call('PUT', '/profile', {
      profile: EMPTY,
      manual: null,
      diet: VEGAN,
    });
    await t.call('GET', '/norm-agent');
    const changed = { type: 'none', avoid: ['gluten_free'], custom: 'kiwi' };
    await t.call('PUT', '/profile', {
      profile: EMPTY,
      manual: null,
      diet: changed,
    });
    const summary = await t.json(t.say('everything'));
    expect(summary.messages.at(-1)).toMatchObject({
      kind: 'summary',
      diet: changed,
    });
    expect((await t.call('POST', '/norm-agent/apply')).status).toBe(200);
    expect((await t.profile()).diet).toEqual(changed);
  });

  it('cuts an over-long restriction answer and applies it', async () => {
    const t = await setup(
      scriptedModel(
        { ...ALL, extracted: { ...ALL.extracted, diet: null } },
        {
          extracted: {
            diet: {
              type: 'vegan',
              avoid: ['halal'],
              custom: 'x'.repeat(150),
              medical: true,
            },
          },
          reply: 'Got it.',
        },
      ).model,
    );
    await t.call('PUT', '/profile', { profile: EMPTY, manual: null });
    await t.call('GET', '/norm-agent');
    await t.say('everything');
    const long = { type: 'vegan', avoid: ['halal'], custom: 'x'.repeat(100) };
    const summary = await t.json(t.say('vegan, halal, many allergies'));
    expect(summary.messages.at(-1)).toMatchObject({
      kind: 'summary',
      diet: long,
      medical: true,
    });
    expect((await t.call('POST', '/norm-agent/apply')).status).toBe(200);
    expect((await t.profile()).diet).toEqual(long);
  });

  it('rechecks a stale summary deadline on apply, unless it is the saved one', async () => {
    const t = await setup(scriptedModel(ALL).model);
    await t.call('PUT', '/profile', { profile: EMPTY, manual: null });
    await t.call('GET', '/norm-agent');
    await t.say('everything');
    // A summary made days ago: its deadline is now closer than 14 days.
    const soon = addDays(serverToday(), 3);
    const draft = JSON.parse(
      t.db.prepare('SELECT draft FROM agent_drafts').pluck().get() as string,
    ) as { profile: Profile };
    Object.assign(draft.profile, {
      goal: 'gain',
      targetWeightKg: 75,
      deadline: soon,
    });
    t.db
      .prepare('UPDATE agent_drafts SET draft = ?')
      .run(JSON.stringify(draft));
    const before = await t.profile();

    const res = await t.call('POST', '/norm-agent/apply');
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: { code: 'agent_not_ready' } });
    expect(await t.profile()).toEqual(before);

    t.db.prepare('UPDATE profiles SET deadline = ?').run(soon);
    expect((await t.call('POST', '/norm-agent/apply')).status).toBe(200);
    expect((await t.profile()).profile.deadline).toBe(soon);
  });

  it('returns from the summary to the dialog on edit (AC-5.8)', async () => {
    const t = await setup(scriptedModel(ALL).model);
    await t.call('GET', '/norm-agent');
    expect((await t.call('POST', '/norm-agent/edit')).status).toBe(409);
    await t.say('everything');
    const edit = await t.json(t.call('POST', '/norm-agent/edit'));
    expect(edit.messages).toEqual([{ role: 'assistant', kind: 'edit' }]);
    expect(edit.state).toBe('active');
    expect((await t.call('POST', '/norm-agent/apply')).status).toBe(409);
  });
});

describe('DELETE /api/norm-agent, ownership', () => {
  it('clears the dialog but not the profile', async () => {
    const t = await setup(scriptedModel(ALL).model);
    await t.call('GET', '/norm-agent');
    await t.say('everything');
    const before = await t.profile();
    expect((await t.call('DELETE', '/norm-agent')).status).toBe(204);
    expect(t.count('agent_messages')).toBe(0);
    expect(t.count('agent_drafts')).toBe(0);
    expect(await t.profile()).toEqual(before);
  });

  it("never shows another user's dialog (AC-0.1)", async () => {
    const t = await setup(scriptedModel(ASK).model);
    await t.call('GET', '/norm-agent');
    await t.say('secret');
    const other = await t.signIn('b@example.com');
    const theirs = await t.json(t.call('GET', '/norm-agent', undefined, other));
    expect(theirs.messages).toEqual([
      { role: 'assistant', kind: 'opening', known: EMPTY, diet: NO_DIET },
    ]);
    expect(
      (await t.call('DELETE', '/norm-agent', undefined, other)).status,
    ).toBe(204);
    expect((await t.json(t.call('GET', '/norm-agent'))).messages).toHaveLength(
      3,
    );
  });

  it('is deleted with the user', async () => {
    const t = await setup(scriptedModel(ASK).model);
    await t.call('GET', '/norm-agent');
    await t.say('hi');
    t.db.prepare("DELETE FROM users WHERE email = 'admin@example.com'").run();
    expect(t.count('agent_messages')).toBe(0);
    expect(t.count('agent_drafts')).toBe(0);
  });
});
