import {
  ArrowDownToLine,
  ChevronRight,
  TrendingUp,
  WifiOff,
} from 'lucide-react';
import type { NormSuggestion } from '@oct/shared';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import './OfferCard.css';

type Props = {
  suggestion: NormSuggestion;
  currentKcal: number;
  /** The actual expenditure the suggestion comes from. */
  burnKcal: number;
  online: boolean;
  onApply: () => void;
  onLater: () => void;
  /** «How it works»; without it the card sits inside BurnCard: no caption, link or disclaimer. */
  onHow?: () => void;
};

/** «New target» offer (ADR-0045 §3, OCT-590 §4): on Today and inside «Actual expenditure». */
export function OfferCard({
  suggestion: s,
  currentKcal,
  burnKcal,
  online,
  onApply,
  onLater,
  onHow,
}: Props) {
  const { t, num } = useT();
  return (
    <section className="offer" aria-label={t('adaptive.offer_label')}>
      {onHow && (
        <div className="offer__h">
          <p className="offer__cap">{t('adaptive.offer_cap')}</p>
          <button type="button" className="offer__how" onClick={onHow}>
            {t('adaptive.how')}
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      )}
      <p
        className="offer__k"
        role="img"
        aria-label={t('adaptive.offer_aria', {
          new: num(s.kcal),
          old: num(currentKcal),
        })}
      >
        <span className="offer__old">{num(currentKcal)}</span>
        <span className="offer__arr">→</span>
        <span className="offer__new">{num(s.kcal)}</span>
        <span className="offer__u">{t('norm.unit')}</span>
      </p>
      <p className="offer__p">{t('adaptive.offer', { kcal: num(burnKcal) })}</p>
      {s.floorHit ? (
        <p className="offer__note">
          <ArrowDownToLine aria-hidden="true" />
          <span>{t('adaptive.floor', { floor: num(s.kcal) })}</span>
        </p>
      ) : (
        s.capped && (
          <p className="offer__note">
            <TrendingUp aria-hidden="true" />
            <span>{t('adaptive.step')}</span>
          </p>
        )
      )}
      <div className="offer__acts">
        <Button small disabled={!online} onClick={onApply}>
          {t('adaptive.apply')}
        </Button>
        <Button variant="plain" small onClick={onLater}>
          {t('adaptive.later')}
        </Button>
        {!online && (
          <span className="offer__off">
            <WifiOff aria-hidden="true" />
            {t('adaptive.need_net')}
          </span>
        )}
      </div>
      {onHow && <p className="offer__dis">{t('adaptive.disclaimer')}</p>}
    </section>
  );
}
