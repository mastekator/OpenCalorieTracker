import {
  diffMeals,
  groupDishes,
  mealIllustration,
  wholeDishes,
  type DishGroup,
  type Meal,
  type Units,
} from '@oct/shared';
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { localClock } from '../../features/diary/mealTime';
import { useT } from '../../i18n';
import { Banner } from '../Banner/Banner';
import { DishIllustration } from '../DishIllustration/DishIllustration';
import { Sheet } from '../Sheet/Sheet';
import { VersionCard, type VersionRow } from '../VersionCard/VersionCard';
import { useWeight } from '../weightUnits';
import './ConflictSheet.css';
import { usePhotoSrc } from '../../data/thumbs';
import { SEP } from '../../i18n/translate';

export type Side = 'this' | 'other';

type Props = {
  /** The local version and when it was edited here. */
  mine: Meal;
  editedAt?: number;
  /** The server's version from the 409. */
  theirs?: Meal;
  /** Deleted there instead (3.1): `this` restores mine, `other` deletes it. */
  deletedAt?: number;
  /** Theirs changed while the screen was open, or a choice came back `stale` (2.4). */
  updated?: boolean;
  /** «1 of 3» when several meals wait. */
  progress?: { i: number; n: number };
  units: Units;
  desktop?: boolean;
  onKeep: (side: Side) => void;
  /** Choose later: the badge stays (AC-4.5). */
  onClose: () => void;
};

type Dish = Meal['items'][number];

/** «Which version should we keep?» (OCT-157 §2): full-screen sheet on the phone, dialog on desktop. */
export function ConflictSheet({
  mine,
  editedAt,
  theirs,
  deletedAt,
  updated,
  progress,
  units,
  desktop,
  onKeep,
  onClose,
}: Props) {
  const { t, num, locale } = useT();
  const w = useWeight(units);
  // Deleted there: every field of mine, the photo only when it has one (3.1).
  const { fields, dishes } = theirs
    ? diffMeals(mine, theirs)
    : {
        fields: (['mealType', 'eatenAt', 'photo'] as const).filter(
          (f) => f !== 'photo' || mine.photo,
        ),
        dishes: [],
      };
  const when = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  });
  const day = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(Date.parse(mine.localDate));

  const field = (f: (typeof fields)[number], m: Meal): VersionRow => ({
    key: f,
    field: true,
    label: t(
      `sync.conflict.field.${f === 'mealType' ? 'type' : f === 'eatenAt' ? 'when' : 'photo'}`,
    ),
    value:
      f === 'mealType' ? (
        t(`meal.type.${m.mealType}`)
      ) : f === 'eatenAt' ? (
        when.format(localClock(m))
      ) : m.photo ? (
        <Thumb meal={m} label={t('sync.conflict.photo_yes')} />
      ) : (
        t('sync.conflict.photo_none')
      ),
  });
  const amount = (d: Pick<Dish, 'grams' | 'kcal' | 'unit'>) =>
    `${d.grams === null ? '' : `${w.as(d.unit ?? 'g').text(d.grams)}${SEP}`}${t('meal.kcal', { n: num(d.kcal) })}`;
  const dish = (key: string, x: Dish | null, other: Dish | null): VersionRow =>
    x
      ? {
          key,
          label: x.name,
          value: amount(x),
          note: other ? undefined : 'only',
        }
      : { key, label: other!.name, value: '—', note: 'missing' };

  /** A dish with parts as one row: its weight and kcal are the sum of the parts. */
  const total = (key: string, { partOf, items }: DishGroup<Dish>) => ({
    key,
    label: partOf!.name,
    value: amount({
      unit: 'g',
      grams: items.reduce((s, i) => s + (i.grams ?? 0), 0),
      kcal: items.reduce((s, i) => s + i.kcal, 0),
    }),
  });

  const card = (side: Side, m: Meal) => {
    const pick = <T,>(d: { mine: T; theirs: T }) =>
      side === 'this' ? [d.mine, d.theirs] : [d.theirs, d.mine];
    const entry = (d: (typeof dishes)[number], i: number): VersionRow[] => {
      const key = `d${i}`;
      if (!('parts' in d)) {
        const [x, other] = pick<Dish | null>(d);
        return [dish(key, x!, other!)];
      }
      const [x, other] = pick(d);
      // Its food is in both versions, but in one of them not as a dish (AC-G.2).
      const apart = !(x && other) && d.parts.some((p) => p.mine && p.theirs);
      const head: VersionRow = x
        ? { ...total(key, x), note: other || apart ? undefined : 'only' }
        : {
            key,
            label: other!.partOf!.name,
            value: apart ? '' : '—',
            note: apart ? 'apart' : 'missing',
          };
      if (!d.changed || !(apart || (x && other))) return [head];
      return [
        head,
        ...d.parts.flatMap((p, n) => {
          const [mine, theirs] = pick<Dish | null>(p);
          return p.changed
            ? [
                {
                  ...dish(`${key}p${n}`, mine!, theirs!),
                  part: true,
                  // Beside the dish in this version, not in it.
                  ...(x && mine && !mine.partOf && { note: 'apart' as const }),
                },
              ]
            : [];
        }),
      ];
    };
    return (
      <VersionCard
        side={side}
        desktop={desktop}
        editedAt={side === 'this' ? editedAt : m.editedAt}
        kcal={m.kcal}
        updated={side === 'other' && updated}
        rows={[
          ...fields.map((f) => field(f, m)),
          ...dishes.flatMap((d, i) => (d.changed ? entry(d, i) : [])),
        ]}
        unchanged={dishes.flatMap((d, i) => (d.changed ? [] : entry(d, i)))}
        onKeep={() => onKeep(side)}
      />
    );
  };

  return (
    <Sheet
      open
      full
      onClose={onClose}
      closeLabel={t('sync.conflict.close_a11y')}
      title={`${t(`meal.type.${mine.mealType}`)}, ${day}`}
    >
      <div className="conflict-sheet">
        <p className="conflict-sheet__question">
          <span>
            {t(
              theirs
                ? 'sync.conflict.question'
                : 'sync.conflict.deleted.question',
            )}
          </span>
          {progress && progress.n > 1 && (
            <span className="conflict-sheet__progress">
              {t('sync.conflict.progress', progress)}
            </span>
          )}
        </p>
        {updated && (
          <Banner
            tone="warning"
            icon={<RefreshCw aria-hidden="true" />}
            title={t('sync.conflict.updated.title')}
          >
            {t('sync.conflict.updated.body')}
          </Banner>
        )}
        <div className="conflict-sheet__cards">
          {theirs ? (
            <>
              {card('this', mine)}
              {card('other', theirs)}
            </>
          ) : (
            // Deleted there: mine whole, nothing to compare it with (3.1).
            <>
              <VersionCard
                side="this"
                restore
                desktop={desktop}
                editedAt={editedAt}
                kcal={mine.kcal}
                rows={[
                  ...fields.map((f) => field(f, mine)),
                  ...groupDishes(mine.items).flatMap((g, i) => [
                    ...(g.partOf ? [total(`d${i}`, g)] : []),
                    ...g.items.map((d, n) => ({
                      key: `d${i}p${n}`,
                      label: d.name,
                      value: amount(d),
                      part: !!g.partOf,
                    })),
                  ]),
                ]}
                unchanged={[]}
                onKeep={() => onKeep('this')}
              />
              <VersionCard
                side="other"
                deletedAt={deletedAt}
                kcal={0}
                rows={[]}
                unchanged={[]}
                onKeep={() => onKeep('other')}
              />
            </>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/** The photo preview; without network or cache, the meal's illustration as in `MealRow`. */
function Thumb({ meal, label }: { meal: Meal; label: string }) {
  const [broken, setBroken] = useState(false);
  const src = usePhotoSrc(meal.photo!.id, 'preview');
  return broken || !src ? (
    <span role="img" aria-label={label}>
      <DishIllustration
        id={mealIllustration(wholeDishes(meal.items))}
        size="var(--meal-thumb-size)"
      />
    </span>
  ) : (
    <img
      className="version-card__thumb"
      src={src}
      alt={label}
      onError={() => setBroken(true)}
    />
  );
}
