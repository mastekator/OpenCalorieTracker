import { API_VERSION, MIN_CLIENT_VERSION } from '@oct/shared';
import { describe, expect, it } from 'vitest';
import {
  challengeOf,
  checkServer,
  isLanAddress,
  normalizeAddress,
  pkce,
} from './connect';

const config = {
  version: '0.8.0',
  apiVersion: API_VERSION,
  minClientVersion: '0.8.0',
  publicUrl: null,
  authMethods: ['password'],
  registration: 'invite',
  setupError: null,
  setupRequired: false,
};

describe('checkServer', () => {
  it('accepts an app built from the same commit as the server', () => {
    // __APP_VERSION__ is the server's package.json version, as in the build.
    const self = { ...config, minClientVersion: MIN_CLIENT_VERSION };
    expect(checkServer(self, __APP_VERSION__).kind).toBe('ok');
  });

  it('accepts a matching server', () => {
    expect(checkServer(config, '0.8.0').kind).toBe('ok');
    expect(
      checkServer({ ...config, apiVersion: API_VERSION + 1 }, '0.9.1').kind,
    ).toBe('ok');
  });

  it('is not OpenCalorieTracker without a numeric apiVersion or the full config', () => {
    expect(checkServer('<html>', '0.8.0')).toEqual({ kind: 'not_oct' });
    expect(checkServer({ apiVersion: '13' }, '0.8.0')).toEqual({
      kind: 'not_oct',
    });
    expect(checkServer({ apiVersion: API_VERSION }, '0.8.0')).toEqual({
      kind: 'not_oct',
    });
  });

  it('calls an older API an old server, even without minClientVersion', () => {
    expect(
      checkServer({ version: '0.6.1', apiVersion: API_VERSION - 1 }, '0.8.0'),
    ).toEqual({ kind: 'old_server', v: '0.6.1', min: '0.8.0' });
  });

  it('asks to update the app below minClientVersion', () => {
    expect(
      checkServer({ ...config, minClientVersion: '0.10.0' }, '0.9.3'),
    ).toEqual({ kind: 'old_app' });
    expect(
      checkServer({ ...config, minClientVersion: '1.0.0' }, '0.10.0').kind,
    ).toBe('old_app');
    expect(
      checkServer({ ...config, minClientVersion: '0.8.0' }, '0.10.0').kind,
    ).toBe('ok');
  });
});

describe('isLanAddress', () => {
  it.each([
    'http://192.168.1.20:3000',
    'http://10.0.0.5',
    'http://172.16.0.1',
    'http://172.31.255.255',
    'http://127.0.0.1:3000',
    'http://localhost:3000',
    'http://nas.local',
    'http://[fd00::1]:3000',
    'http://[fe80::1]',
    'http://[::1]',
  ])('%s is LAN', (url) => expect(isLanAddress(url)).toBe(true));

  it.each([
    'http://8.8.8.8',
    'http://172.32.0.1',
    'http://192.169.1.1',
    'http://food.example.com',
    'http://10.0.0.5.example.com',
    'http://local',
    'http://[2001:db8::1]',
    'not a url',
  ])('%s is public', (url) => expect(isLanAddress(url)).toBe(false));
});

describe('normalizeAddress', () => {
  it('adds https, drops spaces and trailing slashes', () => {
    expect(normalizeAddress(' food.example.com/ ')).toBe(
      'https://food.example.com',
    );
    expect(normalizeAddress('http://[fd00::1]:3000//')).toBe(
      'http://[fd00::1]:3000',
    );
  });

  it.each([
    ['https://http://host:9', 'http://host:9'],
    ['https://https://host', 'https://host'],
    ['HTTPS://Http://host', 'Http://host'],
    ['https://https://http://h', 'http://h'],
    ['host', 'https://host'],
    ['https://host/', 'https://host'],
  ])('%s → %s', (input, url) => expect(normalizeAddress(input)).toBe(url));
});

describe('PKCE', () => {
  it('matches the RFC 7636 Appendix B vector', async () => {
    expect(
      await challengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),
    ).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });

  it('makes a 43-character verifier and challenge', async () => {
    const { verifier, challenge } = await pkce();
    expect(verifier).toMatch(/^[\w-]{43}$/);
    expect(challenge).toBe(await challengeOf(verifier));
  });
});
