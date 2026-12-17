import { useMemo, useState } from 'react';
import { ChefHat, FileChartColumn, Pill, TrendingUp } from 'lucide-react';
import { useLocation } from 'wouter';
import { z } from 'zod';
import {
  actualExpenditure,
  ageYears,
  type Profile,
  type ProfileRequest,
  type ProfileResponse,
  waterGoalOn,
} from '@oct/shared';
import { api } from '../../api/client';
import { useSession } from '../../app/SessionContext';
import {
  useAiStatus,
  useDb,
  useFridge,
  putWaterGoal,
  useProfile,
  useRecipes,
  useSupplementList,
  useSettings,
  useWaterGoals,
  useWeighings,
} from '../../data/DataContext';
import { deleteWeighing, patchSettings, putWeighing } from '../../data/outbox';
import type { Db } from '../../data/db';
import { storeProfile } from '../../data/sync';
import { localToday } from '../diary/day';
import { useBurnDays, useKeptGoal, useNormActions } from '../weight/NormOffer';
import { SUPPLEMENTS_PATH } from '../supplements/SupplementsList';
import { REPORTS_PATH } from '../report/ReportScreen';
import { useT } from '../../i18n';
import { List, ListRow } from '../../ui/List/List';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { Delayed, Skeleton } from '../../ui/Skeleton/Skeleton';
import { Switch } from '../../ui/Switch/Switch';
import { useToast } from '../../ui/Toast/Toast';
import { WaterGoalSection } from '../water/WaterGoalSection';
import { WaterGoalSheet } from '../water/WaterGoalSheet';
import { WeighInSheet } from '../weight/WeighInSheet';
import { AgentChat } from './AgentChat';
import { ProfileForm } from './ProfileForm';

// Our own server: trust the shape, as data/sync.ts does.
const profileResponse = z.custom<ProfileResponse>();

/** PUT /api/profile, then the answer into the local copy. */
export const saveProfile = (db: Db, body: ProfileRequest) =>
  api('/api/profile', profileResponse, { method: 'PUT', body }).then((saved) =>
    storeProfile(db, saved),
  );

/** /profile: the profile from the local copy (ADR-0014 §5), read-only offline (8.15). */
export function ProfileScreen() {
  const { t } = useT();
  const { user } = useSession();
  const db = useDb();
  const settings = useSettings();
  const profile = useProfile();
  const online = useOnline();
  const units = settings?.units ?? user?.units ?? 'metric';
  const ai = useAiStatus();
  // Without a status the assistant is just not offered.
  // While it refreshes, the status stored on this device stands.
  const interview =
    ai.loading && !ai.status
      ? undefined
      : (ai.status?.interview ?? 'not_configured');
  const [chat, setChat] = useState(false);
  const [manualAt, setManualAt] = useState(0);
  const [agentDraft, setAgentDraft] = useState<{
    profile: Profile | null;
    at: number;
  }>();
  const [agentDown, setAgentDown] = useState(false);
  const weighings = useWeighings();
  const recipes = useRecipes();
  const homeCount = useFridge()?.filter(
    (i) => !i.deletedAt && i.qty > 0,
  ).length;
  const supplements = useSupplementList()?.filter((s) => s.stoppedOn === null);
  const [, navigate] = useLocation();
  const [weighIn, setWeighIn] = useState(false);
  const toast = useToast();
  const today = localToday();
  const disclaimerHidden =
    settings?.normDisclaimerHidden ?? user?.normDisclaimerHidden ?? false;
  const goals = useWaterGoals();
  const [goalSheet, setGoalSheet] = useState(false);
  const sex = profile?.profile?.sex ?? null;
  const goalMl = waterGoalOn(goals ?? [], today, sex);
  const referenceMl = waterGoalOn([], today, sex);
  // Manual only while today's row (the latest from today or before) holds a value: a reset writes null (AC-4.3).
  const goalRow = (goals ?? [])
    .filter((g) => g.fromDate <= today)
    .sort((a, b) => a.fromDate.localeCompare(b.fromDate))
    .at(-1);
  const manualGoal = goalRow?.goalMl != null;
  const burnDays = useBurnDays(today);
  const keptGoal = useKeptGoal();
  const { maintain } = useNormActions(today);
  const expenditure = useMemo(
    () =>
      burnDays && weighings
        ? actualExpenditure(burnDays, weighings, today)
        : undefined,
    [burnDays, weighings, today],
  );

  if (!profile || (online && !interview))
    return (
      <Delayed>
        <div className="profile">
          <Skeleton height="calc(var(--space-12) * 4)" />
          <Skeleton height="calc(var(--control-height) * 5)" />
        </div>
      </Delayed>
    );
  return (
    <>
      <ProfileForm
        // A newer profile (a goal applied in the chat, another device) replaces the form's state.
        key={profile.rev}
        initial={profile}
        units={units}
        today={today}
        readOnly={!online}
        aiEnabled={!ai.off && ai.status?.recognition === 'ready'}
        // Offline the status is unknown: the button shows, greyed out (8.15).
        onAgent={
          ai.off || (online && interview === 'not_configured')
            ? undefined
            : // 8.14: configured but not answering — a banner instead of the chat.
              () =>
                online && interview === 'unavailable'
                  ? setAgentDown(true)
                  : setChat(true)
        }
        agentUnavailable={agentDown}
        onSave={(body: ProfileRequest) => saveProfile(db, body)}
        disclaimerHidden={disclaimerHidden}
        onHideDisclaimer={() =>
          void patchSettings(db, { normDisclaimerHidden: true })
        }
        manualAt={manualAt}
        expenditure={expenditure}
        weighings={weighings}
        keptGoal={keptGoal}
        onMaintain={maintain}
        agentDraft={agentDraft}
        weighedOn={weighings?.at(-1)?.date}
        onWeighIn={() => setWeighIn(true)}
        sections={
          <>
            {/* Not for minors, like the card and the goal (ADR-0045 §4). */}
            {!(
              profile.profile?.birthDate != null &&
              ageYears(profile.profile.birthDate, today) < 18
            ) && (
              <List>
                <ListRow
                  icon={<TrendingUp aria-hidden="true" />}
                  description={t('adaptive.setting_sub')}
                  value={
                    <Switch
                      // null = on (ADR-0045 §3); works offline through the outbox.
                      checked={settings?.normSuggestEnabled !== false}
                      onChange={(on) =>
                        void patchSettings(db, { normSuggestEnabled: on })
                      }
                      label={t('adaptive.setting')}
                    />
                  }
                >
                  {t('adaptive.setting')}
                </ListRow>
              </List>
            )}
            <List>
              {/* A link: the kitchen reads the local copy and works offline, past the disabled fieldset. */}
              <ListRow
                href="/kitchen"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/kitchen');
                }}
                icon={<ChefHat aria-hidden="true" />}
                description={
                  recipes &&
                  [
                    t('kitchen.row.sub', { count: recipes.length }),
                    homeCount && t('kitchen.row.items', { count: homeCount }),
                  ]
                    .filter(Boolean)
                    .join(' · ')
                }
              >
                {t('kitchen.title')}
              </ListRow>
              {/* Opens offline too: the list and the opened reports are kept here (ADR-0030 §5). */}
              <ListRow
                href={`${REPORTS_PATH}?from=profile`}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(`${REPORTS_PATH}?from=profile`);
                }}
                icon={<FileChartColumn aria-hidden="true" />}
              >
                {t('report.mine')}
              </ListRow>
            </List>
            {/* 5.3: a link like the kitchen; the list reads the local copy offline. */}
            {settings?.supplementsEnabled && supplements && (
              <List title={t('supplements.title')}>
                <ListRow
                  href={`${SUPPLEMENTS_PATH}?from=profile`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(`${SUPPLEMENTS_PATH}?from=profile`);
                  }}
                  icon={<Pill aria-hidden="true" />}
                  value={supplements.length}
                  description={supplements
                    .slice(0, 3)
                    .map((s) => s.name)
                    .join(', ')}
                  descriptionNowrap
                >
                  {t('profile.supp_list')}
                </ListRow>
              </List>
            )}
            {settings?.waterEnabled && goals && (
              <WaterGoalSection
                goalMl={goalMl}
                manual={manualGoal}
                online={online}
                units={units}
                onOpen={() => setGoalSheet(true)}
              />
            )}
          </>
        }
      />
      {goalSheet && (
        <WaterGoalSheet
          goalMl={goalMl}
          manual={manualGoal}
          referenceMl={referenceMl}
          units={units}
          onSave={(ml) =>
            putWaterGoal(db, today, ml).then(() => setGoalSheet(false))
          }
          onClose={() => setGoalSheet(false)}
        />
      )}
      {weighings && (
        <WeighInSheet
          open={weighIn}
          onClose={() => setWeighIn(false)}
          today={today}
          units={units}
          weighings={weighings}
          profile={profile}
          onPut={(date, kg, fat) => putWeighing(db, date, kg, fat)}
          onDelete={(date) => deleteWeighing(db, date)}
        />
      )}
      <AgentChat
        open={chat}
        onClose={() => setChat(false)}
        units={units}
        today={today}
        manualKcal={profile.manual?.kcal ?? null}
        disclaimerHidden={disclaimerHidden}
        onApplied={(applied) => {
          setChat(false);
          void storeProfile(db, applied).catch(() => {}); // closed by a user switch
          toast({ text: t('chat.applied') });
        }}
        // 9.8: back to the form with «Set my own goal» on.
        onManual={() => {
          setChat(false);
          setManualAt((n) => n + 1);
        }}
        onForm={(draft) => {
          setChat(false);
          setAgentDraft({ profile: draft, at: Date.now() });
        }}
      />
    </>
  );
}
