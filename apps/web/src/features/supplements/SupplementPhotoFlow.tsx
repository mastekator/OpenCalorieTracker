import { useEffect, useRef, useState } from 'react';
import { ScanText, SearchX } from 'lucide-react';
import { z } from 'zod';
import { SUPPLEMENT_UNITS, type SupplementLabel } from '@oct/shared';
import { api, ApiError, isDemoOff } from '../../api/client';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useAiConsent } from '../ai/AiConsent';
import { ImageDecodeError, prepareImage } from '../meals/prepareImage';
import { useDoseText } from './format';
import type { SupplementDraft } from './SupplementForm';
import '../meals/RecognitionState.css';
import './SupplementPhotoFlow.css';

const labelSchema = z.object({
  result: z.enum(['label', 'guess', 'not_found']),
  name: z.string().nullable(),
  doseAmount: z.number().nullable(),
  doseUnit: z.enum(SUPPLEMENT_UNITS).nullable(),
});

type Step =
  | { at: 'hint' }
  | { at: 'wait'; url: string }
  | { at: 'check'; url: string; label: SupplementLabel }
  | { at: 'none' };

type Props = {
  /** A photo already chosen (desktop drop, paste, picker): reading starts at once, no 4.1. */
  file?: File;
  /** The form to open: a draft from the photo, or none for «Enter manually». */
  onDone: (draft?: SupplementDraft) => void;
  onClose: () => void;
};

/**
 * OCT-144 4.1–4.7 (ADR-0025 §5): hint, reading, «Check» for a guess, not found. A label answer and
 * an AI error go straight to the form (4.3, 4.8). Leaving cancels the request; the photo is not kept.
 */
export function SupplementPhotoFlow({ file, onDone, onClose }: Props) {
  const { t } = useT();
  const withConsent = useAiConsent();
  const doseText = useDoseText();
  const [step, setStep] = useState<Step>(
    file ? { at: 'wait', url: '' } : { at: 'hint' },
  );
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const ctrl = useRef<AbortController | null>(null);
  const url = useRef('');

  const read = async (f: File) => {
    ctrl.current?.abort();
    const c = (ctrl.current = new AbortController());
    URL.revokeObjectURL(url.current);
    url.current = URL.createObjectURL(f);
    setStep({ at: 'wait', url: url.current });
    // One id per photo: a retry after the consent dialog gets the same answer (ADR-0025 §5).
    const requestId = crypto.randomUUID();
    try {
      const body = await prepareImage(f);
      const label = await withConsent('photo', () =>
        api(`/api/ai/supplements/label?requestId=${requestId}`, labelSchema, {
          method: 'POST',
          body,
          signal: c.signal,
        }),
      );
      if (c.signal.aborted) return;
      if (label.result === 'not_found') setStep({ at: 'none' });
      else if (label.result === 'guess')
        setStep({ at: 'check', url: url.current, label });
      else onDone({ mode: 'label', ...label });
    } catch (err) {
      if (c.signal.aborted) return;
      if (isDemoOff(err)) return onClose();
      if (err instanceof ImageDecodeError)
        return onDone({ mode: 'error', error: 'photo_invalid' });
      if (!(err instanceof ApiError)) throw err;
      onDone({ mode: 'error', error: err.code });
    }
  };

  useEffect(() => {
    if (file) void read(file);
    return () => {
      ctrl.current?.abort();
      URL.revokeObjectURL(url.current);
    };
  }, []);

  const picked = (event: React.ChangeEvent<HTMLInputElement>) => {
    const f = event.target.files?.[0];
    event.target.value = ''; // the same file can be chosen again
    if (f) void read(f);
  };
  const manual = (
    <Button variant="tonal" onClick={() => onDone()}>
      {t('supp.way_manual')}
    </Button>
  );

  let title = t('supp.way_photo');
  let body;
  let footer;
  if (step.at === 'hint') {
    body = (
      <div className="supp-photo">
        <ScanText className="supp-photo__icon" aria-hidden="true" />
        <p>{t('supp.photo_hint')}</p>
      </div>
    );
    footer = (
      <div className="supp-photo__footer">
        <Button onClick={() => camera.current?.click()}>
          {t('supp.photo_take')}
        </Button>
        <Button variant="tonal" onClick={() => gallery.current?.click()}>
          {t('supp.photo_gallery')}
        </Button>
      </div>
    );
  } else if (step.at === 'wait') {
    body = (
      <div className="recog__wait" role="status">
        <div className="recog__photo">
          {step.url && <img src={step.url} alt="" />}
          <span className="recog__glint" aria-hidden="true" />
        </div>
        <p className="recog__title">{t('supp.reading')}</p>
        <p className="recog__hint">{t('supp.reading_time')}</p>
      </div>
    );
    footer = <div className="supp-photo__footer">{manual}</div>;
  } else if (step.at === 'check') {
    const { label } = step;
    title = t('supp.check_title');
    body = (
      <div className="supp-photo supp-photo--check">
        {step.url && (
          <img className="supp-photo__shot" src={step.url} alt="" />
        )}
        <div className="supp-photo__card">
          <p className="supp-photo__looks">{t('supp.looks_like')}</p>
          <p className="supp-photo__name">{label.name}</p>
          <p className="supp-photo__dose">
            {doseText(label) ?? t('supp.dose_unknown')}
          </p>
        </div>
        <Banner tone="warning">{t('supp.not_from_label')}</Banner>
      </div>
    );
    footer = (
      <div className="supp-photo__footer">
        <Button onClick={() => onDone({ mode: 'checked', ...label })}>
          {t('supp.guess_yes')}
        </Button>
        <Button
          variant="tonal"
          onClick={() => onDone({ mode: 'guess', ...label })}
        >
          {t('supp.guess_fix')}
        </Button>
        <Button variant="tonal" onClick={() => setStep({ at: 'hint' })}>
          {t('supp.photo_label')}
        </Button>
      </div>
    );
  } else
    body = (
      <ScreenState
        icon={<SearchX />}
        role="status"
        title={t('supp.not_found')}
        action={
          <>
            <Button onClick={() => setStep({ at: 'hint' })}>
              {t('supp.retake')}
            </Button>
            {manual}
          </>
        }
      >
        {t('supp.not_found_body')}
      </ScreenState>
    );

  return (
    <Sheet open onClose={onClose} title={title} footer={footer}>
      {body}
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={picked}
      />
      <input
        ref={gallery}
        type="file"
        accept="image/*"
        hidden
        onChange={picked}
      />
    </Sheet>
  );
}
