import type { MouseEvent } from 'react';
import {
  Check,
  Clock,
  Flag,
  Hourglass,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLocation } from 'wouter';
import type { WeekCheckin } from '@oct/shared';
import { useDb } from '../../data/DataContext';
import { patchSettings } from '../../data/outbox';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { useToast } from '../../ui/Toast/Toast';
import { nbRange } from '../weight/format';
import '../weight/OfferCard.css';
import { CHECKIN_PATH } from './CheckinScreen';
import { useWeekCheckin } from './useWeekCheckin';
import './CheckinCard.css';
import { SEP } from '../../i18n/translate';

type State = WeekCheckin['card']['state'];

// No conclusion (no target) reads as «not enough data» on the card; the screen says what to set.
const LINE = {
  norm_fits: [Check, 'checkin.card_ok'],
  suggestion: [SlidersHorizontal, 'checkin.card_offer'],
  wait: [Hourglass, 'checkin.card_wait'],
  goal_reached: [Flag, 'checkin.card_goal'],
  insufficient: [Clock, 'checkin.card_few'],
} as const;

type Props = {
  from: string;
  to: string;
  state: State;
  onOpen: () => void;
  onDismiss: () => void;
};

/** «Weekly check-in» on Today (OCT-895 §1): one conclusion line, «Open» and ✕. */
export function CheckinCard({ from, to, state, onOpen, onDismiss }: Props) {
  const { t, locale } = useT();
  const [Icon, line] = LINE[state ?? 'insufficient'];
  const at = (s: string) => new Date(`${s}T00:00:00Z`);
  const parts = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).formatRangeToParts(at(from), at(to));
  const text = (ps: typeof parts) => ps.map((p) => p.value).join('');
  // Across New Year both dates carry the year and no longer fit one line at 320px:
  // each date stays whole, the line breaks only after the separator (OCT-1092).
  // Split by part source, not by a dash: WebKit puts «—» between RU dates.
  // The separator may hold more than the dash (Chromium RU: « г. – »), so the
  // start date takes everything up to it and only the space after it breaks.
  const end = parts.findIndex((p) => p.source === 'endRange');
  const dates =
    from.slice(0, 4) === to.slice(0, 4) || end < 0
      ? nbRange(text(parts))
      : `${nbRange(text(parts.slice(0, end)).trimEnd())} ${nbRange(text(parts.slice(end)))}`;
  const dismiss = (e: MouseEvent) => {
    e.stopPropagation();
    onDismiss();
  };
  return (
    // A tap anywhere but ✕ opens it; «Open» is the keyboard and screen-reader way.
    <section
      className="offer ci"
      aria-label={t('checkin.title')}
      onClick={onOpen}
    >
      <div className="ci__h">
        <p className="offer__cap">
          {t('checkin.title')}
          {SEP}
          {dates}
        </p>
        <button
          type="button"
          className="ci__x"
          aria-label={t('checkin.card_dismiss')}
          onClick={dismiss}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      <p className="ci__t">
        <Icon aria-hidden="true" />
        <span>{t(line)}</span>
      </p>
      <Button small>{t('checkin.card_open')}</Button>
    </section>
  );
}

/** The card for this week from `weekCheckin`, or nothing (ADR-0057 §3). */
export function TodayCheckin({ today }: { today: string }) {
  const { t } = useT();
  const db = useDb();
  const toast = useToast();
  const [, navigate] = useLocation();
  const c = useWeekCheckin(today);
  if (!c?.card.show) return null;
  return (
    <CheckinCard
      from={c.from}
      to={c.to}
      state={c.card.state}
      // The screen records the week as seen when it opens.
      onOpen={() => navigate(CHECKIN_PATH)}
      onDismiss={() => {
        void patchSettings(db, { checkinSeenWeek: c.from });
        toast({ text: t('checkin.card_dismissed') });
      }}
    />
  );
}
