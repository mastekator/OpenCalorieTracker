import { expect, test } from '@playwright/test';
import { ADMIN, register } from './app';

test('two people connect by a link through the sign-in, then one removes the connection (OCT-1259)', async ({
  page: anna,
  browser,
}) => {
  await register(anna);
  await anna.goto('/settings/people');
  await anna.getByRole('button', { name: 'Add a person' }).click();
  await anna.getByRole('button', { name: /^Invite/ }).click();
  // The account has no name yet.
  await anna.getByRole('textbox', { name: 'Name' }).fill('Anna');
  await anna.getByRole('button', { name: 'Continue' }).click();
  const code = await anna.getByText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/).innerText();

  const other = await browser.newContext();
  const boris = await other.newPage();
  const email = await register(boris);
  await other.clearCookies();
  await boris.goto(`/people/join#${code}`);
  await expect(boris.getByLabel('Email')).toBeVisible();
  expect(boris.url()).not.toContain(code);
  await expect(boris.getByText('Anna')).toHaveCount(0);
  await boris.getByLabel('Email').fill(email);
  await boris.getByRole('textbox', { name: 'Password' }).fill(ADMIN.password);
  await boris.getByRole('button', { name: 'Sign in' }).click();
  await boris.getByRole('textbox', { name: 'Name' }).fill('Boris');
  await boris.getByRole('button', { name: 'Continue' }).click();
  const sheet = boris.getByRole('dialog', { name: 'Connect?' });
  await expect(sheet.getByText('Anna')).toBeVisible();
  await expect(sheet.getByText('Boris')).toBeVisible();
  await sheet.getByRole('button', { name: 'Connect' }).click();
  await expect(boris.getByRole('button', { name: /^Anna/ })).toBeVisible();

  await anna.reload();
  await anna.getByRole('button', { name: /^Boris/ }).click();
  await anna.getByRole('switch', { name: /Dishes$/ }).click();
  await expect(anna.getByText(/^Boris won’t appear/)).toBeVisible();
  // The other side sees it, but cannot change it.
  await boris.reload();
  await boris.getByRole('button', { name: /^Anna/ }).click();
  await expect(boris.getByText('Off', { exact: true })).toBeVisible();

  await boris.getByRole('button', { name: 'Remove connection' }).click();
  await boris.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(boris.getByText('Connection removed')).toBeVisible();
  await anna.reload();
  await expect(
    anna.getByRole('heading', { name: 'Share food with people you know' }),
  ).toBeVisible();
  await other.close();
});
