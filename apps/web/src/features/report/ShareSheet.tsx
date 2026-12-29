import { useEffect, useId, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { withoutActivity, type ReportData, type Units } from '@oct/shared';
import {
  Files,
  FileText,
  GalleryHorizontalEnd,
  Lock,
  RectangleVertical,
  Share,
} from 'lucide-react';
import { saveFile } from '../../api/export';
import { NATIVE } from '../../native/flag';
import { nativeShare, nativeShareText } from '../../native/share';
import { useT } from '../../i18n';
import { useDesktop } from '../../styles/breakpoints';
import { Button } from '../../ui/Button/Button';
import { CopySheet, copyText } from '../../ui/CopySheet/CopySheet';
import { ProgressBar } from '../../ui/ProgressBar/ProgressBar';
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
import { renderPdf } from './export/pdfPages';
import { renderStories } from './export/stories';
import type { ReportMode } from './period';
import { personalLine } from './ReportHeader';
import { useReviewFormat } from './templateReview';
import './ShareSheet.css';

/** The last way and the switch, kept on this device. */
export const WAY_KEY = 'oct.report.share.way';
export const PERSONAL_KEY = 'oct.report.share.personal';

const WAYS = [
  ['image', RectangleVertical],
  ['stories', GalleryHorizontalEnd],
  ['pdf', Files],
  ['text', FileText],
] as const;
/** Between the downloads of the frames. */
const SAVE_PAUSE_MS = 400;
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
  /** Test seam: the frames without Canvas. */
  renderFrames?: typeof renderStories;
  /** Test seam: the PDF without Canvas. */
  renderPages?: typeof renderPdf;
};

const canShareFiles = (files: File[]) =>
  typeof navigator.share === 'function' && !!navigator.canShare?.({ files });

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
  renderFrames = renderStories,
  renderPages = renderPdf,
}: Props & { open: boolean; onClose: () => void }) {
  const f = useReviewFormat(units);
  const { t, locale } = f;
  const desktop = useDesktop();
  const toast = useToast();
  const hintId = useId();
  const [way, setWay] = useState<Way>(() => {
    const saved = localStorage.getItem(WAY_KEY);
    return WAYS.find(([key]) => key === saved)?.[0] ?? 'image';
  });
  const [on, setOn] = useState(
    () => localStorage.getItem(PERSONAL_KEY) !== '0',
  );
  /** The picture, all the frames of the series, or the PDF. */
  const [files, setFiles] = useState<File[] | null>(null);
  const [progress, setProgress] = useState({ k: 0, n: 0 });
  const [saving, setSaving] = useState(false);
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
  const name = `report-${data.from}_${data.to}`;

  // Drawn ahead: iOS opens the menu only within the tap itself.
  useEffect(() => {
    if (!open || way === 'text') return;
    const abort = new AbortController();
    const { signal } = abort;
    const png = (blob: Blob, suffix = '') =>
      new File([blob], `${name}${suffix}.png`, { type: 'image/png' });
    const draw = async () => {
      if (way === 'image') return [png(await render(doc.blocks, doc.format))];
      const onProgress = (k: number, n: number) =>
        !signal.aborted && setProgress({ k, n });
      const { blocks, format } = doc;
      if (way === 'pdf')
        return [
          new File(
            [await renderPages(blocks, format, onProgress, signal)],
            `${name}.pdf`,
            { type: 'application/pdf' },
          ),
        ];
      const frames = await renderFrames(blocks, format, onProgress, signal);
      return frames.map((blob, i) =>
        png(blob, `-${String(i + 1).padStart(2, '0')}`),
      );
    };
    setFiles(null);
    setProgress({ k: 0, n: 0 });
    setFailed(false);
    draw().then(
      (made) => !signal.aborted && setFiles(made),
      () => !signal.aborted && setFailed(true),
    );
    return () => abort.abort();
  }, [open, way, doc, name, render, renderFrames, renderPages]);

  // The desktop always downloads or copies.
  const stories = way === 'stories';
  const preparing = way !== 'text' && !files && !failed;
  // Until the files are ready empty ones ask whether such can go.
  const [ext, type] =
    way === 'pdf' ? ['pdf', 'application/pdf'] : ['png', 'image/png'];
  // The app always has the system share menu (nativeShare).
  const shareFile =
    NATIVE ||
    (!desktop &&
      canShareFiles(
        files ??
          Array.from(
            { length: stories ? 2 : 1 },
            (_, i) => new File(['x'], `${i}.${ext}`, { type }),
          ),
      ));
  const shareText =
    NATIVE || (!desktop && typeof navigator.share === 'function');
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
      if (NATIVE) {
        setSaving(true);
        nativeShareText({ text }).then(
          (sent) => {
            setSaving(false);
            if (sent) onClose();
          },
          () => {
            setSaving(false);
            void copy(text);
          },
        );
      } else if (shareText) void send({ text }, () => void copy(text));
      else void copy(text);
      return;
    }
    if (!files || saving) return;
    if (NATIVE) {
      setSaving(true);
      nativeShare(files).then(
        (sent) => {
          setSaving(false);
          if (sent) onClose();
        },
        () => {
          setSaving(false);
          flushSync(onClose);
          toast({ text: t('report.share.send_failed') });
        },
      );
      return;
    }
    const save = async () => {
      setSaving(true);
      for (const [i, file] of files.entries()) {
        // Browsers drop downloads that start all at once.
        if (i) await new Promise((done) => setTimeout(done, SAVE_PAUSE_MS));
        saveFile(file);
      }
      setSaving(false);
      onClose();
    };
    if (shareFile) void send({ files }, () => void save());
    else void save();
  };
  const me = personalLine(data, units, f);
  const v2 = data.v === 2 ? data : null;

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={t('report.share.title')}
        footer={
          <>
            {preparing && progress.n > 0 && (
              <div className="share-sheet__progress">
                <span role="status">
                  {t(
                    way === 'pdf'
                      ? 'report.share.preparing_pages'
                      : 'report.share.preparing',
                    progress,
                  )}
                </span>
                <ProgressBar
                  value={progress.k}
                  max={progress.n}
                  label={t(`report.share.way.${way}.title`)}
                />
              </div>
            )}
            <Button
              onClick={go}
              loading={preparing || saving}
              disabled={way !== 'text' && failed}
            >
              {t(
                way === 'text'
                  ? shareText
                    ? 'report.share.send'
                    : 'report.share.copy'
                  : shareFile
                    ? 'report.share.send'
                    : stories && !desktop
                      ? 'report.share.download_all'
                      : 'report.share.download',
              )}
            </Button>
            {stories && !desktop && !preparing && !failed && !shareFile && (
              <p className="share-sheet__hint">{t('report.share.no_multi')}</p>
            )}
          </>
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
                  {!on
                    ? t('report.share.personal.off')
                    : !hasPersonal(withoutActivity(data), review)
                      ? t('report.share.personal.only_act')
                      : t(
                          `report.share.personal.${
                            !me
                              ? 'on'
                              : v2?.weightBlock.body
                                ? 'on_me_body'
                                : 'on_me'
                          }${v2?.activity ? '_act' : ''}`,
                          { me: me ?? '' },
                        )}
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
          {failed && way !== 'text' && (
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
