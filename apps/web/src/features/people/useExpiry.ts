import { useEffect, useState } from 'react';

/** Draws again when the next offer expires. */
export function useExpiry(offers: { expiresAt: string }[] | undefined) {
  const [passed, setPassed] = useState(0);
  useEffect(() => {
    const left = (offers ?? [])
      .map((o) => Date.parse(o.expiresAt) - Date.now())
      .filter((ms) => ms > 0);
    if (!left.length) return;
    const timer = setTimeout(() => setPassed((n) => n + 1), Math.min(...left));
    return () => clearTimeout(timer);
  }, [offers, passed]);
}
