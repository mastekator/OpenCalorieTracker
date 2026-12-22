import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { ADMIN, saveToday, serverMeals } from './app';

// The service worker would answer /api/ai/status itself, past page.route.
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
test.setTimeout(60_000);

test('«Log» on an AI idea: a draft, Save, each ingredient a dish of its own (OCT-825)', async ({
  page,
  browserName,
}) => {
  // The server is shared by the browser projects: names of their own per run.
  const names = [`Idea chicken ${browserName}`, `Idea bulgur ${browserName}`];
  const per100 = { kcal: 150, proteinG: 20, fatG: 3, carbsG: 10 };
  // A user of its own: other tests log meals today and could eat up any norm.
  // Through the API: an open admin app queues its own writes, and a switch of user before they
  // are sent brings up «Sign in with another account?» (OCT-1247).
  const login = await page.request.post('/api/auth/login', { data: ADMIN });
  expect(login.ok()).toBe(true);
  const invite = await page.request.post('/api/admin/invites', {
    data: { email: `ideas-${browserName}-${randomUUID()}@example.com` },
  });
  expect(invite.ok()).toBe(true);
  const { url } = (await invite.json()) as { url: string };
  const registered = await page.request.post('/api/auth/register', {
    data: {
      token: url
        .split('#')
        .pop()!
        .replace(/^token=/, ''),
      password: ADMIN.password,
      locale: 'en',
    },
  });
  expect(registered.ok()).toBe(true);
  const profile = await page.request.put('/api/profile', {
    data: {
      profile: {
        sex: null,
        birthDate: null,
        heightCm: null,
        weightKg: null,
        activity: null,
        goal: null,
        targetWeightKg: null,
        deadline: null,
      },
      manual: { kcal: 2000, proteinPct: 30, fatPct: 30, carbsPct: 40 },
    },
  });
  expect(profile.ok()).toBe(true);
  await page.route('**/api/ai/status', (r) =>
    r.fulfill({
      json: {
        recognition: 'ready',
        interview: 'ready',
        providerName: 'Demo',
        baseUrlHost: null,
        refineLimit: null,
      },
    }),
  );
  await page.route('**/api/ai/meal-ideas', (r) =>
    r.fulfill({
      json: {
        ideas: [
          {
            name: `Idea bowl ${browserName}`,
            servings: 1,
            topProtein: true,
            totals: { kcal: 300, proteinG: 40, fatG: 6, carbsG: 20 },
            ingredients: [
              { name: names[0], grams: 150, per100 },
              { name: names[1], grams: 50, per100 },
            ],
            steps: ['Cook.'],
          },
        ],
      },
    }),
  );
  // Today shows the stored AI status only, the recipe editor asks for it; both it and the
  // norm reach Today asynchronously: repeat until the button shows.
  const ideas = page.getByRole('button', { name: /^What to eat\?/ });
  await expect(async () => {
    const status = page.waitForResponse('**/api/ai/status');
    await page.goto('/kitchen/new');
    await status;
    await page.goto('/');
    await expect(ideas).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 40_000 });
  await ideas.click();
  await page
    .getByRole('button', { name: `Log: Idea bowl ${browserName}` })
    .click();
  await expect(page.getByText(names[0]!)).toBeVisible();
  await expect(
    page.getByText(`A draft from the idea “Idea bowl ${browserName}”`),
  ).toBeVisible();
  const post = page.waitForResponse(
    (r) => r.url().endsWith('/api/meals') && r.request().method() === 'POST',
  );
  await saveToday(page);
  expect((await post).ok()).toBe(true);
  await expect
    .poll(async () =>
      (await serverMeals(page)).some(
        (m) =>
          m.items.length === 2 &&
          m.items.every((i, n) => i.name === names[n]) &&
          m.items[0]!.grams === 150,
      ),
    )
    .toBe(true);
});
