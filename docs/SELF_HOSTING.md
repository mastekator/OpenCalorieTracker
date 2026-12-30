# Self-hosting OpenCalorieTracker

How to install and configure your own OpenCalorieTracker server. For what the app does, see the [README](../README.md).

## Installation

### Requirements

- Docker with the Compose plugin, on an x86-64 or arm64 machine (home server, NAS, Raspberry Pi, VPS).
- A domain name pointing at that machine, and a reverse proxy with HTTPS in front of the container (see [below](#reverse-proxy-and-https)).

### Start

```sh
mkdir opencalorietracker && cd opencalorietracker
curl -O https://raw.githubusercontent.com/mastekator/OpenCalorieTracker/main/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/mastekator/OpenCalorieTracker/main/.env.example
```

Edit `.env`: set `PUBLIC_URL` to the exact address users will open (e.g. `https://food.example.com`). Then start the container and take the setup code from its log:

```sh
docker compose up -d
docker compose logs opencalorietracker | grep "Setup code"
```

Open `PUBLIC_URL` and create the admin account with that code (see [First sign-in](#first-sign-in)).

The log lists any configuration problems, and the sign-in page names the first one (never the values). In `.env`, avoid `$`, `#` and quotes in a value, or wrap the whole value in single quotes. After editing `.env`, recreate the container with `docker compose up -d`.

The container listens on `127.0.0.1:3000` only; users reach it through the reverse proxy.

### Data folder and its owner

The database and photos are kept in `./data` next to `docker-compose.yml`. The app runs as the user and group set by `PUID` and `PGID` in `.env` (default `1000`): at every start it gives `./data` to them, then drops root before doing anything else. Set them to the account that owns the folder on the host — `id` prints its numbers:

```sh
$ id
uid=1026(alice) gid=100(users) ...
```

```
PUID=1026
PGID=100
```

If the folder cannot be written (for example, a network share that refuses ownership changes), the log says `data_dir_not_writable` and the sign-in screen explains it. Then set `PUID`/`PGID` to the folder's current owner, or give that user write access to the folder. Running the container with Compose `user: "1026:100"` instead of `PUID`/`PGID` also works, but then the folder must already be writable by that user.

**Named volume instead of a folder.** If you prefer Docker to manage the storage, replace `./data:/data` with `oct-data:/data` in `docker-compose.yml` and add at the end:

```yaml
volumes:
  oct-data:
```

### First sign-in

On the first start with an empty database the server prints a one-time setup code in its log:

```
Setup code: ABCD-EFGH (valid until 2026-01-31 12:00 UTC)
Open https://food.example.com to create the admin account.
```

Open `PUBLIC_URL`, enter the code, and create the admin account. Then invite other users from the admin section.

- **The code is valid for 24 hours** and works once. Every container start while no admin exists prints a new code and the old one stops working.
- **Expired, or burned after 5 wrong attempts:** restart the container (`docker compose restart`), or run [`reset-admin-access`](#locked-out-reset-admin-access), and take the new code.
- **Blocked after too many attempts** from your IP or device: run `reset-admin-access`; it lifts the blocks and prints a new code.

If you start containers from a web panel instead of the command line, open the container's log there; the setup code is in it.

### Unattended install

To create the admin without the wizard (scripts, automated deployments), uncomment `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env` before the first start. The admin is then created from them on the first start with an empty database, and there is no setup code. Afterwards both variables are ignored, so change the password in the app and, if you like, add a passkey.

### AI provider

AI recognizes food on photos and runs the goal assistant. It is optional: without it, food is entered by hand. Sign in as the admin and open **Settings → AI provider**: pick the provider, enter the model and the API key, and save. The app checks the settings with one tiny request before saving and switches to them at once, no restart needed.

- **Cloud model:** Google Gemini, OpenAI, Anthropic or OpenRouter, with an API key from the provider's console.
- **Local model** (Ollama, LM Studio or any OpenAI-compatible server): the server's URL, e.g. `http://ollama:11434/v1` when Ollama runs in the same Compose project. A key only if the server asks for one.

The key is stored encrypted in the database with `data/secret.key`, created on the first start. Keep them together: a backup restored without its `secret.key` cannot decrypt the key, and AI stays off until you enter it again. Since the key file sits next to the database, a copy of the `data` folder can use your AI keys and ChatGPT sign-in: keep it like a password.

**From `.env` instead.** If `AI_PROVIDER` is set in `.env`, the `AI_*` variables win as a whole: the screen shows them read-only and anything saved there is ignored until you remove them. Cloud: `AI_PROVIDER` (`google`, `openai`, `anthropic` or `openrouter`), `AI_MODEL` and `AI_API_KEY`. Local: `AI_PROVIDER=openai-compatible`, `AI_MODEL`, `AI_BASE_URL`, and `AI_API_KEY` only if needed. Run `docker compose up -d` again after a change.

**Fallback model.** A second model, used when the main one runs out of quota or does not answer. Set it on the same screen, or in `.env` with `AI_FALLBACK_PROVIDER`, `AI_FALLBACK_MODEL`, `AI_FALLBACK_API_KEY` and `AI_FALLBACK_BASE_URL`, the same way as `AI_*`: they win as a whole over the screen. It must read images too and differ from the main model; a ChatGPT sign-in cannot be the fallback. Without a main model the fallback is kept but not used.

The model must read images. Which ones work well: [Tested models](MODELS.md).

#### ChatGPT subscription

Instead of an API key, the admin can use their own ChatGPT Plus or Pro subscription. Pick **ChatGPT subscription** as the provider and tap **Sign in to ChatGPT**:

1. Open the sign-in page from the sheet and sign in to ChatGPT.
2. After sign-in the browser goes to an address starting with `http://127.0.0.1:1459/auth/callback` and says it can't open the page. That is expected: nothing listens there.
3. Copy that address from the address bar, paste it into the sheet and tap **Connect**.

No SSH or command line is needed, and OpenAI never has to reach your server. With `AI_PROVIDER=chatgpt` and `AI_MODEL` in `.env` you still sign in on the screen: there are no token variables.

- **Only the admin uses it.** The sign-in belongs to one person's account, so other users get manual entry with "Server AI is only available to the admin", unless they add their own key (below).
- **One limit.** Requests use your subscription's usage limit, shared with ChatGPT and Codex. When it runs out, recognition pauses until it resets; the app does not switch to another provider. The screen links to the limit in ChatGPT settings.
- **Sign-in expired.** If OpenAI revokes the sign-in or it is not used for a long time, the screen says so: tap **Sign in again**.
- **Revoke access.** **Disconnect subscription** deletes the tokens from the database. To also cut off this server at OpenAI, remove the app (OpenCalorieTracker) in your ChatGPT account settings. Do it too if a copy of the `data` folder may have leaked.

#### Users' own API keys

Each user can connect their own API key in **Settings → AI**; their requests then go through the server with their key, and the key's owner pays for them. The key is stored encrypted like the admin's and never shown again. An OpenAI-compatible address of a user must be a public `https` address: users can't make the server call your local network.

Turn this off with **Allow personal API keys** on the AI provider screen: it deletes every saved user key, and those users go back to the server's AI. `ALLOW_USER_AI_KEYS=true` or `false` in `.env` overrides the switch and locks it; with `false`, saved user keys are deleted when the server starts.

### Reverse proxy and HTTPS

Passkeys work only over HTTPS and only on the exact domain in `PUBLIC_URL`, and invite and recovery links are built from it. Offline mode needs HTTPS too: browsers run the service worker only over HTTPS or on localhost. So the proxy must serve the app over HTTPS at that address, and `PUBLIC_URL` must match what users type, scheme and port included. Plain `http://` is accepted only for `http://localhost`.

A minimal [Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy) setup on the same host gets a certificate automatically. `Caddyfile`:

```
food.example.com {
	reverse_proxy 127.0.0.1:3000
}
```

If Caddy runs in its own container, `127.0.0.1:3000` is not reachable from it: put both containers on one Docker network and use `reverse_proxy opencalorietracker:3000`.

Other proxies: [nginx](https://nginx.org/en/docs/http/ngx_http_proxy_module.html), [Traefik](https://doc.traefik.io/traefik/routing/providers/docker/), [Synology DSM reverse proxy](https://kb.synology.com/en-global/DSM/help/DSM/AdminCenter/system_login_portal_advanced). Whatever you use, keep [`TRUST_PROXY_HOPS`](#trust_proxy_hops-the-real-client-ip) equal to the number of proxies, and its read timeout at 125 seconds or more: photo recognition can wait for the primary model and then the fallback.

### Updating

Read the [changelog](../CHANGELOG.md), set the new version tag in `image:` in `docker-compose.yml`, then:

```sh
docker compose pull
docker compose up -d
```

Database migrations run on start. Back up first.

`docker-compose.yml` pins a version (e.g. `:0.1.1`), so nothing changes until you edit the tag. `:latest` points to the newest release and `:0.1` to the newest `0.1.x`: with them every `docker compose pull` may bring a new version, migrations included, without you reading its changelog. Rolling back after a migration needs a backup, so a pinned version is recommended.

### Backup and restore

Everything (database, photos and `secret.key`, which decrypts the saved AI keys and the ChatGPT sign-in) is in the `data` folder. A backup gives access to those keys and to your ChatGPT account: treat it like a password. Back it up with the container stopped, so the database is not copied in the middle of a write:

```sh
docker compose stop
tar czf oct-backup.tgz -C data .
docker compose start
```

Restore:

```sh
docker compose stop
rm -rf data && mkdir data && tar xzf oct-backup.tgz -C data
docker compose start
```

Run these as the folder's owner or with `sudo`; the app fixes the owner on start.

### Moving from a named volume to a folder

Installations from 0.1.0 keep data in the Docker volume `opencalorietracker_oct-data` (the prefix is the directory name; check with `docker volume ls`). On Synology, run these commands over SSH with `sudo`; the prefix is the Container Manager project name. To move it into `./data`, next to `docker-compose.yml`:

```sh
docker compose down
mkdir -p data
docker run --rm -v opencalorietracker_oct-data:/from -v "$PWD/data":/to alpine cp -a /from/. /to/
```

Then in `docker-compose.yml` change `- oct-data:/data` to `- ./data:/data` and delete the `volumes:` section at the end (or take the current `docker-compose.yml` and set your version tag), add `PUID`/`PGID` to `.env`, and start with `docker compose up -d`. Once you have signed in and seen your diary, remove the old volume: `docker volume rm opencalorietracker_oct-data`.

### Synology and other NAS

Written for Synology DSM 7.2 with Container Manager; other NAS systems with Docker Compose follow the same steps.

1. **Folder.** In File Station create `docker/opencalorietracker` (e.g. `/volume1/docker/opencalorietracker`). Put `docker-compose.yml` and `.env` from [Start](#start) there and fill in `.env`. The `data` subfolder is created on the first start.
2. **User.** Set `PUID` and `PGID` in `.env` to the DSM user who should own the files. Over SSH, `id` prints them; the first user created on DSM is usually `1026`, the `users` group is `100`.
3. **Project.** Container Manager → Project → Create: name `opencalorietracker`, path — the folder above, source — use the existing `docker-compose.yml`. Finish to start it. The project log shows the same messages as `docker compose logs`.
4. **HTTPS.** Control Panel → Login Portal → Advanced → Reverse Proxy → Create: source `HTTPS`, your domain, port `443`; destination `HTTP`, `localhost`, port `3000`. Then Control Panel → Security → Certificate → Add → Let's Encrypt for that domain, and under Settings assign it to the reverse proxy entry. `TRUST_PROXY_HOPS=1`, `PUBLIC_URL=https://` plus your domain.
5. **Backup.** In Hyper Backup include `docker/opencalorietracker` (the `data` folder holds everything). SQLite copied in the middle of a write may be inconsistent: for a guaranteed-clean copy, stop the project before the backup; otherwise keep several backup versions.
6. **Updating.** Back up first. Container Manager → Project → Stop, edit the tag in `docker-compose.yml` (Project → YAML), then Build — it pulls the new image and starts it.

## Configuration

All settings are environment variables. An empty value (`KEY=`) counts as not set.

| Variable                  | Default              | Meaning                                                                                                                                                                                    |
| ------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PUBLIC_URL`              | —, required          | The origin users open, e.g. `https://food.example.com`. HTTPS is required except for `http://localhost`; no path. See below.                                                               |
| `ADMIN_EMAIL`             | —                    | Optional. If set, the admin is created from it on the first start with an empty database, and there is no setup wizard. Ignored afterwards. See [Unattended install](#unattended-install). |
| `ADMIN_PASSWORD`          | —                    | Optional; required with `ADMIN_EMAIL` when password sign-in is on: 8–128 characters with a letter, a digit and a symbol. Ignored afterwards.                                               |
| `AUTH_METHODS`            | `password,passkey`   | Enabled sign-in methods: `password`, `passkey` or both, comma-separated. See below before changing it.                                                                                     |
| `REGISTRATION`            | `invite`             | Who can sign up: `invite` (by admin invite link only) or `open`.                                                                                                                           |
| `TRUST_PROXY_HOPS`        | `1`                  | How many reverse proxies stand in front of the server. See below.                                                                                                                          |
| `AI_PROVIDER`             | —                    | Optional; overrides the in-app AI settings. `google`, `openai`, `anthropic`, `openrouter`, `openai-compatible` (Ollama, LM Studio, etc.) or `chatgpt` (the admin signs in on the screen).  |
| `AI_MODEL`                | —                    | Model id at that provider, e.g. `gemini-3.8-flash`. Required with `AI_PROVIDER`.                                                                                                           |
| `AI_API_KEY`              | —                    | API key of the provider. Never logged.                                                                                                                                                     |
| `AI_BASE_URL`             | —                    | Endpoint URL; required for `openai-compatible`, e.g. `http://ollama:11434/v1`.                                                                                                             |
| `AI_FALLBACK_PROVIDER`    | —                    | Optional; overrides the in-app fallback model. Same values as `AI_PROVIDER`, except `chatgpt`.                                                                                             |
| `AI_FALLBACK_MODEL`       | —                    | Model id of the fallback. Required with `AI_FALLBACK_PROVIDER`.                                                                                                                            |
| `AI_FALLBACK_API_KEY`     | —                    | API key of the fallback provider. Never logged.                                                                                                                                            |
| `AI_FALLBACK_BASE_URL`    | —                    | Endpoint URL of the fallback; required for `openai-compatible`.                                                                                                                            |
| `ALLOW_OUTBOUND_REQUESTS` | —                    | Optional; `true` or `false` overrides the in-app switch for requests to outside services (barcode lookup in Open Food Facts).                                                              |
| `ALLOW_API_TOKENS`        | —                    | Optional; `true` or `false` overrides the in-app switch for personal API tokens (scripts, Home Assistant, MCP).                                                                            |
| `ALLOW_USER_AI_KEYS`      | —                    | Optional; `true` or `false` overrides the in-app switch for users' own AI keys.                                                                                                            |
| `DATA_DIR`                | `/data` in the image | Where the SQLite database and photos live. Mount a folder or volume here.                                                                                                                  |
| `PUID`, `PGID`            | `1000`               | User and group the app runs as and gives the data folder to. See [Data folder and its owner](#data-folder-and-its-owner).                                                                  |
| `PORT`                    | `3000`               | HTTP port inside the container.                                                                                                                                                            |
| `HOST`                    | `0.0.0.0`            | Address to listen on.                                                                                                                                                                      |
| `WEB_DIST`                | set by the image     | Built web app directory; change only for development.                                                                                                                                      |

Configuration problems (bad `PUBLIC_URL`, an invalid `ADMIN_PASSWORD`, a data folder it cannot write) do not stop the server: they are printed in the log at startup and shown on the sign-in screen.

### `PUBLIC_URL`: choose it once

Passkeys are bound to the domain in `PUBLIC_URL`, and invite and recovery links and the picture in their previews are built from it. Pick the final address before users sign up. If you change it later:

- every passkey stops working — users sign in with a password, or with a recovery link from the admin if passwords are off; the admin uses [`reset-admin-access`](#locked-out-reset-admin-access);
- after signing in, users remove the old passkeys in settings and add new ones;
- invite and recovery links issued before the change point to the old address — issue new ones.

Accounts and all data stay.

### `TRUST_PROXY_HOPS`: the real client IP

Sign-in protection (timeouts and blocks after failed attempts) counts per client IP, which the server takes from the `X-Forwarded-For` header written by your reverse proxies. Set the variable to the number of proxies in front of the container: `0` if users connect to it directly, `1` for one reverse proxy, `2` for two in a chain (for example, a tunnel service plus a local proxy).

- **Too low** — the server sees a proxy's address instead of the user's. Symptom: in the admin's list of blocks all entries have the same IP, and one user's failed attempts lock everyone out.
- **Too high** — the server trusts a header the client can forge, so an attacker can bypass the limits by sending a fake `X-Forwarded-For`.

### Locked out: `reset-admin-access`

If the admin cannot sign in (forgotten password, lost passkey, blocked IP or device), run in the running container:

```sh
docker compose exec opencalorietracker node dist/cli.js reset-admin-access
```

It lifts all sign-in blocks and timeouts and prints one admin recovery link, valid for 24 hours. Opening it lets you set a new password or add a passkey; your data and sessions stay. A previous unused admin recovery link stops working. The server keeps running meanwhile. Before the admin account exists, it prints a new [setup code](#first-sign-in) instead of the link.

### Changing `AUTH_METHODS`

You can switch methods at any time by changing the variable and restarting. Users whose only sign-in method was turned off can no longer sign in: at startup the log warns how many such users there are. Give each of them a recovery link from the admin's user list; with it they set up a method that is enabled. If the admin is one of them, use `reset-admin-access`.
