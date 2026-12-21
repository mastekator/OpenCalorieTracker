import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/** What the app asks the OS for: each type only when its switch is turned on (ADR-0048 §6). */
export type HealthType =
  | 'meals'
  | 'profile'
  | 'activeEnergy'
  | 'weighings'
  | 'water'
  | 'height'
  | 'steps';

/** Units: weight kg, bodyFat %, height cm, water ml (the OS converts, ADR-0066 §3). */
export type SampleType = 'weight' | 'bodyFat' | 'height' | 'water';

/** A sample of another source: `id` is `hk:<UUID>` or `hc:<record id>`. */
export type HealthSample = { id: string; time: string; value: number };

/** The app's own sample: `id` starts with `oct:` (ADR-0066 §2). */
export type OwnSample = HealthSample & { version: number };

/** A meal as one food entry: its sync id is the meal's clientId, its version the meal's edit revision. */
export type HealthMeal = {
  id: string;
  version: number;
  /** ISO time the meal was eaten. */
  date: string;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  /** Keys are shared `MICRO_KEYS` (fiberG, sodiumMg…); native code skips unknown ones, a missing key is not written. */
  micros?: Partial<Record<string, number>>;
};

/**
 * Each field: writing is allowed; `weighingsRead`: reading weight is allowed (always true on iOS);
 * `waterRead`, `bodyFatRead`: reading water, body fat is known to be allowed (Android only: always
 * false on iOS, which never tells reads).
 */
export type Authorization = {
  meals: boolean;
  weighings: boolean;
  weighingsRead: boolean;
  waterRead: boolean;
  bodyFatRead: boolean;
  water: boolean;
  height: boolean;
};

/** «Health» on the phone (ADR-0048 §6): Apple Health on iOS, Health Connect on Android. */
export interface HealthPlugin {
  /** `installRequired`: Android 9–13, Health Connect is to be installed or updated from Google Play. */
  isAvailable(): Promise<{ available: boolean; installRequired?: boolean }>;
  /**
   * Shows the system screen for types not asked yet. Each field: writing is allowed. `weighingsRead`:
   * reading weight is allowed; iOS never tells reads, so there it is true whenever the request succeeds.
   */
  requestAuthorization(options: {
    types: HealthType[];
  }): Promise<Authorization>;
  /** What `requestAuthorization` answers, without any system screen: access may be revoked in settings. */
  checkAuthorization(): Promise<Authorization>;
  /** The latest weight and height, birth date (YYYY-MM-DD) and sex; absent when unknown or not allowed. */
  readProfile(): Promise<{
    weightKg?: number;
    heightCm?: number;
    birthDate?: string;
    sex?: 'female' | 'male';
  }>;
  /** Active energy per local day, summed by the system across sources. */
  readActiveEnergy(options: {
    from: string;
    to: string;
  }): Promise<{ days: { date: string; kcal: number }[] }>;
  /** Writes or replaces by id; the same or an older version is left as it is. */
  writeMeal(meal: HealthMeal): Promise<void>;
  deleteMeal(options: { id: string }): Promise<void>;
  /** Only the meals this app wrote, eaten between `from` and `to` (ISO). */
  listMeals(options: {
    from: string;
    to: string;
  }): Promise<{ meals: { id: string; version: number }[] }>;
  /** Samples between `from` and `to` (ISO), oldest first, without the app's own (`oct:`); empty when not allowed. */
  readSamples(options: {
    type: SampleType;
    from: string;
    to: string;
  }): Promise<{ samples: HealthSample[] }>;
  /** Writes or replaces by `oct:` id; the same or an older version is left as it is. */
  writeSamples(options: {
    type: SampleType;
    items: OwnSample[];
  }): Promise<void>;
  /** Deletes the app's own samples; any id without `oct:` is refused. */
  deleteSamples(options: { type: SampleType; ids: string[] }): Promise<void>;
  /** Steps per local day, summed by the system across sources. */
  readSteps(options: {
    from: string;
    to: string;
  }): Promise<{ days: { date: string; steps: number }[] }>;
  /** Debug builds only: samples of «another source» (`e2e:` ids) for native e2e (ADR-0066 §7). */
  seedTestSamples(options: {
    type: SampleType | 'steps' | 'activeEnergy';
    /** `activeEnergy` with `end` (Android only): interval records, overlapping ones too. */
    items: { time: string; end?: string; value: number }[];
  }): Promise<void>;
  /** Debug builds only: deletes every `e2e:` sample. */
  clearTestSamples(): Promise<void>;
  /**
   * iOS only (ADR-0066 §5): watches new weighings, waking the app in the background too, and stays on
   * across launches until called with `on: false`. Android answers «not implemented».
   */
  observeWeighings(options: { on: boolean }): Promise<void>;
  /** A weighing was added or deleted in Health (iOS, while `observeWeighings` is on). */
  addListener(
    eventName: 'weighingsChanged',
    listener: () => void,
  ): Promise<PluginListenerHandle>;
  /** The app's page in the system settings, where Health access is changed. */
  openSettings(): Promise<void>;
}

// The web has no Health: the rest rejects as not implemented.
export const Health = registerPlugin<HealthPlugin>('Health', {
  web: { isAvailable: async () => ({ available: false }) },
});
