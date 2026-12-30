import { ChartPie } from 'lucide-react';
import { useT } from '../../i18n';
import { PersonMark } from '../PersonMark/PersonMark';
import '../List/List.css';
import './SplitList.css';

/** Who an accepted meal came from (OCT-1534 §1): a row like those of `SplitList`, with nothing to press. */
export function SplitFrom({
  name,
}: {
  /** Null once their account is deleted. */
  name: string | null;
}) {
  const { t } = useT();
  return (
    <div className="list">
      <ul className="list__rows">
        <li
          className={`split-list__item${name === null ? ' split-list__item--single' : ''}`}
        >
          {name === null ? (
            <span className="person-mark" aria-hidden="true">
              <ChartPie />
            </span>
          ) : (
            <PersonMark name={name} />
          )}
          <div className="split-list__main">
            <p className="split-list__name">
              {name ?? t('split.from.no_name')}
            </p>
            {name !== null && (
              <p className="split-list__note">{t('split.from.note')}</p>
            )}
          </div>
        </li>
      </ul>
    </div>
  );
}
