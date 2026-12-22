import type { ReactNode } from 'react';
import { scaleZone, type Scale } from '@oct/shared';
import { useT } from '../../i18n';
import { SEP } from '../../i18n/translate';
import './BodyScale.css';

const ZONES = ['low', 'normal', 'high'] as const;

type Props = {
  name: string;
  /** The value as shown, with its unit; null: not known, a dash. */
  text: string | null;
  /**
   * The same value and its bounds as numbers, rounded like the texts: the word never argues with
   * the numbers next to it. Without them only the value shows.
   */
  zones?: { value: number; scale: Scale; format: (bound: number) => string };
  /** Notes under the scale. */
  children?: ReactNode;
};

/** Marker position in zones, 0–3: proportional within its zone, never past the track's ends. */
function markerAt(value: number, { low, high }: Scale) {
  const at = 1 + (value - low) / (high - low);
  return Math.min(Math.max(at, 0.12), 2.88);
}

/** One «low / normal / high» scale (OCT-1223 W): three equal zones, named in words. */
export function BodyScale({ name, text, zones, children }: Props) {
  const { t } = useT();
  const zone = zones && scaleZone(zones.value, zones.scale);
  const low = zones?.format(zones.scale.low);
  const high = zones?.format(zones.scale.high);
  return (
    <div className="body-scale">
      {/* The picture is hidden from screen readers; they get one line with the same facts. */}
      <p className="sr-only">
        {name} {text ?? t('scales.unknown')}
        {zone && `, ${t(`scales.${zone}`)}. `}
        {zone && t('scales.range', { low: low!, high: high! })}
      </p>
      <div aria-hidden="true">
        <p className="body-scale__top">
          <span>{name}</span>
          <span>
            <b>{text ?? '—'}</b>
            {zone && (
              <span className="body-scale__zone">
                {SEP}
                {t(`scales.${zone}`)}
              </span>
            )}
          </span>
        </p>
        {zones && (
          <>
            <div className="body-scale__names">
              {ZONES.map((z) => (
                <span key={z} data-on={z === zone || undefined}>
                  {t(`scales.${z}`)}
                </span>
              ))}
            </div>
            <div className="body-scale__track">
              <i />
              <i />
              <i />
              <span
                className="body-scale__marker"
                style={{
                  left: `${(markerAt(zones.value, zones.scale) / 3) * 100}%`,
                }}
              />
            </div>
            <div className="body-scale__bounds">
              <span>{low}</span>
              <span>{high}</span>
            </div>
          </>
        )}
      </div>
      {children}
    </div>
  );
}
