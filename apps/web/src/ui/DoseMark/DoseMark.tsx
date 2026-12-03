import { Check, Plus } from 'lucide-react';
import './DoseMark.css';

const R = 12;
const C = 2 * Math.PI * R;
const GAP = 4.5;

/**
 * OCT-144 1.1: a supplement's mark for the day. Once a day — a ring; 2–4 times — a ring of
 * segments; plan met — a filled disc with a check; «as needed» (planned null) — a dashed ring with «+».
 */
export function DoseMark({
  done,
  planned,
  pulse = false,
}: {
  done: number;
  planned: number | null;
  /** OCT-144 1.1: a short pop right after a tap logs a dose. */
  pulse?: boolean;
}) {
  const seg = planned ? C / planned - GAP : 0;
  return (
    <span
      className={`dose-mark${pulse ? ' dose-mark--pulse' : ''}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 28 28">
        {planned === null ? (
          <circle className="dose-mark__dash" cx="14" cy="14" r={R} />
        ) : done >= planned ? (
          <circle className="dose-mark__disc" cx="14" cy="14" r={R + 1.5} />
        ) : planned === 1 ? (
          <circle className="dose-mark__arc" cx="14" cy="14" r={R} />
        ) : (
          Array.from({ length: planned }, (_, i) => (
            <circle
              key={i}
              className={`dose-mark__arc${i < done ? ' dose-mark__arc--on' : ''}`}
              cx="14"
              cy="14"
              r={R}
              strokeDasharray={`${seg} ${C - seg}`}
              transform={`rotate(${-90 + (i * 360) / planned + (GAP / C) * 180} 14 14)`}
            />
          ))
        )}
      </svg>
      {planned === null ? (
        <Plus className="dose-mark__plus" />
      ) : (
        done >= planned && <Check className="dose-mark__check" />
      )}
    </span>
  );
}
