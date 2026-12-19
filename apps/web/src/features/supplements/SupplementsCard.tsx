import { useState } from 'react';
import { Ellipsis, Pill, Plus } from 'lucide-react';
import type { DayProgress, Dose, Supplement } from '@oct/shared';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { DoseMark } from '../../ui/DoseMark/DoseMark';
import { useHoldMenu } from '../../ui/useHoldMenu';
import { useDoseText } from './format';
import './SupplementsCard.css';
import { SEP } from '../../i18n/translate';

type Props = {
  /** Supplements active today, in list order (ADR-0025 §1). */
  supplements: readonly Supplement[];
  /** Today's doses; deleted ones are skipped. */
  doses: readonly Dose[];
  progress: DayProgress;
  /** A tap on a row logs one dose (AC-4.2). */
  onMark: (supplement: Supplement) => void;
  /** 1.4: hold, «⋯», right click or Shift+F10 on a row — the day's doses. */
  onOpenDay?: (supplement: Supplement) => void;
  /** «List» → my list (2.1); hidden without it. */
  onList?: () => void;
  /** 1.5 «Add vitamins or supplements» → how to add (2.2); hidden without it. */
  onAdd?: () => void;
  /** Adding needs the network (2.6); logging works offline (1.6). */
  online: boolean;
};

/** OCT-144 §1: the «Vitamins and supplements» card on Today, states 1.1–1.3, 1.5, 1.6. */
export function SupplementsCard({
  supplements,
  doses,
  progress,
  onMark,
  onOpenDay,
  onList,
  onAdd,
  online,
}: Props) {
  const { t } = useT();
  const [pulse, setPulse] = useState<number | null>(null);
  const { bind, open } = useHoldMenu((s: Supplement) => onOpenDay?.(s));
  const empty = supplements.length === 0;
  return (
    <section className="supp-card" aria-label={t('supplements.title')}>
      <div className="supp-card__head">
        <span className="supp-card__title">
          <Pill aria-hidden="true" />
          {t('supplements.title')}
        </span>
        {!empty && progress.planned > 0 && (
          <span className="supp-card__total">
            {t('supplements.of', {
              done: progress.done,
              planned: progress.planned,
            })}
          </span>
        )}
        {!empty && onList && (
          <button type="button" className="supp-card__list" onClick={onList}>
            {t('supplements.list')}
          </button>
        )}
      </div>
      {empty ? (
        <div className="supp-card__empty">
          <p>{t('supplements.empty_text')}</p>
          {onAdd && (
            <Button variant="tonal" small disabled={!online} onClick={onAdd}>
              <Plus aria-hidden="true" />
              {t('supplements.empty_add')}
            </Button>
          )}
        </div>
      ) : (
        <ul className="supp-card__rows">
          {supplements.map((s) => (
            <SupplementRow
              key={s.id}
              supplement={s}
              doses={doses
                .filter((d) => d.supplementId === s.id && !d.deleted)
                .sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt))}
              pulse={pulse === s.id}
              onPulseEnd={() => setPulse(null)}
              hold={
                onOpenDay &&
                bind(s, () => {
                  setPulse(s.id);
                  onMark(s);
                })
              }
              onMark={() => {
                setPulse(s.id);
                onMark(s);
              }}
              onMore={onOpenDay && (() => open(s, document.body))}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function SupplementRow({
  supplement: s,
  doses,
  pulse,
  onPulseEnd,
  onMark,
  hold,
  onMore,
}: {
  supplement: Supplement;
  /** Its live doses today, oldest first. */
  doses: Dose[];
  pulse: boolean;
  onPulseEnd: () => void;
  onMark: () => void;
  /** useHoldMenu handlers: a tap marks, a hold opens the day's doses. */
  hold?: ReturnType<ReturnType<typeof useHoldMenu<Supplement>>['bind']>;
  /** The hover «⋯» (D.1). */
  onMore?: () => void;
}) {
  const { t, locale } = useT();
  const doseText = useDoseText()(s);
  const done = doses.length;
  const planned = s.timesPerDay;
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' });
  const times = doses.map((d) => time.format(new Date(d.takenAt))).join(', ');
  const sub = [
    doseText,
    planned === null && !done && t('supplements.as_needed'),
  ]
    .filter(Boolean)
    .join(SEP);
  // The plan met or exceeded is the accent; over the plan — no warnings (AC-4.4).
  const count =
    planned === null
      ? done > 0 && t('supplements.taken_n', { n: done })
      : done === planned
        ? t('supplements.taken')
        : (done > planned || planned > 1) &&
          t('supplements.of', { done, planned });
  const status =
    planned === null
      ? done
        ? t('supplements.st_taken_n', { count: done })
        : t('supplements.st_none')
      : done >= planned
        ? t('supplements.st_done', { done, planned })
        : t('supplements.of', { done, planned });
  return (
    <li>
      <button
        type="button"
        className="supp-card__row"
        aria-label={t(
          doseText ? 'supplements.row_a11y' : 'supplements.row_a11y_nodose',
          { name: s.name, dose: doseText ?? '', status },
        )}
        aria-description={hold && t('supplements.hold_hint')}
        onClick={onMark}
        {...hold}
        onAnimationEnd={onPulseEnd}
      >
        <DoseMark done={done} planned={planned} pulse={pulse} />
        <span className="supp-card__main">
          <span className="supp-card__name">{s.name}</span>
          {(sub || times) && (
            <span className="supp-card__sub">
              {sub}
              {sub && times && SEP}
              {times && <span className="supp-card__at">{times}</span>}
            </span>
          )}
        </span>
        {count && (
          <span
            className={`supp-card__count${planned !== null && done >= planned ? ' supp-card__count--ok' : ''}`}
          >
            {count}
          </span>
        )}
      </button>
      {/* Desktop hover (D.1), visually hidden otherwise so screen readers still reach it; the keyboard has Shift+F10, so no extra Tab stop. */}
      {onMore && (
        <button
          type="button"
          className="supp-card__more"
          tabIndex={-1}
          aria-haspopup="dialog"
          aria-label={t('supplements.more', { name: s.name })}
          onClick={onMore}
        >
          <Ellipsis aria-hidden="true" />
        </button>
      )}
    </li>
  );
}
