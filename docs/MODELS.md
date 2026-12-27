# Tested models

Results of the model test on the [test photos](../apps/server/test-photos/README.md): CC0 / public domain photos with the dishes to recognize, item counts, a narrow kcal range and the expected confidence.

To check your model, run the test from **Settings → AI provider → Test model** in your instance, or with `check-model` from a clone of this repository:

```sh
pnpm install
AI_PROVIDER=google AI_MODEL=gemini-3.8-flash AI_API_KEY=... pnpm --filter @oct/server check-model
```

The `Live contract` workflow makes one real call per AI operation on pushes to `release/**` branches, always on Gemini, and when started by hand (Actions → Live contract → Run workflow). It needs a provider key as a repository secret (Settings → Secrets and variables → Actions); without it the run ends with a message and makes no calls. The result is in the run summary.

- `provider`: `google` (default) uses the secret `GEMINI_API_KEY` and, optionally, the variable `GEMINI_MODEL` (default `gemini-3.5-flash-lite`). `anthropic` uses the secret `ANTHROPIC_API_KEY`; its calls are paid, so it only runs by hand.
- `anthropic_model`: `claude-sonnet-5-6` (default) or `claude-haiku-5-5`.
- `script`: `check-model` runs the whole test set instead, `check-interview` thirteen goal chat dialogs of made-up people.

`check-model` prints the model and the tokens of the photos, to work out the price per photo; the tokens of the package labels it reads afterwards are on a separate line.

The settings test and `check-model` print the same ready row: provider, model, passed photos, date (UTC) and notes with the average time per photo, the app version, the prompt version and the test set version. It has no key or address. Copy the row and send a pull request that adds it to this table:

| Provider  | Model                 | Passed | Date       | Notes                                     |
| --------- | --------------------- | ------ | ---------- | ----------------------------------------- |
| google    | gemini-3.5-flash-lite | 12/20  | 2026-12-27 | 4.7 s/photo; OCT v0.9.0, prompt 27, set 8 |
| anthropic | claude-haiku-5-5      | 10/20  | 2026-12-27 | 6.2 s/photo; OCT v0.9.0, prompt 27, set 8 |
| anthropic | claude-sonnet-5-6     | 9/20   | 2026-12-27 | 5.6 s/photo; OCT v0.9.0, prompt 27, set 8 |
| google    | gemini-3.5-flash-lite | 9/16   | 2026-11-22 | 3.2 s/photo; OCT v0.3.2, prompt 8, set 2  |
| google    | gemini-3.5-flash-lite | 9/9    | 2026-11-19 | 6.8 s/photo; OCT v0.2.0, prompt 2, set 1  |

Rows of different test sets (`set N`) are not comparable: set 2 checks every dish, its count and a kcal range of ±20% (items) or ±30% (mixed dishes) around a reference portion.
