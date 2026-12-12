import { Activity, ChevronRight, Info } from 'lucide-react';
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
  /** The norm comes from the adaptive estimate: the sheet says it already counts what is burned. */
  adaptive?: boolean;
};

/** «Burned N kcal» at the bottom of the day card and its explanation sheet (OCT-164 4.1). */
export function BurnedLine({ kcal, updatedAt, adaptive = false }: Props) {
  const { t, num, locale } = useT();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(
    new Date(updatedAt),
  );
  return (
    <>
      <button
        type="button"
        className="burned-line"
        aria-label={t('today.burned_label', { kcal: num(kcal), time })}
        onClick={() => setOpen(true)}
      >
        <Activity aria-hidden="true" />
        <span className="burned-line__text">
          <span>
            {t('today.burned')}{' '}
            <b>
              {num(kcal)}
              {' '}
              {t('today.kcal')}
            </b>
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
          <p className="burned-sheet__note">
            <Info aria-hidden="true" />
            <span>
              {t(adaptive ? 'burned.sheet.note_adaptive' : 'burned.sheet.note')}
            </span>
          </p>
        </div>
      </Sheet>
    </>
  );
}
