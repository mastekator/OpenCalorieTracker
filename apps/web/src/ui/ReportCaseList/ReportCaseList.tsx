import { useId, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import type { AiTestPhoto } from '@oct/shared';
import { useT } from '../../i18n';
import { Badge } from '../Badge/Badge';
import './ReportCaseList.css';

type Props = {
  /** A report run's cases: the id in `file`, problems in English (ADR-0059 §5). */
  cases: AiTestPhoto[];
  /** While the run goes on, its first pending case is the one in flight. */
  running?: boolean;
};

/** One row per report case of a model test: id, ok or failed, the server's problem lines; a press opens the model's answer (ADR-0092 §1). */
export function ReportCaseList({ cases, running = false }: Props) {
  const current = running ? cases.findIndex((c) => c.result === 'pending') : -1;
  // Runs before the answers were kept look as they did.
  const answers = cases.some((c) => c.answer);
  return (
    <ul className="report-cases">
      {cases.map((c, i) => (
        <Case key={c.file} case={c} current={i === current} answers={answers} />
      ))}
    </ul>
  );
}

function Case({
  case: c,
  current,
  answers,
}: {
  case: AiTestPhoto;
  current: boolean;
  /** Some row opens: every row keeps the place of the chevron. */
  answers: boolean;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  // The same case is in every run of «Model comparison».
  const answerId = useId();
  const waiting = c.result === 'pending' || c.result === 'not_run';
  // An error row has no problems, only `error <code or message>`.
  const problems = c.problems?.length ? c.problems : [c.result];
  return (
    <li
      className={`report-cases__row${waiting && !current ? ' report-cases__row--wait' : ''}${open ? ' report-cases__row--open' : ''}`}
    >
      <div className="report-cases__main">
        <span className="report-cases__head">
          <span className="report-cases__id">{c.file}</span>
          <span className="report-cases__end">
            {current ? (
              <span
                className="button__spinner report-cases__spinner"
                aria-hidden="true"
              />
            ) : c.result === 'pending' ? (
              t('ai.test.waiting')
            ) : c.result === 'not_run' ? (
              t('ai.test.not_run')
            ) : c.result === 'ok' ? (
              <Badge tone="ok">
                <Check aria-hidden="true" />
                {t('ai.test.ok')}
              </Badge>
            ) : (
              <Badge tone="err">
                <X aria-hidden="true" />
                {t('ai.test.failed_badge')}
              </Badge>
            )}
            {answers && (
              <span className="report-cases__chevron" aria-hidden="true">
                {c.answer && <ChevronDown />}
              </span>
            )}
          </span>
        </span>
        {!waiting && c.result !== 'ok' && (
          // Admin diagnostics, as the server sends them.
          <span className="report-cases__why" lang="en">
            {problems.map((p, i) => (
              <span key={i}>{p}</span>
            ))}
          </span>
        )}
        {/* Covers the whole row, as in «Model comparison». */}
        {c.answer && (
          <button
            type="button"
            className="report-cases__toggle"
            aria-expanded={open}
            aria-controls={open ? answerId : undefined}
            aria-label={`${c.file}: ${t('ai.test.answer')}`}
            onClick={() => setOpen(!open)}
          />
        )}
      </div>
      {open && c.answer && (
        <div id={answerId} className="report-cases__answer">
          <span className="report-cases__label">{t('ai.test.answer')}</span>
          <div className="report-cases__text">{c.answer}</div>
        </div>
      )}
    </li>
  );
}
