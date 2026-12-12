import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { ADMIN, signIn } from './app';

// The service worker would answer the API itself, past page.route.
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
test.setTimeout(90_000);

const DAY_MS = 86_400_000;
const day = (ago: number) =>
  new Date(Date.now() - ago * DAY_MS).toLocaleDateString('sv');

/** A user of its own: three weeks of food and weigh-ins make the suggestion. */
async function seed(page: Page, name: string, targetWeightKg = 80) {
  await signIn(page);
  const invite = await page.request.post('/api/admin/invites', {
    data: { email: `${name}-${Date.now()}@example.com` },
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
        sex: 'male',
        birthDate: '1990-01-01',
        heightCm: 180,
        weightKg: 90,
        activity: 'moderate',
        goal: 'lose',
        targetWeightKg,
        deadline: null,
      },
      manual: { kcal: 2400, proteinPct: 30, fatPct: 30, carbsPct: 40 },
    },
  });
  expect(profile.ok()).toBe(true);
  for (let ago = 1; ago <= 30; ago++) {
    const w = await page.request.put(`/api/weighings/${day(ago)}`, {
      data: { weightKg: 88 + ago * 0.05 },
    });
    expect(w.ok()).toBe(true);
    if (ago > 21) continue;
    const meal = await page.request.post('/api/meals', {
      data: {
        clientId: randomUUID(),
        eatenAt: new Date(Date.now() - ago * DAY_MS).toISOString(),
        tzOffsetMin: -new Date().getTimezoneOffset(),
        localDate: day(ago),
        mealType: 'lunch',
        items: [
          {
            name: 'Check-in lunch',
            grams: 500,
            kcal: 2000,
            proteinG: 100,
            fatG: 60,
            carbsG: 250,
            source: 'manual',
          },
        ],
      },
    });
    expect(meal.ok()).toBe(true);
  }
}

test('Weekly check-in from Weight: apply the suggested target, then undo (OCT-904)', async ({
  page,
  browserName,
}) => {
  await seed(page, `checkin-${browserName}`);
  await page.goto('/weight');
  await page.getByRole('link', { name: /Weekly check-in/ }).click();
  await expect(page).toHaveURL(/\/weight\/checkin$/);
  const conclusion = page.getByRole('region', { name: 'Conclusion' });
  await expect(conclusion).toContainText('Suggested new target');
  await conclusion.getByRole('button', { name: 'Apply' }).click();
  await expect(conclusion).toContainText('Target set to');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(conclusion).toContainText('Suggested new target');
  await expect(conclusion.getByRole('button', { name: 'Apply' })).toBeEnabled();
});

test('Today card opens the check-in, then is gone until next Monday (OCT-905)', async ({
  page,
  browserName,
}) => {
  await seed(page, `checkin-card-${browserName}`);
  // The narrowest phone: the card fits without a sideways scroll.
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  const card = page.getByRole('region', { name: 'Weekly check-in' });
  await expect(card).toContainText('A target suggestion is ready');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await card.getByRole('button', { name: 'Open' }).click();
  await expect(page).toHaveURL(/\/weight\/checkin$/);
  await expect(page.getByRole('region', { name: 'Conclusion' })).toContainText(
    'Suggested new target',
  );
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.remaining')).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('Goal reached: switch to maintenance, then undo (OCT-906)', async ({
  page,
  browserName,
}) => {
  // The trend is ≈ 88.1 kg and losing: 89 kg is reached.
  await seed(page, `checkin-goal-${browserName}`, 89);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/weight/checkin');
  const conclusion = page.getByRole('region', { name: 'Conclusion' });
  await expect(conclusion).toContainText('Goal reached');
  await expect(conclusion).toContainText('your actual expenditure');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await conclusion
    .getByRole('button', { name: 'Switch to maintenance' })
    .click();
  await expect(conclusion).toContainText('You’re on maintenance');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(conclusion).toContainText('Goal reached');
  await expect(
    conclusion.getByRole('button', { name: 'Switch to maintenance' }),
  ).toBeEnabled();
  await expect(
    conclusion.getByRole('button', { name: 'Continue as is' }),
  ).toBeVisible();
});
