# Native e2e

[Maestro](https://maestro.dev) flows for the app on an Android emulator and an iOS simulator (ADR-0061).
CI runs them in the `android` and `ios` jobs of `.github/workflows/mobile.yml`. Each top-level `*.yaml` is a flow; `common/`
holds subflows, such as sign-in.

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

On a failure Maestro keeps screenshots and logs in `~/.maestro/tests`.
