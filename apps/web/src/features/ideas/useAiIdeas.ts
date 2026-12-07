import {
  IDEA_MIN_KCAL,
  type IdeaRemaining,
  type MealIdea,
  type MealIdeasRequest,
  type MealIdeasResponse,
} from '@oct/shared';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { api, ApiError } from '../../api/client';
import { DEMO } from '../../demo/flag';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { useAiConsent } from '../ai/AiConsent';
import type { IdeasForm } from './IdeasSheet';

/** The AI block of «What to eat?» (ADR-0054 §3, OCT-783 D–F). */
export type AiIdeas =
  /** Nothing to show: not asked yet. */
  | { state: 'idle' }
  /** The demo has no AI: not asked, the sheet points to an own copy (OCT-882). */
  | { state: 'demo' }
  | { state: 'busy' }
  | { state: 'ok'; ideas: MealIdea[] }
  /** Fewer than IDEA_MIN_KCAL left: not asked, the server would refuse. */
  | { state: 'low' }
  | { state: 'offline' }
  /** «Not now» in the consent sheet: nothing was sent. */
  | { state: 'declined' }
  /** `empty`: no idea fits; otherwise an ApiError code. */
  | { state: 'error'; code: string };

// The server validates the ideas; the client only needs the shape.
const responseSchema = z.custom<MealIdeasResponse>((v) =>
  Array.isArray((v as MealIdeasResponse | null)?.ideas),
);
/** Server limits of the request (mealIdeasRequestSchema). */
const HISTORY_MAX = 20;
const EXCLUDE_MAX = 12;
const NAME_MAX = 80;

type Kept = {
  ai: AiIdeas;
  sent: IdeasForm | null;
  shown: string[];
  last: string[];
};
// The ideas a draft left from: «Back» shows them again instead of asking (ADR-0054 §4).
let kept: Kept | null = null;
/** A new sheet: the ideas a draft left from are gone. */
export const forgetIdeas = () => {
  kept = null;
};

const sameForm = (a: IdeasForm, b: IdeasForm) =>
  a.mealType === b.mealType &&
  a.fridge === b.fridge &&
  a.rest === b.rest &&
  a.wish.trim() === b.wish.trim() &&
  [...a.chips].sort().join() === [...b.chips].sort().join();

/**
 * Asks the AI once `open` (with what it needs loaded); closing cancels the request and drops
 * the ideas. `stale`: the form changed since the ideas came, «Update ideas» asks again.
 */
export function useAiIdeas(
  open: boolean,
  form: IdeasForm,
  remaining: IdeaRemaining | undefined,
  history: readonly { name: string }[] | undefined,
) {
  const withConsent = useAiConsent();
  const online = useOnline();
  const [ai, setAi] = useState<AiIdeas>(() => kept?.ai ?? { state: 'idle' });
  const [sent, setSent] = useState<IdeasForm | null>(() => kept?.sent ?? null);
  const ctrl = useRef<AbortController | null>(null);
  // Every name shown in this sheet: «More ideas» never repeats one.
  const shown = useRef<string[]>(kept?.shown ?? []);
  const last = useRef<string[]>(kept?.last ?? []);

  const run = (f: IdeasForm, exclude: string[]) => {
    // A demo request would pop «Not in the demo» over the sheet.
    if (DEMO) return setAi({ state: 'demo' });
    ctrl.current?.abort();
    setSent(f);
    last.current = exclude;
    // Without «Fit today's budget» the fridge alone is the input (ADR-0055 §5).
    const rest = f.rest || !f.fridge;
    // No norm (from the Kitchen) counts as nothing left: the fridge chip can't be turned off then.
    if (rest && (!remaining || remaining.kcal < IDEA_MIN_KCAL))
      return setAi({ state: 'low' });
    if (!online) return setAi({ state: 'offline' });
    const c = (ctrl.current = new AbortController());
    const wish = f.wish.trim();
    const body: MealIdeasRequest = {
      ...(rest && remaining && { remaining }),
      ...(f.fridge && { fromFridge: true as const }),
      mealType: f.mealType,
      chips: f.chips,
      ...(wish && { wish }),
      history: [
        ...new Set((history ?? []).map((d) => d.name.slice(0, NAME_MAX))),
      ].slice(0, HISTORY_MAX),
      exclude: exclude.slice(-EXCLUDE_MAX),
    };
    setAi({ state: 'busy' });
    withConsent(f.fridge ? 'fridge' : 'ideas', () =>
      api('/api/ai/meal-ideas', responseSchema, {
        method: 'POST',
        body,
        signal: c.signal,
      }),
    ).then(
      ({ ideas }) => {
        if (c.signal.aborted) return;
        shown.current.push(...ideas.map((i) => i.name.slice(0, NAME_MAX)));
        setAi(
          ideas.length
            ? { state: 'ok', ideas }
            : { state: 'error', code: 'empty' },
        );
      },
      (err: unknown) => {
        if (c.signal.aborted) return;
        const code = err instanceof ApiError ? err.code : 'internal';
        setAi(
          code === 'ai_consent_required'
            ? { state: 'declined' }
            : { state: 'error', code },
        );
      },
    );
  };

  useEffect(() => {
    if (!open) return;
    if (kept) kept = null;
    else run(form, []);
    return () => {
      ctrl.current?.abort();
      shown.current = [];
      setAi({ state: 'idle' });
      setSent(null);
    };
    // Once per opening: later form edits wait for «Update ideas».
  }, [open]);

  return {
    ai,
    stale: ai.state === 'ok' && !!sent && !sameForm(sent, form),
    /** Before leaving for a draft: the same ideas when the sheet comes back. */
    keep: () => {
      kept = { ai, sent, shown: shown.current, last: last.current };
    },
    /** Same request again, after an error or offline. */
    retry: () => run(form, last.current),
    /** New ideas, none of the shown ones. */
    more: () => run(sent ?? form, [...shown.current]),
    /** The edited form, from scratch; `next`: a chip just switched, before `form` catches up. */
    update: (next = form) => {
      shown.current = [];
      run(next, []);
    },
  };
}
