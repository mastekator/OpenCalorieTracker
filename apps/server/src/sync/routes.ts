import { Hono } from 'hono';
import {
  SYNC_PAGE_SIZE,
  syncQuerySchema,
  type IllustrationId,
  type SyncResponse,
} from '@oct/shared';
import type { AppDeps } from '../app.js';
import { readSettings } from '../account/routes.js';
import { requireUser, type AuthEnv } from '../auth/session.js';
import { validate } from '../http/validate.js';
import {
  toDrink,
  toDrinkEntry,
  type DrinkRow,
  type EntryRow,
} from '../drinks/routes.js';
import {
  toDose,
  toSupplement,
  type DoseRow,
  type SupplementRow,
} from '../supplements/routes.js';
import { readFridgeItemsByRev } from '../fridge/routes.js';
import { readMealsByRev } from '../meals/read.js';
import { readExplanation } from '../checkin/routes.js';
import { readPeople } from '../people/links.js';
import { readProfile } from '../profile/norm.js';
import { readRecipesByRev } from '../recipes/read.js';
import {
  SELECT_CHECKS,
  toRecipeCheck,
  type RecipeCheckRow,
} from '../recipes/checks.js';
import { readReadyDishesByRev } from '../recipes/ready.js';
import { readOffers } from '../splits/offers.js';
import { readSplitsByRev } from '../splits/routes.js';
import {
  readAwardsByRev,
  readChallengeMonthsByRev,
} from '../streaks/routes.js';

type Change =
  | { rev: number; kind: 'meal' }
  | { rev: number; kind: 'deleted'; clientId: string }
  | {
      rev: number;
      kind: 'choice';
      nameKey: string;
      illustration: IllustrationId | null;
    }
  | { rev: number; kind: 'settings' }
  | { rev: number; kind: 'people' }
  | { rev: number; kind: 'profile' }
  | { rev: number; kind: 'checkinExplanation' }
  | {
      rev: number;
      kind: 'weighing';
      date: string;
      weightKg: number | null;
      bodyFatPct: number | null;
      healthId: string | null;
      healthEdited: number;
      updatedAt: number;
    }
  | {
      rev: number;
      kind: 'energyDay';
      date: string;
      activeKcal: number | null;
      final: number;
      updatedAt: number;
    }
  | { rev: number; kind: 'recipe' }
  | ({ kind: 'recipeCheck' } & RecipeCheckRow & { rev: number })
  | { rev: number; kind: 'readyDish' }
  | { rev: number; kind: 'fridgeItem' }
  | { rev: number; kind: 'split' }
  | { rev: number; kind: 'deletedRecipe'; recipeId: number }
  | ({ kind: 'drink' } & DrinkRow & { rev: number })
  | ({ kind: 'drink_entry' } & EntryRow & { rev: number })
  | {
      rev: number;
      kind: 'water_goal';
      fromDate: string;
      goalMl: number | null;
    }
  | ({ kind: 'supplement' } & SupplementRow)
  | { rev: number; kind: 'supplement_deleted'; supplementId: number }
  | ({ kind: 'dose' } & DoseRow & { rev: number })
  | { rev: number; kind: 'award' }
  | { rev: number; kind: 'challengeMonth' };

/**
 * Everything of the user changed after `since`, by rev (ADR-0011 §3). Each change has its own
 * rev from `bumpRev`, so a page can end on any change without splitting one rev across pages.
 */
export function syncRoutes({ db }: AppDeps) {
  // One page plus one row per source tells whether more remains after the merged page.
  const limit = SYNC_PAGE_SIZE + 1;
  const meals = db.prepare(
    `SELECT rev, 'meal' AS kind FROM meals WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const tombstones = db.prepare(
    `SELECT rev, 'deleted' AS kind, client_id AS clientId FROM meal_tombstones
     WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const choices = db.prepare(
    `SELECT rev, 'choice' AS kind, name_key AS nameKey, illustration FROM illustration_choices
     WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const weighings = db.prepare(
    `SELECT rev, 'weighing' AS kind, date, weight_kg AS weightKg, body_fat_pct AS bodyFatPct,
       health_id AS healthId, health_edited AS healthEdited, updated_at AS updatedAt FROM weighings
     WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const energyDays = db.prepare(
    `SELECT rev, 'energyDay' AS kind, date, active_kcal AS activeKcal, final, updated_at AS updatedAt FROM energy_days
     WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const recipes = db.prepare(
    `SELECT rev, 'recipe' AS kind FROM recipes WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const recipeChecks = db.prepare(
    `SELECT *, 'recipeCheck' AS kind FROM (${SELECT_CHECKS}) WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const readyDishes = db.prepare(
    `SELECT rev, 'readyDish' AS kind FROM ready_dishes WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const fridgeItems = db.prepare(
    `SELECT rev, 'fridgeItem' AS kind FROM fridge_items WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const splits = db.prepare(
    `SELECT rev, 'split' AS kind FROM splits WHERE from_user = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const recipeTombstones = db.prepare(
    `SELECT rev, 'deletedRecipe' AS kind, recipe_id AS recipeId FROM recipe_tombstones
     WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const drinks = db.prepare(
    `SELECT *, 'drink' AS kind FROM drinks WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const drinkEntries = db.prepare(
    `SELECT *, 'drink_entry' AS kind FROM drink_entries
     WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const waterGoals = db.prepare(
    `SELECT rev, 'water_goal' AS kind, from_date AS fromDate, goal_ml AS goalMl FROM water_goals
     WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const supplements = db.prepare(
    `SELECT *, 'supplement' AS kind FROM supplements WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const supplementTombstones = db.prepare(
    `SELECT rev, 'supplement_deleted' AS kind, supplement_id AS supplementId FROM supplement_tombstones
     WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const doses = db.prepare(
    `SELECT *, 'dose' AS kind FROM supplement_doses WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const awards = db.prepare(
    `SELECT rev, 'award' AS kind FROM awards WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const challengeMonths = db.prepare(
    `SELECT rev, 'challengeMonth' AS kind FROM challenge_months
     WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ${limit}`,
  );
  const profile = db.prepare(
    `SELECT rev, 'profile' AS kind FROM profiles WHERE user_id = ? AND rev > ?`,
  );
  const explanation = db.prepare(
    `SELECT rev, 'checkinExplanation' AS kind FROM checkin_explanations WHERE user_id = ? AND rev > ?`,
  );
  const user = db.prepare(
    'SELECT settings_rev AS settingsRev, people_rev AS peopleRev, sync_rev AS syncRev FROM users WHERE id = ?',
  );

  return new Hono<AuthEnv>().get(
    '/sync',
    requireUser,
    validate('query', syncQuerySchema),
    (c) => {
      const userId = c.var.user.id;
      const { since } = c.req.valid('query');
      const res = db.transaction((): SyncResponse => {
        const { settingsRev, peopleRev, syncRev } = user.get(userId) as {
          settingsRev: number;
          peopleRev: number;
          syncRev: number;
        };
        const all = [
          ...(meals.all(userId, since) as Change[]),
          ...(tombstones.all(userId, since) as Change[]),
          ...(choices.all(userId, since) as Change[]),
          ...(weighings.all(userId, since) as Change[]),
          ...(energyDays.all(userId, since) as Change[]),
          ...(recipes.all(userId, since) as Change[]),
          ...(recipeTombstones.all(userId, since) as Change[]),
          ...(recipeChecks.all(userId, since) as Change[]),
          ...(readyDishes.all(userId, since) as Change[]),
          ...(fridgeItems.all(userId, since) as Change[]),
          ...(splits.all(userId, since) as Change[]),
          ...(drinks.all(userId, since) as Change[]),
          ...(drinkEntries.all(userId, since) as Change[]),
          ...(waterGoals.all(userId, since) as Change[]),
          ...(supplements.all(userId, since) as Change[]),
          ...(supplementTombstones.all(userId, since) as Change[]),
          ...(doses.all(userId, since) as Change[]),
          ...(awards.all(userId, since) as Change[]),
          ...(challengeMonths.all(userId, since) as Change[]),
          ...(profile.all(userId, since) as Change[]),
          ...(explanation.all(userId, since) as Change[]),
          // since = 0 is the first load: never-changed settings (settings_rev 0) come too.
          ...(settingsRev > since || since === 0
            ? [{ rev: settingsRev, kind: 'settings' } as Change]
            : []),
          ...(peopleRev > since || since === 0
            ? [{ rev: peopleRev, kind: 'people' } as Change]
            : []),
        ].sort((a, b) => a.rev - b.rev);
        const page = all.slice(0, SYNC_PAGE_SIZE);
        const more = all.length > SYNC_PAGE_SIZE;
        const rev = more ? page.at(-1)!.rev : syncRev;
        const out: SyncResponse = {
          rev,
          more,
          meals: page.some((x) => x.kind === 'meal')
            ? readMealsByRev(db, userId, since, rev)
            : [],
          deletedMealClientIds: [],
        };
        if (page.some((x) => x.kind === 'recipe'))
          out.recipes = readRecipesByRev(db, userId, since, rev);
        if (page.some((x) => x.kind === 'readyDish'))
          out.readyDishes = readReadyDishesByRev(db, userId, since, rev);
        if (page.some((x) => x.kind === 'fridgeItem'))
          out.fridgeItems = readFridgeItemsByRev(db, userId, since, rev);
        if (page.some((x) => x.kind === 'split'))
          out.splits = readSplitsByRev(db, userId, since, rev);
        if (page.some((x) => x.kind === 'award'))
          out.awards = readAwardsByRev(db, userId, since, rev);
        if (page.some((x) => x.kind === 'challengeMonth'))
          out.challengeMonths = readChallengeMonthsByRev(
            db,
            userId,
            since,
            rev,
          );
        if (page.some((x) => x.kind === 'people')) {
          out.people = readPeople(db, userId);
          out.offers = readOffers(db, userId, Date.now());
        }
        for (const x of page)
          if (x.kind === 'deleted') out.deletedMealClientIds.push(x.clientId);
          else if (x.kind === 'choice')
            (out.illustrationChoices ??= []).push({
              nameKey: x.nameKey,
              illustration: x.illustration,
            });
          else if (x.kind === 'settings')
            out.settings = readSettings(db, userId);
          else if (x.kind === 'profile') out.profile = readProfile(db, userId);
          else if (x.kind === 'checkinExplanation')
            out.checkinExplanation = readExplanation(db, userId);
          else if (x.kind === 'weighing')
            (out.weighings ??= []).push({
              date: x.date,
              weightKg: x.weightKg,
              bodyFatPct: x.bodyFatPct,
              healthId: x.healthId,
              healthEdited: x.healthEdited === 1,
              rev: x.rev,
              updatedAt: new Date(x.updatedAt).toISOString(),
            });
          else if (x.kind === 'energyDay')
            (out.energyDays ??= []).push({
              date: x.date,
              activeKcal: x.activeKcal,
              final: x.final === 1,
              updatedAt: new Date(x.updatedAt).toISOString(),
            });
          else if (x.kind === 'deletedRecipe')
            (out.deletedRecipeIds ??= []).push(x.recipeId);
          else if (x.kind === 'recipeCheck')
            (out.recipeChecks ??= []).push(toRecipeCheck(x));
          else if (x.kind === 'drink') (out.drinks ??= []).push(toDrink(x));
          else if (x.kind === 'drink_entry')
            (out.drinkEntries ??= []).push({ ...toDrinkEntry(x), rev: x.rev });
          else if (x.kind === 'water_goal')
            (out.waterGoals ??= []).push({
              fromDate: x.fromDate,
              goalMl: x.goalMl,
            });
          else if (x.kind === 'supplement')
            (out.supplements ??= []).push(toSupplement(x));
          else if (x.kind === 'supplement_deleted')
            (out.deletedSupplementIds ??= []).push(x.supplementId);
          else if (x.kind === 'dose')
            (out.supplementDoses ??= []).push(toDose(x));
        return out;
      })();
      return c.json(res);
    },
  );
}
