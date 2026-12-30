import {
  openDB,
  type DBSchema,
  type IDBPDatabase,
  type IDBPObjectStore,
  type StoreNames,
} from 'idb';
import { DEMO } from '../demo/flag';
import type {
  FridgeItem,
  AccountSettings,
  AiStatus,
  CheckinExplanation,
  ChallengeMonth,
  ChallengeMonthPut,
  Drink,
  DrinkEntry,
  DrinkEntryInput,
  Dose,
  EnergyDay,
  DoseInput,
  Integrations,
  AccountSettingsPatch,
  IllustrationChoiceInput,
  IllustrationId,
  Meal,
  MealInput,
  MealPatch,
  MeResponse,
  PhotoRetention,
  Product,
  ProfileResponse,
  ReportListItem,
  ReportResponse,
  ReadyDish,
  Offer,
  Person,
  Recipe,
  RecipeCheck,
  SharedRecipe,
  Split,
  StoredAward,
  Supplement,
  WaterGoal,
  HealthWeighing,
  Weighing,
} from '@oct/shared';
import type { RecentIdea } from '../features/ideas/recentIdeas';
import type { FridgeReads } from './shared';

/** Bump with a new `oldVersion` branch in `upgrade` when the stores change. */
export const DB_VERSION = 18;

/** Another person's recipe; `personId` is the user's own link, as `Person.id`. */
export type StoredSharedRecipe = SharedRecipe & { personId: number };
/** What is in another person's fridge, the same way. */
export type StoredSharedItem = FridgeItem & { personId: number };
export type StoredSharedReady = ReadyDish & { personId: number };

/**
 * A drink entry; `photoKey`: its shot is still in `photos` under this key (`drinkPhoto:<uuid>`), one
 * for all entries saved with it (ADR-0091 §4). Never sent.
 */
export type StoredDrinkEntry = DrinkEntry & { photoKey?: string };

/** A day's active energy with when the phone sent it. */
export type StoredEnergyDay = EnergyDay & { updatedAt: string };

/** An offline photo; as bytes where the browser keeps no Blob (Safari private window, OCT-567). */
export type StoredPhoto = Blob | { data: ArrayBuffer; type: string };

export interface OctDb extends DBSchema {
  meals: { key: string; value: Meal; indexes: { localDate: string } };
  /** Unsent changes, in order (OCT-77). */
  outbox: { key: number; value: Op; indexes: { clientId: string } };
  kv: {
    /**
     * `aiStatus`, `integrations`: the last GET /api/ai/status, /api/integrations, shown offline.
     * `fullSyncAt`: when a pull from `since = 0` last reached `more: false` (ADR-0032 §4).
     * `awardsCatalog`: the catalog version awards were last granted by; `awardsRetro`: rev when an
     * import was committed; `awardsQuiet`: keys granted retro here, never congratulated.
     * `pulledAt`: when a pull page last landed; `freezeNoticeSeen`: Monday of the frozen week whose
     * notice was closed on this device (OCT-184 3.3, not synced).
     * `people`: the linked people, replaced as a whole by every sync that carries them (ADR-0072 §4).
     * `offers`: what others offer the user, replaced as a whole the same way (ADR-0073 §4).
     * `sharedCursors`: how far each person's open recipes were read (ADR-0075 §2).
     * `fridgeReads`: the same for their open fridges; `fridgeChoice`: the chosen one (data/shared);
     * `mutualSeen`: ids of people for whom «You've shared your fridges with each other» was closed here.
     * `checkinExplanation`: the weekly check-in's AI explanation row (ADR-0058 §2).
     * `recentIdeas`: AI ideas shown here in the last 14 days, not synced (ADR-0080 §1).
     */
    key:
      | 'rev'
      | 'fullSyncAt'
      | 'me'
      | 'settings'
      | 'choices'
      | 'mutualSeen'
      | 'profile'
      | 'aiStatus'
      | 'integrations'
      | 'awardsCatalog'
      | 'awardsRetro'
      | 'awardsQuiet'
      | 'pulledAt'
      | 'freezeNoticeSeen'
      | 'checkinExplanation'
      | 'people'
      | 'offers'
      | 'sharedCursors'
      | 'fridgeReads'
      | 'fridgeChoice'
      | 'recentIdeas';
    value:
      | number
      | MeResponse
      | AccountSettings
      | Choices
      | ProfileResponse
      | AiStatus
      | Integrations
      | CheckinExplanation
      | Person[]
      | Offer[]
      | Record<number, number>
      | FridgeReads
      | RecentIdea[]
      | string
      | string[];
  };
  /** Photos taken offline, by meal clientId (OCT-77) or an entry's `photoKey`. */
  photos: { key: string; value: StoredPhoto };
  /** The weight diary, one weighing per day (ADR-0016 §4). */
  weighings: { key: string; value: HealthWeighing };
  /** Active energy per day from the phone, read-only here (ADR-0048 §7). */
  energyDays: { key: string; value: StoredEnergyDay };
  /** Recipes, read-only offline (ADR-0023 §4). */
  recipes: { key: number; value: Recipe };
  /** Recipes others opened to the user, apart from the own ones (ADR-0075 §2); see data/shared. */
  sharedRecipes: { key: [number, number]; value: StoredSharedRecipe };
  /** The items and the cooked dishes of the fridges opened to the user, likewise. */
  sharedFridge: { key: [number, number]; value: StoredSharedItem };
  sharedReady: { key: [number, number]; value: StoredSharedReady };
  /** Cooked leftovers (ADR-0047); never deleted, a discarded one keeps `discardedAt`. */
  readyDishes: { key: number; value: ReadyDish };
  /** What is at home (ADR-0055 §4), read-only offline; deleted ones dropped. */
  fridgeItems: { key: number; value: FridgeItem };
  /** Offers the user sent (ADR-0073 §5), apart from the meals: emptied by every full pull. */
  splits: { key: number; value: Split; indexes: { mealClientId: string } };
  /** Recipes checked against the user's diet (ADR-0078 §5), apart from the recipes: a check changes none. */
  recipeChecks: { key: number; value: RecipeCheck };
  /** Products found by barcode and the user's own, for the offline lookup (ADR-0034 §7). */
  products: { key: string; value: Product };
  /** Earned awards and the months' challenges (ADR-0032 §4). */
  awards: { key: string; value: StoredAward };
  challengeMonths: { key: string; value: ChallengeMonth };
  /** The user's own drinks, deleted ones dropped (ADR-0028 §4). */
  drinks: { key: number; value: Drink };
  /** Drink entries by their uuid `clientId`, deleted ones dropped. */
  drinkEntries: {
    key: string;
    value: StoredDrinkEntry;
    indexes: { date: string };
  };
  waterGoals: { key: string; value: WaterGoal };
  /** Supplements, stopped ones included; deleted ones dropped with their doses (ADR-0025 §4). */
  supplements: { key: number; value: Supplement };
  /** "Taken" marks by their uuid `clientId`, deleted ones dropped. */
  supplementDoses: {
    key: string;
    value: Dose;
    indexes: { date: string };
  };
  /**
   * Period reports, not synced (ADR-0030 §5): `list` is the last GET /api/reports,
   * a report id the last GET /api/reports/:id opened here.
   */
  reports: {
    key: 'list' | number;
    value: ReportListItem[] | ReportResponse;
  };
}

/**
 * One queued change (ADR-0011 §4). `clientId` groups the ops of one meal;
 * settings use `settings`, the photo period `photoRetention`, an illustration choice `choice:<nameKey>`,
 * a weighing `weighing:<date>`, awards `awards`, a challenge month `challenge:<YYYY-MM>`,
 * a drink entry `drink:<uuid>`, the photo of drink entries `drinkPhoto:<uuid>`, a supplement dose `dose:<uuid>`.
 * `photoKey` is that photo's `clientId` while it waits before the entry in the queue; never sent.
 * `id` is the meal's server id, 0 until its createMeal is answered.
 * `error` is the code of a refused op: it stays for the badge and is not resent.
 * `sent` marks a createMeal that went out at least once: the server may already have it.
 * `conflict` parks a patchMeal made on an older version: it waits for the user's choice (ADR-0022 §3).
 */
export type Op = {
  seq?: number;
  clientId: string;
  error?: string;
  sent?: true;
  conflict?: Conflict;
} & (
  | { kind: 'uploadPhoto' }
  | { kind: 'createMeal'; body: MealInput }
  | { kind: 'patchMeal'; id: number; body: MealPatch }
  | { kind: 'deleteMeal'; id: number }
  | { kind: 'patchSettings'; body: AccountSettingsPatch }
  | { kind: 'putIllustrationChoice'; body: IllustrationChoiceInput }
  | { kind: 'putPhotoRetention'; body: PhotoRetention }
  | { kind: 'putWeighing'; body: Weighing & { healthId?: string } }
  | { kind: 'deleteWeighing'; date: string; healthId?: string }
  | { kind: 'putAwards'; body: StoredAward[] }
  | { kind: 'putChallengeMonth'; month: string; body: ChallengeMonthPut }
  | { kind: 'createDrinkEntry'; body: DrinkEntryInput; photoKey?: string }
  | { kind: 'deleteDrinkEntry'; healthId?: string }
  | { kind: 'createDose'; body: DoseInput }
  | { kind: 'deleteDose' }
);

/** `edit`: the server has a newer edit, `theirs`; `deleted`: the meal was deleted there. */
export type Conflict =
  { kind: 'edit'; theirs: Meal } | { kind: 'deleted'; deletedAt: number };

/** Remembered illustration per dish nameKey. */
export type Choices = Record<string, IllustrationId>;

export type Db = IDBPDatabase<OctDb>;

// The demo shares its origin with the real app: its own name, never the same base (ADR-0043 §4).
export const dbName = (userId: number) =>
  `${DEMO ? 'oct-demo-' : 'oct-'}${userId}`;

/** Whose database it is: its requests name this user, whoever is on screen by then (ADR-0076). */
export const userIdOf = (db: Db) => Number(db.name.split('-').pop());

/** `initialG` and `adjustG` became `poolG` (ADR-0075 §5): counted here, so it is right offline too. */
async function toPool(
  store: IDBPObjectStore<
    OctDb,
    StoreNames<OctDb>[],
    'readyDishes',
    'versionchange'
  >,
) {
  for (const stored of await store.getAll()) {
    const { initialG, adjustG, ...dish } = stored as ReadyDish & {
      initialG?: number;
      adjustG?: number;
    };
    // The app before the update may have synced a dish that already has `poolG`.
    if (initialG !== undefined)
      void store.put({ ...dish, poolG: initialG + (adjustG ?? 0) });
  }
}

/** The user's own database (ADR-0011 §2). */
export function openUserDb(userId: number) {
  return openDB<OctDb>(dbName(userId), DB_VERSION, {
    upgrade(db, oldVersion, _newVersion, tx) {
      if (oldVersion < 1) {
        db.createObjectStore('meals', { keyPath: 'clientId' }).createIndex(
          'localDate',
          'localDate',
        );
        db.createObjectStore('outbox', {
          keyPath: 'seq',
          autoIncrement: true,
        }).createIndex('clientId', 'clientId');
        db.createObjectStore('kv');
        db.createObjectStore('photos');
      }
      if (oldVersion < 2)
        db.createObjectStore('weighings', { keyPath: 'date' });
      if (oldVersion < 3) db.createObjectStore('recipes', { keyPath: 'id' });
      if (oldVersion < 4) db.createObjectStore('products', { keyPath: 'code' });
      if (oldVersion < 5) {
        db.createObjectStore('awards', { keyPath: 'key' });
        db.createObjectStore('challengeMonths', { keyPath: 'month' });
      }
      if (oldVersion < 6) {
        db.createObjectStore('drinks', { keyPath: 'id' });
        db.createObjectStore('drinkEntries', {
          keyPath: 'clientId',
        }).createIndex('date', 'date');
        db.createObjectStore('waterGoals', { keyPath: 'fromDate' });
        // Drinks synced before this version are past `rev`: pull everything once.
        if (oldVersion >= 1) void tx.objectStore('kv').delete('fullSyncAt');
      }
      if (oldVersion < 7) {
        db.createObjectStore('readyDishes', { keyPath: 'id' });
        if (oldVersion >= 1) void tx.objectStore('kv').delete('fullSyncAt');
      }
      if (oldVersion < 8) {
        db.createObjectStore('supplements', { keyPath: 'id' });
        db.createObjectStore('supplementDoses', {
          keyPath: 'clientId',
        }).createIndex('date', 'date');
        if (oldVersion >= 1) void tx.objectStore('kv').delete('fullSyncAt');
      }
      if (oldVersion < 9) db.createObjectStore('reports');
      if (oldVersion < 10) {
        db.createObjectStore('fridgeItems', { keyPath: 'id' });
        if (oldVersion >= 1) void tx.objectStore('kv').delete('fullSyncAt');
      }
      if (oldVersion < 11) {
        db.createObjectStore('energyDays', { keyPath: 'date' });
        if (oldVersion >= 1) void tx.objectStore('kv').delete('fullSyncAt');
      }
      if (oldVersion >= 7 && oldVersion < 12)
        void toPool(tx.objectStore('readyDishes'));
      // People (kv): the version before ignored them but moved `rev` past them.
      if (oldVersion >= 1 && oldVersion < 13)
        void tx.objectStore('kv').delete('fullSyncAt');
      if (oldVersion < 14) {
        db.createObjectStore('splits', { keyPath: 'id' }).createIndex(
          'mealClientId',
          'mealClientId',
        );
        if (oldVersion >= 1) void tx.objectStore('kv').delete('fullSyncAt');
      }
      if (oldVersion < 15)
        db.createObjectStore('sharedRecipes', { keyPath: ['personId', 'id'] });
      if (oldVersion < 16) {
        db.createObjectStore('sharedFridge', { keyPath: ['personId', 'id'] });
        db.createObjectStore('sharedReady', { keyPath: ['personId', 'id'] });
      }
      // `final` of energy days: the version before dropped it but moved `rev` past them.
      if (oldVersion >= 1 && oldVersion < 17)
        void tx.objectStore('kv').delete('fullSyncAt');
      if (oldVersion < 18) {
        db.createObjectStore('recipeChecks', { keyPath: 'recipeId' });
        if (oldVersion >= 1) void tx.objectStore('kv').delete('fullSyncAt');
      }
    },
    // Another tab (or clearLocal) deletes or upgrades the base: let it through.
    blocking(_current, _blocked, event) {
      (event.target as IDBDatabase).close();
    },
  });
}
