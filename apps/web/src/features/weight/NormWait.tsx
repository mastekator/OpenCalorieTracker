import { Hourglass } from 'lucide-react';
import type { NormAdvice } from '@oct/shared';
import { useT } from '../../i18n';
import './OfferCard.css';
import '../checkin/CheckinScreen.css';

type Wait = Extract<NormAdvice, { kind: 'wait' }>;

/** Why the target stays for now (ADR-0087 §3): the same words on the check-in and «Weight». */
export function WaitReason({
  wait,
  currentKcal,
}: {
  wait: Wait;
  currentKcal: number;
}) {
  const { t, num } = useT();
  return (
    <p className="offer__p">
      {t(`checkin.wait_${wait.reason}`, {
        avg: num(wait.avgKcal),
        target: num(currentKcal),
      })}
    </p>
  );
}

/** «Keeping your target for now» inside «Actual expenditure» (OCT-1443): no new number, no buttons. */
export function NormWait(props: { wait: Wait; currentKcal: number }) {
  const { t } = useT();
  return (
    <section className="offer" aria-label={t('checkin.verdict')}>
      <p className="offer__cap">{t('checkin.verdict')}</p>
      <h3 className="checkin__t">
        <Hourglass aria-hidden="true" />
        <span>{t('checkin.wait')}</span>
      </h3>
      <WaitReason {...props} />
    </section>
  );
}
