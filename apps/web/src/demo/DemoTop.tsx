import { useEffect } from 'react';
import { useT } from '../i18n';
import { DemoBar } from '../ui/DemoBar/DemoBar';
import { useToast } from '../ui/Toast/Toast';
import { noStore, resetDemo, silentlyReset } from './server';

/** Survives the reload «Reset» ends with: the toast comes after it. */
const RESET_KEY = 'oct.demoReset';
// Once per page load: StrictMode runs effects twice.
let told = false;

/** The demo bar, wired to the demo server (ADR-0043 §5); only the demo build loads this module. */
export function DemoTop() {
  const { t } = useT();
  const toast = useToast();
  useEffect(() => {
    if (told) return;
    told = true;
    if (sessionStorage.getItem(RESET_KEY)) {
      sessionStorage.removeItem(RESET_KEY);
      toast({ text: t('demo.reset_done') });
    } else if (silentlyReset) toast({ text: t('demo.updated') });
  }, [t, toast]);
  return (
    <DemoBar
      framed={window.parent !== window}
      noStore={noStore}
      // The demo lives at <site>/demo/ (ADR-0043 §2).
      siteUrl={`${import.meta.env.BASE_URL}../`}
      onReset={() => {
        // Before resetDemo(): it reloads the page.
        sessionStorage.setItem(RESET_KEY, '1');
        void resetDemo();
      }}
    />
  );
}
