import { expect, test, type Page } from '@playwright/test';
import { addMeal, signIn } from './app';

// Android browsers darken light pages on their own (Chrome "auto dark", Samsung Internet).
// Our light theme must stay ours: `color-scheme: only …` opts out (OCT-1002). Chromium emulates
// the browser setting through CDP.
test.skip(({ browserName }) => browserName !== 'chromium', 'CDP only');

const LIGHT = { bg: '#f8faf9', row: '#ffffff' };
const DARK = { bg: '#0e1110', row: '#171b19' };

/** The color on screen at (x, y), as #rrggbb. */
async function pixel(page: Page, x: number, y: number) {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
  return page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const ctx = new OffscreenCanvas(1, 1).getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const rgba = ctx.getImageData(0, 0, 1, 1).data;
    return (
      '#' +
      [...rgba.slice(0, 3)].map((v) => v.toString(16).padStart(2, '0')).join('')
    );
  }, png.toString('base64'));
}

const CASES = [
  { system: 'light', theme: 'Light', want: LIGHT },
  { system: 'light', theme: 'System', want: LIGHT },
  { system: 'dark', theme: 'Light', want: LIGHT },
  { system: 'dark', theme: 'System', want: DARK },
  { system: 'light', theme: 'Dark', want: DARK },
] as const;

test('the browser does not darken our themes', async ({ page }) => {
  // Every attempt signs in as the same user: a fresh name keeps the meal row unique.
  const meal = `Forced dark oatmeal ${crypto.randomUUID().slice(0, 8)}`;
  await signIn(page);
  await addMeal(page, meal);
  // A phone: the meal row is its own layer with a background there, as on the owner's Android.
  await page.setViewportSize({ width: 390, height: 844 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setAutoDarkModeOverride', { enabled: true });

  for (const { system, theme, want } of CASES) {
    const label = `system ${system}, theme ${theme}`;
    await page.emulateMedia({ colorScheme: system });
    // The theme is an account setting: the server copy wins over localStorage on load.
    await page.goto('/settings');
    await page
      .getByRole('radiogroup', { name: 'Theme' })
      .getByRole('radio', { name: theme })
      .click();
    const html = expect(page.locator('html'));
    if (theme === 'System') await html.not.toHaveAttribute('data-theme');
    else await html.toHaveAttribute('data-theme', theme.toLowerCase());
    await page.goto('/');
    const row = page.locator('.meal-row__open', { hasText: meal });
    await expect(page.locator('.splash')).toHaveCount(0);
    // On screen and clear of the fixed tab bar: scrolled "if needed" the row stays under it.
    await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await row.boundingBox())!;
    // Right inside the row's end (no text there) and the page edge.
    const y = Math.round(box.y + box.height / 2);
    expect(
      await pixel(page, Math.round(box.x + box.width - 3), y),
      `row, ${label}`,
    ).toBe(want.row);
    expect(await pixel(page, 1, y), `page, ${label}`).toBe(want.bg);
  }
});
