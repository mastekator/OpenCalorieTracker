import { expect, test, type Page } from '@playwright/test';
import { signIn } from './app';

// Every settings screen the user can open, admin ones included (the e2e user is the admin).
const ROUTES = [
  '/settings',
  '/settings/ai',
  '/settings/drinks',
  '/settings/password',
  '/settings/integrations',
  '/settings/integrations/barcode',
  '/settings/integrations/import',
  '/settings/integrations/export',
  '/settings/integrations/tokens',
  '/settings/integrations/webhooks',
  '/settings/integrations/mcp',
  '/settings/admin/ai',
  '/settings/admin/invites',
  '/settings/admin/users',
  '/settings/admin/integrations',
  '/settings/admin/blocks',
];

/** The screen rendered: a heading and the navigation, not the white page of a render crash. */
async function screenShows(page: Page, errors: Error[]) {
  await expect(page.getByRole('heading').first()).toBeVisible();
  await expect(page.getByRole('navigation').first()).toBeVisible();
  expect(errors).toEqual([]);
}

/** In-app navigation, as a tap does: a page.goto cuts running fetches short, and WebKit reports those. */
const openInApp = (page: Page, to: string) =>
  page.evaluate((to) => {
    history.pushState(null, '', to);
    dispatchEvent(new PopStateEvent('popstate'));
  }, to);

function collectErrors(page: Page) {
  const errors: Error[] = [];
  page.on('pageerror', (e) => errors.push(e));
  return errors;
}

test('every settings screen opens without an error', async ({ page }) => {
  const errors = collectErrors(page);
  await signIn(page);
  for (const route of ROUTES) {
    await openInApp(page, route);
    await expect(page).toHaveURL(route);
    await screenShows(page, errors);
  }
});

// OCT-581: a device that ran an older version keeps the integrations summary it cached
// then; the screen read the fields added later before the server answered.
test('integrations open over an old cached summary', async ({ page }) => {
  const errors = collectErrors(page);
  await signIn(page);
  await page.evaluate(async () => {
    const name = (await indexedDB.databases()).find((d) =>
      d.name?.startsWith('oct-'),
    )!.name!;
    const db = await new Promise<IDBDatabase>((ok, fail) => {
      const req = indexedDB.open(name);
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    });
    await new Promise((ok, fail) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(
        { barcode: { enabled: true, blocked: false } },
        'integrations',
      );
      tx.oncomplete = ok;
      tx.onerror = () => fail(tx.error);
    });
    db.close();
  });
  // The cached summary is all there is until the server answers.
  await page.route('**/api/integrations', (r) => r.abort());
  await openInApp(page, '/settings/integrations');
  await expect(
    page.getByRole('heading', { name: 'Integrations' }),
  ).toBeVisible();
  await screenShows(page, errors);
});
