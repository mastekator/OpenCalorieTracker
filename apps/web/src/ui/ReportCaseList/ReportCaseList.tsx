import { Check, X } from 'lucide-react';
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

/** One row per report case of a model test: id, ok or failed, the server's problem lines. */
export function ReportCaseList({ cases, running = false }: Props) {
  const { t } = useT();
  const current = running ? cases.findIndex((c) => c.result === 'pending') : -1;
  return (
    <ul className="report-cases">
      {cases.map((c, i) => {
        const waiting = c.result === 'pending' || c.result === 'not_run';
        // An error row has no problems, only `error <code or message>`.
        const problems = c.problems?.length ? c.problems : [c.result];
        return (
          <li
            key={c.file}
            className={`report-cases__row${waiting && i !== current ? ' report-cases__row--wait' : ''}`}
          >
            <span className="report-cases__head">
              <span className="report-cases__id">{c.file}</span>
              <span className="report-cases__end">
                {i === current ? (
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
          </li>
        );
      })}
    </ul>
  );
}
