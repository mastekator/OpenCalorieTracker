import { Activity, ChevronRight, Footprints, Info } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { Sheet } from '../../ui/Sheet/Sheet';
import './BurnedLine.css';

type Props = {
  /** Today's active energy from the phone (ADR-0048 §7); never part of the remaining kcal. */
  kcal: number;
  /** When the phone last sent it, ISO. */
  updatedAt: string;
  /** Today's steps read on this phone (ADR-0066 §6), for reference only. */
  steps?: number;
  /** The norm comes from the adaptive estimate: the sheet says it already counts what is burned. */
  adaptive?: boolean;
};

function StepsText({ steps }: { steps: number }) {
  const { t, num } = useT();
  return (
    <span>
      <b>{t('today.steps', { count: steps, n: num(steps) })}</b>
    </span>
  );
}

/** Steps alone, «Burned calories» off: a plain line, nothing to open (OCT-1129 L2). */
export function StepsLine({ steps }: { steps: number }) {
  const { t, num } = useT();
  return (
    <div
      className="burned-line"
      role="group"
      aria-label={t('today.steps_label', { n: num(steps) })}
    >
      <Footprints aria-hidden="true" />
      <span className="burned-line__text">
        <span className="burned-line__values">
          <StepsText steps={steps} />
        </span>
        <small>{t('today.burned_from')}</small>
      </span>
    </div>
  );
}

/**
 * «Burned N kcal» at the bottom of the day card and its explanation sheet (OCT-164 4.1), with
 * today's steps as a second item (OCT-1129 L1).
 */
export function BurnedLine(props: Props) {
  const { t, num, locale } = useT();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const { steps } = props;
  const { kcal, updatedAt, adaptive = false } = props;
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(
    new Date(updatedAt),
  );
  return (
    <>
      <button
        type="button"
        className="burned-line"
        aria-label={
          steps === undefined
            ? t('today.burned_label', { kcal: num(kcal), time })
            : t('today.burned_steps_label', {
                kcal: num(kcal),
                n: num(steps),
                time,
              })
        }
        onClick={() => setOpen(true)}
      >
        <Activity aria-hidden="true" />
        <span className="burned-line__text">
          <span className="burned-line__values">
            <span>
              {t('today.burned')}{' '}
              <b>
                {num(kcal)}
                {' '}
                {t('today.kcal')}
              </b>
            </span>
            {steps !== undefined && <StepsText steps={steps} />}
          </span>
          <small>{t('today.burned_from')}</small>
        </span>
        <ChevronRight aria-hidden="true" />
      </button>
      <Sheet
        open={open}
        onClose={close}
        title={t('burned.sheet.title')}
        footer={
          <Button variant="tonal" onClick={close}>
            {t('common.got_it')}
          </Button>
        }
      >
        <div className="burned-sheet">
          <p className="burned-sheet__big">
            {num(kcal)} <small>{t('today.kcal')}</small>
          </p>
          <p className="burned-sheet__body">
            {t('burned.sheet.body', { time })}
          </p>
          {steps !== undefined && (
            <p className="burned-sheet__steps">
              <span>{t('burned.sheet.steps')}</span>
              <b>{num(steps)}</b>
            </p>
          )}
          <p className="burned-sheet__note">
            <Info aria-hidden="true" />
            <span>
              {t(adaptive ? 'burned.sheet.note_adaptive' : 'burned.sheet.note')}
              {steps !== undefined && ` ${t('burned.sheet.steps_note')}`}
            </span>
          </p>
        </div>
      </Sheet>
    </>
  );
}
