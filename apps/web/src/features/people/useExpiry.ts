import { useEffect, useState } from 'react';

/** Draws again when the next offer expires. */
export function useExpiry(offers: { expiresAt: string }[] | undefined) {
  const [passed, setPassed] = useState(0);
  // The effect runs later: a deadline that passes in between is still drawn as ahead.
  const drawnAt = Date.now();
  useEffect(() => {
    const ahead = (offers ?? [])
      .map((o) => Date.parse(o.expiresAt))
      .filter((at) => at > drawnAt);
    if (!ahead.length) return;
    const timer = setTimeout(
      () => setPassed((n) => n + 1),
      Math.max(0, Math.min(...ahead) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [offers, passed]);
}
