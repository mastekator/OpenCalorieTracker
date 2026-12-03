import type { ReactNode } from 'react';
import './StatTile.css';

type Props = {
  label: ReactNode;
  /** Already formatted, e.g. «2 181». */
  value: ReactNode;
  unit?: ReactNode;
  /** Second line, e.g. «target 2,100». */
  sub?: ReactNode;
};

/** One number on a surface-2 tile (OCT-153 2.3): label, big value with a unit, a note. */
export function StatTile({ label, value, unit, sub }: Props) {
  return (
    <div className="stat-tile">
      <span className="stat-tile__label">{label}</span>
      <span className="stat-tile__value">
        {value}
        {unit && <small>{unit}</small>}
      </span>
      {sub && <span className="stat-tile__label">{sub}</span>}
    </div>
  );
}

/** Two tiles a row. */
export function StatGrid({ children }: { children: ReactNode }) {
  return <div className="stat-grid">{children}</div>;
}
