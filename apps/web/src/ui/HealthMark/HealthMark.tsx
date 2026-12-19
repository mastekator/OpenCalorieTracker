import { Heart } from 'lucide-react';
import type { DrinkEntry, HealthWeighing } from '@oct/shared';
import { useT } from '../../i18n';
import './HealthMark.css';

/** Where an entry came from, by its sample id's prefix; null once edited or entered by hand (ADR-0066 §1). */
export type HealthSource = 'apple_health' | 'health_connect';
export const healthSource = (
  e: HealthWeighing | DrinkEntry,
): HealthSource | null =>
  !e.healthId || e.healthEdited
    ? null
    : e.healthId.startsWith('hk:')
      ? 'apple_health'
      : e.healthId.startsWith('hc:')
        ? 'health_connect'
        : null;

/** The heart and the platform name of a weighing or a water log from Health (OCT-1129). */
export function HealthMark({ source }: { source: HealthSource }) {
  const { t } = useT();
  return (
    <span className="health-mark">
      <Heart aria-hidden="true" />
      <span>{t(`weight.source.${source}`)}</span>
    </span>
  );
}
