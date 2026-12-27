import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { DemoBar } from '../ui/DemoBar/DemoBar';
import {
  DemoUnavailableSheet,
  type DemoAction,
} from '../ui/DemoUnavailableSheet/DemoUnavailableSheet';
import { useToast } from '../ui/Toast/Toast';
import { noStore, resetDemo, silentlyReset, UNAVAILABLE_EVENT } from './server';

/** Survives the reload «Reset» ends with: the toast comes after it. */
const RESET_KEY = 'oct.demoReset';
// Once per page load: StrictMode runs effects twice.
let told = false;

/** The action a request the demo cannot answer belongs to, by its address. */
export function demoAction(path: string): DemoAction {
  if (path.startsWith('/api/norm-agent')) return 'agent';
  if (path.startsWith('/api/ai/refine')) return 'refine';
  if (path.startsWith('/api/barcodes/') || path.includes('mode=label'))
    return 'barcode';
  if (/^\/api\/ai\/recipes\/\d+\/check$/.test(path)) return 'check';
  if (path.startsWith('/api/ai/recipes/')) return 'recipe';
  if (path.includes('mode=ingredients')) return 'ingredients';
  return 'server';
}

/** The demo bar, wired to the demo server (ADR-0043 §5); only the demo build loads this module. */
export function DemoTop() {
  const { t } = useT();
  const toast = useToast();
  const [action, setAction] = useState<DemoAction | null>(null);
  useEffect(() => {
    const show = (e: Event) =>
      setAction(demoAction((e as CustomEvent<string>).detail));
    window.addEventListener(UNAVAILABLE_EVENT, show);
    return () => window.removeEventListener(UNAVAILABLE_EVENT, show);
  }, []);
  useEffect(() => {
    if (told) return;
    told = true;
    if (sessionStorage.getItem(RESET_KEY)) {
      sessionStorage.removeItem(RESET_KEY);
      toast({ text: t('demo.reset_done') });
    } else if (silentlyReset) toast({ text: t('demo.updated') });
  }, [t, toast]);
  const framed = window.parent !== window;
  // The app takes the height the bar leaves; the frame hides scrollbars (ui/DemoBar/DemoBar.css).
  useEffect(() => {
    const names = framed ? ['demo', 'demo-framed'] : ['demo'];
    const html = document.documentElement.classList;
    html.add(...names);
    return () => html.remove(...names);
  }, [framed]);
  const bar = useRef<HTMLDivElement>(null);
  // Award toasts drop in from the top: they go under the bar and its warning, not over «Reset».
  useEffect(() => {
    const el = bar.current;
    const root = document.documentElement.style;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() =>
      root.setProperty('--demo-bar-offset', `${el.offsetHeight}px`),
    );
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.removeProperty('--demo-bar-offset');
    };
  }, []);
  // The demo lives at <site>/demo/ (ADR-0043 §2).
  const siteUrl = `${import.meta.env.BASE_URL}../`;
  return (
    <>
      <div ref={bar}>
        <DemoBar
          framed={framed}
          noStore={noStore}
          siteUrl={siteUrl}
          onReset={() => {
            // Before resetDemo(): it reloads the page.
            sessionStorage.setItem(RESET_KEY, '1');
            void resetDemo();
          }}
        />
      </div>
      <DemoUnavailableSheet
        action={action}
        onClose={() => setAction(null)}
        framed={framed}
        siteUrl={siteUrl}
      />
    </>
  );
}
