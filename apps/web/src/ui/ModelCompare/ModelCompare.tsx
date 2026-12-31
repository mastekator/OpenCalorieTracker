import { ChevronDown, Copy, Trash2 } from 'lucide-react';
import {
  AI_PROVIDERS,
  type AiProviderId,
  type AiTestKind,
  type AiTestRun,
  type AiTestRunSummary,
} from '@oct/shared';
import { useT } from '../../i18n';
import { Badge } from '../Badge/Badge';
import { Button } from '../Button/Button';
import { ReportCaseList } from '../ReportCaseList/ReportCaseList';
import { TestPhotoList } from '../TestPhotoList/TestPhotoList';
import './ModelCompare.css';
import { SEP } from '../../i18n/translate';

/** Another test set's score is not comparable (ADR-0033 §4). */
const oldSet = (r: AiTestRunSummary) => r.testSet !== r.currentSet;

/** The best run: most passed among complete runs of the current set, then the faster one per photo (AC-2.9). A run with nothing passed is never the best. */
export function bestRunId(runs: AiTestRunSummary[]): number | null {
  let best: AiTestRunSummary | null = null;
  for (const r of runs) {
    if (r.status !== 'done' || oldSet(r) || r.passed === 0) continue;
    if (
      !best ||
      r.passed > best.passed ||
      (r.passed === best.passed &&
        (r.msPerPhoto ?? Infinity) < (best.msPerPhoto ?? Infinity))
    )
      best = r;
  }
  return best?.id ?? null;
}

type Props = {
  /** Finished runs of `kind`, newest first; a running one belongs to «Model test». */
  runs: AiTestRunSummary[];
  /** The kind chosen in «Model test» (ADR-0059 §5). */
  kind?: AiTestKind;
  /** The row opened for its photos. */
  openId: number | null;
  /** The opened row's photos; null while they load. */
  openRun: AiTestRun | null;
  onToggle: (id: number) => void;
  onCopy: (id: number, kind: 'row' | 'report') => void;
  onDelete: (id: number) => void;
  onClear: () => void;
};

/** «Model comparison» on «AI provider» (OCT-248 4.6, 6.2): a table on a desktop, cards on a phone. */
export function ModelCompare({
  runs,
  kind = 'photos',
  openId,
  openRun,
  onToggle,
  onCopy,
  onDelete,
  onClear,
}: Props) {
  const { t, locale } = useT();
  const best = bestRunId(runs);
  const report = kind === 'report';
  const details = t(report ? 'ai.compare.reports' : 'ai.compare.photos');
  const providerName = (id: AiProviderId) =>
    AI_PROVIDERS[id].name ?? t('ai.compatible');
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
  });

  const cost = (r: AiTestRunSummary) => {
    const tokens = (r.inputTokens ?? 0) + (r.outputTokens ?? 0);
    if (r.costUsd !== null)
      return `≈\u00a0${r.costUsd.toLocaleString(locale, { style: 'currency', currency: 'USD', maximumSignificantDigits: 2 })}`;
    if (tokens > 0)
      return t('ai.test.tokens', {
        count: tokens.toLocaleString(locale, {
          notation: 'compact',
          maximumFractionDigits: 1,
        }),
      });
    return '—';
  };

  return (
    <section className="compare" aria-labelledby="compare-title">
      <div className="compare__head">
        <h2 id="compare-title">
          {t(report ? 'ai.compare.title_report' : 'ai.compare.title')}
        </h2>
        <Button variant="plain" small onClick={onClear}>
          {t('ai.compare.clear')}
        </Button>
      </div>
      <div className="compare__card">
        {/* Column names for sighted desktop users; each row reads on its own. */}
        <div className="compare__row compare__row--head" aria-hidden="true">
          <span>{t('ai.compare.col.model')}</span>
          <span className="compare__num">{t('ai.compare.col.passed')}</span>
          <span className="compare__num">
            {t(report ? 'ai.compare.col.time_report' : 'ai.compare.col.time')}
          </span>
          <span className="compare__num">{t('ai.compare.col.cost')}</span>
          <span />
        </div>
        <ul className="compare__list">
          {runs.map((r) => {
            const done = r.status === 'done';
            const open = openId === r.id;
            const day = date.format(r.startedAt);
            const price = cost(r);
            return (
              <li
                key={r.id}
                className={`compare__item${best === r.id ? ' compare__item--best' : ''}${done ? '' : ' compare__item--part'}${oldSet(r) ? ' compare__item--old' : ''}${open ? ' compare__item--open' : ''}`}
              >
                <div className="compare__row">
                  <div className="compare__name">
                    <span className="compare__model">
                      <span className="compare__mono" title={r.model}>
                        {r.model}
                      </span>
                      {oldSet(r) && <Badge>{t('ai.compare.old_set')}</Badge>}
                      {best === r.id && (
                        <Badge tone="ok">{t('ai.compare.best')}</Badge>
                      )}
                      {r.status === 'stopped' && (
                        <Badge tone="warn">{t('ai.compare.stopped')}</Badge>
                      )}
                      {r.status === 'interrupted' && (
                        <Badge>{t('ai.compare.interrupted')}</Badge>
                      )}
                    </span>
                    <span className="compare__sub">
                      {providerName(r.provider)}
                      {SEP}
                      {day}
                    </span>
                  </div>
                  <span className="compare__passed compare__num">
                    {r.passed}/{r.total}
                  </span>
                  {/* Nothing measured: a phone shows one «—», not «—{SEP}—». */}
                  <span
                    className={`compare__metrics${r.msPerPhoto === null && price === '—' ? ' compare__metrics--empty' : ''}`}
                  >
                    <span className="compare__num">
                      {r.msPerPhoto === null
                        ? '—'
                        : t('ai.test.sec', {
                            sec: (r.msPerPhoto / 1000).toLocaleString(locale, {
                              maximumFractionDigits: 1,
                            }),
                          })}
                    </span>
                    <span className="compare__num">{price}</span>
                  </span>
                  <span className="compare__chevron" aria-hidden="true">
                    <ChevronDown />
                  </span>
                  {/* Covers the whole row: a click or tap opens the photos (4.6, OCT-300). */}
                  <button
                    type="button"
                    className="compare__toggle"
                    aria-expanded={open}
                    aria-controls={`compare-${r.id}`}
                    title={details}
                    aria-label={`${details}: ${r.model}`}
                    onClick={() => onToggle(r.id)}
                  />
                </div>
                {open && (
                  <div id={`compare-${r.id}`} className="compare__details">
                    <div className="compare__buttons">
                      {openRun?.id === r.id && openRun.modelsMdRow && (
                        <Button
                          variant="tonal"
                          small
                          onClick={() => onCopy(r.id, 'row')}
                        >
                          <Copy aria-hidden="true" />
                          {t('ai.test.copy_row')}
                        </Button>
                      )}
                      {openRun?.id === r.id && openRun.report && (
                        <Button
                          variant="plain"
                          small
                          onClick={() => onCopy(r.id, 'report')}
                        >
                          {t('ai.test.copy_report')}
                        </Button>
                      )}
                      <span className="compare__delete">
                        <Button
                          variant="danger-plain"
                          small
                          onClick={() => onDelete(r.id)}
                        >
                          <Trash2 aria-hidden="true" />
                          {t('ai.compare.delete')}
                        </Button>
                      </span>
                    </div>
                    {openRun?.id === r.id &&
                      (report ? (
                        <ReportCaseList cases={openRun.photos} />
                      ) : (
                        <TestPhotoList photos={openRun.photos} />
                      ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <p className="compare__note">
        {t(report ? 'ai.compare.note_report' : 'ai.compare.note')}
      </p>
    </section>
  );
}
