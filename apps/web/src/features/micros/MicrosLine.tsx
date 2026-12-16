import type { DoseWithComposition, Meal } from '@oct/shared';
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
  const { refOf, totals, empty, shareOf } = microsDay(
    meals,
    profile,
    date,
    drinks,
    doses,
  );
  const fiber = totals.fiberG?.total;
  let sub;
  if (empty) sub = t('micros.line_empty');
  else if (fiber === undefined) sub = t('micros.line_no_fiber');
  else {
    const ref = refOf('fiberG');
    const share = shareOf('fiberG');
    const params = {
      value: microNum(locale, fiber),
      ref: microNum(locale, ref),
    };
    if (share) {
      const pct = microPct(locale, share.ratio);
      sub = (
        <Spoken
          shown={t('micros.line_fiber_pct', {
            ...params,
            pct: share.atLeast ? `≥\u00a0${pct}` : pct,
          })}
          spoken={t('micros.line_fiber_pct', {
            ...params,
            pct: share.atLeast ? t('micros.at_least', { pct }) : pct,
          })}
        />
      );
    } else sub = t('micros.line_fiber', params);
  }
  return (
    <button type="button" className="micros-line" onClick={onOpen}>
      <span className="micros-line__text">
        <span>{t('micros.title')}</span>
        <span className="micros-line__sub">{sub}</span>
      </span>
      <ChevronRight aria-hidden="true" />
    </button>
  );
}
