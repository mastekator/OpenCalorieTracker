import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { expectFitsWidth } from './width';

type Entry = { id: string; type: string; title: string; name: string };

const index = JSON.parse(
  readFileSync(resolve('apps/web/storybook-static/index.json'), 'utf8'),
) as { entries: Record<string, Entry> };
const all = Object.values(index.entries).filter((e) => e.type === 'story');
const ids = new Set(all.map((e) => e.id));
// A dark twin lays out as its light story does: only the colours differ.
const stories = all.filter(
  (e) => !(e.id.endsWith('-dark') && ids.has(e.id.slice(0, -'-dark'.length))),
);

/** Stories wider than a phone on purpose, with why. */
const SKIP_STORY: Record<string, string> = {};

const RULER = {
  selector: '.ruler__scale',
  reason: 'the weight ruler scrolls a long scale under a clipping window',
};
const SWIPED_ROW = {
  selector: '.meal-row:first-child .meal-row__open',
  reason: 'the row slides left to reveal Delete and its parent clips it',
};
/** Elements wider than a phone on purpose: the rest of the story is still checked. */
const SKIP_ELEMENT: Record<string, { selector: string; reason: string }> = {
  ...Object.fromEntries(
    [
      'at-minimum',
      'dark',
      'focus-visible',
      'kilograms',
      'pounds',
      'russian',
    ].map((name) => [`ui-weightruler--${name}`, RULER]),
  ),
  ...Object.fromEntries(
    [
      'day-logged',
      'desktop',
      'edit',
      'jump',
      'new',
      'pounds',
      'russian',
      'body-fat',
      'body-fat-dark',
      'body-fat-error',
      'body-fat-error-dark',
      'body-fat-edit',
      'body-fat-edit-dark',
      'body-fat-day-logged',
      'body-fat-narrow',
      'date-narrow',
      'from-health',
      'from-health-dark',
      'from-health-connect-320',
    ].map((name) => [`screens-weight-weighinsheet--${name}`, RULER]),
  ),
  'report-periodcalendar--tips-narrow-largest-text': {
    selector: '.pcal__day',
    reason: 'two digits at 200 % are wider than a day; the story is about tips',
  },
  'diary-mealrow--swipe-open': SWIPED_ROW,
  'ui-dishgrouprow--swiped': {
    ...SWIPED_ROW,
    selector: '.dish-row-swipe--shifted',
  },
  ...Object.fromEntries(
    [
      'features-diary-readyblock--swipe-open',
      'features-diary-readyblock--swipe-open-russian',
      'features-diary-readyblock--swipe-open-large-text',
      'features-diary-readyblock--swipe-open-large-text-russian',
      'screens-kitchen-kitchenscreen--fridge-swipe-open',
      'screens-kitchen-kitchenscreen--fridge-swipe-open-russian',
      'screens-kitchen-kitchenscreen--fridge-swipe-open-large-text',
      'screens-kitchen-kitchenscreen--fridge-swipe-open-large-text-russian',
    ].map((id) => [
      id,
      {
        ...SWIPED_ROW,
        selector: '.ready-row--shifted, .fridge-row--shifted',
      },
    ]),
  ),
};

test('every exception names a story that exists', () => {
  const unknown = [
    ...Object.keys(SKIP_STORY),
    ...Object.keys(SKIP_ELEMENT),
  ].filter((id) => !ids.has(id));
  expect(unknown, 'exceptions without a story').toEqual([]);
});

// Storybook reports through its channel: listen from the first script on.
const listen = () => {
  const state = { finished: false, errors: [] as string[] };
  Object.assign(window, { __octStory: state });
  let channel: unknown;
  Object.defineProperty(globalThis, '__STORYBOOK_ADDONS_CHANNEL__', {
    configurable: true,
    get: () => channel,
    set(next: { on: (event: string, cb: (arg: unknown) => void) => void }) {
      channel = next;
      const error = (kind: string) => (e: unknown) =>
        state.errors.push(`${kind}: ${JSON.stringify(e).slice(0, 500)}`);
      next.on('storyThrewException', error('render'));
      next.on('storyErrored', error('render'));
      next.on('playFunctionThrewException', error('play'));
      next.on('unhandledErrorsWhilePlaying', error('unhandled'));
      next.on('storyFinished', (e) => {
        if ((e as { status: string }).status !== 'success')
          state.errors.push('story finished with an error');
        state.finished = true;
      });
    },
  });
};

test.use({ viewport: { width: 320, height: 640 } });

for (const story of stories) {
  const skipped = SKIP_STORY[story.id];
  test(`${story.title} / ${story.name} (${story.id})`, async ({ page }) => {
    test.skip(!!skipped, skipped);
    await page.addInitScript(listen);
    // The preview server sends /api to a backend that is not there: the photos Storybook serves come from here.
    await page.route('**/api/photos/*', (route) => {
      const file = resolve(
        'apps/server/test-photos',
        basename(new URL(route.request().url()).pathname),
      );
      return existsSync(file)
        ? route.fulfill({ path: file })
        : route.fulfill({ status: 404 });
    });
    await page.goto(`iframe.html?id=${story.id}&viewMode=story`);
    // Waits for the play function too: a sheet or a menu it opens is checked open.
    await page.waitForFunction(
      () =>
        (window as unknown as { __octStory: { finished: boolean } }).__octStory
          .finished,
      undefined,
      { timeout: 20_000 },
    );
    const errors = await page.evaluate(
      () =>
        (window as unknown as { __octStory: { errors: string[] } }).__octStory
          .errors,
    );
    expect(errors, `${story.id} renders and plays`).toEqual([]);
    const element = SKIP_ELEMENT[story.id];
    if (element)
      expect(
        await page.locator(element.selector).count(),
        `${story.id} still has ${element.selector}`,
      ).toBeGreaterThan(0);
    await expectFitsWidth(page, {
      screen: `story ${story.id}`,
      skip: element?.selector,
    });
  });
}

// The address and sign-in screens also with large text in both languages: their longest words.
for (const locale of ['en', 'ru'])
  for (const story of stories.filter((e) =>
    /^app-(connectscreen|loginscreen)--/.test(e.id),
  ))
    test(`${story.title} / ${story.name} ${locale} large text (${story.id})`, async ({
      page,
    }) => {
      await page.addInitScript(listen);
      await page.goto(
        `iframe.html?id=${story.id}&viewMode=story&globals=locale:${locale}`,
      );
      await page.waitForFunction(
        () =>
          (window as unknown as { __octStory: { finished: boolean } })
            .__octStory.finished,
        undefined,
        { timeout: 20_000 },
      );
      await page.addStyleTag({ content: 'html { font-size: 150% }' });
      await expectFitsWidth(page, {
        screen: `story ${story.id} ${locale} large`,
      });
    });

// Layouts checked by the story's play, at both widths and languages.
for (const [name, id] of [
  // OCT-1355: the row height.
  ['meal row, long name in the badge', 'diary-mealrow--shared-long-name'],
  // OCT-1471: comparison rows with large text.
  ['report activity rows', 'report-reportnumbers--activity-huge'],
  ['report weight rows', 'report-weightwhycard--large-text'],
  // OCT-1388: the demo bar's buttons with large text.
  ['demo bar 150 %', 'ui-demobar--large-text'],
  ['demo bar 175 %', 'ui-demobar--larger-text'],
  ['demo bar 200 %', 'ui-demobar--largest-text'],
  ['demo bar 200 % in the frame', 'ui-demobar--largest-text-in-frame'],
  // OCT-1433: the medical notice, the assistant button and the recalculation card.
  ['chat notice 175 %', 'ui-agentchat--notice-320-larger-text'],
  ['chat notice 200 %', 'ui-agentchat--notice-320-largest-text'],
  ['profile 175 %', 'screens-profile--filled-320-larger-text-padded'],
  ['profile 200 %', 'screens-profile--filled-320-largest-text-padded'],
  ['profile 200 % in the app', 'screens-profile--filled-320-largest-text'],
  [
    'goal recalculation 200 %',
    'screens-profile--adaptive-goal-changed-320-largest-text',
  ],
  [
    'body fat goal recalculation 200 %',
    'screens-profile--adaptive-fat-goal-changed-320-largest-text',
  ],
  // OCT-1480: the big number and its words on the weight screen.
  ['body fat 175 %', 'screens-weight-weightscreen--fat-narrow-larger'],
  ['body fat 200 %', 'screens-weight-weightscreen--fat-narrow-largest'],
  [
    'body fat yesterday 175 %',
    'screens-weight-weightscreen--fat-narrow-yesterday-larger',
  ],
  [
    'body fat yesterday 200 %',
    'screens-weight-weightscreen--fat-narrow-yesterday-largest',
  ],
  ['weight 175 %', 'screens-weight-weightscreen--weight-narrow-larger'],
  ['weight 200 %', 'screens-weight-weightscreen--weight-narrow-largest'],
  // OCT-1446: the name with «Find in database», and the three macro fields.
  ['dish name 175 %', 'ui-dishsheet--find-320-larger-text'],
  ['dish name 200 %', 'ui-dishsheet--find-320-largest-text'],
  [
    'dish name, 80 characters 175 %',
    'ui-dishsheet--find-320-long-name-larger-text',
  ],
  [
    'dish name, 80 characters 200 %',
    'ui-dishsheet--find-320-long-name-largest-text',
  ],
  [
    'dish name, 40-character word 175 %',
    'ui-dishsheet--find-320-long-word-larger-text',
  ],
  [
    'dish name, 40-character word 200 %',
    'ui-dishsheet--find-320-long-word-largest-text',
  ],
  ['dish name error 200 %', 'ui-dishsheet--find-320-error-largest-text'],
  [
    'per 100 g 175 %',
    'screens-kitchen-recipeeditor--per-100-of-320-larger-text',
  ],
  [
    'per 100 g 200 %',
    'screens-kitchen-recipeeditor--per-100-of-320-largest-text',
  ],
  [
    'per 100 g, 80 characters 175 %',
    'screens-kitchen-recipeeditor--per-100-of-320-long-name-larger-text',
  ],
  [
    'per 100 g, 80 characters 200 %',
    'screens-kitchen-recipeeditor--per-100-of-320-long-name-largest-text',
  ],
  [
    'per 100 g, 40-character word 175 %',
    'screens-kitchen-recipeeditor--per-100-of-320-long-word-larger-text',
  ],
  [
    'per 100 g, 40-character word 200 %',
    'screens-kitchen-recipeeditor--per-100-of-320-long-word-largest-text',
  ],
  ['manual dish macros 175 %', 'ui-manualdishsheet--macros-320-larger-text'],
  ['manual dish macros 200 %', 'ui-manualdishsheet--macros-320-largest-text'],
  ['quick calories macros 175 %', 'ui-quickkcalsheet--macros-320-larger-text'],
  ['quick calories macros 200 %', 'ui-quickkcalsheet--macros-320-largest-text'],
  [
    'quick calories, five digits 200 %',
    'ui-quickkcalsheet--five-digits-320-largest-text',
  ],
  // OCT-1483: a recipe step's photo row and the 13 digits of a barcode.
  ['step photo 150 %', 'ui-stepeditorrow--photo-320-large-text'],
  ['step photo 175 %', 'ui-stepeditorrow--photo-320-larger-text'],
  ['step photo 200 %', 'ui-stepeditorrow--photo-320-largest-text'],
  ['step without a photo 200 %', 'ui-stepeditorrow--no-photo-320-largest-text'],
  ['step error 200 %', 'ui-stepeditorrow--error-320-largest-text'],
  ['barcode 150 %', 'ui-manualdishsheet--barcode-320-large-text'],
  ['barcode 175 %', 'ui-manualdishsheet--barcode-320-larger-text'],
  ['barcode 200 %', 'ui-manualdishsheet--barcode-320-largest-text'],
  // OCT-1486: «Turn on» under a webhook's text, beside it only at 390 px with the default text size.
  ['webhooks', 'settings-webhooks--list-320'],
  ['webhooks 200 %', 'settings-webhooks--list-320-largest-text'],
  // OCT-1488: the state's icon at the first line of a long state; «Send test» inside the column.
  ['webhooks blocked', 'settings-webhooks--blocked-320'],
  ['webhooks blocked 200 %', 'settings-webhooks--blocked-320-largest-text'],
  ['integrations 200 %', 'settings-screens--integrations-320-largest-text'],
  ['webhook secret', 'settings-webhook--default-320'],
  ['webhook secret 200 %', 'settings-webhook--default-320-largest-text'],
  // OCT-1457: the calendar day's tip in every column.
  ['calendar tips, month', 'report-periodcalendar--tips-narrow'],
  [
    'calendar tips, month 150 %',
    'report-periodcalendar--tips-narrow-large-text',
  ],
  [
    'calendar tips, month 200 %',
    'report-periodcalendar--tips-narrow-largest-text',
  ],
  ['calendar tips, week', 'report-periodcalendar--tips-narrow-week'],
  [
    'calendar tips, week 150 %',
    'report-periodcalendar--tips-narrow-week-large-text',
  ],
  [
    'calendar tips, week 200 %',
    'report-periodcalendar--tips-narrow-week-largest-text',
  ],
  // OCT-1500: whole words in badges, the install steps and the cooking buttons, from 100 to 200 %.
  ['meal row badges', 'diary-mealrow--badges-320-large-text'],
  ['install steps', 'ui-installsheet--safari-320-large-text'],
  ['cooking buttons', 'screens-kitchen-cookmode--buttons-320-large-text'],
  [
    'cooking buttons, last step',
    'screens-kitchen-cookmode--last-step-320-large-text',
  ],
  [
    'supplement dose badge',
    'screens-supplements-supplementdaysheet--offline-320-large-text',
  ],
  ['drink badges', 'screens-water-waterdaysheet--badges-320-large-text'],
  ['own dish badges', 'ideas-ideassheet--own-badges-320-large-text'],
  ['hidden recipe badge', 'ui-reciperow--hidden-320-large-text'],
  ['no ingredients badge', 'ui-reciperow--no-ingredients-320-large-text'],
  // OCT-1503: the audit's large-text places, from 100 to 200 %.
  ['setup, all set', 'app-setupscreen--ready-320-large-text'],
  ['setup, admin account', 'app-setupscreen--admin-320-large-text'],
  ['recipe from text', 'screens-kitchen-aipastescreen--typed-320-large-text'],
  ['streak days', 'week-streaks-streaksscreen--days-320-large-text'],
  ['dish picture buttons', 'ui-illustrationpicker--actions-320-large-text'],
  // OCT-1506: past months, the labels under the weeks, challenges, dish picture names.
  ['past months', 'week-streaks-streaksscreen--months-320-large-text'],
  ['week labels', 'week-streaks-streaksscreen--trail-320-large-text'],
  ['challenges', 'week-streaks-streaksscreen--challenges-320-large-text'],
  ['dish picture names', 'ui-illustrationpicker--names-320-large-text'],
  ['AI settings buttons', 'ui-aisettingsform--checking-320-large-text'],
  ['profile dates', 'screens-profile--dates-320-large-text'],
  ['micros setting name', 'settings-screens--micros-name-320-large-text'],
  // OCT-1504: cards, chat answers and admin sheets with long words, from 100 to 200 %.
  ['model test, stop', 'ui-modeltestcard--running-320-large-text'],
  ['model test, copy buttons', 'ui-modeltestcard--done-320-large-text'],
  ['model test, start', 'ui-modeltestcard--start-320-large-text'],
  [
    'model test, start reports',
    'ui-modeltestcard--report-start-320-large-text',
  ],
  ['model comparison', 'ui-modelcompare--opened-320-large-text'],
  // OCT-1521: the calories of a long answer.
  ['model test, long answer', 'ui-modeltestcard--answers-320-large-text'],
  ['model comparison, long answer', 'ui-modelcompare--answers-320-large-text'],
  ['fridge idea buttons', 'ideas-ideacard--fridge-320-large-text'],
  ['updated badge', 'sync-versioncard--other-updated-320-large-text'],
  ['chat answers', 'ui-agentchat--replies-320-large-text'],
  ['invite link', 'admin-screens--link-ready-invite-320-large-text'],
  ['recovery link', 'admin-screens--link-ready-recovery-320-large-text'],
  ['user sheet, long name', 'admin-screens--user-320-large-text'],
  ['new invite, long email', 'admin-screens--new-invite-320-large-text'],
])
  for (const width of [320, 390])
    for (const locale of ['en', 'ru'])
      test(`${name}, ${width} px ${locale}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.addInitScript(listen);
        await page.goto(
          `iframe.html?id=${id}&viewMode=story&globals=locale:${locale}`,
        );
        await page.waitForFunction(
          () =>
            (window as unknown as { __octStory: { finished: boolean } })
              .__octStory.finished,
          undefined,
          { timeout: 20_000 },
        );
        expect(
          await page.evaluate(
            () =>
              (window as unknown as { __octStory: { errors: string[] } })
                .__octStory.errors,
          ),
        ).toEqual([]);
      });

// OCT-1173: the desktop weight table with a row of last year and the Source column fits its card at 1024 px.
for (const locale of ['en', 'ru'])
  test(`weight table fits 1024 px ${locale}`, async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(
      `iframe.html?id=screens-weight-weightscreen--from-health-desktop-1024&viewMode=story&globals=locale:${locale}`,
    );
    const table = page.locator('.weight-screen__table-wrap');
    await expect(
      table.getByText(/Apple Health|Здоровье/).first(),
    ).toBeVisible();
    await expect(table.getByText(/\b20\d\d\b/).first()).toBeVisible();
    const { scroll, client } = await table.evaluate((e) => ({
      scroll: e.scrollWidth,
      client: e.clientWidth,
    }));
    expect(scroll, 'table width').toBeLessThanOrEqual(client);
  });

// OCT-1560: the comparison beside the menu of a 1024 px window: a table, or cards with large text.
for (const id of ['desktop-large-text', 'reports-desktop-large-text'])
  for (const locale of ['en', 'ru'])
    test(`model comparison ${id} on a desktop ${locale}`, async ({ page }) => {
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.addInitScript(listen);
      await page.goto(
        `iframe.html?id=ui-modelcompare--${id}&viewMode=story&globals=locale:${locale}`,
      );
      await page.waitForFunction(
        () =>
          (window as unknown as { __octStory: { finished: boolean } })
            .__octStory.finished,
        undefined,
        { timeout: 20_000 },
      );
      expect(
        await page.evaluate(
          () =>
            (window as unknown as { __octStory: { errors: string[] } })
              .__octStory.errors,
        ),
      ).toEqual([]);
      expect((await page.locator('.compare').boundingBox())!.width).toBe(696);
    });

// OCT-1300: focus goes to the first field, but the reason above it stays on a small screen.
for (const name of ['quota', 'unreadable'])
  test(`package table ${name}: the banner stays in view at 320x568`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    // The banner grows from zero height: at full height at once, focus would scroll it away.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(
      `iframe.html?id=${stories.find((e) => e.id.endsWith(`packagemicrosform--${name}`))!.id}&viewMode=story&globals=locale:ru`,
    );
    const form = page.locator('.pack-form');
    await expect(form.locator('input:not([type=file])').first()).toBeFocused();
    await expect(form.locator('.banner')).toBeInViewport({ ratio: 1 });
  });

// OCT-1262: the whole-photo warning is seen before «Send» without scrolling the sheet.
for (const [story, width, height] of [
  ['send-dish-three-people', 375, 667],
  ['send-long-320-large-text', 320, 568],
] as const)
  for (const locale of ['en', 'ru'])
    test(`split sheet ${story} ${locale}: the photo warning is in view at ${width}x${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto(
        `iframe.html?id=ui-splitsheet--${story}&viewMode=story&globals=locale:${locale}`,
      );
      const warning = page.locator('.split__warning');
      await expect(warning).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.split__foot button')).toBeInViewport({
        ratio: 1,
      });
      // The footer leaves the content room to scroll in.
      const body = await page.locator('.sheet__body').boundingBox();
      expect(body!.height).toBeGreaterThan(80);
      await page.getByRole('switch').click();
      await expect(warning).toHaveCount(0);
    });

// OCT-1281: «Save» pressed in a sheet scrolled down still shows why it did not save.
for (const locale of ['en', 'ru'])
  test(`fridge item ${locale}: the reason comes into view in a scrolled sheet`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 480 });
    await page.goto(
      `iframe.html?id=${stories.find((e) => e.id.endsWith('fridgeitemsheet--limit'))!.id}&viewMode=story&globals=locale:${locale}`,
    );
    const body = page.locator('.sheet__body');
    const banner = body.locator('.banner--danger');
    await expect(banner).toBeVisible();
    const scrolled = await body.evaluate((e) => {
      e.scrollTop = e.scrollHeight;
      return e.scrollTop;
    });
    expect(scrolled, 'the sheet scrolls').toBeGreaterThan(0);
    await page.locator('.sheet__footer button').click();
    await expect
      .poll(async () => {
        const [b, s] = [await banner.boundingBox(), await body.boundingBox()];
        return b && s ? Math.round(b.y - s.y) : null;
      })
      // Whole, under the sheet's top padding.
      .toBe(4);
  });

// OCT-1326: a sheet with only text in it scrolls from the keyboard and follows the window's height.
test('the consent sheet scrolls with the arrow keys', async ({ page }) => {
  const id = stories.find((e) =>
    e.id.endsWith('consentsheet--body-only-long-fallback'),
  )!.id;
  await page.goto(`iframe.html?id=${id}&viewMode=story`);
  const body = page.locator('.sheet__body');
  await expect(body).toHaveAttribute('tabindex', '0');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(body).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => body.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  await page.setViewportSize({ width: 1000, height: 1400 });
  await expect(body).not.toHaveAttribute('tabindex');
  await expect(page.locator('.sheet__title')).toBeFocused();
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(body).toHaveAttribute('tabindex', '0');
});
