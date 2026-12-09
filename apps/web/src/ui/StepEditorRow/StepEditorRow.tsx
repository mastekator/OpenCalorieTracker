import { useId, useRef } from 'react';
import { Camera, CircleAlert, GripVertical } from 'lucide-react';
import { usePhotoSrc } from '../../data/thumbs';
import { useT } from '../../i18n';
import { useDragReorder } from '../useDragReorder';
import '../WeightStepper/WeightStepper.css';
import './StepEditorRow.css';

type Props = {
  /** 0-based position in the list. */
  index: number;
  text: string;
  photoId: string | null;
  /** A photo is uploading: its button is disabled. */
  busy?: boolean;
  autoFocus?: boolean;
  /** Under the text; also marks it invalid. */
  error?: string;
  onTextChange: (text: string) => void;
  onPhoto: (file: File) => void;
  /** Tap on the handle (also Enter / VoiceOver): «Move up / Move down / Delete». */
  onMenu: () => void;
  /** Dragging the handle over another step's middle. */
  onMove: (to: number) => void;
};

/** One step in the recipe editor (OCT-160 2.4): number, text, photo, drag handle. */
export function StepEditorRow({
  index,
  text,
  photoId,
  busy = false,
  autoFocus,
  error,
  onTextChange,
  onPhoto,
  onMenu,
  onMove,
}: Props) {
  const { t } = useT();
  const fileInput = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const photoSrc = usePhotoSrc(photoId);
  const { dragging, handle } = useDragReorder({ index, onMove, onTap: onMenu });
  const i = index + 1;

  return (
    <li className="list__item step-item">
      <div
        className={`list-row step-editor-row${dragging ? ' step-editor-row--dragging' : ''}`}
      >
        <span className="step-editor-row__n" aria-hidden="true">
          {i}
        </span>
        <div className="step-editor-row__body">
          <textarea
            className={`step-editor-row__text${error ? ' step-editor-row__text--error' : ''}`}
            aria-label={t('editor.step_text', { i })}
            aria-invalid={!!error}
            aria-describedby={error ? errorId : undefined}
            placeholder={t('editor.step_ph')}
            value={text}
            maxLength={1000}
            rows={1}
            autoFocus={autoFocus}
            onChange={(e) => onTextChange(e.target.value)}
          />
          {error && (
            <p id={errorId} className="stepper__error" role="alert">
              <CircleAlert aria-hidden="true" />
              {error}
            </p>
          )}
          <div className="step-editor-row__photo">
            {photoSrc && <img src={photoSrc} alt="" />}
            <button
              type="button"
              className="step-editor-row__photo-button"
              aria-label={t(
                photoId
                  ? 'editor.step_photo_replace_label'
                  : 'editor.step_photo_add_label',
                { i },
              )}
              aria-busy={busy}
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              <Camera aria-hidden="true" />
              {t(photoId ? 'editor.step_photo_replace' : 'editor.step_photo')}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) onPhoto(file);
              }}
            />
          </div>
        </div>
        <button
          type="button"
          className="step-editor-row__grip"
          aria-label={t('editor.step_move', { i })}
          aria-haspopup="dialog"
          {...handle}
        >
          <GripVertical aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
