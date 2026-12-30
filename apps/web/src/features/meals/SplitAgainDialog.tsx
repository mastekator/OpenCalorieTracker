import type { Split } from '@oct/shared';
import { useT } from '../../i18n';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { ShortName } from '../../ui/ShortName/ShortName';
import { statusOf } from '../../ui/SplitList/SplitList';
import type { SendBlock } from '../../ui/SplitSheet/SplitSheet';

/** Whose offers are not accepted, and the kcal that are in nobody's diary because of it. */
export function NotTakenBack({ splits }: { splits: Split[] }) {
  const { t, num } = useT();
  const sum = splits
    .flatMap((s) => s.given ?? [])
    .reduce((total, g) => total + g.kcal, 0);
  const kcal = t('meal.kcal', { n: num(sum) });
  const [split] = splits;
  if (!split || splits.length > 1)
    return t('split.again.many', { count: splits.length, kcal });
  const status = statusOf(split) as Exclude<
    ReturnType<typeof statusOf>,
    'pending'
  >;
  return (
    <ShortName
      text={t('split.again.one', { status: t(`split.status.${status}`), kcal })}
      name={split.toName ?? t('split.no_name')}
    />
  );
}

/** «Take back what you gave first?» before the meal or a dish is split again (OCT-1532 §1). */
export function SplitAgainDialog({
  splits,
  dish,
  restKcal,
  block,
  pending,
  onRestore,
  onRest,
  onCancel,
}: {
  /** The offers that can come back; see `relatedSplits`. */
  splits: Split[];
  /** One dish is split, not the whole meal. */
  dish: boolean;
  /** What is split if nothing comes back. */
  restKcal: number;
  /** Why the given part can't come back now. */
  block?: SendBlock;
  /** It is coming back. */
  pending: boolean;
  onRestore: () => void;
  onRest: () => void;
  onCancel: () => void;
}) {
  const { t, num } = useT();
  const reason = block && block !== 'demo' ? block : undefined;
  const common = {
    open: true,
    tone: 'primary' as const,
    title: t('split.again.title'),
    onCancel,
  };
  const rest = t('split.again.rest', {
    kcal: t('meal.kcal', { n: num(restKcal) }),
  });
  return reason ? (
    <ConfirmDialog
      {...common}
      stack
      body={
        <>
          <NotTakenBack splits={splits} />{' '}
          {t(
            reason === 'offline'
              ? 'split.again.offline'
              : `split.later.${reason}`,
          )}
        </>
      }
      confirmLabel={rest}
      onConfirm={onRest}
    />
  ) : (
    <ConfirmDialog
      {...common}
      body={
        <>
          <NotTakenBack splits={splits} /> {t('split.again.now')}
          {dish &&
            splits.some((s) => s.dishName === null) &&
            ` ${t('split.again.meal')}`}
        </>
      }
      confirmLabel={t(pending ? 'split.restoring' : 'split.again.restore')}
      onConfirm={onRestore}
      secondaryVariant="tonal"
      secondaryLabel={rest}
      onSecondary={onRest}
      pending={pending ? 'confirm' : undefined}
    />
  );
}
