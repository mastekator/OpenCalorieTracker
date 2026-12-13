import { afterEach, expect, it } from 'vitest';
import { isCallbackUrl } from './ChatGptSignInSheet';

const parse = URL.parse;
afterEach(() => {
  URL.parse = parse;
});

it('checks the pasted address in a browser without URL.parse', () => {
  // @ts-expect-error simulating an older browser
  URL.parse = undefined;
  expect(
    isCallbackUrl(' http://localhost:1455/auth/callback?code=abc&state=xyz '),
  ).toBe(true);
  expect(
    isCallbackUrl(
      'http://localhost:1455/auth/callback?error=access_denied&state=xyz',
    ),
  ).toBe(true);
  expect(isCallbackUrl('http://localhost:1455/auth/callback?code=abc')).toBe(
    false,
  );
  expect(isCallbackUrl('')).toBe(false);
  expect(isCallbackUrl('not a url ?code=1&state=2')).toBe(false);
});
