import {
  MICRO_COVERAGE_FULL,
  MICRO_COVERAGE_PARTIAL,
  MICRO_KEYS,
  topContributors,
  type Meal,
  type MicroKey,
} from '@oct/shared';
import { ChevronLeft, ChevronRight, Info } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { List, ListRow } from '../../ui/List/List';
import { Sheet } from '../../ui/Sheet/Sheet';
import { microsDay, type MicrosDrink, type MicrosProfile } from './day';
import { Spoken } from './MicrosLine';
import { coverageOf, microNum, microPct, microShare, microUnit } from './share';
import './MicrosSheet.css';

type Props = {
  open: boolean;
  onClose: () => void;
  /** Null for today: «Micronutrients today»; a past day puts its date in the title. */
  day: string | null;
  date: string;
  meals: readonly Meal[];
  /** The day's drinks: their kcal lower the coverage; they are not dishes. */
  drinks?: readonly MicrosDrink[];
  profile: MicrosProfile;
  onProfile: () => void;
  /** A dish in «Top sources»: the screen closes the sheet and opens its meal. */
  onMeal: (meal: Meal) => void;
};

/** «Micronutrients today» and its «Top sources» step (ADR-0053 §5, OCT-786 D–G). No judgement colours. */
export function MicrosSheet({
  open,
  onClose,
  day: pastDay,
  date,
  meals,
  drinks,
  profile,
  onProfile,
  onMeal,
}: Props) {
  const { t, num, locale } = useT();
  const [key, setKey] = useState<MicroKey | null>(null);
  const { dishes, day, refOf } = microsDay(meals, profile, date, drinks);
  const unit = (k: MicroKey) => t(`micros.unit.${microUnit(k)}`);
  const amount = (k: MicroKey, v: number) =>
    `${microNum(locale, v)}\u00a0${unit(k)}`;
  const pct = (ratio: number) => microPct(locale, ratio);
  const pctAtLeast = (ratio: number, atLeast: boolean) =>
    atLeast ? (
      <Spoken
        shown={`≥\u00a0${pct(ratio)}`}
        spoken={t('micros.at_least', { pct: pct(ratio) })}
      />
    ) : (
      pct(ratio)
    );
  const close = () => {
    setKey(null);
    onClose();
  };
  const title = pastDay
    ? t('micros.sheet_title_day', {
        date: new Intl.DateTimeFormat(locale, {
          day: 'numeric',
          month: 'short',
          timeZone: 'UTC',
        }).format(new Date(`${pastDay}T00:00:00Z`)),
      })
    : t('micros.sheet_title');

  if (key) {
    const total = day.totals[key] ?? 0;
    const ref = refOf(key);
    const share = microShare(total, ref, day.coverage[key]);
    const { top, missing } = topContributors(dishes, key, 3);
    return (
      <Sheet
        open={open}
        onClose={close}
        title={t(`micros.key.${key}`)}
        action={{
          label: t('micros.back'),
          icon: ChevronLeft,
          onClick: () => setKey(null),
        }}
      >
        <p className="micros__big">
          <b>{amount(key, total)}</b>{' '}
          <small>
            {t('micros.of', { ref: amount(key, ref) })}
            {share && <> · {pctAtLeast(share.ratio, share.atLeast)}</>}
          </small>
        </p>
        <List
          title={t('micros.top')}
          footer={missing > 0 && t('micros.missing', { count: missing })}
        >
          {top.map(({ item, value, share: part }, i) => {
            const meal = t(`meal.type.${item.meal.mealType}`);
            const v = amount(key, value);
            // A recipe portion with a gap in its data is a lower bound (ADR-0063 §1).
            const partial = item.micros?.known?.[key] !== undefined;
            return (
              <ListRow
                key={i}
                description={
                  item.grams === null
                    ? meal
                    : t('micros.dish_sub', {
                        meal,
                        grams: `${num(item.grams)}\u00a0${t(`unit.${item.unit ?? 'g'}`)}`,
                      })
                }
                value={
                  <>
                    {/* Two lines, so a long dish name keeps its width at 320 px (OCT-998 design review). */}
                    <span className="micros__src" aria-hidden="true">
                      <span>{partial ? `≥\u00a0${v}` : v}</span>
                      <span>{pct(part)}</span>
                    </span>
                    <span className="micros-sr">
                      {t('micros.dish_share', {
                        value: partial ? t('micros.at_least', { pct: v }) : v,
                        pct: pct(part),
                      })}
                    </span>
                    {/* The chevron wraps with the value, never alone (OCT-998 design review). */}
                    <ChevronRight
                      className="list-row__chevron"
                      aria-hidden="true"
                    />
                  </>
                }
                chevron={false}
                onClick={() => {
                  close();
                  onMeal(item.meal);
                }}
              >
                {item.name}
              </ListRow>
            );
          })}
        </List>
      </Sheet>
    );
  }

  const cover = coverageOf(day);
  const noSex = !profile.sex;
  return (
    <Sheet open={open} onClose={close} title={title}>
      {meals.length === 0 ? (
        <div className="micros__empty">
          <p className="micros__empty-title">{t('micros.empty_title')}</p>
          <p>{t('micros.empty_text')}</p>
        </div>
      ) : (
        <>
          {cover.micros < MICRO_COVERAGE_PARTIAL ? (
            <Banner
              tone="warning"
              icon={<Info aria-hidden="true" />}
              title={t('micros.low_title')}
            >
              {t('micros.low_text', { pct: pct(cover.micros) })}
            </Banner>
          ) : (
            <p className="micros__note">
              {cover.fiber === cover.micros
                ? t('micros.covers', { pct: pct(cover.micros) })
                : t('micros.covers_fiber', {
                    pct: pct(cover.micros),
                    fiber: pct(cover.fiber),
                  })}
              {cover.micros < MICRO_COVERAGE_FULL &&
                ` ${t('micros.covers_hint')}`}
            </p>
          )}
          <List>
            {MICRO_KEYS.map((k) => {
              const v = day.totals[k];
              if (v === undefined)
                return (
                  <ListRow
                    key={k}
                    value={
                      <i className="micros__nodata">{t('micros.no_data')}</i>
                    }
                  >
                    {t(`micros.key.${k}`)}
                  </ListRow>
                );
              const ref = refOf(k);
              const share = microShare(v, ref, day.coverage[k]);
              // Name and value on top, a full-width bar under them: every bar has the same length (OCT-786).
              return (
                <ListRow
                  key={k}
                  description={
                    share ? (
                      <span className="micros__meter">
                        <span className="micros__bar" aria-hidden="true">
                          <i
                            style={{
                              width: `${Math.min(100, share.ratio * 100)}%`,
                            }}
                          />
                        </span>
                        <span className="micros__pct">
                          {pctAtLeast(share.ratio, share.atLeast)}
                        </span>
                      </span>
                    ) : (
                      t('micros.low_row')
                    )
                  }
                  onClick={() => setKey(k)}
                >
                  <span className="micros__head">
                    <span>{t(`micros.key.${k}`)}</span>
                    <span className="micros__amount">
                      <b className="micros__v">{microNum(locale, v)}</b> /{' '}
                      {amount(k, ref)}
                    </span>
                  </span>
                </ListRow>
              );
            })}
          </List>
        </>
      )}
      <div className="micros__foot">
        {noSex && meals.length > 0 && (
          <p>
            {t('micros.no_sex')}{' '}
            <button type="button" className="micros__link" onClick={onProfile}>
              {t('micros.set_profile')}
            </button>
          </p>
        )}
        <p>{t('micros.no_supplements')}</p>
        {meals.length > 0 && (
          <p>
            {t(noSex ? 'micros.efsa_adults' : 'micros.efsa_own')}{' '}
            {t('micros.not_advice')}
          </p>
        )}
      </div>
    </Sheet>
  );
}
