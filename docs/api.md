# Public API v1

A small, stable HTTP API for scripts and home automation: read your diary and log a meal. AI assistants can read it through [MCP](#mcp).
It lives under `/api/v1` on your installation (for example `https://food.example.com/api/v1`).
Incompatible changes never land in `v1`; they would come as `/api/v2` next to it.

## Authentication

Create a personal access token in the app: **Settings → Integrations → Access tokens**.
The token is shown once. Send it in every request:

```
Authorization: Bearer oct_…
```

- A `read` token can call every `GET`. A `write` token can also log meals.
- A token sees only its owner's diary. It does not work on the app's own `/api/*` routes.
- 60 requests per minute per token; past that the answer is `429` with `Retry-After` (seconds).
- The administrator can turn tokens off for the whole installation; then every call is `403 integrations_disabled`.

## Errors

Errors are JSON with an HTTP status:

```json
{ "error": { "code": "period_too_long", "details": { "max": 31 } } }
```

| Status | Code                    | When                                                |
| ------ | ----------------------- | --------------------------------------------------- |
| 400    | `validation_failed`     | A bad parameter or body; `details` lists the fields |
| 400    | `period_too_long`       | `days` over 366 days or `meals` over 31 days        |
| 401    | `invalid_token`         | No token, or it is unknown, expired or revoked      |
| 403    | `insufficient_scope`    | A `read` token tried to write                       |
| 403    | `integrations_disabled` | The administrator turned tokens off                 |
| 429    | `rate_limited`          | Over 60 requests a minute                           |

## Units and days

- Amounts are metric, as stored: `grams` (millilitres for drinks, see `unit`), `kcal`, and grams of protein, fat and carbs (`proteinG`, `fatG`, `carbsG`). Numbers are not rounded. The user's display units are in `GET /profile`.
- Dates are `YYYY-MM-DD`. A meal belongs to the diary day it was logged on (`localDate`).
- "Today" is counted in the user's time zone, which the app reports from the user's devices.

## Reading

Active energy burned, which the mobile app sends from the phone's health data, is not part of the public API; it is in the [export](export-format.md).

### `GET /api/v1/day?date=YYYY-MM-DD`

One day's totals, the same numbers as on the Today screen. `date` defaults to today.

```json
{
  "date": "2026-11-12",
  "eaten": { "kcal": 1430.5, "proteinG": 82, "fatG": 51.3, "carbsG": 160 },
  "norm": { "kcal": 2000, "proteinG": 150, "fatG": 67, "carbsG": 200 },
  "remaining": { "kcal": 569.5, "proteinG": 68, "fatG": 15.7, "carbsG": 40 }
}
```

`norm` and `remaining` are `null` when the user has no daily norm. A negative `remaining` is over the norm.

### `GET /api/v1/days?from=YYYY-MM-DD&to=YYYY-MM-DD`

Totals per day, up to 366 days, and today's norm.

```json
{
  "from": "2026-11-11",
  "to": "2026-11-12",
  "norm": { "kcal": 2000, "proteinG": 150, "fatG": 67, "carbsG": 200 },
  "days": [
    {
      "date": "2026-11-11",
      "eaten": { "kcal": 0, "proteinG": 0, "fatG": 0, "carbsG": 0 },
      "meals": 0
    },
    {
      "date": "2026-11-12",
      "eaten": { "kcal": 1430.5, "proteinG": 82, "fatG": 51.3, "carbsG": 160 },
      "meals": 3
    }
  ]
}
```

### `GET /api/v1/meals?from=YYYY-MM-DD&to=YYYY-MM-DD`

Meals with their dishes, up to 31 days. Photos are not included.

```json
{
  "from": "2026-11-12",
  "to": "2026-11-12",
  "meals": [
    {
      "clientId": "0b6f…",
      "eatenAt": "2026-11-12T09:00:00.000Z",
      "localDate": "2026-11-12",
      "mealType": "breakfast",
      "kcal": 410,
      "proteinG": 18,
      "fatG": 12,
      "carbsG": 55,
      "dishes": [
        {
          "name": "Oatmeal",
          "grams": 250,
          "unit": "g",
          "kcal": 410,
          "proteinG": 18,
          "fatG": 12,
          "carbsG": 55,
          "source": "manual",
          "partOf": null
        }
      ]
    }
  ]
}
```

`mealType` is one of `breakfast`, `lunch`, `dinner`, `snack`. A dish with `source: "food"` also carries `foodId`, its product in the built-in food database (`usda:<id>`). A dish with `source: "quick"` (only kcal and macros were logged) has no `grams` and no `unit` keys at all, and its `name` may be empty.

`partOf` is the dish a row is a part of, `{ "id", "name" }`, or `null` for a dish of its own. Rows of a meal with the same `id` are parts of one dish, for example the rice and the sauce of a curry; they need not stand together. The `id` is opaque and unique only within the meal.

### `GET /api/v1/profile`

The profile, the manual norm if set, display units, language and today's norm. Never the email.

`profile.targetFatPct` is the body fat goal in percent, `null` without one. It goes with any `goal` and needs no `targetWeightKg`.

## Writing

### `POST /api/v1/meals` (write token)

```json
{
  "clientId": "6a1c2f0e-6a8e-4d39-9a53-0f3c1f1f2a10",
  "eatenAt": "2026-11-12T13:05:00Z",
  "mealType": "lunch",
  "dishes": [
    { "name": "Protein bar", "grams": 60, "kcal": 220, "proteinG": 20 }
  ]
}
```

- `dishes`: 1–50; `name` 1–80 characters, `grams` 0.1–5000, `kcal` 0–10000; `proteinG`, `fatG`, `carbsG` default to 0.
- A quick dish without an amount: `{ "source": "quick", "kcal": 220, "proteinG": 20 }`. `kcal` is a whole number 1–10000, `name` is optional (up to 60 characters), macros default to 0; any other key, such as `grams`, answers `400`. Any other `source` on a dish is ignored: it is saved as `api`.
- Dishes cannot be grouped here: `partOf` of a dish is ignored, and a quick dish takes only `null`.
- `eatenAt` defaults to now and must not be in the future. The diary day and, without `mealType`, the meal type come from the user's time zone.
- `clientId` (a UUID) makes the call safe to retry: a repeat returns the saved meal with `200` and creates nothing. Without it every call is a new meal.
- Answers `201` with the meal in the `GET /meals` format.

## Example: Home Assistant

A sensor with the calories left for today, refreshed every 5 minutes. Put the token in `secrets.yaml`
as `oct_token: "Bearer oct_…"`.

```yaml
# configuration.yaml
rest:
  - resource: https://food.example.com/api/v1/day
    headers:
      Authorization: !secret oct_token
    scan_interval: 300
    sensor:
      - name: Calories left
        unique_id: oct_kcal_left
        value_template: '{{ value_json.remaining.kcal | round(0) if value_json.remaining else none }}'
        unit_of_measurement: kcal
      - name: Calories eaten
        unique_id: oct_kcal_eaten
        value_template: '{{ value_json.eaten.kcal | round(0) }}'
        unit_of_measurement: kcal
```

Logging a meal from a script with `curl`:

```sh
curl -X POST https://food.example.com/api/v1/meals \
  -H "Authorization: Bearer $OCT_TOKEN" -H "Content-Type: application/json" \
  -d '{"dishes":[{"name":"Coffee with milk","grams":250,"kcal":60,"proteinG":3,"fatG":3,"carbsG":5}]}'
```

## MCP

An AI assistant can read your diary and the other modules through the Model Context Protocol. The server is at `/mcp`
on your installation (for example `https://food.example.com/mcp`). It reads by default; logging, editing and deleting
need the **Allow writes** switch and a `write` token (see [Writing](#writing-through-mcp)).

- Turn it on in **Settings → Integrations → MCP**; it is off by default and answers `403 mcp_disabled` until then.
- **Allow writes** (off by default) asks before it turns on and turns off at once. Writing needs it and a `write` token
  both, so a `write` token made earlier for a script gets no new powers by itself.
- The second switch there, **Food restrictions and active kcal** (off by default), adds `diet` to `get_profile` and `activeKcal` to `get_day`. Without it neither is in any answer.
- A tool of a module that is turned off is not in `tools/list`, and calling it is an unknown tool. The screen lists what the assistant sees.
- Sign in with a personal access token, `read` is enough: `Authorization: Bearer oct_…`. The token limits and the administrator's switch apply as above.
- Or by OAuth, when `PUBLIC_URL` is on `https:` (otherwise the OAuth endpoints answer `404`): the client finds the
  server from `WWW-Authenticate` on a `401` from `/mcp`, `/.well-known/oauth-protected-resource/mcp` and
  `/.well-known/oauth-authorization-server`, registers itself at `POST /oauth/register`, and gets a code by
  `/oauth/authorize` with PKCE `S256` after you allow it on the consent page. `POST /oauth/token` gives a 1-hour access
  token for `/mcp` only (`/api/v1` answers `401`) and a refresh token that rotates on use; `POST /oauth/revoke` ends it.
  The client gets read or write as **Allow writing** was at consent. Connected clients are listed on the MCP screen;
  they are not in the token list and do not count toward its limit. The administrator's token switch turns OAuth off
  too (`403`).
- Transport: Streamable HTTP without sessions. `POST /mcp` takes one JSON-RPC 2.0 message or a batch of at most 10 (a longer one gets `400` Invalid Request) and answers with `application/json`; notifications get `202` with no body. There is no stream: `GET /mcp` answers `405`.
- Protocol versions `2025-06-18` and `2025-03-26`.
- A request from a browser with an `Origin` other than the installation's `PUBLIC_URL` is refused with `403`.

Tools:

| Tool              | Arguments                       | Returns                                                                                                                                                                  |
| ----------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `get_day`         | `date` (optional, YYYY-MM-DD)   | The same as `GET /day`, plus the blocks of the modules that are on; see below                                                                                            |
| `get_days`        | `from`, `to`                    | The same as `GET /days`, up to 366 days                                                                                                                                  |
| `list_meals`      | `from`, `to`                    | The same as `GET /meals`, with `micros` per dish when that module is on; see below                                                                                       |
| `get_profile`     | none                            | As `GET /profile`, with `height`, `weight` and `targetWeight` in the user's units (`heightUnit` `cm` or `in`, `weightUnit` `kg` or `lb`); `diet` with the switch         |
| `get_supplements` | none                            | Supplements: dose and unit, times a day (`null` — as needed), contents of one dose, note, `stoppedOn`. Only with the Supplements module on                               |
| `find_recipes`    | `query` or `id` (both optional) | Without `id` a short list with kcal per serving and ready dishes left; with `id` the whole recipe: ingredients in grams, steps, servings, kcal per 100 g and per serving |
| `get_kitchen`     | none                            | Fridge items (quantity, kcal and macros per 100 g, `finished`) and ready dishes in leftovers                                                                             |
| `get_weight`      | `from`, `to`                    | Weighings of a period of up to 366 days in the user's units, with body fat %                                                                                             |
| `get_reports`     | `id` (optional)                 | Without `id` a short list of period reports, newest first; with `id` the whole report, its activity only with the switch                                                 |
| `search_foods`    | `query`                         | Up to 10 products: the user's own first (`own: true`), then the built-in base; kcal and macros per 100 g or ml, portions. Uses no AI key                                 |

Food amounts are metric, as in the API. `list_meals` gives at most 31 days from `from` and 200 meals; a longer
answer is cut and has `truncated: true`, so ask again for a shorter period. A bad argument or a too long `get_days`
period comes back as a tool result with `isError: true` and the error in the text.

`get_day` adds a block for each module that is on, computed as in the app: `water` (drinks, each with its
`kcal`, `proteinG`, `fatG` and `carbsG`, already part of `eaten`; `drunk` and `goal` in `unit`, `ml` or `fl oz`), `supplements` (taken today of `timesPerDay`), `micros` (the day's total and reference per
key; `null` means no data, not zero; `estimated: true`, here and in `list_meals`, means at least part of the value is
estimated from a photo, for a composite dish by summing its likely ingredients; `coverage` is the share of kcal with data) and `streak` (logged weeks, current and best).
With **Food restrictions and active kcal** on it also has `activeKcal`, the kcal burned that day from the phone
(`null` without a value). It is never taken off `remaining`: the remainder stays as in the app. The same switch keeps
the activity in `get_reports`: without it the report comes with `activity: null` and no findings or weight reasons about it,
and with `text: null` when the AI got the activity for that text. In the weight of a report
`preliminary: true` marks a `change` over 5 days only: too short to judge the pace, so `few` is `true` and there is no verdict.
`span` has the first and the last weighing the change counts from (`from`, `to`) and their `count`; `null` without any,
absent in older reports. The kcal and macros of a report's days include drinks, as in `get_days`, whether the Water module is on or not;
`mealTimes.drinks` is their kcal per day with meals (`null` when it rounds to 0, absent in older reports). The AI explanation of the weekly check-in is not available through MCP. Recipe, fridge and
report lists are cut at 100 items with `truncated: true` and a hint to ask more narrowly. Recipes, the fridge and ready
dishes are the user's own only: what other people opened to them is not available through MCP or `/api/v1`.

### Connecting Claude on the web and on a phone

Claude connects by OAuth, with no token to copy. It needs `PUBLIC_URL` on `https:`; without it the MCP screen says so
and only token setups work.

1. Turn on MCP in **Settings → Integrations → MCP** and copy the address there (`https://<your server>/mcp`).
2. On claude.ai open **Settings → Connectors → Add custom connector** and paste the address.
3. Press **Connect**. A page of your server opens: sign in if asked, check what the app gets and where the answer goes,
   and press **Allow**. If MCP is off, the button **Turn on MCP and allow** turns it on first.

The connector then shows up in the Claude phone app by itself. The app gets read, or read and write if **Allow writes**
was on when you allowed it; to give it writing later, connect it again. **Connected apps** on the MCP screen lists
every connected app with its rights and last use; **Disconnect** ends its access at once. The name on the consent page
is the one the app gave itself and is not verified: check the address the answer goes to.

The consent page asks `GET /api/oauth/client` (session) with the `/oauth/authorize` query for the app's name and
answers with `POST /api/oauth/consent`; the list is `GET /api/oauth/grants`, and `DELETE /api/oauth/grants/:id`
disconnects.

### Writing through MCP

With **Allow writes** on and a `write` token the assistant also sees `log_meal`, `log_drink`, `log_weight`,
`log_supplement`, `save_recipe`, `update_fridge`, `set_goal` and the edit tools below. Each tool is marked with the
standard MCP hints, so the client asks the user before anything that changes or deletes data.

| Tool           | Arguments                                                                     | Returns                                     |
| -------------- | ----------------------------------------------------------------------------- | ------------------------------------------- |
| `edit_meal`    | `id` (the meal's `clientId`), `rev`, and `date`, `time`, `mealType`, `dishes` | `before` and `after`; the photo stays       |
| `edit_drink`   | `id`, `rev` (from `get_day` water), and `volume`, `drinkKey`, `time`          | `before` and `after`; the photo stays       |
| `save_recipe`  | with `id` and `rev` (from `find_recipes`): an edit                            | `before` and `after`                        |
| `delete_entry` | `kind` (`meal`, `drink`, `supplement`, `weight`), `id`                        | `deleted: true` and the whole deleted entry |

- `set_goal` takes `normKcal`, `goal`, `targetWeight`, `targetFatPct` and `weight`, any of them. `targetFatPct` is the
  body fat goal in percent (3–60) and `null` removes it; it stays when `goal` changes. To lose, it must be below the
  current body fat: otherwise nothing is saved and the answer is `target_fat_not_below_current`.
  Under 18 this is not checked.
- A drink in the answers of `log_drink`, `edit_drink` and `delete_entry` has the same kcal and macros as in `get_day`.
- An edit needs the `rev` the assistant last read. If the entry changed since, nothing is saved and the answer is
  `conflict` with the entry as it is now.
- In `save_recipe`, food cooked only for flavour and taken out (bones for broth, a bay leaf) keeps its full weight, with
  kcal and macros only of what passes into the dish.
- In `edit_meal`, `dishes` replaces the list: `{index, …changes}` keeps a dish of the meal (grams alone rescale its kcal
  and macros), anything else is a new dish as in `log_meal`.
- In `log_meal` and `edit_meal` a dish takes `partOf: { id, name }`: two or more rows with the same `id` (any string up to
  36 characters) become one dish with parts. In `edit_meal`, `null` takes a part out, without `partOf` the row stays where
  it was, and a new `name` on any part renames the whole dish. A dish left with one part becomes an ordinary one. A
  dish without grams cannot be a part. Grouping works on any meal, not only on the assistant's own.
- **Only the assistant's own entries can be deleted**: one it logged that nobody changed in the app since (its own
  edits through MCP keep it its own). Anything else answers `not_own_entry` with the hint «Delete it in the app». The
  same rule applies to removing a dish from a meal. Recipes, the fridge, supplements and reports cannot be deleted
  through MCP.
- A repeat of a `log_*` call with the same `key` after its entry was deleted answers `deleted: true` and logs nothing.
- Deleting a ready-dish portion puts it back into the leftovers.
- A meal the assistant logged says «Logged by assistant» when opened in the app.

**Settings → Integrations → MCP** creates a token, `write` while **Allow writes** is on and `read` otherwise, and
shows the configuration to paste. A token created before writing was allowed only reads: create a new one. For an
assistant that speaks HTTP itself, such as Cursor (**Settings → MCP → Add new server**):

```json
{
  "mcpServers": {
    "oct": {
      "url": "https://food.example.com/mcp",
      "headers": {
        "Authorization": "Bearer oct_…"
      }
    }
  }
}
```

Claude Desktop (**Settings → Developer → Edit Config**, then restart) reaches it through `mcp-remote`, which needs Node.js:

```json
{
  "mcpServers": {
    "oct": {
      "command": "npx",
      "args": [
        "mcp-remote",
        "https://food.example.com/mcp",
        "--header",
        "Authorization: Bearer oct_…"
      ]
    }
  }
}
```
