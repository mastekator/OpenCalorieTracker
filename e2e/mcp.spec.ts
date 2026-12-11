import { expect, test } from '@playwright/test';
import { ADMIN } from './app';
import { expectFitsWidth } from './width';

// The service worker would answer /api/config itself, past page.route.
test.use({ serviceWorkers: 'block' });

// A long server address is one word; a token's name may hold a long word too.
const ORIGIN = `https://${'calories'.repeat(5)}.${'kitchen'.repeat(6)}.example.com`;
const NAME = `${'m'.repeat(40)} for the kitchen tablet and`.padEnd(80, 'x');
const TOKEN = {
  id: 1,
  name: NAME,
  scope: 'read',
  createdAt: '2026-11-26T10:00:00.000Z',
  expiresAt: '2027-11-26T10:00:00.000Z',
  lastUsedAt: '2026-11-27T10:00:00.000Z',
};

const TEXT = {
  en: { create: 'Create a token for MCP', created: 'Read-only · just created' },
  ru: {
    create: 'Создать токен для MCP',
    created: 'Только чтение · создан только что',
  },
};

for (const locale of ['en', 'ru'] as const)
  test(`MCP, tokens and two-column settings stay within the window (${locale}, OCT-977)`, async ({
    page,
  }) => {
    const t = TEXT[locale];
    const login = await page.request.post('/api/auth/login', { data: ADMIN });
    expect(login.ok()).toBe(true);
    // The account's language and switch, without changing them for the other specs on this server.
    await page.route('**/api/sync?*', async (r) => {
      const res = await r.fetch();
      const json = (await res.json()) as { settings?: object };
      if (json.settings)
        Object.assign(json.settings, { locale, mcpEnabled: true });
      await r.fulfill({ response: res, json });
    });
    await page.route('**/api/config', async (r) => {
      const res = await r.fetch();
      await r.fulfill({
        response: res,
        json: { ...(await res.json()), publicUrl: ORIGIN },
      });
    });
    await page.route('**/api/tokens', (r) =>
      r.request().method() === 'POST'
        ? r.fulfill({
            status: 201,
            json: { ...TOKEN, token: `oct_${'s'.repeat(60)}` },
          })
        : r.fulfill({ json: [TOKEN] }),
    );
    await page.goto('/settings/integrations/mcp');
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    const address = page.locator('.command-line__text');
    await expect(address).toHaveText(`${ORIGIN}/mcp`);
    const code = page.locator('.mcp__code');

    for (const token of [false, true]) {
      if (token) {
        await page.getByRole('button', { name: t.create }).click();
        await expect(page.getByText(t.created)).toBeVisible();
      }
      for (const client of ['Claude Desktop', 'Cursor']) {
        await page.getByRole('radio', { name: client }).click();
        for (const width of [320, 390, 1024, 1280]) {
          await page.setViewportSize({ width, height: 800 });
          await expectFitsWidth(page, {
            screen: `MCP, ${client}, ${token ? 'token created' : 'no token'}`,
            locale,
          });
          if (width === 320)
            expect(
              await code.evaluate((e) => e.scrollWidth > e.clientWidth),
              'the config scrolls inside its block',
            ).toBe(true);
        }
      }
    }
    // Broken into lines on screen, the address is still one line when selected by hand.
    await page.setViewportSize({ width: 320, height: 800 });
    expect(
      await address.evaluate((e) => {
        getSelection()!.selectAllChildren(e);
        return getSelection()!.toString();
      }),
    ).toBe(`${ORIGIN}/mcp`);

    await page.goto('/settings/integrations/tokens');
    await expect(page.getByText(NAME)).toBeVisible();
    for (const width of [320, 390, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expectFitsWidth(page, { screen: 'tokens', locale });
    }
    await page.setViewportSize({ width: 1024, height: 800 });
    for (const screen of ['/settings', '/settings/ai']) {
      await page.goto(screen);
      await expect(page.locator('.settings--columns')).toBeVisible();
      await expectFitsWidth(page, { screen, locale });
    }
  });
