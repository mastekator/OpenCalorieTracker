import {
  aboveUpperLevel,
  dayContributors,
  isEstimate,
  MICRO_COVERAGE_PARTIAL,
  MICRO_KEYS,
  microSign,
  moreFromSupplements,
  SUBSTANCES,
  SUPPS_ONLY_UL,
  type Dose,
  type DrinkEntry,
  type Meal,
  type MicroKey,
  type SubstanceKey,
  type Supplement,
  type SupplementTotals,
  type Units,
} from '@oct/shared';
import { ChevronRight, Info } from 'lucide-react';
import { Fragment, useState, type ReactNode } from 'react';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { List, ListRow } from '../../ui/List/List';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useDoseText } from '../supplements/format';
import { useVolume } from '../water/format';
import { microsDay, type MicrosProfile } from './day';
import { DayEstimate, type Estimate } from './DayEstimate';
import { Signed } from './MicrosLine';
import { coverageOf, microNum, microPct } from './share';
import './MicrosSheet.css';
import { SEP } from '../../i18n/translate';

type Props = {
  open: boolean;
  onClose: () => void;
  /** Null for today: «Micronutrients today»; a past day puts its date in the title. */
  day: string | null;
  date: string;
  meals: readonly Meal[];
  /** The day's drink entries: their kcal and micros count; one in «Top sources» opens it (ADR-0064 §4). */
  drinks?: readonly DrinkEntry[];
  /** A drink's volume in «Top sources». */
  units?: Units;
  profile: MicrosProfile;
  onProfile: () => void;
  /** A dish in «Top sources»: the screen closes the sheet and opens its meal. */
  onMeal: (meal: Meal) => void;
  /** The day's marks and supplements; absent with either module off — no supplements at all (ADR-0060 §5). */
  supplements?: { doses: readonly Dose[]; list: readonly Supplement[] };
  /** A supplement in «Top sources»: the screen closes the sheet and opens it. */
  onSupplement?: (id: number) => void;
  /** A drink in «Top sources»: the screen closes the sheet and opens its «Drink» sheet. */
  onDrink?: (entry: DrinkEntry) => void;
  /** The day's dishes without data and their estimate by AI; absent with no AI or nothing to estimate. */
  estimate?: Estimate;
};

/** «Micronutrients today» and its «Top sources» step (ADR-0053 §5, OCT-786 D–G). No judgement colours. */
export function MicrosSheet({
  open,
  onClose,
  day: pastDay,
  date,
  meals,
  drinks: allDrinks,
  units = 'metric',
  profile,
  onProfile,
  onMeal,
  supplements,
  onSupplement,
  onDrink,
  estimate,
}: Props) {
  const { t, num, locale } = useT();
  const volume = useVolume(units);
  const doseText = useDoseText();
  const [key, setKey] = useState<MicroKey | null>(null);
  const {
    dishes,
    drinks,
    day,
    refOf,
    supps,
    totals,
    withSupps,
    empty,
    shareOf,
    isEst,
    signOf,
    noData,
  } = microsDay(meals, profile, date, allDrinks, supplements?.doses);
  const names = new Map(supplements?.list.map((s) => [s.id, s.name]));
  const amount = (k: SubstanceKey, v: number, estimated = false) =>
    `${microNum(locale, v, estimated)}\u00a0${t(`micros.unit.${SUBSTANCES[k].unit}`)}`;
  const split = (k: MicroKey) => {
    const tot = totals[k];
    if (!tot?.supps) return null;
    const text = t('micros.day.from_food_supps', {
      food: tot.food === undefined ? '—' : amount(k, tot.food, isEst(k)),
      supps: amount(k, tot.supps),
    });
    // Each part stays whole; the line breaks only at « · » (OCT-946 R).
    return text.split(SEP).map((part, i) => (
      <Fragment key={i}>
        {i > 0 && SEP}
        <span className="micros__part">{part}</span>
      </Fragment>
    ));
  };
  // A neutral line, no colour or advice (OCT-946 «UL note»); only where supplements add to the key.
  const ulNote = (
    k: SubstanceKey,
    food: number | undefined,
    s: number | undefined,
    basis = false,
  ) => {
    const ul =
      s === undefined
        ? null
        : aboveUpperLevel(k, food, s, profile.birthDate, date);
    if (ul === null) return null;
    return (
      <span className="micros__ul">
        <Info aria-hidden="true" />
        <span>
          {t('micros.ul.above', { ul: amount(k, ul) })}
          {basis &&
            ` ${t(SUPPS_ONLY_UL.includes(k) ? 'micros.ul.basis_supps' : 'micros.ul.basis_total')}`}
        </span>
      </span>
    );
  };
  const pct = (ratio: number) => microPct(locale, ratio);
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
    const tot = totals[key];
    const total = tot?.total ?? 0;
    const ref = refOf(key);
    const share = shareOf(key);
    const sub = split(key);
    const ul = ulNote(key, tot?.food, tot?.supps, true);
    const { top, missing } = dayContributors(
      dishes,
      supps,
      names,
      key,
      3,
      drinks,
    );
    const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' });
    /** «Supplement · 1 capsule, 08:10» from its latest mark that day. */
    const suppSub = (id: number) => {
      const last = (supplements?.doses ?? [])
        .filter((d) => d.supplementId === id && !d.deleted)
        .reduce<Dose | undefined>(
          (a, d) => (!a || d.takenAt > a.takenAt ? d : a),
          undefined,
        );
      if (!last) return undefined;
      const at = time.format(new Date(last.takenAt));
      const dose = doseText(last);
      return dose
        ? t('micros.top_supplement', { dose, time: at })
        : t('micros.top_supplement_time', { time: at });
    };
    return (
      <Sheet
        open={open}
        onClose={close}
        title={t(`micros.key.${key}`)}
        back={{
          label: t('micros.back'),
          onClick: () => setKey(null),
        }}
      >
        <p className="micros__big">
          <Signed sign={signOf(key)} strong>
            {amount(key, total, isEst(key))}
          </Signed>{' '}
          <small>
            {t('micros.of', { ref: amount(key, ref) })}
            {share !== null && (
              <>
                {SEP}
                {pct(share)}
              </>
            )}
          </small>
        </p>
        {sub && <p className="micros__note micros__split">{sub}</p>}
        {key === 'sodiumMg' && isEst(key) && (
          <p className="micros__note micros__salt">{t('micros.salt_photo')}</p>
        )}
        {ul && <p className="micros__detail-ul">{ul}</p>}
        <List
          title={t('micros.top')}
          footer={missing > 0 && t('micros.missing', { count: missing })}
        >
          {top.map((c, i) => {
            const { value, share: part } = c;
            // A supplement is exact; a recipe portion with a gap in its data is a lower bound (ADR-0063 §1).
            const m = c.kind === 'supplement' ? undefined : c.item.micros;
            const est = isEstimate(
              m,
              key,
              c.kind === 'dish' ? c.item.source : undefined,
            );
            const sign = microSign(key, est, m?.known?.[key] !== undefined);
            const v = amount(key, value, est);
            let description;
            if (c.kind === 'supplement') description = suppSub(c.supplementId);
            else if (c.kind === 'drink')
              description = t('micros.dish_sub', {
                meal: t('water.drinks'),
                grams: volume(c.item.ml),
              });
            else {
              const { item } = c;
              const meal = t(`meal.type.${item.meal.mealType}`);
              description =
                item.grams === null
                  ? meal
                  : t('micros.dish_sub', {
                      meal,
                      grams: `${num(item.grams)}\u00a0${t(`unit.${item.unit ?? 'g'}`)}`,
                    });
            }
            return (
              <ListRow
                key={i}
                description={description}
                value={
                  <>
                    {/* Two lines, so a long dish name keeps its width at 320 px (OCT-998 design review). */}
                    <span className="micros__src" aria-hidden="true">
                      <span>{sign ? `${sign}\u00a0${v}` : v}</span>
                      <span>{pct(part)}</span>
                    </span>
                    <span className="micros-sr">
                      {t('micros.dish_share', {
                        value: sign
                          ? t(
                              sign === '≈' ? 'micros.about' : 'micros.at_least',
                              { value: v },
                            )
                          : v,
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
                  if (c.kind === 'dish') onMeal(c.item.meal);
                  else if (c.kind === 'supplement')
                    onSupplement?.(c.supplementId);
                  else onDrink?.(c.item);
                }}
              >
                {c.kind === 'supplement'
                  ? c.name
                  : c.kind === 'drink'
                    ? (c.item.name ??
                      t(`drinks.${c.item.drinkKey}` as 'drinks.water'))
                    : c.item.name}
              </ListRow>
            );
          })}
        </List>
      </Sheet>
    );
  }

  const cover = coverageOf(day);
  // Only the signs on the screen are explained.
  const signs = MICRO_KEYS.filter((k) => !noData(k)).map(signOf);
  const hint = [
    signs.includes('≈') && t('micros.sign_about'),
    signs.includes('≥') && t('micros.sign_at_least'),
  ]
    .filter(Boolean)
    .join('; ');
  const noSex = !profile.sex;
  const low =
    meals.length > 0 && cover.micros < MICRO_COVERAGE_PARTIAL
      ? t('micros.low_text', { pct: pct(cover.micros) })
      : undefined;
  // The card with the button says it itself; its result or error does not.
  const lowInCard = !!estimate && !('done' in estimate || 'error' in estimate);
  return (
    <Sheet open={open} onClose={close} title={title}>
      {empty ? (
        <div className="micros__empty">
          <p className="micros__empty-title">{t('micros.empty_title')}</p>
          <p>{t('micros.empty_text')}</p>
        </div>
      ) : (
        <>
          {meals.length > 0 && (
            <div className="micros__top">
              {low ? (
                !lowInCard && (
                  <Banner
                    tone="warning"
                    icon={<Info aria-hidden="true" />}
                    title={t('micros.low_title')}
                  >
                    {low}
                  </Banner>
                )
              ) : (
                <p className="micros__note">
                  {cover.fiber === cover.micros
                    ? t('micros.covers', { pct: pct(cover.micros) })
                    : t('micros.covers_fiber', {
                        pct: pct(cover.micros),
                        fiber: pct(cover.fiber),
                      })}
                  {hint && ` ${hint}.`}
                </p>
              )}
              {estimate && <DayEstimate {...estimate} low={low} />}
            </div>
          )}
          <List>
            {MICRO_KEYS.map((k) => {
              const tot = totals[k];
              if (!tot || noData(k))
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
              const share = shareOf(k);
              const sub = split(k);
              // Name and value on top, a full-width bar under them: every bar has the same length (OCT-786).
              return (
                <ListRow
                  key={k}
                  description={
                    <>
                      {sub && <span className="micros__split">{sub}</span>}
                      {k === 'sodiumMg' && isEst(k) && (
                        <span className="micros__split">
                          {t('micros.salt_photo_short')}
                        </span>
                      )}
                      {share !== null ? (
                        <span className="micros__meter">
                          <span className="micros__bar" aria-hidden="true">
                            <i
                              style={{
                                width: `${Math.min(100, share * 100)}%`,
                              }}
                            />
                          </span>
                          <span className="micros__pct">{pct(share)}</span>
                        </span>
                      ) : (
                        t('micros.low_row')
                      )}
                      {ulNote(k, tot.food, tot.supps)}
                    </>
                  }
                  onClick={() => setKey(k)}
                >
                  <span className="micros__head">
                    <span>{t(`micros.key.${k}`)}</span>
                    <span className="micros__amount">
                      <Signed sign={signOf(k)} strong>
                        {microNum(locale, tot.total, isEst(k))}
                      </Signed>
                      {'\u00a0/ '}
                      {amount(k, ref)}
                    </span>
                  </span>
                </ListRow>
              );
            })}
          </List>
          <MoreFromSupplements
            supps={supps}
            names={names}
            amount={amount}
            ulNote={ulNote}
          />
        </>
      )}
      <div className="micros__foot">
        {noSex && !empty && (
          <p>
            {t('micros.no_sex')}{' '}
            <button type="button" className="micros__link" onClick={onProfile}>
              {t('micros.set_profile')}
            </button>
          </p>
        )}
        {!withSupps && <p>{t('micros.no_supplements')}</p>}
        {!empty && (
          <p>
            {t(noSex ? 'micros.efsa_adults' : 'micros.efsa_own')}{' '}
            {t('micros.not_advice')}
          </p>
        )}
        {withSupps && <p>{t('micros.ul.disclaimer')}</p>}
      </div>
    </Sheet>
  );
}

/**
 * «More from supplements» (OCT-946 K): catalog substances outside the eight, then own ones A–Z,
 * day sums with no % and no food part. Nothing to show — no section.
 */
function MoreFromSupplements({
  supps,
  names,
  amount,
  ulNote,
}: {
  supps: SupplementTotals;
  names: ReadonlyMap<number, string>;
  amount: (k: SubstanceKey, v: number) => string;
  ulNote: (
    k: SubstanceKey,
    food: number | undefined,
    s: number | undefined,
  ) => ReactNode;
}) {
  const { t, locale } = useT();
  const more = moreFromSupplements(supps);
  const iu = (v: number) =>
    `${microNum(locale, v)}\u00a0${t('supplements.composition.units.iu')}`;
  const iuOf = (k: SubstanceKey) => more.iuOnly.find((r) => r.key === k)?.iu;
  // Which supplements gave it, when more than one.
  const from = (k: SubstanceKey) => {
    const list = [
      ...new Set(
        supps.sources
          .filter((s) => s.key === k)
          .map((s) => names.get(s.supplementId) ?? ''),
      ),
    ];
    return list.length > 1 ? list.join(', ') : null;
  };
  const rows = [
    ...more.substances.map(({ key, amount: v }) => {
      const e = iuOf(key);
      const by = from(key);
      const ul = ulNote(key, undefined, v);
      return (
        <ListRow
          key={key}
          description={
            (by || e !== undefined || ul) && (
              <>
                {by && <span className="micros__split">{by}</span>}
                {e !== undefined && (
                  <span className="micros__split">
                    {t('micros.day.iu_only', { iu: iu(e) })}
                  </span>
                )}
                {ul}
              </>
            )
          }
          value={<b className="micros__v">{amount(key, v)}</b>}
        >
          {t(`substances.${key}`)}
        </ListRow>
      );
    }),
    // IU that cannot be converted and no mg of the same substance: a row of its own.
    ...more.iuOnly
      .filter((r) => supps.byKey[r.key] === undefined)
      .map((r) => (
        <ListRow
          key={`iu:${r.key}`}
          description={t('supplements.composition.iu_e')}
          value={<b className="micros__v">{iu(r.iu)}</b>}
        >
          {t(`substances.${r.key}`)}
        </ListRow>
      )),
    ...[...more.custom]
      .sort((a, b) => a.name.localeCompare(b.name, locale))
      .map((c) => (
        <ListRow
          key={`custom:${c.name}`}
          description={t('supplements.composition.custom_tag')}
          value={
            <b className="micros__v">{`${microNum(locale, c.mg)}\u00a0${t('micros.unit.mg')}`}</b>
          }
        >
          {c.name}
        </ListRow>
      )),
  ];
  if (!rows.length) return null;
  return (
    <List
      title={t('micros.day.more_from_supps')}
      footer={t('micros.day.no_food_data')}
    >
      {rows}
    </List>
  );
}
