import type { DayMicrosResponse } from '@oct/shared';
import { Check } from 'lucide-react';
import type { ClientErrorCode } from '../../api/client';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import './DayEstimate.css';

/** `idle` and `busy` hold the number of dishes. */
export type EstimateState =
  { busy: number } | { done: DayMicrosResponse } | { error: ClientErrorCode };

export type Estimate = ({ idle: number } | EstimateState) & {
  online: boolean;
  onRun: () => void;
};

/** Names shown before «and N more». */
const NAMES = 3;

/** «Estimate vitamins and minerals» of a day (ADR-0074 §7, OCT-1228 §3): the button, then its result. */
export function DayEstimate({
  low,
  ...state
}: Estimate & {
  /** Too little data: the share known, said here instead of the sheet's own notice. */
  low?: string;
}) {
  const { t } = useT();
  const names = (list: string[]) => {
    const shown = list
      .slice(0, NAMES)
      .map((name) => t('micros.est.name', { name }))
      .join(', ');
    return list.length > NAMES
      ? t('micros.est.more', { names: shown, n: list.length - NAMES })
      : shown;
  };

  if ('error' in state) {
    const { error } = state;
    // A lost connection may have lost only the answer: nothing is said about the entries then.
    const offline = error === 'network';
    const noAnswer = [
      'ai_unavailable',
      'ai_invalid_response',
      'internal',
    ].includes(error);
    return (
      <Banner
        tone="danger"
        title={
          noAnswer
            ? t('micros.est.failed')
            : // The server refuses only a second estimate, so the reason is known.
              error === 'too_many_attempts'
              ? t('micros.est.other_day')
              : t(`errors.${error}`)
        }
        actions={
          <button type="button" onClick={state.onRun}>
            {t('micros.est.retry')}
          </button>
        }
      >
        {!offline && t('micros.est.unchanged')}
      </Banner>
    );
  }

  if ('done' in state) {
    const { estimated, total, missed, edited } = state.done;
    const editedText =
      edited.length > 0 &&
      t(
        edited.length === 1
          ? 'micros.est.edited_dish'
          : 'micros.est.edited_dishes',
        { names: names(edited) },
      );
    if (!estimated)
      return missed.length ? (
        <Banner title={t('micros.est.none_title')}>
          {t('micros.est.none_text')}
          {editedText && ` ${editedText}`}
        </Banner>
      ) : (
        <Banner>{t('micros.est.edited_all')}</Banner>
      );
    return (
      <Banner
        tone="accent"
        icon={<Check aria-hidden="true" />}
        title={t('micros.est.done', { ok: estimated, count: total })}
      >
        {[
          missed.length > 0 && t('micros.est.missed', { names: names(missed) }),
          editedText,
        ]
          .filter(Boolean)
          .join(' ')}
      </Banner>
    );
  }

  const busy = 'busy' in state;
  const count = busy ? state.busy : state.idle;
  return (
    <section className="day-est">
      <div>
        {low && <p className="day-est__title">{t('micros.low_title')}</p>}
        <p>
          {low && `${low} `}
          {t('micros.est.dishes', { count })}
        </p>
      </div>
      <Button
        variant="tonal"
        loading={busy}
        disabled={!busy && !state.online}
        onClick={state.onRun}
      >
        {busy ? t('micros.est.busy', { count }) : t('micros.est.action')}
      </Button>
      <p className="day-est__note">
        {t(
          busy
            ? 'micros.est.busy_note'
            : state.online
              ? 'micros.est.about'
              : 'micros.est.offline',
        )}
      </p>
    </section>
  );
}
