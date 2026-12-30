import { useEffect, useRef, useState, type RefObject } from 'react';
import { Check } from 'lucide-react';
import {
  uuid,
  type Meal,
  type MealItemInput,
  type Person,
  type Split,
  type SplitInput,
  type SplitResult,
} from '@oct/shared';
import { ApiError } from '../../api/client';
import { MealNotSent } from '../../data/splits';
import { useT } from '../../i18n';
import type { SplitPending } from '../../ui/SplitList/SplitList';
import type { SendBlock, SendChoice } from '../../ui/SplitSheet/SplitSheet';
import { useToast } from '../../ui/Toast/Toast';
import { UNDO_MS } from '../diary/undoDelete';
import {
  refusalText,
  restoreWhole,
  unanswered,
  type splitActions,
} from './splitActions';

/** A saved meal's offers to people (ADR-0073) and the requests about them; online only. */
export type Sharing = {
  /** The people I share dishes with, the last one shared with first. */
  people: Person[];
  /** Connected to anyone at all. */
  connected: boolean;
  /** Who the meal came from would be in `people`, but is left out. */
  notListed?: boolean;
  /** This meal's offers, newest first. */
  splits: Split[];
  block?: SendBlock;
  create: (input: Omit<SplitInput, 'mealClientId'>) => Promise<SplitResult>;
  onPeople: (add: boolean) => void;
} & ReturnType<typeof splitActions>;

type Deps = {
  sharing?: Sharing;
  /** One change of the meal at a time, with «Save» and «Keep my share». */
  saving: RefObject<boolean>;
  /** Saves the screen's edits, if any, and stays on it. */
  saveEdits: () => Promise<void>;
  /** The meal as stored, at once: before a toast, which would land in the closing sheet. */
  show: (meal: Meal) => void;
  /** Closes the sheet and moves the focus back to where it was opened. */
  close: (meal: Meal | null) => void;
  focusSplit: (id: number) => void;
  /** Where focus goes once a row is removed; `ids` are the other rows, the nearest first. */
  focusAfter: (ids: number[]) => void;
  toastKey: string;
};

type Frozen = {
  items: MealItemInput[];
  dish?: SplitInput['dish'];
  /** Set once the request went out: with `clientId` a repeat finds the first split. */
  attempt?: { choice: string; clientId: string; baseRev: number };
};

/** Sending a part of the meal, withdrawing it and bringing the whole back (OCT-1262). */
export function useShare({
  sharing,
  saving,
  saveEdits,
  show,
  close,
  focusSplit,
  focusAfter,
  toastKey,
}: Deps) {
  const { t } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<SplitPending>();
  const [error, setError] = useState<{ text: string; photo: boolean } | null>(
    null,
  );
  // From «Send» until it is clear what happened: a sync may bring the meal already split, and its
  // share must not be shared again.
  const [frozen, setFrozen] = useState<Frozen | null>(null);
  const live = useRef({ open: false });

  async function run(
    action: () => Promise<void>,
    failed: (err: unknown) => void,
    row?: SplitPending,
  ) {
    if (!sharing || saving.current) return;
    saving.current = true;
    setBusy(true);
    setPending(row);
    try {
      await action();
    } catch (err) {
      failed(err);
    } finally {
      saving.current = false;
      setBusy(false);
      setPending(undefined);
    }
  }

  const sendError = (err: unknown, name: string, dish: SplitInput['dish']) => {
    if (err instanceof MealNotSent) return t('split.err.unsynced');
    if (unanswered(err)) return t('split.err.no_answer');
    switch ((err as ApiError).code) {
      case 'photo_copy_failed':
        return t('split.err.photo');
      case 'split_limit':
        return t('split.err.limit', { name });
      case 'split_not_allowed':
        return t('split.err.access');
      case 'edit_conflict':
        return t('split.err.changed');
      case 'split_too_small':
        return t('errors.split_too_small');
      case 'validation_failed':
        // A server before ADR-0084 knows only a row or the whole meal.
        return t(
          typeof dish === 'object'
            ? 'split.err.whole_dish'
            : 'split.err.failed',
        );
      default:
        return t('split.err.failed');
    }
  };

  const send = (
    { person, parts, mine, withPhoto }: SendChoice,
    items: MealItemInput[],
    dish?: SplitInput['dish'],
  ) =>
    run(
      async () => {
        setError(null);
        const at = frozen ?? { items, dish };
        setFrozen(at);
        const choice = JSON.stringify([person.id, parts, mine, withPhoto]);
        let { attempt } = at;
        if (!attempt) {
          await saveEdits();
          const { editRev = 0 } = await sharing!.sent();
          attempt = { choice, clientId: uuid(), baseRev: editRev };
        } else if (attempt.choice !== choice)
          // The old revision stays: had the first request gone through, this one is a conflict.
          attempt = { ...attempt, choice, clientId: uuid() };
        setFrozen({ ...at, attempt });
        const { split, meal } = await sharing!.create({
          clientId: attempt.clientId,
          personId: person.id,
          baseRev: attempt.baseRev,
          ...(at.dish !== undefined && { dish: at.dish }),
          parts,
          mine,
          withPhoto,
        });
        setFrozen(null);
        close(meal);
        toast({
          text: t('split.sent', { name: person.name }),
          icon: <Check />,
          key: toastKey,
          ms: UNDO_MS,
          action: {
            label: t('common.undo'),
            onClick: () => void undo.current(split),
          },
        });
      },
      (err) => {
        // The numbers on the screen are the fresh ones from here on.
        if (
          err instanceof MealNotSent ||
          (err instanceof ApiError && err.code === 'edit_conflict')
        )
          setFrozen(null);
        const text = sendError(err, person.name, dish);
        if (!live.current.open) return toast({ text });
        setError({
          text,
          photo: err instanceof ApiError && err.code === 'photo_copy_failed',
        });
      },
    );

  const restore = (asked: Split) =>
    run(
      async () => {
        await saveEdits();
        // Answered since the toast or the question appeared.
        const split = sharing!.splits.find((s) => s.id === asked.id) ?? asked;
        const { meal, done } = await restoreWhole(sharing!, split);
        if (meal) show(meal);
        focusSplit(split.id);
        toast({ text: t(done) });
      },
      (err) => toast({ text: refusalText(t, err, asked) }),
      { id: asked.id, action: 'restore' },
    );
  // «Undo» is pressed long after the render that sent: with the screen's edits and offers of now.
  const undo = useRef(restore);
  useEffect(() => {
    undo.current = restore;
  });

  /**
   * Takes the offers back before a new split. `closeAsk` shows the meal and closes the question:
   * before a toast, which would land in it. Resolves with whether a row was added for what came
   * back; undefined when nothing did.
   */
  const restoreAll = async (
    asked: Split[],
    closeAsk: (meal: Meal | null) => void,
  ) => {
    let added: boolean | undefined;
    await run(
      async () => {
        await saveEdits();
        const before = await sharing!.sent();
        const { meal } = await sharing!.restoreAll(asked.map((s) => s.id));
        closeAsk(meal);
        added = !!meal && meal.items.length > before.items.length;
      },
      (err) => {
        closeAsk(null);
        toast({
          text: refusalText(t, err, asked.length > 1 ? undefined : asked[0]),
        });
      },
    );
    return added;
  };

  /** Withdraws and leaves my part: the meal does not change, so its edits stay as they are. */
  const keepMine = (split: Split) =>
    run(
      async () => {
        await sharing!.recall(split.id, false);
        focusSplit(split.id);
        toast({ text: t('split.recalled') });
      },
      (err) => toast({ text: refusalText(t, err, split) }),
    );

  /** Removes the row. `closeAsk` closes the question: before a toast, which would land in it. */
  const hide = async (
    split: Split,
    takeBack: boolean,
    closeAsk: () => void,
  ) => {
    const { splits } = sharing!;
    // Before the request: a sync may drop the row ahead of the answer.
    const at = splits.findIndex((s) => s.id === split.id);
    const near = [...splits.slice(at + 1), ...splits.slice(0, at).reverse()];
    let removed = false;
    await run(
      async () => {
        let done: 'split.hidden' | 'split.restored' | 'split.restored_dish' =
          'split.hidden';
        if (takeBack) {
          await saveEdits();
          const back = await restoreWhole(sharing!, split, true);
          if (back.meal) show(back.meal);
          done = back.done;
        } else await sharing!.hide(split.id, false);
        removed = true;
        closeAsk();
        toast({ text: t(done) });
      },
      (err) => {
        closeAsk();
        focusSplit(split.id);
        toast({ text: refusalText(t, err, split) });
      },
      { id: split.id, action: takeBack ? 'restore' : 'hide' },
    );
    // «Split» takes the focus only once the request is over.
    if (removed) focusAfter(near.map((s) => s.id));
  };

  return {
    busy,
    /** The row, if any, whose button started the request. */
    pending,
    error,
    frozen,
    send,
    restore,
    restoreAll,
    keepMine,
    hide,
    /** The sheet opened or closed: a closed one forgets the last try. */
    setOpen(open: boolean) {
      live.current.open = open;
      setError(null);
      setFrozen(null);
    },
    /** The meal changed since the last try: the numbers on the sheet are old. */
    changed() {
      setFrozen(null);
      setError({ text: t('split.err.changed'), photo: false });
    },
  };
}
