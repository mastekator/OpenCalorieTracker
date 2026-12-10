import { useEffect, useId, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import type { ReportData, Units } from '@oct/shared';
import { FileText, Lock, RectangleVertical, Share } from 'lucide-react';
import { saveFile } from '../../api/export';
import { useT } from '../../i18n';
import { useDesktop } from '../../styles/breakpoints';
import { Button } from '../../ui/Button/Button';
import { CopySheet, copyText } from '../../ui/CopySheet/CopySheet';
import { Sheet } from '../../ui/Sheet/Sheet';
import { Switch } from '../../ui/Switch/Switch';
import { useToast } from '../../ui/Toast/Toast';
import {
  exportDoc,
  hasPersonal,
  reportText,
  type ReportText,
} from './export/exportDoc';
import { renderImage } from './export/image';
import type { ReportMode } from './period';
import { personalLine } from './ReportHeader';
import { useReviewFormat } from './templateReview';
import './ShareSheet.css';

/** The last way and the switch, kept on this device. */
export const WAY_KEY = 'oct.report.share.way';
export const PERSONAL_KEY = 'oct.report.share.personal';

const WAYS = [
  ['image', RectangleVertical],
  ['text', FileText],
] as const;
type Way = (typeof WAYS)[number][0];

type Props = {
  data: ReportData;
  /** The AI text; null: the templates speak. */
  review: ReportText;
  /** The period as in the report's head, «October 2026». */
  title: string;
  mode: ReportMode;
  units: Units;
  /** Test seam: the picture without Canvas. */
  render?: typeof renderImage;
};

const canShareFiles = (file: File) =>
  typeof navigator.share === 'function' &&
  !!navigator.canShare?.({ files: [file] });

/** «Share report»: the way, what goes out, and the system menu or a download (OCT-925 §4). */
export function ShareSheet({
  open,
  onClose,
  data,
  review,
  title,
  mode,
  units,
  render = renderImage,
}: Props & { open: boolean; onClose: () => void }) {
  const f = useReviewFormat(units);
  const { t, locale } = f;
  const desktop = useDesktop();
  const toast = useToast();
  const hintId = useId();
  const [way, setWay] = useState<Way>(() =>
    localStorage.getItem(WAY_KEY) === 'text' ? 'text' : 'image',
  );
  const [on, setOn] = useState(
    () => localStorage.getItem(PERSONAL_KEY) !== '0',
  );
  const [file, setFile] = useState<File | null>(null);
  const [failed, setFailed] = useState(false);
  const [manual, setManual] = useState<string | null>(null);
  const canHide = hasPersonal(data, review);
  const personal = on || !canHide;
  // `f` is new on every render; it changes with the locale and the units.
  const doc = useMemo(() => {
    const format = { ...f, units, title, mode };
    return {
      blocks: exportDoc(data, review, { personal }, format),
      format,
    };
  }, [data, review, personal, units, title, mode, locale, t]);
  const name = `report-${data.from}_${data.to}.png`;

  // Drawn ahead: iOS opens the menu only within the tap itself.
  useEffect(() => {
    if (!open || way !== 'image') return;
    let live = true;
    setFile(null);
    setFailed(false);
    render(doc.blocks, doc.format).then(
      (blob) => live && setFile(new File([blob], name, { type: 'image/png' })),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [open, way, doc, name, render]);

  // The desktop always downloads or copies.
  const shareFile = !!file && !desktop && canShareFiles(file);
  const shareText = !desktop && typeof navigator.share === 'function';
  const send = async (message: ShareData, fallback: () => void) => {
    try {
      await navigator.share(message);
      onClose();
    } catch (err) {
      if ((err as Error).name !== 'AbortError') fallback();
    }
  };
  const copy = async (text: string) => {
    if (await copyText(text)) {
      // A toast in the closing dialog would go with it.
      flushSync(onClose);
      toast({ text: t('report.share.copied') });
    } else setManual(text);
  };
  const go = () => {
    if (way === 'text') {
      const text = reportText(doc.blocks, doc.format);
      if (shareText) void send({ text }, () => void copy(text));
      else void copy(text);
      return;
    }
    if (!file) return;
    const save = () => {
      saveFile(file);
      onClose();
    };
    if (shareFile) void send({ files: [file] }, save);
    else save();
  };
  const me = personalLine(data, units, f);

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={t('report.share.title')}
        footer={
          <Button
            onClick={go}
            loading={way === 'image' && !file && !failed}
            disabled={way === 'image' && failed}
          >
            {t(
              way === 'text'
                ? shareText
                  ? 'report.share.send'
                  : 'report.share.copy'
                : shareFile
                  ? 'report.share.send'
                  : 'report.share.download',
            )}
          </Button>
        }
      >
        <div className="share-sheet">
          <div
            className="share-sheet__card"
            role="radiogroup"
            aria-label={t('report.share.ways')}
          >
            {WAYS.map(([key, Icon]) => (
              <label key={key} className="share-sheet__way">
                <input
                  type="radio"
                  name="report-share-way"
                  className="share-sheet__radio"
                  checked={way === key}
                  onChange={() => {
                    setWay(key);
                    localStorage.setItem(WAY_KEY, key);
                  }}
                />
                <span className="share-sheet__icon" aria-hidden="true">
                  <Icon />
                </span>
                <span className="share-sheet__label">
                  {t(`report.share.way.${key}.title`)}
                  <small>{t(`report.share.way.${key}.sub`)}</small>
                </span>
              </label>
            ))}
          </div>
          {canHide && (
            <div className="share-sheet__card share-sheet__personal">
              <span className="share-sheet__label">
                {t('report.share.personal.title')}
                <small id={hintId}>
                  {on
                    ? me
                      ? t('report.share.personal.on_me', { me })
                      : t('report.share.personal.on')
                    : t('report.share.personal.off')}
                </small>
              </span>
              <Switch
                checked={on}
                label={t('report.share.personal.title')}
                aria-describedby={hintId}
                onChange={(next) => {
                  setOn(next);
                  localStorage.setItem(PERSONAL_KEY, next ? '1' : '0');
                }}
              />
            </div>
          )}
          <p className="share-sheet__note">
            <Lock aria-hidden="true" />
            {t('report.share.note')}
          </p>
          {failed && way === 'image' && (
            <p className="share-sheet__note" role="alert">
              {t('report.share.failed')}
            </p>
          )}
        </div>
      </Sheet>
      <CopySheet
        text={manual}
        title={t('report.share.copy')}
        onClose={() => setManual(null)}
      />
    </>
  );
}

/** The «Share» button of a report and its sheet. */
export function ShareButton(props: Props) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="tonal" onClick={() => setOpen(true)}>
        <Share aria-hidden="true" />
        {t('report.share.button')}
      </Button>
      <ShareSheet {...props} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
