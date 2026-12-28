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

type Props = {
  /** Newest first. */
  splits: Split[];
  mealType: MealType;
  /** Offline nothing can be changed; an unsent entry keeps «Withdraw», which may leave it as it is. */
  block?: SendBlock;
  /** The screen cannot save now: an invalid weight, or the AI is at work. */
  disabled?: boolean;
  onRecall: (split: Split) => void;
  onRestore: (split: Split) => void;
};

/** «Shared» in a meal (OCT-1221 §3): who was offered a part of what, and what became of it. */
export function SplitList({
  splits,
  mealType,
  block,
  disabled,
  onRecall,
  onRestore,
}: Props) {
  const { t } = useT();
  return (
    <section className="list">
      <h2 className="list__title">{t('split.shared')}</h2>
      <ul className="list__rows">
        {splits.map((s) => {
          const status = statusOf(s);
          const { icon: Icon, tone } = LOOK[status];
          const name = s.toName ?? t('split.no_name');
          const waiting = status === 'pending';
          const open = waiting || !['accepted', 'restored'].includes(status);
          const off = block === 'offline' || (block && !waiting);
          const action = t(waiting ? 'split.recall' : 'split.restore');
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
                  <span>
                    {waiting
                      ? t('split.status.waiting', {
                          count: Math.ceil(
                            (Date.parse(s.expiresAt) - Date.now()) / DAY_MS,
                          ),
                        })
                      : t(`split.status.${status}`)}
                  </span>
                </Badge>
                {open &&
                  (off && block !== 'demo' ? (
                    <p className="split-list__note">
                      {t(`split.later.${block}`)}
                    </p>
                  ) : (
                    <Button
                      small
                      variant="plain"
                      disabled={disabled}
                      aria-label={`${action}: ${name}`}
                      onClick={() => (waiting ? onRecall : onRestore)(s)}
                    >
                      {action}
                    </Button>
                  ))}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
