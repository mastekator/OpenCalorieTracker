import { useEffect, useRef, useState } from 'react';
import { Camera, CloudOff, ScanBarcode, SearchX, WifiOff } from 'lucide-react';
import { supplementPhotoSchema, type SupplementPhoto } from '@oct/shared';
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

type Draft = SupplementPhoto['draft'] &
  Pick<SupplementPhoto, 'dropped' | 'truncated' | 'compositionSource'> & {
    barcode?: string;
  };
export type Step =
  | { at: 'wait'; url: string }
  | { at: 'check'; url: string; draft: Draft }
  | { at: 'miss'; kind: 'code' | 'base' | 'nothing'; code: string | null }
  | { at: 'retry'; kind: 'down' | 'offline' };

/** OCT-931: the answer → the form draft, the «Check» step for a guess, or a miss screen. */
export function photoStep(
  r: SupplementPhoto,
  url = '',
): SupplementDraft | Step {
  const { barcode, label } = r;
  // OCT-1041: a read code goes with the draft and is saved with the supplement.
  const draft = {
    ...r.draft,
    dropped: r.dropped,
    truncated: r.truncated,
    compositionSource: r.compositionSource,
    barcode: barcode.code ?? undefined,
  };
  if (r.source === 'base')
    return label && draft.doseAmount != null
      ? { mode: 'both', ...draft }
      : { mode: 'barcode', ...draft };
  if (r.source === 'label')
    return label === 'guess'
      ? { at: 'check', url, draft }
      : {
          mode: 'label',
          ...draft,
          noBarcode: barcode.status === 'missing' || undefined,
        };
  // a read barcode missing from the base wins over a failed label: keep the code
  if (barcode.code) return { at: 'miss', kind: 'base', code: barcode.code };
  return label
    ? { at: 'miss', kind: 'nothing', code: null }
    : { at: 'miss', kind: 'code', code: null };
}

type Props = {
  /** The chosen photo: reading starts at once (OCT-929: no hint screen). */
  file: File;
  /** AI is on: the label is read too (only words the waiting screen). */
  ai?: boolean;
  /** The form to open: a draft from the photo, or none for «Enter manually». */
  onDone: (draft?: SupplementDraft) => void;
  /** «Enter barcode digits» on a miss, with the miss step for «Back»; none when lookups are off. */
  onDigits?: (miss: Step) => void;
  /** «Back» from the digits: show this step again instead of sending the photo (OCT-1041). */
  resume?: Step;
  onClose: () => void;
};

/**
 * OCT-931 (OCT-929 mockups): one photo → `POST /api/supplements/photo` → the form, «Check» for a
 * guess, a miss screen, or «Try again» (same photo, same requestId). The photo is not kept.
 */
export function SupplementPhotoFlow({
  file,
  ai = false,
  onDone,
  onDigits,
  resume,
  onClose,
}: Props) {
  const { t } = useT();
  const withConsent = useAiConsent();
  const doseText = useDoseText();
  const [step, setStep] = useState<Step>(resume ?? { at: 'wait', url: '' });
  const url = useRef('');
  const picker = useRef<HTMLInputElement>(null);
  const ctrl = useRef<AbortController | null>(null);
  // The photo being read: «Try again» sends the same bytes with the same id.
  const sent = useRef<{ file: File; requestId: string; body?: Blob }>(null);

  const send = async () => {
    ctrl.current?.abort();
    const c = (ctrl.current = new AbortController());
    const req = sent.current!;
    setStep({ at: 'wait', url: url.current });
    try {
      req.body ??= await prepareImage(req.file);
      const r = await withConsent('photo', () =>
        api(
          `/api/supplements/photo?requestId=${req.requestId}`,
          supplementPhotoSchema,
          { method: 'POST', body: req.body, signal: c.signal },
        ),
      );
      if (c.signal.aborted) return;
      const next = photoStep(r, url.current);
      if ('at' in next) setStep(next);
      else onDone(next);
    } catch (err) {
      if (c.signal.aborted) return;
      if (isDemoOff(err)) return onClose();
      if (err instanceof ImageDecodeError)
        return onDone({ mode: 'error', error: 'photo_invalid' });
      if (err instanceof ApiError && err.status === 0)
        return setStep({ at: 'retry', kind: 'offline' });
      if (err instanceof ApiError && err.code === 'barcode_lookup_unavailable')
        return setStep({ at: 'retry', kind: 'down' });
      onDone({
        mode: 'error',
        error: err instanceof ApiError ? err.code : 'internal',
      });
    }
  };

  const read = (f: File) => {
    URL.revokeObjectURL(url.current);
    url.current = URL.createObjectURL(f);
    try {
      // One id per photo (ADR-0025 §5). Without HTTPS crypto.randomUUID is missing: no hang.
      sent.current = { file: f, requestId: crypto.randomUUID() };
    } catch {
      return onDone({ mode: 'error', error: 'internal' });
    }
    void send();
  };

  useEffect(() => {
    if (!resume) read(file);
    return () => {
      ctrl.current?.abort();
      URL.revokeObjectURL(url.current);
    };
  }, []);

  const retake = (
    <Button onClick={() => picker.current?.click()}>
      <Camera aria-hidden="true" />
      {t('supp.retake')}
    </Button>
  );
  const manual = (
    variant: 'tonal' | 'plain' | 'primary' = 'tonal',
    code?: string | null,
  ) => (
    <Button
      variant={variant}
      onClick={() =>
        code ? onDone({ mode: 'code', barcode: code }) : onDone()
      }
    >
      {t('supp.way_manual')}
    </Button>
  );

  let title = t('supp.way_snap');
  let body;
  let footer;
  if (step.at === 'wait') {
    body = (
      <div className="recog__wait" role="status">
        <div className="recog__photo">
          {step.url && <img src={step.url} alt="" />}
          <span className="recog__glint" aria-hidden="true" />
        </div>
        <p className="recog__title">
          {t(ai ? 'supp.reading_pack' : 'supp.reading_bc')}
        </p>
        <p className="recog__hint">
          {t(ai ? 'supp.reading_pack_time' : 'supp.reading_bc_time')}
        </p>
      </div>
    );
    footer = <div className="supp-photo__footer">{manual()}</div>;
  } else if (step.at === 'check') {
    const { draft } = step;
    title = t('supp.check_title');
    body = (
      <div className="supp-photo supp-photo--check">
        {step.url && <img className="supp-photo__shot" src={step.url} alt="" />}
        <div className="supp-photo__card">
          <p className="supp-photo__looks">{t('supp.looks_like')}</p>
          <p className="supp-photo__name">{draft.name}</p>
          <p className="supp-photo__dose">
            {doseText(draft) ?? t('supp.dose_unknown_photo')}
          </p>
        </div>
        <Banner tone="warning">{t('supp.not_from_label')}</Banner>
      </div>
    );
    footer = (
      <div className="supp-photo__footer">
        <Button onClick={() => onDone({ mode: 'checked', ...draft })}>
          {t('supp.guess_yes')}
        </Button>
        <Button
          variant="tonal"
          onClick={() => onDone({ mode: 'guess', ...draft })}
        >
          {t('supp.guess_fix')}
        </Button>
        <Button variant="tonal" onClick={() => picker.current?.click()}>
          {t('supp.photo_label')}
        </Button>
      </div>
    );
  } else if (step.at === 'miss') {
    const base = step.kind === 'base';
    body = (
      <ScreenState
        icon={
          step.kind === 'code' ? (
            <ScanBarcode />
          ) : base ? (
            <SearchX />
          ) : (
            <Camera />
          )
        }
        role="status"
        focusTitle
        title={t(
          base
            ? 'supp.miss_base'
            : step.kind === 'code'
              ? 'supp.miss_code'
              : 'supp.not_found',
        )}
        action={
          base ? (
            <>
              {manual('primary', step.code)}
              <Button variant="plain" onClick={() => picker.current?.click()}>
                {t('supp.retake')}
              </Button>
            </>
          ) : (
            <>
              {retake}
              {onDigits && (
                <Button variant="tonal" onClick={() => onDigits(step)}>
                  <ScanBarcode aria-hidden="true" />
                  {t('supp.bc_enter')}
                </Button>
              )}
              {manual('plain')}
            </>
          )
        }
      >
        {base
          ? t('supp.miss_base_body', { code: step.code ?? '' })
          : t(
              step.kind === 'code'
                ? 'supp.miss_code_body'
                : 'supp.not_found_body',
            )}
      </ScreenState>
    );
  } else {
    const down = step.kind === 'down';
    body = (
      <ScreenState
        icon={down ? <CloudOff /> : <WifiOff />}
        tone="warning"
        role="status"
        focusTitle
        title={t(down ? 'supp.bc_down' : 'supp.offline')}
        action={
          <>
            <Button onClick={() => void send()}>{t('common.retry')}</Button>
            {manual('plain')}
          </>
        }
      >
        {t(down ? 'supp.bc_down_retry' : 'supp.offline_body')}
      </ScreenState>
    );
  }

  return (
    <Sheet open onClose={onClose} title={title} footer={footer}>
      {body}
      <input
        ref={picker}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const f = event.target.files?.[0];
          event.target.value = ''; // the same file can be chosen again
          if (f) read(f);
        }}
      />
    </Sheet>
  );
}
