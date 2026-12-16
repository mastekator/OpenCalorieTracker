import { healthAndroid } from './health';

/**
 * The iOS system text size (Dynamic Type) as the root font size: every text token is in rem.
 * `-apple-system-body` is 17 px at the default size, the app's root is 16 px, hence 16/17.
 */
// Bounds: up to 1.5× (24 px), past it the layouts are not ready; smaller system sizes keep 16 px.
export const rootSize = (bodyPx: number) =>
  Math.min(24, Math.max(16, (bodyPx * 16) / 17));

export function applyTextSize() {
  const probe = document.createElement('span');
  probe.style.font = '-apple-system-body';
  document.body.append(probe);
  const px = parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();
  if (px > 0) document.documentElement.style.fontSize = `${rootSize(px)}px`;
}

/** Native iOS only: Android's WebView already follows its font scale. */
export function followTextSize() {
  if (healthAndroid()) return;
  applyTextSize();
  // A size changed in iOS Settings applies when the user comes back to the app.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') applyTextSize();
  });
}
