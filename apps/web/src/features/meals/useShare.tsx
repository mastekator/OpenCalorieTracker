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
  type SplitStatus,
} from '@oct/shared';
import { ApiError } from '../../api/client';
import { MealNotSent } from '../../data/splits';
import { useT } from '../../i18n';
import { statusOf } from '../../ui/SplitList/SplitList';
import type { SendBlock, SendChoice } from '../../ui/SplitSheet/SplitSheet';
import { useToast } from '../../ui/Toast/Toast';
import { UNDO_MS } from '../diary/undoDelete';

/** A saved meal's offers to people (ADR-0073) and the requests about them; online only. */
export type Sharing = {
  /** The people I share dishes with, the last one shared with first. */
  people: Person[];
  /** Connected to anyone at all. */
  connected: boolean;
  /** This meal's offers, newest first. */
  splits: Split[];
  block?: SendBlock;
  /** The meal once its queue is sent; throws `MealNotSent`. */
  sent: () => Promise<Meal>;
  create: (input: Omit<SplitInput, 'mealClientId'>) => Promise<SplitResult>;
  recall: (id: number, restore: boolean) => Promise<SplitResult>;
  restore: (id: number) => Promise<SplitResult>;
  onPeople: (add: boolean) => void;
};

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
  toastKey: string;
};

type Frozen = {
  items: MealItemInput[];
  dish?: number;
  /** Set once the request went out: with `clientId` a repeat finds the first split. */
  attempt?: { choice: string; clientId: string; baseRev: number };
};

/** The server gave no answer of its own: whether the request went through is unknown. */
const unanswered = (err: unknown) =>
  !(err instanceof ApiError) ||
  err.status === 0 ||
  (err.status >= 500 && err.code !== 'photo_copy_failed');

/** Sending a part of the meal, withdrawing it and bringing the whole back (OCT-1262). */
export function useShare({
  sharing,
  saving,
  saveEdits,
  show,
  close,
  focusSplit,
  toastKey,
}: Deps) {
  const { t } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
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
  ) {
    if (!sharing || saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      await action();
    } catch (err) {
      failed(err);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const sendError = (err: unknown, name: string) => {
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
      default:
        return t('split.err.failed');
    }
  };

  const send = (
    { person, parts, mine, withPhoto }: SendChoice,
    items: MealItemInput[],
    dish?: number,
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
        const text = sendError(err, person.name);
        if (!live.current.open) return toast({ text });
        setError({
          text,
          photo: err instanceof ApiError && err.code === 'photo_copy_failed',
        });
      },
    );

  const closed = (err: unknown, split: Split) => {
    if (err instanceof MealNotSent) return t('split.restore_unsynced');
    if (unanswered(err)) return t('split.restore_no_answer');
    const { code, details } = err as ApiError;
    if (code !== 'split_closed') return t(`errors.${code}`);
    const name = split.toName ?? t('split.no_name');
    const { status, restored } = details as {
      status: SplitStatus;
      restored: boolean;
    };
    if (status === 'accepted') return t('split.accepted', { name });
    if (status === 'pending') return t('errors.split_closed');
    return t('split.closed', {
      name,
      status: t(`split.status.${restored ? 'restored' : status}`),
    });
  };

  const restore = (asked: Split) =>
    run(
      async () => {
        await saveEdits();
        const before = await sharing!.sent();
        // Answered since the toast or the question appeared.
        const split = sharing!.splits.find((s) => s.id === asked.id) ?? asked;
        const { meal } = await (statusOf(split) === 'pending'
          ? sharing!.recall(split.id, true)
          : sharing!.restore(split.id));
        if (meal) show(meal);
        focusSplit(split.id);
        toast({
          text: t(
            meal && meal.items.length > before.items.length
              ? 'split.restored_dish'
              : 'split.restored',
          ),
        });
      },
      (err) => toast({ text: closed(err, asked) }),
    );
  // «Undo» is pressed long after the render that sent: with the screen's edits and offers of now.
  const undo = useRef(restore);
  useEffect(() => {
    undo.current = restore;
  });

  /** Withdraws and leaves my part: the meal does not change, so its edits stay as they are. */
  const keepMine = (split: Split) =>
    run(
      async () => {
        await sharing!.recall(split.id, false);
        focusSplit(split.id);
        toast({ text: t('split.recalled') });
      },
      (err) => toast({ text: closed(err, split) }),
    );

  return {
    busy,
    error,
    frozen,
    send,
    restore,
    keepMine,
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
