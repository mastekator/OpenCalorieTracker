# Native e2e

[Maestro](https://maestro.dev) flows for the app on an Android emulator and an iOS simulator (ADR-0061).
CI runs them in the `android` and `ios` jobs of `.github/workflows/mobile.yml`. Each top-level `*.yaml` is a flow; `common/`
holds subflows, such as sign-in, and `scripts/` the JavaScript of the flows.

## Run locally on Android

1. Build everything and the debug APK:
   `pnpm build && pnpm --filter @oct/mobile sync android && (cd apps/mobile/android && ./gradlew assembleDebug)`.
2. Start a fresh server with the env admin, as the web e2e does:

   ```sh
   rm -rf .e2e-data
   DATA_DIR=.e2e-data WEB_DIST=apps/web/dist PORT=3310 HOST=127.0.0.1 \
     PUBLIC_URL=http://localhost:3310 AUTH_METHODS=password \
     ADMIN_EMAIL=e2e@example.com ADMIN_PASSWORD='E2e-test-pass!7' \
     node apps/server/dist/index.js
   ```

3. Start an emulator, then make the server `localhost` on it and install the app:

   ```sh
   adb reverse tcp:3310 tcp:3310
   adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
   ```

4. Run the flows:
   `maestro test -e ADMIN_EMAIL=e2e@example.com -e 'ADMIN_PASSWORD=E2e-test-pass!7' apps/mobile/e2e`.

## Run locally on iOS

1. Build everything: `pnpm build && pnpm --filter @oct/mobile sync ios`.
2. Start the server as above. The simulator reaches it as `localhost`.
3. Boot a simulator in English, then build and install the app. Without the ad-hoc signature the app
   cannot save its sign-in to the Keychain:

   ```sh
   xcodebuild -project apps/mobile/ios/App/App.xcodeproj -scheme App -sdk iphonesimulator \
     -configuration Debug -derivedDataPath /tmp/oct-dd CODE_SIGN_IDENTITY=- -quiet build
   xcrun simctl install booted /tmp/oct-dd/Build/Products/Debug-iphonesimulator/App.app
   ```

4. Run the flows as above, with `--device <simulator UDID>` after `maestro` if several devices run.

## Health test samples

Debug builds open `opencalorietracker://e2e/health?seed=<set>` (ADR-0066 §7): the app deletes every earlier test
sample, puts the set into Apple Health or Health Connect as another source would, runs a sync pass and opens the
Health screen. A release build ignores the link. The sets are in `apps/web/src/native/e2eHealth.ts`:

| `seed`      | Samples                                                                                         |
| ----------- | ----------------------------------------------------------------------------------------------- |
| `weighings` | weight 3, 2 and 1 days ago, body fat 3 and 2 days ago: «Imported 3 weigh-ins, 2 with body fat»  |
| `manual`    | weight 90.2 kg today, where `health-weighings.yaml` typed its own                               |
| `profile`   | height 181 cm today: `health-profile.yaml` sees it come into the profile by itself              |
| `steps`     | 8,420 steps today: `health-steps.yaml` sees them on Today                                       |
| `water`     | 300 ml of water today: `health-water.yaml` sees it come into «Water today» with the source mark |
| `clear`     | none                                                                                            |

Writing needs Health access, so a flow seeds after it allowed «Weigh-ins»; `common/health-seed.yaml` opens the link.
Run one flow alone with its file instead of the folder: `maestro test … apps/mobile/e2e/health-weighings.yaml`.

- The date must not change during a run, or between two runs on one server. CI picks a time zone where it is morning;
  locally, do not run the Health flows around midnight.
- `health-weighings.yaml` (weigh-ins, then «Refresh») runs on Android and iOS. It scrolls up to the Weight screen header
  before its checks: the screen opens scrolled as far down as «Today» was. A second run on the same server passes too.
- `health-profile.yaml` runs on iOS only for now: on the Android emulator later steps do not find the page text.
  Its Android branches stay inside a `runFlow` with `when: platform: iOS`; remove that wrapper to run it on Android.
- `health-steps.yaml` turns «Steps» on, seeds today's steps and finds them in the Burned line on Today.
- `clearState` reinstalls the app on iOS, which resets its Apple Health access: the flow answers the system sheet each run.
  Maestro finds its buttons on iOS 18, as in CI. From iOS 26 the sheet is outside the app's view tree: answer it by hand
  (select all topics, «Continue», «All Recorded Data», «Allow») within a minute. «Don't allow» («Cancel» on API 34) is in the Android branch only,
  since iOS asks once per install.
- The flow ends with the test samples deleted and «Weigh-ins» off. The weigh-in it typed stays in the log and in Health.
- `health-profile.yaml` ends with the test samples deleted and «Profile» off; the profile keeps the height of 181 cm.
- `health-water.yaml` turns the Water module on, logs and deletes water in the app and deletes the log from Health;
  it ends with the test samples deleted and «Water» off. Editing a log is covered by unit tests (`planWater`), not here.
- `split.yaml` splits dishes between two accounts. `scripts/split.js` makes both through the API, new ones each run, and
  acts for the other person.
- `fridge.yaml` runs another person's fridge on two accounts: an item, a serving of a cooked dish, the access closed.
  It takes its data from `scripts/split.js` too.

Before its launch with `clearState` a flow runs `common/before-clear.yaml`: on Android it clears the data and waits two
seconds, because Android kills an app that starts within a second after its data is cleared.

After its launch with `clearState` a flow runs `common/address-screen.yaml`: it closes an iOS permission alert that a failed
flow left open, which hides the app even after a reinstall, and waits for the address screen.

The flows share one server and run in any order, so a flow must not rely on what another one left there. To see Today,
wait for «Eaten today»: it is at the top whatever modules are on, while the buttons below may be off the screen.
It is there only without a daily norm, so no flow may set one.

On a failure Maestro keeps screenshots and logs in `~/.maestro/tests`.
