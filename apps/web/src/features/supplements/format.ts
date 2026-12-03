import type { SupplementUnit } from '@oct/shared';
import { useT } from '../../i18n';

/** «2 000 IU», «1 capsule», «0.5 tablet»; null without a dose. */
export function useDoseText() {
  const { t, locale } = useT();
  const fmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  return (s: { doseAmount: number | null; doseUnit: SupplementUnit | null }) =>
    s.doseAmount === null || s.doseUnit === null
      ? null
      : t(`supplements.units.${s.doseUnit}`, {
          count: s.doseAmount,
          n: fmt.format(s.doseAmount),
        });
}

/** ADR-0025 §3: a dose on a past day gets that date with the current local time. */
export function nowOn(date: string, now = new Date()) {
  const [y, m, d] = date.split('-').map(Number);
  const at = new Date(now);
  at.setFullYear(y!, m! - 1, d!);
  return at.toISOString();
}
