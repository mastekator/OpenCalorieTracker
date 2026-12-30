# Export format

OpenCalorieTracker exports the diary as JSON (`oct-export`) or as CSV files. Import reads the same JSON, so a file moves a diary between servers without loss. The schema lives in `packages/shared/src/export/schema.ts` (`octExportSchema`).

## Files

| Export           | You get                                                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| JSON, no photos  | `oct-export-YYYY-MM-DD.json`                                                                                                                                 |
| JSON with photos | `oct-export-YYYY-MM-DD.zip`: `oct-export.json` and `photos/`                                                                                                 |
| CSV              | `oct-export-YYYY-MM-DD.zip`: `meals.csv`, `weighings.csv`, `energy.csv`, `drinks.csv`, `supplements.csv`, `supplement_doses.csv` and, with photos, `photos/` |

The ZIP is stored without compression: photos are JPEG or WebP already.

## JSON

```json
{
  "format": "oct-export",
  "version": 1,
  "exportedAt": "2026-11-21T10:00:00.000Z",
  "app": "0.4.0",
  "period": { "from": "2026-11-01", "to": "2026-11-21" },
  "profile": {
    "sex": "female",
    "birthDate": "1990-05-01",
    "heightCm": 168,
    "weightKg": 62.5,
    "activity": "light",
    "goal": "maintain",
    "targetWeightKg": null,
    "deadline": null,
    "targetFatPct": null
  },
  "norm": { "kcal": 2000, "proteinPct": 20, "fatPct": 30, "carbsPct": 50 },
  "settings": {
    "locale": "en",
    "theme": "system",
    "units": "metric",
    "offEnabled": false,
    "waterEnabled": true,
    "hiddenDrinks": ["soda"],
    "microsEnabled": false,
    "supplementsEnabled": true,
    "favoriteDrinks": ["coffee"]
  },
  "meals": [
    {
      "clientId": "0b9e5a52-2f7e-4c1e-9d55-4a8a3b0f6a10",
      "localDate": "2026-11-20",
      "eatenAt": "2026-11-20T08:15:00.000Z",
      "tzOffsetMin": 180,
      "mealType": "breakfast",
      "photo": "photos/42.jpg",
      "dishes": [
        {
          "name": "Oatmeal",
          "grams": 183.4,
          "unit": "g",
          "kcal": 250.37,
          "proteinG": 8.1,
          "fatG": 4.4,
          "carbsG": 44.12,
          "source": "ai",
          "illustration": "oatmeal"
        }
      ]
    }
  ],
  "weighings": [{ "date": "2026-11-20", "weightKg": 62.4, "bodyFatPct": 24.1 }],
  "energyDays": [{ "date": "2026-11-20", "activeKcal": 412, "final": true }],
  "drinkEntries": [
    {
      "clientId": "3c1f2d9e-8a4b-4f6e-9b1a-2d7c5e8f0a12",
      "date": "2026-11-20",
      "takenAt": "2026-11-20T09:30:00.000Z",
      "drinkKey": "custom:7",
      "name": "Latte",
      "illustration": "coffee",
      "ml": 250,
      "countsWater": false,
      "kcal": 125,
      "proteinG": 7.5,
      "fatG": 5,
      "carbsG": 12.5
    }
  ],
  "drinks": [
    {
      "key": "custom:7",
      "name": "Latte",
      "illustration": "coffee",
      "kcal": 50,
      "proteinG": 3,
      "fatG": 2,
      "carbsG": 5,
      "countsWater": false
    }
  ],
  "waterGoals": [{ "fromDate": "2026-10-01", "goalMl": 2500 }]
}
```

### Root

| Key               | Type                     | Notes                                                                                                                                                                                                                                                                                                            |
| ----------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format`          | `"oct-export"`           | Always this value.                                                                                                                                                                                                                                                                                               |
| `version`         | integer                  | Format version, see [Versions](#versions).                                                                                                                                                                                                                                                                       |
| `exportedAt`      | ISO 8601 date-time       | When the file was written.                                                                                                                                                                                                                                                                                       |
| `app`             | string                   | App version that wrote the file.                                                                                                                                                                                                                                                                                 |
| `period`          | `{ from, to }` or `null` | Dates `YYYY-MM-DD`, inclusive. `null`: the whole diary.                                                                                                                                                                                                                                                          |
| `profile`         | object                   | Sex, birth date, height (cm), weight (kg), activity, goal, target weight, deadline, body fat goal (%). Any field may be `null`; files from older versions have no `targetFatPct`. No email.                                                                                                                      |
| `norm`            | object or `null`         | The manual daily goal: kcal and protein, fat, carbs as percent of kcal. `null` when the goal is calculated from the profile.                                                                                                                                                                                     |
| `settings`        | object                   | `locale`, `theme` (`system`, `light`, `dark`), `units` (`metric`, `us`), `offEnabled` (barcode lookup), `waterEnabled` (water module), `hiddenDrinks` (built-in drink keys hidden from the drinks row), `microsEnabled`, `supplementsEnabled` (modules), `favoriteDrinks` (drink keys pinned in the drinks row). |
| `meals`           | array                    | See below.                                                                                                                                                                                                                                                                                                       |
| `weighings`       | array                    | `{ date, weightKg, bodyFatPct }`, one per day; `bodyFatPct` is `null` when not measured.                                                                                                                                                                                                                         |
| `energyDays`      | array, optional          | Active energy burned per day, kcal, as sent by the mobile app: `{ date, activeKcal, final }`, days of the period that have data. `final` (optional, absent = `false`): the number was read after the day ended. Import restores the days you do not have.                                                        |
| `drinkEntries`    | array, optional          | Drinks logged in the period, see below. Their kcal and macros count in the day's totals.                                                                                                                                                                                                                         |
| `drinks`          | array, optional          | The user's own drinks, whatever the period: `key` (`custom:<id>`), `name`, `illustration`, `countsWater`, kcal, protein, fat, carbs per 100 ml, `defaultMl` (ml logged by a tap, absent or `null` = 250) and, with photos, `photo` (path in the ZIP).                                                            |
| `waterGoals`      | array, optional          | The whole water goal history: `{ fromDate, goalMl }`. The goal of a day is the row with the latest `fromDate` on or before it; `goalMl: null` is the reference by sex.                                                                                                                                           |
| `supplements`     | array, optional          | The whole supplement list, stopped ones too, see below.                                                                                                                                                                                                                                                          |
| `supplementDoses` | array, optional          | "Taken" marks of the period, see below.                                                                                                                                                                                                                                                                          |
| `fridgeItems`     | array, optional          | Fridge items as they are now, whatever the period, see below.                                                                                                                                                                                                                                                    |
| `readyDishes`     | array, optional          | Cooked dishes, discarded ones too, whatever the period, see below.                                                                                                                                                                                                                                               |

### Drink entry

A snapshot taken when the drink was logged: later edits of the drink do not change it.

| Key                                  | Notes                                                                                                                                                                                                                              |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clientId`                           | The entry's id.                                                                                                                                                                                                                    |
| `date`                               | `YYYY-MM-DD`, the device's day.                                                                                                                                                                                                    |
| `takenAt`                            | ISO 8601 date-time, UTC.                                                                                                                                                                                                           |
| `drinkKey`                           | A built-in key (`water`, `tea`, `coffee`, `coffee_milk`, `juice`, `milk`, `soda`, `kefir`), `custom:<id>` of an entry in `drinks`, `recipe:<id>` of a drink recipe (recipes are not exported), or `null` for a drink from a photo. |
| `name`                               | Absent for a built-in drink: the app names it by its key in the current language.                                                                                                                                                  |
| `illustration`                       | Illustration id.                                                                                                                                                                                                                   |
| `ml`                                 | Volume, 10–2000.                                                                                                                                                                                                                   |
| `countsWater`                        | Whether the volume counts towards the water goal.                                                                                                                                                                                  |
| `kcal`, `proteinG`, `fatG`, `carbsG` | For the whole entry, not per 100 ml.                                                                                                                                                                                               |
| `photo`                              | Path inside the ZIP, as for a meal; drinks logged from one shot share it. Only when photos were exported.                                                                                                                          |

### Supplement

| Key                      | Notes                                                                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                     | What `supplementDoses[].supplementId` holds.                                                                                          |
| `name`                   | Up to 80 characters.                                                                                                                  |
| `doseAmount`, `doseUnit` | Amount per intake and its unit (`tablet`, `capsule`, `drop`, `scoop`, `g`, `mg`, `mcg`, `iu`, `ml`); both `null` when no dose is set. |
| `timesPerDay`            | 1–4, or `null` for "as needed".                                                                                                       |
| `note`                   | Up to 200 characters, or `null`.                                                                                                      |
| `position`               | Order in the list.                                                                                                                    |
| `activeFrom`             | `YYYY-MM-DD`, the first day it shows in the diary.                                                                                    |
| `stoppedOn`              | `YYYY-MM-DD`, the first day it no longer shows; `null` while it is taken.                                                             |

### Supplement dose

A "taken" mark with the dose at the moment it was taken: later edits of the supplement do not change it.

| Key                      | Notes                                         |
| ------------------------ | --------------------------------------------- |
| `supplementId`           | `id` of an entry in `supplements`.            |
| `date`                   | `YYYY-MM-DD`, the device's day.               |
| `takenAt`                | ISO 8601 date-time, UTC.                      |
| `doseAmount`, `doseUnit` | The dose then; both `null` when none was set. |

### Fridge item

| Key                 | Notes                                                                 |
| ------------------- | --------------------------------------------------------------------- |
| `id`, `name`        |                                                                       |
| `qty`, `unit`       | Amount now, in `g`, `ml` or `pcs`; `0` means it ran out.              |
| `pieceG`            | Grams in one piece for `pcs`, or `null`.                              |
| `per100`            | `{ kcal, proteinG, fatG, carbsG }` per 100 g, or `null` when unknown. |
| `source`            | `manual`, `history`, `ai`, `barcode` or `food`.                       |
| `foodId`, `barcode` | Food database product and barcode, or `null`.                         |
| `createdAt`         | ISO 8601 date-time, UTC.                                              |

### Ready dish

A cooked dish kept as leftovers: a snapshot of the recipe at cooking time. Recipes and the cooking history are not exported.

| Key                   | Notes                                                                                                                                        |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `name`          |                                                                                                                                              |
| `recipeId`            | Points nowhere in the file; `null` once the recipe is deleted or when it is another person's.                                                |
| `per100`              | `{ kcal, proteinG, fatG, carbsG }` per 100 g and, when known, `micros`.                                                                      |
| `servingG`            | Grams in a serving, or `null`.                                                                                                               |
| `initialG`, `adjustG` | Cooked weight and the user's correction of what is left. What is left also drops by meals logged from the dish; the file does not link them. |
| `cookedAt`            | ISO 8601 date-time, UTC.                                                                                                                     |
| `discardedAt`         | When it was thrown away, or `null` while it is in leftovers.                                                                                 |

### Meal

| Key           | Type               | Notes                                                                                                                                        |
| ------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `clientId`    | string             | Stable id of the meal.                                                                                                                       |
| `localDate`   | `YYYY-MM-DD`       | The diary day.                                                                                                                               |
| `eatenAt`     | ISO 8601 date-time | When it was eaten.                                                                                                                           |
| `tzOffsetMin` | integer            | Minutes east of UTC on the device: local time = `eatenAt` + `tzOffsetMin`.                                                                   |
| `mealType`    | string             | `breakfast`, `lunch`, `dinner`, `snack`.                                                                                                     |
| `photo`       | string, optional   | `photos/<id>.jpg` inside the ZIP, or `photos/<id>.webp` (the small preview) once the full photo has expired. Only when photos were exported. |
| `dishes`      | array              | At least one dish.                                                                                                                           |

### Dish

| Key                                  | Type                  | Notes                                                                                                                                                                       |
| ------------------------------------ | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                               | string                | May be empty only on a `quick` dish.                                                                                                                                        |
| `grams`                              | number or null        | Amount in `unit`. `0` for a meal total without dishes. `null` only on a `quick` dish.                                                                                       |
| `unit`                               | `"g"`, `"ml"` or null | `null` only on a `quick` dish.                                                                                                                                              |
| `kcal`, `proteinG`, `fatG`, `carbsG` | number                | For the whole amount, not per 100 g.                                                                                                                                        |
| `source`                             | string                | Where the values came from: `ai`, `manual`, `history`, `recipe`, `barcode`, `label`, `food`, `quick` (kcal and macros only, no amount), `import`.                           |
| `illustration`                       | string, optional      | Illustration chosen by hand.                                                                                                                                                |
| `foodId`                             | string, optional      | Built-in food database product (`usda:<id>`) of a `food` dish.                                                                                                              |
| `micros`                             | object, optional      | Known vitamins and minerals for the whole amount, see below.                                                                                                                |
| `partOf`                             | object, optional      | The dish this row is a part of: `id`, `name` and, only if chosen by hand, `illustration`. Rows of a meal with the same `id` are one dish. Import gives the dish a new `id`. |

`micros` holds `fiberG`, `sodiumMg`, `potassiumMg`, `calciumMg`, `ironMg`, `magnesiumMg`, `vitCMg` and `vitDMcg`; a missing key means no data. `known` (share of kcal a value covers, by key), `label` (keys read from the package) and `photo` are optional. `photo` means every key outside `label` is estimated from a photo; its optional `items` list the estimated ingredients (`name`, `grams`, `known`). Older files have no `photo`.

Numbers are written as stored, without rounding.

## CSV

UTF-8 with BOM, comma separator, dot as the decimal mark, quoting by RFC 4180. A text cell starting with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading `'`, so a spreadsheet shows it as text instead of running it as a formula; numbers are never prefixed. CSV import drops that `'` from the dish name. Headers are in English and do not change with the app language.

`meals.csv`, one row per dish:

```csv
date,time,meal,name,grams,unit,kcal,protein_g,fat_g,carbs_g,source,photo,part_of
2026-11-20,11:15,breakfast,Oatmeal,183.4,g,250.37,8.1,4.4,44.12,ai,photos/42.jpg,
2026-11-20,11:15,breakfast,Milk,200,ml,104,6,5,9.4,barcode,photos/42.jpg,
```

`date` and `time` are local to the device that logged the meal. `unit` says whether `grams` is grams or millilitres. A `quick` dish has empty `grams` and `unit` cells; importing this file restores it as a quick dish. `part_of` is the name of the dish the row is a part of, empty for a dish of its own; CSV import does not put the parts back together, JSON import does. Older files have no `part_of`.

`weighings.csv`:

```csv
date,weight_kg,body_fat_pct
2026-11-20,62.4,24.1
```

`energy.csv`, active energy burned per day, kcal:

```csv
date,active_kcal
2026-11-20,412
```

`drinks.csv`, one row per drink entry:

```csv
date,time,drink,ml,kcal,protein_g,fat_g,carbs_g,photo
2026-11-20,12:30,Latte,250,125,7.5,5,12.5,photos/43.jpg
2026-11-20,14:00,water,300,0,0,0,0,
```

`drink` is the name, or the key of a built-in drink. `time` is local in the account's time zone (entries keep no offset), `kcal` and macros are for the whole entry. `photo` is the path in the ZIP, empty without photos; drinks logged from one shot share it. Import does not read drinks yet.

`supplements.csv`, the whole list:

```csv
name,dose,unit,times_per_day,active_from,stopped_on,note
Vitamin D3,2000,iu,1,2026-11-01,,with food
Iron,,,,2026-11-01,2026-11-25,
```

`supplement_doses.csv`, one row per "taken" mark of the period:

```csv
date,time,supplement,dose_amount,unit
2026-11-20,08:05,Vitamin D3,2000,iu
```

Empty `times_per_day` means "as needed", empty `stopped_on` — still taken. `supplement` is the name; `time` is local in the account's time zone. Import does not read supplements.

## Versions

`version` grows only with an incompatible change. New data (water, supplements, the fridge and other modules) arrives as new optional keys or new CSV files and keeps the version. Import accepts files with `version` up to the current one, ignores keys it does not know, and rejects a newer version.
