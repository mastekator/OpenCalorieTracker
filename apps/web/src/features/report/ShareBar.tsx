import { useEffect, useMemo, useState } from 'react';
import type { ReportData, ReviewText } from '@oct/shared';
import { Copy, Download, Lock, Share } from 'lucide-react';
import { saveFile } from '../../api/export';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { CopySheet, copyText } from '../../ui/CopySheet/CopySheet';
import { useToast } from '../../ui/Toast/Toast';
import type { ReportMode } from './period';
import { renderReportPng } from './renderReportPng';
import { reportText, shareView } from './share';
import './ShareBar.css';

type Props = {
  data: ReportData;
  /** The AI text; null shares the numbers only (AC-4.7). */
  review: ReviewText | null;
  /** The period as in the report's head, «October 2026». */
  title: string;
  mode: ReportMode;
  /** Test seam: the picture without Canvas. */
  render?: typeof renderReportPng;
};

const canShareFiles = (file: File) =>
  !!navigator.canShare && navigator.canShare({ files: [file] });

/**
 * «Share» (OCT-153 §4): the system menu with the PNG and the text at once, or
 * «Download image» and «Copy text» where the browser has no Web Share.
 */
export function ShareBar({
  data,
  review,
  title,
  mode,
  render = renderReportPng,
}: Props) {
  const { t, num, locale } = useT();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [manual, setManual] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const view = useMemo(() => shareView(data, review), [data, review]);
  const text = reportText(view, title, mode, { t, num });
  const name = `report-${data.from}-${data.to}.png`;

  // Drawn ahead: iOS opens the menu only within the tap itself.
  useEffect(() => {
    let live = true;
    setFile(null);
    render({ view, title, mode, locale, fmt: { t, num } }).then(
      (blob) => live && setFile(new File([blob], name, { type: 'image/png' })),
      () => {}, // no picture: the text still goes out
    );
    return () => {
      live = false;
    };
    // `t` and `num` change with the locale.
  }, [view, title, mode, locale, name, render]);

  const share = async () => {
    try {
      await navigator.share(
        file && canShareFiles(file) ? { files: [file], text } : { text },
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setFailed(true);
    }
  };
  const copy = async () => {
    if (await copyText(text)) toast({ text: t('report.share.copied') });
    else setManual(text);
  };

  return (
    <div className="share-bar">
      <p className="share-bar__note">
        <Lock aria-hidden="true" />
        {t('report.share.note')}
      </p>
      {typeof navigator.share === 'function' && !failed ? (
        <Button variant="tonal" onClick={() => void share()}>
          <Share aria-hidden="true" />
          {t('report.share.button')}
        </Button>
      ) : (
        <div className="share-bar__row">
          <Button
            variant="tonal"
            disabled={!file}
            onClick={() => file && saveFile(file)}
          >
            <Download aria-hidden="true" />
            {t('report.share.download')}
          </Button>
          <Button variant="tonal" onClick={() => void copy()}>
            <Copy aria-hidden="true" />
            {t('report.share.copy')}
          </Button>
        </div>
      )}
      <CopySheet
        text={manual}
        title={t('report.share.copy')}
        onClose={() => setManual(null)}
      />
    </div>
  );
}
