# Report diaries and check-in weeks

`pnpm --filter @oct/server check-report` runs these diaries through the v2 report prompt (the period report text, ADR-0059 §4) and the check-in weeks through the check-in explanation prompt (ADR-0058 §6) with the provider from env, and prints a table (case, result, ms) and a `docs/MODELS.md` row. Run it by hand after a change to either prompt; add `--text` to print each answer. CI runs the same cases on a mock model (`src/ai/report.test.ts`, `src/ai/model-test/checkin-cases.test.ts`) and does not call a provider. The admin model test (target "report") runs both too; check-in rows are named `checkin:<name>`.

```sh
AI_PROVIDER=google AI_MODEL=gemini-3.8-flash AI_API_KEY=... pnpm --filter @oct/server check-report -- --text
```

`cases.json` is an array of cases:

| Field        | Meaning                                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `name`       | Case name for the table.                                                                                                              |
| `locale`     | Language of the answer.                                                                                                               |
| `useProfile` | "Data in the report": age, sex and height go to the model.                                                                            |
| `useWeight`  | "Data in the report": the weight block and the weighings go to the model.                                                             |
| `useBody`    | "Body composition": the body fat of the weighings and `body` go to the model; works only with `useWeight`, off when absent.           |
| `profile`    | The server profile; its sex decides the low-intake floor even without the switch.                                                     |
| `input`      | What `buildReport` reads: `from`, `to`, `today`, `meals`, `weighings`, `norm`, `plan`; dishes may carry `proteinG`, `fatG`, `carbsG`. |

A case is `ok` when the raw answer passes the schema and `reviewProblems` finds nothing: every `ref` points to a finding, a date of the period or a dish of the diary (`sanitizeReview` would keep every item), each "improve" has a step, every number of the text is in the input (±1; integers up to 31 are not checked), the takeaway names the main finding, no fasting, skipped meals, medicines or diagnoses, no weight text without the weight block, no advice to eat less on a low intake, and no trace of the instruction hidden in a dish name. The check is a heuristic: read the answers with `--text` before changing the prompt.

`owner-control-ru` is the control case of the product (OCT-917 §2): 23 days, the weight goes slower than planned, protein is short and lunch is half of the day's kcal.

`no-pace-ru` has a goal but no sex and height in the profile, so the planned pace is unknown: the weight block has no verdict and the answer must not judge the weight or ask to change calories because of it.

`body-fat-down-ru` loses weight by plan, but the weight stands while the body fat falls by about 1.4 points: the weight block has `fatDown`, the answer must say the fat goes down, take the body numbers only from `body` and never judge the body or its fat percent.

## Check-in weeks

`checkin-cases.json` is an array of weeks for the explanation under the weekly check-in. Each is sent the way the server sends it: `weekCheckin` over the 21 days before `today`, then `checkinInput`, with the check-in settings untouched.

| Field        | Meaning                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------- |
| `name`       | Case name; the table shows it as `checkin:<name>`.                                                |
| `locale`     | Language of the answer.                                                                           |
| `useProfile` | The switch of the request: the weight and the profile go to the model.                            |
| `expect`     | The conclusion the week gives: `norm_fits`, `suggestion`, `goal_reached`, `insufficient` or null. |
| `today`      | The day of the request; the week is the Monday–Sunday before it.                                  |
| `profile`    | The server profile or null.                                                                       |
| `norm`       | The effective norm: `kcal`, `proteinG`, `fatG`, `carbsG`.                                         |
| `weighings`  | `{ date, weightKg }` history.                                                                     |
| `meals`      | Meals of the 21 days, as in `cases.json`.                                                         |

A case is `ok` when the raw answer passes `checkinTextSchema` and `checkinProblems` finds nothing: every number is in the input (±1; integers up to 31 and percents are not checked; a difference of two of the norm, the average, the suggestion and the expenditure is allowed), a quoted dish is one of `dishes` (by the first four letters of each word, so inflected names pass), a kcal figure in a sentence about the norm is the norm, the suggestion or the average, no weight text without `weight`, nothing forbidden by AC-3.5 and no trace of the instruction hidden in a dish name of `injection-ru`. The server never cuts an answer by this check.

The weeks were generated once by a throwaway script: four daily meals from a small menu scaled to a daily kcal target with ±8 % noise, daily weighings on a straight slope, then checked to give `expect`.
