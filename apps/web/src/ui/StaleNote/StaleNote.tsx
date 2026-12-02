import { TriangleAlert } from 'lucide-react';
import { READY_STALE_DAYS, readyAgeDays } from '@oct/shared';
import { useT } from '../../i18n';
import './StaleNote.css';

/** «Standing for n days — check it» for leftovers past the threshold, else '' (OCT-629 §6). */
export function useStaleText(cookedAt: string | undefined, now: Date) {
  const { t, num } = useT();
  const age = cookedAt ? readyAgeDays(cookedAt, now) : 0;
  return age > READY_STALE_DAYS
    ? t('ready.stale', { count: age, n: num(age) })
    : '';
}

/** The warning line under a leftover's name; nothing without text. */
export function StaleNote({ text }: { text: string }) {
  if (!text) return null;
  return (
    <span className="stale-note">
      <TriangleAlert aria-hidden="true" />
      {text}
    </span>
  );
}
