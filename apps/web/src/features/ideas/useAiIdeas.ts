import {
  IDEA_MIN_KCAL,
  topProteinOf,
  type IdeaRemaining,
  type MealIdea,
  type MealIdeasRequest,
  type MealIdeasResponse,
} from '@oct/shared';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { api, ApiError } from '../../api/client';
import {
  inFridge,
  isFridgeOpen,
  useDb,
  type FrequentDish,
} from '../../data/DataContext';
import { DEMO } from '../../demo/flag';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { useAiConsent } from '../ai/AiConsent';
import { localToday } from '../diary/useToday';
import type { IdeasForm } from './IdeasSheet';
import { forMeal } from './ownIdeas';
import { readRecent, saveRecent } from './recentIdeas';

/** The last request of the AI block of «What to eat?» (ADR-0054 §3, OCT-783 D–F); the ideas are apart. */
export type AiIdeas =
  /** Nothing to show: not asked yet. */
  | { state: 'idle' }
  /** The demo has no AI: not asked, the sheet points to an own copy (OCT-882). */
  | { state: 'demo' }
  | { state: 'busy' }
  /** `added`: how many ideas the answer brought; none after «Back» from a draft. */
  | { state: 'ok'; added?: number }
  /** Fewer than IDEA_MIN_KCAL left: not asked, the server would refuse. */
  | { state: 'low' }
  | { state: 'offline' }
  /** «Not now» in the consent sheet: nothing was sent. */
  | { state: 'declined' }
  /** `empty`: no idea fits, or no new one; `fridge_closed`: no longer open to the user; otherwise an ApiError code. */
  | { state: 'error'; code: string };

// The server validates the ideas; the client only needs the shape.
const responseSchema = z.custom<MealIdeasResponse>((v) =>
  Array.isArray((v as MealIdeasResponse | null)?.ideas),
);
/** Server limits of the request (mealIdeasRequestSchema). */
const HISTORY_MAX = 20;
/** With more ideas shown than this, no «More ideas»: the request takes no more names. */
export const EXCLUDE_MAX = 12;
/** Most ideas in the list; the model may return more than asked. */
const IDEAS_MAX = 15;
const NAME_MAX = 80;

/** What the ideas were asked with; `left` only when it went into the request. */
type Sent = { form: IdeasForm; left?: IdeaRemaining };
type Kept = { ai: AiIdeas; ideas: MealIdea[]; sent: Sent | null };
// The ideas a draft left from: «Back» shows them again instead of asking (ADR-0054 §4).
let kept: Kept | null = null;
/** A new sheet: the ideas a draft left from are gone. */
export const forgetIdeas = () => {
  kept = null;
};

const sameForm = (a: IdeasForm, b: IdeasForm) =>
  a.mealType === b.mealType &&
  a.fridge === b.fridge &&
  (!a.fridge || a.whose === b.whose) &&
  a.rest === b.rest &&
  a.wish.trim() === b.wish.trim() &&
  [...a.chips].sort().join() === [...b.chips].sort().join();

/** Compared as shown, in whole numbers. */
const sameLeft = (a: IdeaRemaining, b: IdeaRemaining) =>
  (['kcal', 'proteinG', 'fatG', 'carbsG'] as const).every(
    (k) => Math.round(a[k] ?? -1) === Math.round(b[k] ?? -1),
  );

/** Without «Fit today's budget» the fridge alone is the input (ADR-0055 §5). */
const usesLeft = (f: IdeasForm) => f.rest || !f.fridge;
/** No norm (from the Kitchen) counts as nothing left: the fridge chip can't be turned off then. */
const tooLow = (f: IdeasForm, left: IdeaRemaining | undefined) =>
  usesLeft(f) && (!left || left.kcal < IDEA_MIN_KCAL);

const keyOf = (name: string) => name.slice(0, NAME_MAX).trim().toLowerCase();

/** New ideas go under the shown ones: no repeated name, one dish of the wish, one «Most protein». */
function append(shown: MealIdea[], batch: MealIdea[]): MealIdea[] {
  const names = new Set(shown.map((i) => keyOf(i.name)));
  let named = shown.some((i) => i.named);
  const added = batch.filter((i) => {
    const key = keyOf(i.name);
    // A second `named` is the same dish under a slightly different name.
    if (names.has(key) || (i.named && named)) return false;
    names.add(key);
    named ||= !!i.named;
    return true;
  });
  const list = [...shown, ...added].slice(0, IDEAS_MAX);
  const top = topProteinOf(list);
  return list.map((i) => ({ ...i, topProtein: i === top }));
}

/**
 * Asks the AI once `open` (with what it needs loaded); closing cancels the request and drops
 * the ideas. `stale`: the form or what is left changed since the ideas were asked for, «Update
 * ideas» asks again. `remaining`: undefined also while it loads.
 */
export function useAiIdeas(
  open: boolean,
  form: IdeasForm,
  remaining: IdeaRemaining | undefined,
  history: readonly FrequentDish[] | undefined,
) {
  const db = useDb();
  const withConsent = useAiConsent();
  const online = useOnline();
  const [ai, setAi] = useState<AiIdeas>(() => kept?.ai ?? { state: 'idle' });
  const [ideas, setIdeas] = useState<MealIdea[]>(() => kept?.ideas ?? []);
  const [sent, setSent] = useState<Sent | null>(() => kept?.sent ?? null);
  const ctrl = useRef<AbortController | null>(null);

  /** `shown`: the ideas to add to; none starts the list over. */
  const run = (f: IdeasForm, shown: MealIdea[] = [], left = remaining) => {
    // A demo request would pop «Not in the demo» over the sheet.
    if (DEMO) return setAi({ state: 'demo' });
    ctrl.current?.abort();
    const rest = usesLeft(f);
    setIdeas(shown);
    setSent({ form: f, ...(rest && { left }) });
    if (tooLow(f, left)) return setAi({ state: 'low' });
    if (!online) return setAi({ state: 'offline' });
    const c = (ctrl.current = new AbortController());
    const wish = f.wish.trim();
    const person = typeof f.whose === 'number' ? f.whose : undefined;
    const body: MealIdeasRequest = {
      ...(rest && left && { remaining: left }),
      ...(f.fridge && {
        fromFridge: person === undefined ? (true as const) : { person },
      }),
      mealType: f.mealType,
      chips: f.chips,
      ...(wish && { wish }),
      history: [
        ...new Set(
          forMeal(history ?? [], f.mealType).map((d) =>
            d.name.slice(0, NAME_MAX),
          ),
        ),
      ].slice(0, HISTORY_MAX),
      exclude: shown.map((i) => i.name.slice(0, NAME_MAX)).slice(-EXCLUDE_MAX),
    };
    setAi({ state: 'busy' });
    withConsent(f.fridge ? 'fridge' : 'ideas', async () => {
      const recent = await readRecent(db, f.mealType, localToday());
      // Closed while the database was read: nothing goes out.
      c.signal.throwIfAborted();
      const ask = () =>
        api('/api/ai/meal-ideas', responseSchema, {
          method: 'POST',
          body: { ...body, ...(recent.length && { recent }) },
          signal: c.signal,
        });
      if (!f.fridge || person === undefined) return ask();
      const answer = await inFridge(db, person, ask);
      // Closed while the AI was thinking: its ideas are not shown.
      if (!(await isFridgeOpen(db, person)))
        throw new ApiError(404, 'not_found');
      return answer;
    }).then(
      ({ ideas: batch }) => {
        if (c.signal.aborted) return;
        const next = append(shown, batch);
        const added = next.length - shown.length;
        setIdeas(next);
        if (added)
          void saveRecent(
            db,
            next.slice(shown.length),
            f.mealType,
            localToday(),
          );
        setAi(
          added ? { state: 'ok', added } : { state: 'error', code: 'empty' },
        );
      },
      (err: unknown) => {
        if (c.signal.aborted) return;
        const code = err instanceof ApiError ? err.code : 'internal';
        setAi(
          code === 'ai_consent_required'
            ? { state: 'declined' }
            : {
                state: 'error',
                code:
                  f.fridge && person !== undefined && code === 'not_found'
                    ? 'fridge_closed'
                    : code,
              },
        );
      },
    );
  };

  useEffect(() => {
    if (!open) return;
    if (kept) kept = null;
    else run(form);
    return () => {
      ctrl.current?.abort();
      setIdeas([]);
      setAi({ state: 'idle' });
      setSent(null);
    };
    // Once per opening: later form edits wait for «Update ideas».
  }, [open]);

  /** New ideas under the shown ones, for the same form and the same rest. */
  const more = () => run(sent?.form ?? form, ideas, sent?.left);

  return {
    ai,
    ideas,
    /** The form of the ideas shown; `form` may have changed since. */
    asked: sent?.form,
    stale:
      !!sent &&
      // With no ideas: only once the request is over, and if a new one can be sent.
      (ideas.length > 0 || (ai.state !== 'busy' && !tooLow(form, remaining))) &&
      (!sameForm(sent.form, form) ||
        (!!sent.left && !!remaining && !sameLeft(sent.left, remaining))),
    /** Before leaving for a draft: the same ideas when the sheet comes back. */
    keep: () => {
      // Leaving cancels the request: with no ideas yet the sheet asks again.
      if (ai.state === 'busy' && !ideas.length) kept = null;
      else
        kept = {
          ai: ai.state === 'busy' || ai.state === 'ok' ? { state: 'ok' } : ai,
          ideas,
          sent,
        };
    },
    /** Again after an error or offline; adds to the ideas already shown. */
    retry: () => (ideas.length ? more() : run(form)),
    more,
    /** The edited form, from scratch; `next`: a chip just switched, before `form` catches up. */
    update: (next = form) => run(next),
  };
}
