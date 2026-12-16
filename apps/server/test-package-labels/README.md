# Package label cases

`pnpm --filter @oct/server check-model` runs these photos through `readLabel` (`?mode=label` without a code, ADR-0064 §1) after the meal photos, with the provider from env, and prints a table: case, grams, the micronutrients per 100 g or ml, result, ms. CI does not call a model.

`cases.json` is an array of cases:

| Field    | Meaning                                                                          |
| -------- | -------------------------------------------------------------------------------- |
| `name`   | Case name for the table.                                                         |
| `photo`  | A JPEG in this folder.                                                           |
| `source` | Where the photo comes from: own, a free license (with the author), or synthetic. |
| `per100` | The expected `micros` keys per 100 g or ml.                                      |

A case passes when every expected key comes back within ±10 % and is marked in `label`, and no other key does. The answer is compared per 100 of its own `grams`, so values for another weight than kcal fail: the juice prints vitamin C per 100 ml and per 330 ml bottle. Salt counts as sodium (salt / 2.5), vitamin D in IU as mcg (40 IU = 1 mcg), and a row with only a % of the daily value must not come back.

The photos are synthetic labels rendered from HTML by the project. Replace them with own or CC0 photos when there are some, and keep `source` up to date.
