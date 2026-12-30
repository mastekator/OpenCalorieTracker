import { useId } from 'react';
import {
  Check,
  CircleX,
  Clock,
  Hourglass,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import type { MealType, Split, SplitStatus } from '@oct/shared';
import { useT } from '../../i18n';
import { SEP } from '../../i18n/translate';
import { Badge } from '../Badge/Badge';
import { Button } from '../Button/Button';
import { PersonMark } from '../PersonMark/PersonMark';
import type { SendBlock } from '../SplitSheet/SplitSheet';
import '../List/List.css';
import './SplitList.css';

const DAY_MS = 86_400_000;

/** As the sender sees it: past its time an offer has expired, marked by the server or not. */
export const statusOf = (split: Split): SplitStatus | 'restored' =>
  split.restored
    ? 'restored'
    : split.status === 'pending' && Date.parse(split.expiresAt) <= Date.now()
      ? 'expired'
      : split.status;

export const LOOK: Record<
  ReturnType<typeof statusOf>,
  { icon: LucideIcon; tone?: 'ok' | 'warn' }
> = {
  pending: { icon: Clock },
  accepted: { icon: Check, tone: 'ok' },
  declined: { icon: CircleX, tone: 'warn' },
  expired: { icon: Hourglass, tone: 'warn' },
  recalled: { icon: Undo2 },
  canceled: { icon: Undo2 },
  restored: { icon: Check },
};

/** The request a row's button started. */
export type SplitPending = { id: number; action: 'restore' | 'hide' };

type Props = {
  /** Newest first. */
  splits: Split[];
  mealType: MealType;
  /** The entry describes the whole again: there is nothing to take back into it. */
  whole?: boolean;
  /** Offline nothing can be changed; an unsent entry only cannot take the given part back. */
  block?: SendBlock;
  /** The screen cannot save now: an invalid weight, or the AI is at work. */
  disabled?: boolean;
  pending?: SplitPending;
  onRecall: (split: Split) => void;
  onRestore: (split: Split) => void;
  onHide: (split: Split) => void;
};

/** «Shared» in a meal (OCT-1221 §3): who was offered a part of what, and what became of it. */
export function SplitList({
  splits,
  mealType,
  whole = false,
  block,
  disabled,
  pending,
  onRecall,
  onRestore,
  onHide,
}: Props) {
  const { t } = useT();
  const id = useId();
  const reason = block === 'demo' ? undefined : block;
  let blocked = false;
  const rows = splits.map((split) => {
    const status = statusOf(split);
    const acts = (
      status === 'pending'
        ? ['recall']
        : [
            !(whole || split.whole) &&
              !['accepted', 'restored'].includes(status) &&
              'restore',
            // An older server cannot remove a row (ADR-0093 §5).
            split.given && 'hide',
          ]
    ).filter((a) => !!a) as ('recall' | 'restore' | 'hide')[];
    const shown = acts.filter(
      (a) => !reason || (reason !== 'offline' && a !== 'restore'),
    );
    blocked ||= shown.length < acts.length;
    return { split, status, shown };
  });
  const run = { recall: onRecall, restore: onRestore, hide: onHide };
  return (
    <section className="list">
      <h2 className="list__title">{t('split.shared')}</h2>
      <ul className="list__rows">
        {rows.map(({ split: s, status, shown }) => {
          const { icon: Icon, tone } = LOOK[status];
          const name = s.toName ?? t('split.no_name');
          const waiting = status === 'pending';
          return (
            <li
              key={s.id}
              className="split-list__item"
              data-split={s.id}
              tabIndex={-1}
            >
              <PersonMark name={name} />
              <div className="split-list__main">
                <p className="split-list__name">{name}</p>
                <p className="split-list__note">
                  {s.dishName === null
                    ? t(`split.whole.${mealType}`)
                    : s.dishName || t('quick.untitled')}
                  {SEP}
                  {t('split.gave', { n: s.parts - s.mine, total: s.parts })}
                </p>
                <Badge tone={tone}>
                  <Icon aria-hidden="true" />
                  <span id={`${id}-${s.id}`}>
                    {waiting
                      ? t('split.status.waiting', {
                          count: Math.ceil(
                            (Date.parse(s.expiresAt) - Date.now()) / DAY_MS,
                          ),
                        })
                      : t(`split.status.${status}`)}
                  </span>
                </Badge>
                {shown.length > 0 && (
                  <div className="split-list__acts">
                    {shown.map((a) => {
                      const loading =
                        pending?.id === s.id &&
                        (whole ||
                          s.whole ||
                          (pending.action === 'hide') === (a === 'hide'));
                      const label = t(
                        loading
                          ? a === 'hide'
                            ? 'split.hiding'
                            : 'split.restoring'
                          : `split.${a}`,
                      );
                      return (
                        <Button
                          key={a}
                          small
                          variant="plain"
                          loading={loading}
                          disabled={disabled && !loading}
                          aria-label={`${label}: ${name}`}
                          aria-describedby={`${id}-${s.id}`}
                          onClick={() => run[a](s)}
                        >
                          {label}
                        </Button>
                      );
                    })}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {reason && blocked && (
        <p className="list__footer">{t(`split.later.${reason}`)}</p>
      )}
    </section>
  );
}
