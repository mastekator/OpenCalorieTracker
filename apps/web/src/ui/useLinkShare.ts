import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { NATIVE } from '../native/flag';
import { nativeShareText } from '../native/share';
import { useToast } from './Toast/Toast';

/** «Share» and «Copy» for a link shown once; the element with the link takes `linkRef`. */
export function useLinkShare(url: string) {
  const { t } = useT();
  const toast = useToast();
  const linkRef = useRef<HTMLParagraphElement>(null);
  /** The link has left the sheet: closing needs no question. */
  const [saved, setSaved] = useState(false);
  /** Counts failed copies: each one selects the link again. */
  const [failed, setFailed] = useState(0);

  // After the render: the link may appear only once copying has failed.
  useEffect(() => {
    if (!failed || !linkRef.current) return;
    const range = document.createRange();
    range.selectNodeContents(linkRef.current);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
  }, [failed]);

  async function share() {
    try {
      if (NATIVE) {
        if (!(await nativeShareText({ url }))) return;
      } else await navigator.share({ url });
      setSaved(true);
    } catch {
      // Cancelled (AbortError) or refused: the link is not out yet.
    }
  }

  async function copy() {
    try {
      // Missing outside a secure context (plain HTTP): falls to the manual path.
      await navigator.clipboard.writeText(url);
      setSaved(true);
      setFailed(0);
      toast({ text: t('link_ready.copied') });
    } catch {
      setFailed((n) => n + 1);
    }
  }

  return {
    // The app always has the system share menu.
    canShare: NATIVE || typeof navigator.share === 'function',
    linkRef,
    saved,
    /** The link is selected for copying by hand. */
    manual: failed > 0,
    share: () => void share(),
    copy: () => void copy(),
  };
}
