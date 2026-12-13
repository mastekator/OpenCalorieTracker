import { registerPlugin } from '@capacitor/core';

/** What the app asks the OS for: each type only when its switch is turned on (ADR-0048 §6). */
export type HealthType = 'meals' | 'profile' | 'activeEnergy';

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
};

/** «Health» on the phone (ADR-0048 §6): Apple Health on iOS, Health Connect on Android. */
export interface HealthPlugin {
  /** `installRequired`: Android 9–13, Health Connect is to be installed or updated from Google Play. */
  isAvailable(): Promise<{ available: boolean; installRequired?: boolean }>;
  /** Shows the system screen for types not asked yet. `meals`: writing is allowed (reads are never told). */
  requestAuthorization(options: {
    types: HealthType[];
  }): Promise<{ meals: boolean }>;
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
  /** The app's page in the system settings, where Health access is changed. */
  openSettings(): Promise<void>;
}

export const Health = registerPlugin<HealthPlugin>('Health');
