import type { CapacitorConfig } from '@capacitor/cli';

// The app shell (ADR-0048 §1): the web layer is the `--mode native` build of apps/web.
const config: CapacitorConfig = {
  appId: 'io.github.mastekator.opencalorietracker',
  appName: 'OpenCalorieTracker',
  webDir: '../web/dist-native',
};

export default config;
