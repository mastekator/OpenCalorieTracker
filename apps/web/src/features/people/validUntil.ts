import { useT } from '../../i18n';

const dayOf = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);

/** «tomorrow, 14:20»: an invitation lives 24 hours, so its day is today or tomorrow. */
export function useValidUntil() {
  const { locale } = useT();
  return (iso: string) => {
    const at = Date.parse(iso);
    // Rounded: a day is 23 or 25 hours when the clock changes.
    const days = Math.round((dayOf(at) - dayOf(Date.now())) / 86_400_000);
    const day = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' });
    // «10:51 PM» stays on one line.
    return `${day.format(days, 'day')}, ${time.format(at).replace(/\s/g, '\u00a0')}`;
  };
}
