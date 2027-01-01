import { useEffect, useState } from 'react';
import { Redirect, useLocation } from 'wouter';
import { waterGoalOn, waterOfDay, type Meal } from '@oct/shared';
import { useSession } from '../../app/SessionContext';
import {
  useDb,
  useDrinkEntries,
  useMeals,
  useNorm,
  useProfile,
  useSettings,
  useSupplements,
  useWaterGoals,
} from '../../data/DataContext';
import { createDose, deleteDose, deleteDrinkEntry } from '../../data/outbox';
import { useT } from '../../i18n';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { WaterDaySheet } from '../water/WaterDaySheet';
import { useDrinkEdit } from '../water/useDrinkEdit';
import { PastDaySupplementsSheet } from '../supplements/PastDaySupplementsSheet';
import { nowOn } from '../supplements/format';
import { useCapture } from '../meals/CaptureContext';
import { diaryDay, localToday } from './day';
import { CopyDay } from '../meals/CopyDay';
import { DiaryDay } from './DiaryDay';
import {
  keepReturn,
  useSourcesReturn,
  type SourcesReturn,
} from '../../app/sourcesReturn';
import { useMacroSheet } from './MacroSheet';
import { useMicros } from '../micros/useMicros';
import { mealPath, type TodayState } from './TodayScreen';
import { useUndoDelete } from './undoDelete';

/** /diary/:date — a future or malformed date opens today (AC-2.3). */
export function DiaryScreen({ date }: { date: string }) {
  const today = localToday();
  const day = diaryDay(date, today);
  if (day !== date) return <Redirect to={`/diary/${day}`} replace />;
  return <Diary date={day} today={today} />;
}

function Diary({ date, today }: { date: string; today: string }) {
  const capture = useCapture();
  const [, navigate] = useLocation();
  const meals = useMeals(date);
  const norm = useNorm(date);
  const { hidden, hide, remove } = useUndoDelete();
  // One read for the total, the «Drinks» row and the sheet (ADR-0028 §5).
  const drinks = useDrinkEntries(date, date)?.filter(
    (e) => !hidden.has(e.clientId),
  );
  const db = useDb();
  const { t } = useT();
  const online = useOnline();
  const { user } = useSession();
  const settings = useSettings();
  const units = settings?.units ?? user?.units ?? 'metric';
  const profile = useProfile();
  const goals = useWaterGoals();
  const [sheet, setSheet] = useState(false);
  const editDrink = useDrinkEdit(units);
  const [suppSheet, setSuppSheet] = useState(false);
  const supp = useSupplements(date);
  // Module off — no line and no sheet even with doses (AC-1.3); otherwise only with some active that day.
  const suppDay =
    settings?.supplementsEnabled && supp?.progress.items.size ? supp : null;
  const [copyDay, setCopyDay] = useState(false);
  const shown = meals?.filter((m) => !hidden.has(m.clientId));
  const back = useSourcesReturn(date);
  const openSource = (meal: Meal, row: string, list: SourcesReturn['list']) => {
    const path = mealPath(meal.clientId);
    keepReturn({ date: date, list, row, path });
    navigate(path);
  };
  const macros = useMacroSheet({
    back,
    day: date === today ? null : date,
    meals: shown,
    drinks,
    norm,
    units,
    onMeal: openSource,
    onDrink: editDrink.open,
  });
  const micros = useMicros(
    date,
    shown,
    drinks,
    date === today,
    openSource,
    editDrink.open,
    back,
    norm !== undefined,
  );
  // As on Today: read once, so a reload doesn't flash again.
  const [highlight] = useState(
    () => (history.state as TodayState | null)?.saved,
  );
  useEffect(() => {
    if (highlight) history.replaceState(null, '');
  }, [highlight]);
  // The goal of that day from the history, not today's (ADR-0028 §3).
  const goalMl =
    settings?.waterEnabled && goals
      ? waterGoalOn(goals, date, profile?.profile.sex ?? null)
      : null;
  const live = drinks?.filter((e) => !e.deleted) ?? [];

  return (
    <>
      <DiaryDay
        date={date}
        today={today}
        // The norm waits with the meals, so the total doesn't jump from «eaten» to «left».
        meals={norm === undefined || drinks === undefined ? undefined : shown}
        onCopyDay={() => setCopyDay(true)}
        micros={micros.line}
        onMacro={macros.onMacro}
        drinks={drinks}
        norm={norm ?? null}
        onDate={(next) => navigate(`/diary/${next}`, { replace: true })}
        onOpen={(meal) => navigate(mealPath(meal.clientId))}
        onDelete={remove}
        // Today needs no date: the flow picks it (and the late snack, OCT-70).
        onAdd={() => capture.addTo(date === today ? null : date)}
        units={units}
        highlight={highlight}
        water={
          goalMl === null
            ? undefined
            : {
                goalMl,
                onOpen: () => setSheet(true),
                onEdit: editDrink.open,
              }
        }
        supplements={
          suppDay
            ? {
                done: suppDay.progress.done,
                planned: suppDay.progress.planned,
                onOpen: () => setSuppSheet(true),
              }
            : undefined
        }
      />
      {goalMl !== null && (
        <WaterDaySheet
          day={date === today ? undefined : date}
          open={sheet}
          onClose={() => setSheet(false)}
          entries={live}
          ml={waterOfDay(live)}
          goalMl={goalMl}
          units={units}
          online={online}
          onEdit={editDrink.open}
          onDelete={(e) =>
            hide(e.clientId, t('water.deleted'), () =>
              deleteDrinkEntry(db, e.clientId),
            )
          }
        />
      )}
      {macros.sheet}
      {editDrink.sheet}
      {micros.sheet}
      {suppDay && (
        <PastDaySupplementsSheet
          day={date}
          open={suppSheet}
          onClose={() => setSuppSheet(false)}
          supplements={suppDay.supplements}
          doses={suppDay.doses}
          progress={suppDay.progress}
          online={online}
          onAdd={(s) =>
            void createDose(db, {
              supplementId: s.id,
              date,
              takenAt: nowOn(date),
            })
          }
          onRemove={(d) => void deleteDose(db, d.clientId)}
        />
      )}
      {shown && (
        <CopyDay
          date={date}
          meals={shown}
          open={copyDay}
          onClose={() => setCopyDay(false)}
        />
      )}
    </>
  );
}
