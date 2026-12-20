import { describe, expect, it } from 'vitest';
import { LOCALES } from '@oct/shared';
import { ENTRIES } from './entries';
import { compareVersions } from './seen';

/** From apps/server/package.json via vite `define`, the same version the app shows. */
const version = __APP_VERSION__;

/** Admin details that belong in CHANGELOG.md, not here (ADR-0067 §4, OCT-1187 criterion 8). No \b for Cyrillic: JS \b is ASCII-only. */
const TECH =
  /\b(migrations?|env|environment variables?|api|endpoints?|docker|compose|containers?|sqlite|database migration|public_url|image tag|pkce|oauth|cors|mcp|csv|json|https?|url|bearer|capacitor|vite|hono|npm|pnpm)\b|`|\/api\/|миграц|переменн\S* окружения|докер|контейнер/i;

describe('whats-new entries (ADR-0067 §4)', () => {
  it('has an entry for the current version in English and Russian', () => {
    const entry = ENTRIES.find((e) => e.version === version);
    expect(entry, `no What's new entry for ${version}`).toBeTruthy();
    for (const l of ['en', 'ru'] as const)
      expect(entry![l]?.summary.trim(), `${version} ${l}`).toBeTruthy();
  });

  it.each(ENTRIES.map((e) => [e.version, e] as const))(
    '%s: fields in every language, plain words',
    (_, e) => {
      expect(e.date).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect(Number.isNaN(Date.parse(e.date))).toBe(false);
      for (const l of LOCALES) {
        const text = e[l];
        expect(text, `${e.version} has no ${l}`).toBeTruthy();
        expect(text!.summary.trim()).not.toBe('');
        expect(text!.items.length).toBeGreaterThanOrEqual(1);
        expect(text!.items.length).toBeLessThanOrEqual(7);
        for (const s of [text!.summary, ...text!.items]) {
          expect(s.trim()).not.toBe('');
          expect(s, `${e.version} ${l}`).not.toMatch(TECH);
        }
      }
    },
  );

  it('lists unique versions newest first with dates not growing down', () => {
    for (let i = 1; i < ENTRIES.length; i++) {
      const [newer, older] = [ENTRIES[i - 1]!, ENTRIES[i]!];
      expect(compareVersions(newer.version, older.version)).toBe(1);
      expect(newer.date >= older.date).toBe(true);
    }
  });

  it('catches admin wording', () => {
    for (const s of [
      'Database migrations 0059–0074 run on start',
      'No new environment variables',
      'Set the image tag in docker-compose.yml',
      'New /api/v1/foods page',
      'Needs PUBLIC_URL on https',
      'MCP by address through OAuth',
      'Миграции базы выполняются при запуске',
      'Новые переменные окружения не нужны',
    ])
      expect(s).toMatch(TECH);
    expect('Apple Health and a weekly check-in').not.toMatch(TECH);
  });
});

describe('compareVersions', () => {
  it('compares numerically, part by part', () => {
    expect(compareVersions('0.10.0', '0.9.1')).toBe(1);
    expect(compareVersions('0.9.1', '0.10.0')).toBe(-1);
    expect(compareVersions('0.8.1', '0.8.1')).toBe(0);
    expect(compareVersions('0.8', '0.8.0')).toBe(0);
    expect(compareVersions('0', '0.1.0')).toBe(-1);
    expect(compareVersions('1.0.0', '0.99.99')).toBe(1);
  });
});
