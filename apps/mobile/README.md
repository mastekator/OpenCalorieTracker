# OpenCalorieTracker mobile app

The iOS and Android app is the web client in a Capacitor shell (ADR-0048). It talks only to the user's own
server; there is no account or backend of ours.

- Bundle id / application id: `io.github.mastekator.opencalorietracker`
- Minimum OS: iOS 16, Android 9 (API 28)
- App version = release version: `pnpm --filter @oct/mobile sync` writes it into the Xcode project and
  `build.gradle` (`scripts/version.mjs`). The version comes from the release tag in CI, otherwise from
  `apps/server/package.json`. The build number is `major·10000 + minor·100 + patch`, e.g. 0.8.0 → 800.

## Requirements

- Node.js (see `.nvmrc`) and pnpm
- iOS: macOS with Xcode 26, an Apple Developer account
- Android: Android Studio with JDK 21, a Google Play developer account

## Build

From the repository root, on the release tag:

```sh
git checkout v0.8.0
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @oct/mobile sync          # both platforms; add `ios` or `android` for one
```

Then open the native project: `pnpm --filter @oct/mobile exec cap open ios` (or `android`).

CI builds both platforms unsigned on every `v*` tag (`.github/workflows/mobile.yml`): the Android App Bundle
is attached to the run as an artifact, the iOS archive only proves the release build passes.

## Sign and upload

Signing keys never go into the repository or CI.

### iOS

1. In Xcode, select the **App** target → **Signing & Capabilities** → your team. Keep the HealthKit capability.
2. Choose **Any iOS Device (arm64)**, then **Product → Archive**.
3. In **Organizer**, select the archive → **Distribute App → App Store Connect → Upload**.

### Android

1. Create the upload key once and keep it outside the repository, with a backup:
   `keytool -genkeypair -v -keystore ~/oct-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`
2. In Android Studio: **Build → Generate Signed App Bundle or APK → Android App Bundle**, the key above,
   variant **release**. The bundle lands in `android/app/release/app-release.aab`.
3. In Play Console, use Play App Signing and upload the bundle to a track (internal testing first).

## Store listing checklist

Texts: [`store/en.md`](store/en.md) and [`store/ru.md`](store/ru.md). Icons and splash come from `icons/*.svg`;
after changing an SVG, run `pnpm --filter @oct/mobile icons` and commit the PNGs.

Both stores:

- [ ] Name, subtitle / short description, description, keywords and promo text in English and Russian from
      `store/`
- [ ] Screenshots in the caption order of `store/*.md`: iPhone 6.9" 1320×2868, Android phone 1080×2340
- [ ] Category: Health & Fitness
- [ ] Age rating: 4+ (App Store), Everyone (Google Play) — no user-generated content shared with others
- [ ] Privacy policy URL: the [Privacy policy](#privacy-policy) section below
      (`https://github.com/mastekator/OpenCalorieTracker/blob/main/apps/mobile/README.md#privacy-policy`)
- [ ] Review notes: the app needs a server. Give the reviewer the URL of a demo server and its email and
      password, and say that the photo recognition depends on the AI provider set up on that server
- [ ] Version matches the release tag

App Store Connect:

- [ ] **App Privacy → Data Not Collected.** Data goes only to the server the user runs; the developer collects
      nothing. The app's `PrivacyInfo.xcprivacy` says the same.
- [ ] HealthKit: explain in the review notes that weight is read into the profile and meals are written back,
      and that active calories reach the AI provider set up on the server only after a separate permission
- [ ] Export compliance: uses only standard encryption (HTTPS)

Google Play Console:

- [ ] **Data safety → No data collected or shared** (data goes only to the user's own server)
- [ ] Health Connect: declare the read and write permissions the app requests and why
- [ ] Target audience: 18+; no ads

## Privacy policy

OpenCalorieTracker collects no data. The app has no analytics, ads or tracking and sends nothing to the
developer. It talks only to the OpenCalorieTracker server whose address the user enters, and everything the
user logs — meals, photos, weight, profile — is stored on that server, which the user or their administrator
runs. Photos are sent for recognition only to the AI provider set up on that server.

Health data from Apple Health or Health Connect is read and written only with the user's permission and goes to
that server. From there it can reach only the AI provider set up on it, and only after the user consents to that
provider: weigh-ins and body fat as part of a period report, the weight change in the explanation of the week
(both can be turned off in Settings → Reports), body fat in the goal chat and active calories only if the user
allows each separately. Steps, workouts and the device name are never sent to it. With a model running on the
user's own server, or without AI, health data does not leave that server.
