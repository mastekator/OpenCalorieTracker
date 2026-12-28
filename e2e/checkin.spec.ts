import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { ADMIN } from './app';

// The service worker would answer the API itself, past page.route.
test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
test.setTimeout(90_000);

const DAY_MS = 86_400_000;

declare function lineCount(node: Node): number;
declare function brokenWords(node: Node): string[];
const day = (ago: number) =>
  new Date(Date.now() - ago * DAY_MS).toLocaleDateString('sv');

/** A user of its own: 30 days of food and weigh-ins make the suggestion, 21 days of food only «wait». */
async function seed(
  page: Page,
  name: string,
  targetWeightKg = 80,
  locale: 'en' | 'ru' = 'en',
  /** No weigh-ins in the last `noWeighDays` days. */
  noWeighDays = 0,
  /** The norm came from an accepted suggestion, not typed by hand (AC-9.26). */
  adaptive = false,
  mealDays = 30,
) {
  // Through the API: an open admin app queues its own writes, and a switch of user before they
  // are sent brings up «Sign in with another account?» (OCT-1247).
  const login = await page.request.post('/api/auth/login', { data: ADMIN });
  expect(login.ok()).toBe(true);
  const invite = await page.request.post('/api/admin/invites', {
    data: { email: `${name}-${randomUUID()}@example.com` },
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
      locale,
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
      manual: {
        kcal: 2400,
        proteinPct: 30,
        fatPct: 30,
        carbsPct: 40,
        ...(adaptive && { adaptiveAt: day(20) }),
      },
    },
  });
  expect(profile.ok()).toBe(true);
  for (let ago = 1; ago <= 30; ago++) {
    if (ago > noWeighDays) {
      const w = await page.request.put(`/api/weighings/${day(ago)}`, {
        data: { weightKg: 88 + ago * 0.05 },
      });
      expect(w.ok()).toBe(true);
    }
    if (ago > mealDays) continue;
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

test('One week is not enough for a lower target: Today, the check-in and Weight say the same (OCT-1445)', async ({
  page,
  browserName,
}) => {
  await seed(page, `checkin-wait-${browserName}`, 80, 'en', 0, false, 21);
  await page.setViewportSize({ width: 320, height: 700 });
  const title = 'Keeping your target for now';
  const reason = 'one week isn’t enough to tell';
  const fits = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
  await page.goto('/');
  const card = page.getByRole('region', { name: 'Weekly check-in' });
  await expect(card).toContainText(title);
  expect(await fits()).toBe(true);
  await card.getByRole('button', { name: 'Open' }).click();
  const conclusion = page.getByRole('region', { name: 'Conclusion' });
  for (const path of ['/weight/checkin', '/weight']) {
    await page.goto(path);
    await expect(conclusion).toContainText(title);
    await expect(conclusion).toContainText(reason);
    await expect(conclusion.getByRole('button')).toHaveCount(0);
    expect(await fits()).toBe(true);
  }
});

test('Goal reached: switch to maintenance, then undo (OCT-906)', async ({
  page,
  browserName,
}) => {
  // The trend is ≈ 88.1 kg and losing: 89 kg is reached.
  await seed(page, `checkin-goal-${browserName}`, 89, 'en', 0, true);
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

// OCT-1032: 320 px and 130 % text, no weigh-ins this week: no word breaks, the dates stay on one line.
for (const locale of ['en', 'ru'] as const)
  test(`Check-in at 320 px with 130 % text (${locale})`, async ({
    page,
    browserName,
  }) => {
    await seed(page, `checkin-narrow-${locale}-${browserName}`, 80, locale, 14);
    await page.addInitScript(
      (l) => localStorage.setItem('oct.locale', l),
      locale,
    );
    const fits = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
    await page.addInitScript(() => {
      // Lines of a node's text: its boxes at distinct heights.
      (window as unknown as { lineCount: (n: Node) => number }).lineCount = (
        node,
      ) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return new Set([...range.getClientRects()].map((r) => r.top)).size;
      };
      // Words of a text split over two lines.
      (
        window as unknown as { brokenWords: (n: Node) => string[] }
      ).brokenWords = (node) => {
        const text = node.firstChild!;
        const words = [...text.textContent!.matchAll(/\S+/g)];
        return words
          .filter((w) => {
            const range = document.createRange();
            range.setStart(text, w.index);
            range.setEnd(text, w.index + w[0].length);
            const tops = [...range.getClientRects()].map((r) => r.top);
            return new Set(tops).size > 1;
          })
          .map((w) => w[0]);
      };
    });
    const big = async () => {
      await page.addStyleTag({ content: 'html { font-size: 130% }' });
      await page.evaluate(() => document.fonts.ready);
    };
    const name = locale === 'ru' ? 'Итог недели' : 'Weekly check-in';
    const none = locale === 'ru' ? 'Взвешиваний не было' : /^No weigh.-.ins$/;
    const log = locale === 'ru' ? 'Записать вес' : 'Log weight';

    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/');
    const card = page.getByRole('region', { name });
    await expect(card).toBeVisible();
    await big();
    expect(await fits()).toBe(true);
    // «Weekly check-in · 16–22 Nov»: the title may wrap, the range may not.
    // The range is the caption's last text node.
    expect(
      await card
        .locator('.offer__cap')
        .evaluate((cap) => lineCount(cap.lastChild!)),
    ).toBe(1);

    await page.goto('/weight/checkin');
    const value = page.locator('.checkin__v', { hasText: none });
    await expect(value).toBeVisible();
    await big();
    expect(await fits()).toBe(true);
    expect(
      await page.locator('.checkin__dates').evaluate((el) => lineCount(el)),
    ).toBe(1);
    expect(await value.evaluate((el) => brokenWords(el))).toEqual([]);
    // «Взвешиваний» is too long for both on one line: the action goes under the value.
    const row = page.locator('.list__item--action', { has: value });
    const below = async () => {
      const [r, b] = await Promise.all([
        row.locator('.list-row').boundingBox(),
        row.getByRole('button', { name: log }).boundingBox(),
      ]);
      return b!.y >= r!.y + r!.height - 1;
    };
    expect(await below()).toBe(locale === 'ru');

    // A usual phone and text: the action stays on the value's line.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(value).toBeVisible();
    expect(await below()).toBe(false);
  });

// Here for seed(): a user with weigh-ins, so Today's weight card links to the screen.
test('A new screen opens at its top; back returns to the scrolled Today (OCT-1151)', async ({
  page,
  browserName,
}) => {
  await seed(page, `scroll-${browserName}`);
  await page.goto('/');
  const all = page.getByRole('button', { name: 'All weigh-ins' });
  await all.scrollIntoViewIfNeeded();
  await page.evaluate(() => scrollBy(0, 200));
  const before = await page.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(0);
  await all.click();
  await expect(page).toHaveURL(/\/weight$/);
  await expect(page.locator('.weight-screen__list')).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect
    .poll(() => page.evaluate(() => scrollY))
    .toBeGreaterThan(before / 2);
});

// Here for seed(). OCT-1252: in Safari 26 the hit area of the last table row covered the screen.
for (const width of [1024, 1280])
  test(`Weight on desktop: every control and row takes its own click, ${width} px (OCT-1252)`, async ({
    page,
    browserName,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await seed(page, `rows-${width}-${browserName}`);
    for (const ago of [1, 2, 3]) {
      const w = await page.request.put(`/api/weighings/${day(ago)}`, {
        data: { weightKg: 88, bodyFatPct: 25 },
      });
      expect(w.ok()).toBe(true);
    }
    await page.goto('/');
    await page.getByRole('button', { name: 'All weigh-ins' }).click();
    const rows = page.locator('.weight-screen__table tbody tr');
    // 30 from seed() and today's from the profile: the row index is the days ago.
    await expect(rows).toHaveCount(31);

    // The WebKit of Playwright no longer has the bug, so the clicks below pass without the fix:
    // only this check of the style fails then.
    for (const i of [0, 15, 30])
      await expect(rows.nth(i)).not.toHaveCSS('transform', 'none');

    const sheet = page.getByRole('dialog');
    const close = async () => {
      await sheet.getByRole('button', { name: 'Close' }).click();
      await expect(sheet).toHaveCount(0);
    };
    const short = (ago: number) =>
      new Date(`${day(ago)}T00:00:00Z`).toLocaleDateString('en-US', {
        timeZone: 'UTC',
        month: 'short',
        day: 'numeric',
      });

    for (const mode of ['Body fat', 'Weight']) {
      const tab = page.getByRole('radio', { name: mode, exact: true });
      await tab.click();
      await expect(tab).toBeChecked();
    }
    const year = page.getByRole('radio', { name: 'Year', exact: true });
    await year.click();
    await expect(year).toBeChecked();

    await page.getByRole('button', { name: 'Log weight' }).click();
    await expect(
      sheet.getByRole('heading', { name: 'Log weight' }),
    ).toBeVisible();
    await close();

    // Not on the date, where the button itself is: the weight and the source columns.
    for (const [i, cell] of [
      [0, 1],
      [15, 3],
      [30, 1],
    ] as const) {
      const td = rows.nth(i).locator('td').nth(cell);
      // The row's button lies over the cell, which click() refuses: a real click at its middle.
      await td.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const box = (await td.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(
        sheet.getByRole('heading', {
          name: new RegExp(`^Weigh-in.*${short(i)}$`),
        }),
      ).toBeVisible();
      await close();
    }

    // «Edit» on the chart: the keyboard picks a weighing, as a mouse click on the plot opens it at once.
    await page.locator('.wchart__plot').press('ArrowLeft');
    await page.locator('.wchart__tip').click();
    await expect(
      sheet.getByRole('heading', { name: /^Weigh-in/ }),
    ).toBeVisible();
    await close();

    // The mouse picks on the plot, then goes to the tip, which stays (OCT-1273).
    await page.locator('.wchart__plot').hover();
    await page.locator('.wchart__tip').click();
    await expect(
      sheet.getByRole('heading', { name: /^Weigh-in/ }),
    ).toBeVisible();
    await close();

    await page.locator('.navbar__back').click();
    await expect(page).toHaveURL(/\/$/);
  });
