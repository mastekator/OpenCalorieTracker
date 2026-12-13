# Supplement label cases

`pnpm --filter @oct/server check-labels` runs these photos through `readSupplementLabel` (the supplement photo, ADR-0060 §6) with the provider from env and prints a table: case, rows (returned/expected), dropped rows with the reason, result, ms. Run it by hand after a change to the label prompt; CI does not call a model.

```sh
AI_PROVIDER=google AI_MODEL=gemini-3.8-flash AI_API_KEY=... pnpm --filter @oct/server check-labels
```

`cases.json` is an array of cases:

| Field         | Meaning                                                                                                                |
| ------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `name`        | Case name for the table.                                                                                               |
| `photo`       | A JPEG in this folder.                                                                                                 |
| `source`      | Where the photo comes from: own, a free license (with the author), or synthetic.                                       |
| `composition` | The expected rows per serving: `{ "key", "amount", "unit" }` for a catalog substance, `{ "name", ... }` for one's own. |

A case passes when every expected row comes back within ±5 % and nothing else does. A catalog row is compared in the catalog unit, so 1000 IU of vitamin D matches 25 mcg; an own substance matches a returned name that contains `name` (any case), compared in mcg.

The photos are synthetic labels rendered from HTML by the project: no free photo of a real package with a full Supplement Facts table was at hand. Replace them with own or CC0 photos when there are some, and keep `source` up to date.
