<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/banner-dark.png">
  <img alt="OpenCalorieTracker. Snap a plate, check the numbers, keep the diary on your own server." src="docs/assets/readme/banner-light.png">
</picture>

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue?style=flat-square)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/mastekator/OpenCalorieTracker/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/mastekator/OpenCalorieTracker/actions/workflows/ci.yml)

Take a photo of your plate. A vision model of your choice lists the dishes with grams, kcal, protein, fat and carbs. Fix what's off, save it to your diary. No AI? Type it in. Works offline too: the diary, edits, weight, recipes and your own foods keep working and sync when you're back online. Photo recognition and barcode lookup need a connection.

**[Try the live demo](https://mastekator.github.io/OpenCalorieTracker/demo/)** — in your browser, no install, no AI key · [Project site](https://mastekator.github.io/OpenCalorieTracker/)

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/steps-dark.png">
  <img alt="Three phone screens. Snap: the photo of crepes and a salad is being recognized. Check: crepes with salmon 320 g, 640 kcal, vegetable salad 180 g, 110 kcal, ready to fix and save. Save: Today shows 302 kcal left of 2,100 and the saved dinner, 750 kcal." src="docs/assets/readme/steps-light.png">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/screens-dark.png">
  <img alt="The app on a tablet, a desktop and a phone: the week with calories by day and what's left of the weekly goal; Today with kcal left, protein, fat and carbs, water, supplements, meals and weight." src="docs/assets/readme/screens-light.png">
</picture>

## Run it in one command

```sh
mkdir opencalorietracker && cd opencalorietracker && curl -fsSLO https://raw.githubusercontent.com/mastekator/OpenCalorieTracker/main/docker-compose.yml && curl -fsSL -o .env https://raw.githubusercontent.com/mastekator/OpenCalorieTracker/main/.env.example && docker compose up -d
```

Open http://localhost:3000 on the same machine and create the admin account with the setup code from `docker compose logs opencalorietracker | grep "Setup code"`. Connect an AI provider in Settings → AI provider, or skip it and type food in. On a server, with your own domain and HTTPS: [Installation](docs/SELF_HOSTING.md#installation). Images for amd64 and arm64: home server, NAS, Raspberry Pi or VPS.

**Updating:** change the image tag, then `docker compose pull && docker compose up -d`. Migrations run on start — back up first. See [Updating](docs/SELF_HOSTING.md#updating).

## Why it's different

- **For a household.** Each person has their own diary and goal. Invite links, passwords or passkeys.
- **Your server, no telemetry.** No analytics, no account in someone else's cloud.
- **AI set up in the app.** Pick a provider and model in Settings and check models on test photos, or let each person use their own key. No AI? Everything works by hand.
- **Plays with your tools.** REST API, webhooks, an MCP server for AI assistants, CSV import from other trackers, full export.
- **More than a photo log.** Food search and barcodes, recipes and a fridge, drinks, supplements, a period report — see [What's inside](#whats-inside).
- **Offline-first.** If a meal was changed on two devices, you choose which version to keep.
- **English and Russian**, metric and US units.

## What's inside

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/features-dark.png">
  <img alt="Four phone screens. Find any food: searching yogurt in the built-in food database. Drinks: 1,500 ml of water today and a row of drinks to add. Supplements: Vitamin D3, Omega-3 and Magnesium with doses. Period report: two weeks of calories and macros with the AI's key takeaway." src="docs/assets/readme/features-light.png">
</picture>

Parts marked _optional_ are off until you turn them on in Settings.

- **Logging.** Photo, library or paste; food search in the built-in database and barcodes (Open Food Facts lookup is _optional_); quick entry with only kcal and macros; copy a meal or a whole day to any date.
- **Goal.** Daily goal from your body data, with an explanation; a goal assistant chat; a target that follows your real weight trend; streaks and awards.
- **Kitchen.** Recipes, cooked dishes with portions left, the edible part of foods; a fridge with what you have at home and meal ideas for what's left of the day.
- **Water and drinks** _(optional)_. Drinks count as food and water; add your own with a photo; edit an entry later.
- **Diet restrictions.** Set them once and see “may contain” marks on recognized dishes.
- **Vitamins and supplements** _(optional)_. Fiber, vitamins and minerals against daily references, also read from a package label; supplements with one-tap doses and a label scan.
- **Period report.** Calendar, streaks, macros, weight and a short AI summary.
- **Integrations.** REST API, webhooks, CSV import, full export, and an MCP server for AI assistants _(optional)_: read-only by default, writing only if you allow it; Claude on the web connects by address when the server has HTTPS.
- **AI.** Any vision model, per-person keys, a ChatGPT subscription for the admin, a fallback model when the main one fails, model tests on your own photos.

## Where your data lives

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/data-path-dark.png">
  <img alt="Data path. Your phone shrinks the photo, strips EXIF and location, and sends it to your server, which keeps your diary, goals and weight. The server sends out only what a feature needs, for example to an AI provider if you set one up: cloud, local or none at all. Features that send data are optional. No telemetry, no analytics, no ads." src="docs/assets/readme/data-path-light.png">
</picture>

|                         | Stays on your server                             | Leaves it                                                                                                                                                                                     |
| ----------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Diary, weight history   | Yes                                              | Only the part a feature you use needs. For example, the weekly AI explanation gets totals, frequent dishes and weight change; a webhook you add gets your meals. Otherwise nothing.           |
| Goal assistant chat     | Yes                                              | Your answers (age, height, weight, goal, target body fat), only if you set your goal by chatting. Measured body fat and lean mass go only if you allow it separately. The form sends nothing. |
| Food photo              | A small preview; originals as long as you choose | A resized copy, only to the AI provider you set up. With a local model or without AI — nothing.                                                                                               |
| Diet restrictions       | Yes                                              | The list goes with a food photo and when you refine a meal, so the model can mark what may contain it, with ingredient names when you check a recipe, and when you ask for meal ideas.        |
| Your recipes and drinks | Yes                                              | Up to 100 names of each go with a food photo and when you refine a meal, so the model can offer them as options.                                                                              |
| Supplement label photo  | Not kept                                         | A resized copy, only to your AI provider.                                                                                                                                                     |
| Period report           | Yes                                              | Totals, meals with times, weigh-ins, height, age and sex (can be turned off), only if you use the AI summary. Active calories only if you allow it. No photos, name or email.                 |
| MCP assistant           | Yes                                              | What you let it read, only to an assistant you connect yourself.                                                                                                                              |
| Location, EXIF          | Stripped on the phone                            | Never                                                                                                                                                                                         |
| Usage data              | Not collected                                    | No telemetry, no analytics                                                                                                                                                                    |

On the free tier of Google Gemini, Google may use your requests to improve its products. Pick a paid tier, another provider or a local model if that matters.

## What it is — and isn't

| It is                                              | It isn't                           |
| -------------------------------------------------- | ---------------------------------- |
| A quick estimate from a photo, often within 20–30% | Medical or dietary advice          |
| A diary for you and the people you invite          | An account in someone else's cloud |
| Free and open source, one Docker container         | Ads, subscriptions or upsells      |
| Offline-first: the diary works without a network   | AI or barcode lookup offline       |

Daily goals are approximate. Talk to a doctor or dietitian about your nutrition.

## Questions

<details open>
<summary>Which AI model should I pick?</summary>

Any model that reads images: Gemini, OpenAI, Anthropic, OpenRouter, or a local one through Ollama, or any OpenAI-compatible endpoint. See which ones pass our test photos in [Tested models](docs/MODELS.md).

</details>

<details>
<summary>Can I use my ChatGPT subscription instead of an API key?</summary>

Yes, for the admin: sign in to ChatGPT Plus or Pro on the AI provider screen, no key needed. It uses your subscription's limit, shared with ChatGPT and Codex, and serves only your own requests. Others can add their own API key in Settings → AI. See [ChatGPT subscription](docs/SELF_HOSTING.md#chatgpt-subscription).

</details>

<details>
<summary>How much does one photo cost?</summary>

One resized photo is one request. With a cloud model it's usually well under one US cent; with a local model it's free.

</details>

<details>
<summary>Does it work without AI?</summary>

Yes. Leave the provider empty and enter food by hand; everything else works the same.

</details>

<details>
<summary>Can my family use it?</summary>

Yes. Send an invite link — each person gets their own diary and goal.

</details>

## More

[Self-hosting](docs/SELF_HOSTING.md) · [How the daily goal is calculated](docs/DAILY_GOAL.md) · [Export format](docs/export-format.md) · [Tested models](docs/MODELS.md) · [Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [Accessibility](ACCESSIBILITY.md)

## License

[AGPL-3.0](LICENSE). If you run a modified version for others, offer them its source.

The end of [LICENSE](LICENSE) adds one permission under section 7 of the AGPL: builds of the mobile app may be distributed through the Apple App Store and Google Play under the stores' terms, as long as the source of that exact version is public.

## Third-party data

- **Built-in food database** — values from [USDA FoodData Central](https://fdc.nal.usda.gov/) (SR Legacy and Foundation Foods), public domain ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)). Selection, shortened English names and Russian names are part of this project.
- **Barcode and brand search** — [Open Food Facts](https://world.openfoodfacts.org/), database under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/), product data under [Database Contents License](https://opendatacommons.org/licenses/dbcl/1-0/).
