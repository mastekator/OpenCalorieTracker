# Report diaries

`pnpm --filter @oct/server check-report` runs these diaries through the v2 report prompt (the period report text, ADR-0059 §4) with the provider from env and prints a table: case, result, ms. Run it by hand after a change to the report prompt; add `--text` to print each answer. CI runs the same diaries on a mock model (`src/ai/report.test.ts`) and does not call a provider.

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
