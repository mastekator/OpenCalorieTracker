# Contributing

Thanks for helping! The flow is simple:

1. **Start from an issue.** Open one (bug or feature) or pick an existing one, so we agree on what to build before code is written.
2. **One branch per issue**, named `oct-<number>-<short-name>`, branched from `main`. Never push to `main` directly.
3. **Keep the change small** and focused on the issue. Non-trivial logic comes with a test.
4. **Commit messages** in English: `OCT-<number> what changed`.
5. **Open a pull request** to `main` using the PR template and link the issue.
6. **CI must pass** (lint and formatting, type check, tests, build, browser tests). Run them locally first:

   ```sh
   pnpm install
   pnpm lint
   pnpm typecheck
   pnpm test
   pnpm build
   ```

   Browser tests (offline, cold start, bad network) run the built app in Chromium and WebKit:

   ```sh
   pnpm exec playwright install chromium webkit
   pnpm e2e
   ```

7. **Review.** A PR is merged after review; PRs that change the UI also get a design review.

## Releasing

1. Raise `version` in `apps/server/package.json`.
2. Move the «Unreleased» notes in `CHANGELOG.md` under the new version with its date, with upgrade notes for admins.
3. Add the version to `apps/web/src/features/whatsnew/entries.ts`, newest first, in English and Russian: what users can now do, in their words, 1–7 items, without migrations, environment variables, API or library names. `pnpm test` fails without it.
4. After the merge, tag the release commit `v<version>`.

## Rules

- **No secrets in code, logs or commits.** API keys and other settings come only from environment variables.
- **No assumptions about the host.** Anything install-specific is configured through environment variables.
- **No mentions of other products.** Do not name or link other trackers or apps in code, docs, commits or PRs. CI checks this against a private word list.
- **UI values** (colors, spacing, fonts…) come only from the design tokens file.

Please follow the [code of conduct](CODE_OF_CONDUCT.md). Report security problems privately as described in [SECURITY.md](SECURITY.md), not in a public issue. UI changes keep to [ACCESSIBILITY.md](ACCESSIBILITY.md): keyboard access, visible focus, labels and 44 px touch targets.

By contributing you agree that your contributions are licensed under [AGPL-3.0](LICENSE) together with the additional permission at the end of that file: it lets builds of the mobile app be distributed through the Apple App Store and Google Play, and it covers every contribution to this repository, yours included. There is no separate contributor agreement (CLA) to sign.
