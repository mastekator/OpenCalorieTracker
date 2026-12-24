import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/storybook-static/**',
      'playwright-report/**',
      'test-results/**',
      '.e2e-data/**',
      '.e2e-data-width/**',
      '.e2e-data-ai-limit/**',
      'graphify-out/**',
      'apps/mobile/ios/**',
      'apps/mobile/android/**',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  // Plain browser and Node scripts without a type check; globals come from the runtime.
  {
    files: ['apps/site/**/*.{js,mjs}', 'apps/mobile/scripts/*.mjs'],
    rules: { 'no-undef': 'off' },
  },
);
