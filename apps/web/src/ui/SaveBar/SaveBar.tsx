import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { bottomBar } from '../Toast/bottomBar';
import './SaveBar.css';

type Props = {
  /** The new goal as text («1 810 kcal»); null when there's none yet (8.3). */
  preview: string | null;
  onSave: () => void;
  /** No edits to save. A field with an error keeps it active: the press leads there. */
  disabled?: boolean;
  loading?: boolean;
  /** Only the dietary restrictions changed: «Your goal stays the same» with the current goal (OCT-150 P.2). */
  same?: boolean;
};

/**
 * Phone: bar above the tab bar with the live preview, shown while there are
 * edits (AC-1.2). Desktop (D.1): a plain Save button in the sticky column.
 */
export function SaveBar({ preview, onSave, disabled, loading, same }: Props) {
  const { t } = useT();
  return (
    <div className={`save-bar${same ? ' save-bar--same' : ''}`} ref={bottomBar}>
      <p className="save-bar__preview">
        <small>
          {t(
            same
              ? 'save.same'
              : preview === null
                ? 'save.none'
                : 'save.preview',
          )}
        </small>
        {preview !== null && <b>{preview}</b>}
      </p>
      <Button onClick={onSave} disabled={disabled} loading={loading}>
        {t(loading ? 'save.saving' : 'save.action')}
      </Button>
    </div>
  );
}
