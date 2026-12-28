import type { DoseWithComposition, Meal, microSign } from '@oct/shared';
import { ChevronRight } from 'lucide-react';
import { useT } from '../../i18n';
import { microsDay, type MicrosDrink, type MicrosProfile } from './day';
import { microNum, microPct } from './share';
import './MicrosLine.css';

type Props = {
  meals: readonly Meal[];
  drinks?: readonly MicrosDrink[];
  profile: MicrosProfile;
  date: string;
  /** The day's supplement marks, as in the sheet (ADR-0060 §5). */
  doses?: readonly DoseWithComposition[];
  onOpen: () => void;
};

/** Text whose «≥» a screen reader reads as «at least» (OCT-786): the visible copy is hidden from it. */
export function Spoken({ shown, spoken }: { shown: string; spoken: string }) {
  if (shown === spoken) return shown;
  return (
    <>
      <span aria-hidden="true">{shown}</span>
      <span className="micros-sr">{spoken}</span>
    </>
  );
}

/** A value with its sign (`microSign`), read as «about» or «at least»; none: the value as it is. */
export function Signed({
  sign,
  strong,
  children,
}: {
  sign: ReturnType<typeof microSign>;
  /** The number in bold, the sign plain (OCT-1228 §3). */
  strong?: boolean;
  children: string;
}) {
  const { t } = useT();
  const value = strong ? <b className="micros__v">{children}</b> : children;
  if (!sign) return value;
  return (
    <>
      <span aria-hidden="true">
        {sign}
        {'\u00a0'}
        {value}
      </span>
      <span className="micros-sr">
        {t(sign === '≈' ? 'micros.about' : 'micros.at_least', {
          value: children,
        })}
      </span>
    </>
  );
}

/** The module's entry at the bottom of the day card: fiber and a way into the sheet (OCT-786 B, C). */
export function MicrosLine({
  meals,
  drinks,
  profile,
  date,
  doses,
  onOpen,
}: Props) {
  const { t, locale } = useT();
  const { refOf, totals, empty, shareOf, isEst, signOf, noData } = microsDay(
    meals,
    profile,
    date,
    drinks,
    doses,
  );
  const fiber = totals.fiberG?.total;
  let sub;
  if (empty) sub = t('micros.line_empty');
  else if (fiber === undefined || noData('fiberG'))
    sub = t('micros.line_no_fiber');
  else {
    const ref = refOf('fiberG');
    const share = shareOf('fiberG');
    const sign = signOf('fiberG');
    const num = microNum(locale, fiber, isEst('fiberG'));
    const text = (value: string) => {
      const params = { value, ref: microNum(locale, ref) };
      return share === null
        ? t('micros.line_fiber', params)
        : t('micros.line_fiber_pct', {
            ...params,
            pct: microPct(locale, share),
          });
    };
    sub = (
      <Spoken
        shown={text(sign ? `${sign}\u00a0${num}` : num)}
        spoken={text(
          sign
            ? t(sign === '≈' ? 'micros.about' : 'micros.at_least', {
                value: num,
              })
            : num,
        )}
      />
    );
  }
  return (
    <button type="button" className="micros-line" onClick={onOpen}>
      <span className="micros-line__text">
        <span className="micros-line__title">{t('micros.title')}</span>
        <span className="micros-line__sub">{sub}</span>
      </span>
      <ChevronRight aria-hidden="true" />
    </button>
  );
}
