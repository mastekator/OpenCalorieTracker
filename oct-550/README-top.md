<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/screens-dark.png">
  <img alt="The app on a tablet, a desktop and a phone: the week with calories by day and what's left of the weekly goal; Today with kcal left, protein, fat and carbs, meals and weight." src="docs/assets/readme/screens-light.png">
</picture>

## Run it in one command

```sh
mkdir opencalorietracker && cd opencalorietracker && curl -fsSLO https://raw.githubusercontent.com/mastekator/OpenCalorieTracker/main/docker-compose.yml && curl -fsSL -o .env https://raw.githubusercontent.com/mastekator/OpenCalorieTracker/main/.env.example && docker compose up -d
```

Open http://localhost:3000 on the same machine and create the admin account with the setup code from `docker compose logs opencalorietracker | grep "Setup code"`. Connect an AI provider in Settings → AI provider, or skip it and type food in. On a server, with your own domain and HTTPS: [Installation](docs/SELF_HOSTING.md#installation). Images for amd64 and arm64: home server, NAS, Raspberry Pi or VPS.

## Why it's different

- **For a household.** Each person has their own diary and goal. Invite links, passwords or passkeys.
- **Your server, no telemetry.** No analytics, no account in someone else's cloud.
- **AI set up in the app.** Pick a provider and model in Settings and check models on test photos, or let each person use their own key. No AI? Everything works by hand.
- **Plays with your tools.** REST API, webhooks, an MCP server for AI assistants, CSV import from other trackers, full export.
- **More than a photo log.** Recipes and your kitchen, water and drinks, barcodes, weight, streaks and awards.
- **Offline-first.** If a meal was changed on two devices, you choose which version to keep.
- **English and Russian**, metric and US units.

