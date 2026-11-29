import { expect, test } from '@playwright/test';
import { signIn } from './app';

// page.route doesn't see what the service worker fetches.
test.use({ serviceWorkers: 'block' });

// No crashing route in the bundle (OCT-582): a local copy cached in a shape the app
// no longer reads, with the server out of reach so a sync doesn't replace it.
test('a crashed screen shows the error screen, the tab bar stays and leads away', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await signIn(page);
  await page.route('**/api/**', (route) => route.fulfill({ status: 503 }));
  await page.evaluate(async () => {
    const name = (await indexedDB.databases()).find((d) =>
      d.name?.startsWith('oct-'),
    )!.name!;
    const db = await new Promise<IDBDatabase>((ok, fail) => {
      const open = indexedDB.open(name);
      open.onsuccess = () => ok(open.result);
      open.onerror = () => fail(open.error);
    });
    await new Promise((ok, fail) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put({ broken: true }, 'profile');
      tx.oncomplete = ok;
      tx.onerror = () => fail(tx.error);
    });
    db.close();
  });

  await page.getByRole('link', { name: 'Profile' }).first().click();
  const alert = page.getByRole('alert');
  await expect(alert.getByRole('heading')).toHaveText(
    'This screen didn’t open',
  );
  expect(errors.length).toBeGreaterThan(0);

  await page.getByText('Details').click();
  await expect(alert.locator('pre')).toContainText('OpenCalorieTracker');

  // The shell stays: its navigation leaves the error.
  await page.getByRole('link', { name: 'Settings' }).first().click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
