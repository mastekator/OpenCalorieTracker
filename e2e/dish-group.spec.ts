import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { signIn } from './app';

// Only the bundle has the final order of the styles, so the stories cannot catch this (OCT-1424).
test('desktop: a dish with parts keeps its end padding, its pencil lines up with those of the parts', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  const tag = randomUUID().slice(0, 8);
  const name = `Siomay ${tag}`;
  const part = `Dumplings ${tag}`;
  const partOf = { id: randomUUID(), name };
  const day = await page.evaluate(() => new Date().toLocaleDateString('sv'));
  const res = await page.request.post('/api/meals', {
    data: {
      clientId: randomUUID(),
      eatenAt: new Date().toISOString(),
      tzOffsetMin: 0,
      localDate: day,
      mealType: 'snack',
      items: [part, 'Peanut sauce'].map((item) => ({
        name: item,
        grams: 100,
        kcal: 100,
        proteinG: 1,
        fatG: 1,
        carbsG: 1,
        source: 'manual',
        partOf,
      })),
    },
  });
  expect(res.ok()).toBe(true);
  // The meal opens once the device has it.
  await page.reload();
  await page.getByRole('button', { name: new RegExp(tag) }).click();

  const row = page.locator('.dish-group');
  const toggle = page.getByRole('button', { name: new RegExp(`^${name}, `) });
  await expect(toggle).toBeVisible();
  await expect(row).toHaveCSS('padding-right', '16px');

  await toggle.click();
  await expect(row).toHaveCSS('padding-right', '16px');
  const x = async (label: string) =>
    (await page
      .getByRole('button', { name: `Edit ${label}`, exact: true })
      .boundingBox())!.x;
  expect(await x(name)).toBeCloseTo(await x(part), 0);
});
