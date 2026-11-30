import { useRef, useState } from 'react';
import { ChevronDown, CircleAlert, RefreshCw } from 'lucide-react';
import { Link } from 'wouter';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { copyText } from '../CopySheet/CopySheet';
import { ScreenState } from '../ScreenState/ScreenState';
import './ErrorScreen.css';

/** A chunk or asset of an older deploy is gone: only a reload helps (OCT-582). */
export const isChunkError = (error: Error) =>
  /dynamically imported module|Importing a module script failed|error loading dynamically|Unable to preload CSS/i.test(
    error.message,
  );

type Props = {
  error: Error;
  onRetry: () => void;
  /** Outside the router and providers: «Go to Today» reloads the page at /. */
  root?: boolean;
};

/** What a screen shows when its render throws, instead of a white page (OCT-582). */
export function ErrorScreen({ error, onRetry, root = false }: Props) {
  const { t } = useT();
  const pre = useRef<HTMLPreElement>(null);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  const chunk = isChunkError(error);
  const report = `OpenCalorieTracker ${__APP_VERSION__}\n${error.stack ?? `${error.name}: ${error.message}`}`;

  const onCopy = async () => {
    if (await copyText(report)) return setCopy('copied');
    // No clipboard (plain http, webviews): the text selected, the system menu copies it.
    const range = document.createRange();
    if (pre.current) range.selectNodeContents(pre.current);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
    setCopy('failed');
  };

  const home = root ? (
    <a className="button button--plain" href={import.meta.env.BASE_URL}>
      {t('crash.today')}
    </a>
  ) : (
    <Link className="button button--plain" href="/">
      {t('crash.today')}
    </Link>
  );

  return (
    <ScreenState
      role="alert"
      focusTitle
      icon={chunk ? <RefreshCw /> : <CircleAlert />}
      tone={chunk ? 'neutral' : 'danger'}
      title={t(chunk ? 'crash.update_title' : 'crash.title')}
      children={t(chunk ? 'crash.update_body' : 'crash.body')}
      details={
        <details className="error-screen">
          <summary>
            {t('crash.details')}
            <ChevronDown className="error-screen__chevron" aria-hidden />
          </summary>
          <div className="error-screen__body">
            <pre ref={pre} className="error-screen__text">
              {report}
            </pre>
            <Button variant="tonal" small onClick={() => void onCopy()}>
              {t(copy === 'copied' ? 'crash.copied' : 'crash.copy')}
            </Button>
            {/* Always mounted: VoiceOver skips a live region added with its text.
                Hidden unless it shows the failure, so it adds no grid gap. */}
            <p
              role="status"
              className={copy === 'failed' ? undefined : 'error-screen__sr'}
            >
              {copy !== 'idle' &&
                t(copy === 'copied' ? 'crash.copied' : 'crash.copy_failed')}
            </p>
          </div>
        </details>
      }
      action={
        <>
          {chunk ? (
            <Button onClick={() => location.reload()}>
              {t('crash.update')}
            </Button>
          ) : (
            <Button variant="tonal" onClick={onRetry}>
              {t('common.retry')}
            </Button>
          )}
          {home}
        </>
      }
    />
  );
}
