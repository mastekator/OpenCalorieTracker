import {
  dishNames,
  mealIllustration,
  wholeDishes,
  type Meal,
  type Split,
} from '@oct/shared';
import { useState } from 'react';
import {
  ChartPie,
  CircleAlert,
  CloudOff,
  GitCompare,
  Moon,
  Trash2,
} from 'lucide-react';
import { useMealSplits, useMealStatus } from '../../data/DataContext';
import { useT } from '../../i18n';
import { Badge } from '../../ui/Badge/Badge';
import { DishIllustration } from '../../ui/DishIllustration/DishIllustration';
import { LOOK, statusOf } from '../../ui/SplitList/SplitList';
import { useSwipeDelete } from '../../ui/useSwipeDelete';
import { useExpiry } from '../people/useExpiry';
import { useConflictSheet } from './conflicts';
import { isLate, localClock } from './mealTime';
import './MealRow.css';
import { usePhotoSrc } from '../../data/thumbs';

type Props = {
  meal: Meal;
  /** Opens the meal for editing (screen 4). */
  onOpen: () => void;
  /** Phone: swipe left reveals «Delete», a full swipe deletes; desktop: a trash button (OCT-19 6.3, D.2). */
  onDelete?: () => void;
  /** Just saved: the row flashes accent-soft once (OCT-16 A.6). */
  highlight?: boolean;
};

/** Offers still waiting or ended without an answer the sender has closed; the same twice is one badge. */
function badgesOf(splits: Split[], noName: string) {
  const badges = new Map<
    string,
    { name: string; status: 'pending' | 'declined' | 'expired' }
  >();
  for (const s of splits) {
    const status = statusOf(s);
    if (
      status === 'pending' ||
      (!s.seen && (status === 'declined' || status === 'expired'))
    ) {
      const name = s.toName ?? noName;
      badges.set(`${status} ${name}`, { name, status });
    }
  }
  return [...badges.values()];
}

/** A meal in a `List` on Today / Diary: thumbnail, type, time, dishes, kcal. */
export function MealRow({ meal, onOpen, onDelete, highlight }: Props) {
  const { t, num, locale } = useT();
  // A preview that fails to load (offline, not cached) falls back to the illustration.
  const [broken, setBroken] = useState(false);
  const src = usePhotoSrc(meal.photo?.id, 'preview');
  const { offset, dragging, remove, bind, confirm } = useSwipeDelete(onDelete);
  const status = useMealStatus(meal.clientId);
  const queued = status !== undefined && status !== 'synced';
  const splits = useMealSplits(meal.clientId);
  useExpiry(splits);
  const shared = badgesOf(splits ?? [], t('split.no_name'));
  const conflicts = useConflictSheet();
  // Waiting for a version choice: the tap opens the choice, not the editor (OCT-157 1.1).
  const choose = conflicts?.ids.has(meal.clientId);
  const type = t(`meal.type.${meal.mealType}`);
  const time = new Intl.DateTimeFormat(locale, {
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(localClock(meal));
  return (
    <li
      className={`list__item meal-row${highlight ? ' meal-row--new' : ''}${dragging ? ' meal-row--dragging' : ''}${offset ? ' meal-row--shifted' : ''}`}
      {...bind}
    >
      <button
        type="button"
        className="list-row list-row--interactive meal-row__open"
        onClick={choose ? () => conflicts!.open(meal.clientId) : onOpen}
      >
        {src && !broken ? (
          <img
            className="meal-row__thumb"
            src={src}
            alt=""
            loading="lazy"
            onError={() => setBroken(true)}
          />
        ) : (
          <DishIllustration
            id={mealIllustration(wholeDishes(meal.items))}
            size="var(--meal-thumb-size)"
          />
        )}
        <span className="meal-row__main">
          <span className="meal-row__title">
            <span className="meal-row__type">{type}</span>
            <span className="meal-row__time">{time}</span>
          </span>
          <span className="meal-row__dishes">
            {dishNames(meal.items).join(', ')}
          </span>
          {(queued || shared.length > 0 || meal.from || isLate(meal)) && (
            <span className="meal-row__badges">
              {status === 'pending' && (
                <Badge>
                  <CloudOff aria-hidden="true" />
                  {t('meal.status.pending')}
                </Badge>
              )}
              {status === 'conflict' && (
                <Badge tone="warn">
                  <GitCompare aria-hidden="true" />
                  {t('meal.status.conflict')}
                </Badge>
              )}
              {status === 'error' && (
                <Badge tone="err">
                  <CircleAlert aria-hidden="true" />
                  {t('meal.status.error')}
                </Badge>
              )}
              {shared.map(({ name, status }) => {
                const { icon: Icon, tone } = LOOK[status];
                return (
                  <Badge key={`${status} ${name}`} tone={tone}>
                    <Icon aria-hidden="true" />
                    <span className="meal-row__split">
                      <span className="meal-row__split-name">{name}:</span>{' '}
                      {t(`split.badge.${status}`)}
                    </span>
                  </Badge>
                );
              })}
              {meal.from && (
                <Badge>
                  <ChartPie aria-hidden="true" />
                  {meal.from.name === null ? (
                    // Not a name: wraps whole instead of being cut (OCT-1541).
                    <span className="meal-row__no-name">
                      {t('split.from.badge_no_name')}
                    </span>
                  ) : (
                    <span className="meal-row__split-name">
                      {t('split.from.badge', { name: meal.from.name })}
                    </span>
                  )}
                </Badge>
              )}
              {isLate(meal) && (
                <Badge>
                  <Moon aria-hidden="true" />
                  {t('meal.status.late')}
                </Badge>
              )}
            </span>
          )}
        </span>
        <span className="meal-row__kcal">
          {t('meal.kcal', { n: num(meal.kcal) })}
        </span>
      </button>
      {onDelete && (
        // Always in the DOM: VoiceOver and the keyboard reach it without a swipe.
        <button
          ref={remove}
          type="button"
          className="meal-row__delete"
          aria-label={t('meal.delete', { meal: type })}
          onClick={confirm}
        >
          <Trash2 aria-hidden="true" />
          <span className="meal-row__delete-text">{t('diary.delete')}</span>
        </button>
      )}
    </li>
  );
}
