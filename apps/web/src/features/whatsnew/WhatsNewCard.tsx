import { useEffect, useState, type MouseEvent } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useLocation } from 'wouter';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import '../weight/OfferCard.css';
import '../checkin/CheckinCard.css';
import { markWhatsNewSeen, shouldShowWhatsNew } from './seen';
import { WHATS_NEW_PATH } from './WhatsNewScreen';

type Props = {
  version: string;
  /** The version's summary line; none when the entries have no such version. */
  summary?: string;
  onOpen: () => void;
  onDismiss: () => void;
};

/** «Updated to X» on Today (OCT-1195, ADR-0067 §3): the weekly check-in's look. */
export function WhatsNewCard({ version, summary, onOpen, onDismiss }: Props) {
  const { t } = useT();
  const dismiss = (e: MouseEvent) => {
    e.stopPropagation();
    onDismiss();
  };
  return (
    // A tap anywhere but ✕ opens it; «What's new» is the keyboard and screen-reader way.
    <section
      className="offer ci"
      aria-label={t('whats_new.card_cap', { v: version })}
      onClick={onOpen}
    >
      <div className="ci__h">
        <p className="offer__cap">{t('whats_new.card_cap', { v: version })}</p>
        <button
          type="button"
          className="ci__x"
          aria-label={t('whats_new.card_dismiss')}
          onClick={dismiss}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      {summary && (
        <p className="ci__t">
          <Sparkles aria-hidden="true" />
          <span>{summary}</span>
        </p>
      )}
      <Button small>{t('about.whats_new')}</Button>
    </section>
  );
}

/** The card once after an update, until opened or dismissed. */
export function TodayWhatsNew() {
  const { locale } = useT();
  const [, navigate] = useLocation();
  const [show, setShow] = useState(shouldShowWhatsNew);
  const [summary, setSummary] = useState<string>();
  useEffect(() => {
    // The entries chunk loads only when the card shows (precached like other chunks).
    if (show)
      void import('./entries').then((m) => {
        const e = m.ENTRIES.find((x) => x.version === __APP_VERSION__);
        setSummary(e && (e[locale] ?? e.en).summary);
      });
  }, [show, locale]);
  if (!show) return null;
  return (
    <WhatsNewCard
      version={__APP_VERSION__}
      summary={summary}
      // The screen marks the version seen once it has read the mark for its «New» tags (OCT-1203).
      onOpen={() => navigate(WHATS_NEW_PATH)}
      onDismiss={() => {
        markWhatsNewSeen();
        setShow(false);
      }}
    />
  );
}
