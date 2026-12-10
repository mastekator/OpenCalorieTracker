/// <reference types="@capacitor/background-runner" />
import type { CapacitorConfig } from '@capacitor/cli';

// The app shell (ADR-0048 §1): the web layer is the `--mode native` build of apps/web.
const config: CapacitorConfig = {
  appId: 'io.github.mastekator.opencalorietracker',
  appName: 'OpenCalorieTracker',
  webDir: '../web/dist-native',
  plugins: {
    // Sends the unsent queue while the app is away (ADR-0048 §5); `label` is also in Info.plist
    // and apps/web/src/native/outboxMirror.ts.
    BackgroundRunner: {
      label: 'io.github.mastekator.opencalorietracker.outbox',
      src: 'runner.js',
      event: 'send',
      repeat: true,
      interval: 15,
      autoStart: true,
    },
  },
};

export default config;
