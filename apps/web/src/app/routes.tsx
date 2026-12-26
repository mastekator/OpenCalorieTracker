import { Info, Settings2 } from 'lucide-react';
import {
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { configResponseSchema, type ConfigResponse } from '@oct/shared';
import { api } from '../api/client';
import { Redirect, Route, Switch, useLocation, useSearch } from 'wouter';
import { openUserDb } from '../data/db';
import { DEMO } from '../demo/flag';
import { useDb, useStreaks } from '../data/DataContext';
import { flush, patchSettings, pendingCount } from '../data/outbox';
import { closeFreezeNotice, markSeen, type Streaks } from '../data/streaks';
import { getLastUser, pendingOf } from '../data/user';
import { ConfirmDialog } from '../ui/ConfirmDialog/ConfirmDialog';
import { useT } from '../i18n';
import { ScreenBoundary } from './ErrorBoundary';
import { NavBar } from '../ui/NavBar/NavBar';
import { PasskeysScreen } from '../features/settings/PasskeysScreen';
import {
  ReportScreen,
  REPORTS_PATH,
  SavedReportScreen,
} from '../features/report/ReportScreen';
import { REPORT_PATH } from '../features/report/period';
import { ReportListScreen } from '../features/report/ReportList';
import { AiProviderScreen } from '../features/settings/AiProviderScreen';
import { AI_SETTINGS_PATH, AiScreen } from '../features/settings/AiScreen';
import { PasswordScreen } from '../features/settings/PasswordScreen';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import {
  BARCODE_PATH,
  BarcodeIntegrationScreen,
  EXPORT_PATH,
  TOKENS_PATH,
  WEBHOOKS_PATH,
  MCP_PATH,
  IMPORT_PATH,
  INTEGRATIONS_PATH,
  HEALTH_PATH,
  IntegrationsScreen,
} from '../features/settings/IntegrationsScreen';
import { ExportScreen } from '../features/settings/ExportScreen';
import { HealthScreen, HealthSync } from '../features/settings/HealthScreen';
import {
  REMINDERS_PATH,
  RemindersScreen,
  RemindersSync,
} from '../features/settings/RemindersScreen';
import { TokensScreen } from '../features/settings/TokensScreen';
import { ABOUT_PATH, AboutScreen } from '../features/settings/AboutScreen';
import {
  WHATS_NEW_PATH,
  WhatsNewScreen,
} from '../features/whatsnew/WhatsNewScreen';
import { DRINKS_PATH, DrinksScreen } from '../features/settings/DrinksScreen';
import {
  REPORT_SETTINGS_PATH,
  reportOf,
  ReportSettingsScreen,
} from '../features/settings/ReportSettingsScreen';
import { WebhookScreen } from '../features/settings/WebhookScreen';
import { WebhooksScreen } from '../features/settings/WebhooksScreen';
import { McpScreen } from '../features/settings/McpScreen';
import { OauthConsentScreen } from '../features/settings/OauthConsentScreen';
import { ImportScreen } from '../features/settings/ImportScreen';
import { AdminIntegrationsScreen } from '../features/admin/AdminIntegrationsScreen';
import { BlocksScreen } from '../features/admin/BlocksScreen';
import { INVITES_PATH, InvitesScreen } from '../features/admin/InvitesScreen';
import { UsersScreen } from '../features/admin/UsersScreen';
import {
  CaptureProvider,
  MEAL_NEW_PATH,
  useCapture,
} from '../features/meals/CaptureContext';
import { diaryDay, localToday } from '../features/diary/day';
import { DiaryScreen } from '../features/diary/DiaryScreen';
import { TodayScreen } from '../features/diary/TodayScreen';
import {
  MEAL_EDIT_PATH,
  RecognitionScreen,
  type MealEditState,
} from '../features/meals/RecognitionScreen';
import {
  MealEditExisting,
  MealEditRoute,
  MealRecalc,
} from '../features/meals/MealEditScreen';
import { ConflictProvider } from '../features/diary/conflicts';
import { UndoDeleteProvider } from '../features/diary/undoDelete';
import { CookScreen } from '../features/kitchen/CookMode';
import {
  SUPPLEMENTS_PATH,
  SupplementsList,
} from '../features/supplements/SupplementsList';
import {
  KitchenScreen,
  NEW_RECIPE_PATH,
  PASTE_PATH,
} from '../features/kitchen/KitchenScreen';
import { AiPasteScreen } from '../features/kitchen/AiPasteScreen';
import { LighterScreen } from '../features/kitchen/LighterScreen';
import { RecipeEditorScreen } from '../features/kitchen/RecipeEditor';
import {
  OtherCookScreen,
  OtherRecipeScreen,
  RecipeScreen,
} from '../features/kitchen/RecipeScreen';
import { GOAL_PATH } from '../features/profile/goalPath';
import { ProfileScreen } from '../features/profile/ProfileScreen';
import { useToday } from '../features/diary/useToday';
import { STREAKS_PATH } from '../features/streaks/StreakRow';
import { StreaksOff, StreaksScreen } from '../features/streaks/StreaksScreen';
import {
  AwardCard,
  AwardsScreen,
  useSeenOnLeave,
} from '../features/streaks/AwardsScreen';
import {
  AWARDS_PATH,
  awardItems,
  recentAwards,
  type AwardItem,
} from '../features/streaks/awards';
import { periodPath } from '../features/week/period';
import { WeekNavHead, WeekScreen } from '../features/week/WeekScreen';
import { WeightScreen } from '../features/weight/WeightScreen';
import { CHECKIN_PATH, CheckinScreen } from '../features/checkin/CheckinScreen';
import { AppShell } from './AppShell';
import { AwardCelebration } from '../features/streaks/AwardCelebration';
import { AuthGate } from './AuthGate';
import type { AuthSessionPlugin } from '@oct/auth-session';
import {
  JOIN_PATH,
  PEOPLE_PATH,
  useJoinCapture,
} from '../features/people/joinCode';
import { PeopleScreen } from '../features/people/PeopleScreen';
import { PersonScreen } from '../features/people/PersonScreen';
import { NATIVE } from '../native/flag';
import { authSession } from '../native/server';
import { AuthLayout } from './AuthLayout';
import { ConnectScreen } from './ConnectScreen';
import { ConnectLink, DeepLinks } from './DeepLinks';
import { ConfigProvider, useConfig } from './ConfigContext';
import { LoginScreen } from './LoginScreen';
import { safeNext } from './next';
import { RegisterScreen, type RegisterKind } from './RegisterScreen';
import { SetupScreen } from './SetupScreen';
import { useSession } from './SessionContext';
import { healthKey } from '../native/health';

// The demo has no sign-in, own AI or server parts: their screens are not there (ADR-0043 §5).
const DEMO_HIDDEN_SETTINGS =
  /^\/settings\/(ai|passkeys|password|integrations|admin)(\/.*)?$/;
const DEMO_HIDDEN_AUTH =
  /^\/(login|native-login|invite|recover|setup|register)(\/.*)?$/;

/** A screen inside the app: navbar and a content column (wide on Today, Diary, Week). */
function Screen({
  wide = false,
  children,
  ...nav
}: Parameters<typeof NavBar>[0] & { wide?: boolean; children?: ReactNode }) {
  return (
    <div className={`screen${wide ? ' screen--wide' : ''}`}>
      <NavBar {...nav} />
      <main className="screen__body">
        <ScreenBoundary>{children}</ScreenBoundary>
      </main>
    </div>
  );
}

/** `?award=<key>` opens the award card on `path` (OCT-184 5.2); opening a new one marks it seen. */
function useAwardCard(streaks: Streaks | undefined, path: string) {
  const [, navigate] = useLocation();
  const db = useDb();
  const key = new URLSearchParams(useSearch()).get('award');
  const items = streaks?.on ? awardItems(streaks) : undefined;
  const open = (a: AwardItem) => {
    if (a.got && !a.got.seen) void markSeen(db, [a.got]);
    navigate(`${path}?award=${a.key}`, { replace: true });
  };
  const card = (
    <AwardCard
      item={items?.find((a) => a.key === key)}
      onClose={() => navigate(path, { replace: true })}
    />
  );
  return { items, open, card };
}

/** `/week/streaks`; `?rules` opens the rules sheet (OCT-184 2.2), the ⓘ only while on (3.6). */
export function StreaksRoute() {
  const { t } = useT();
  const [, navigate] = useLocation();
  const rules = new URLSearchParams(useSearch()).has('rules');
  const today = useToday();
  const streaks = useStreaks(today);
  const db = useDb();
  const { items, open, card } = useAwardCard(streaks, STREAKS_PATH);
  useSeenOnLeave(items ? recentAwards(items) : []);
  const go = (href: string) => () => navigate(href, { replace: true });
  return (
    <Screen
      wide
      title={t('streaks.title')}
      back={{ href: '/week', label: t('nav.week') }}
      action={
        streaks?.on
          ? {
              icon: Info,
              label: t('streaks.rules.title'),
              onClick: go(`${STREAKS_PATH}?rules`),
            }
          : undefined
      }
    >
      <StreaksScreen
        streaks={streaks}
        today={today}
        rulesOpen={rules && !!streaks?.on}
        onCloseRules={go(STREAKS_PATH)}
        onEnable={() => void patchSettings(db, { streaksEnabled: true })}
        onCloseFreezeNotice={(from) => void closeFreezeNotice(db, from)}
        awards={items}
        onOpenAward={open}
        onAllAwards={() => navigate(AWARDS_PATH)}
      />
      {card}
    </Screen>
  );
}

/** `/week/streaks/awards` (OCT-184 5.1, D.2); back to the streak screen. */
export function AwardsRoute() {
  const { t } = useT();
  const today = useToday();
  const streaks = useStreaks(today);
  const db = useDb();
  const { items, open, card } = useAwardCard(streaks, AWARDS_PATH);
  useSeenOnLeave(items ?? []);
  return (
    <Screen
      wide
      title={t('awards.all')}
      back={{ href: STREAKS_PATH, label: t('awards.back') }}
    >
      {streaks && !streaks.on ? (
        <StreaksOff
          onEnable={() => void patchSettings(db, { streaksEnabled: true })}
        />
      ) : (
        <AwardsScreen items={items} onOpen={open} />
      )}
      {card}
    </Screen>
  );
}

/** Signed-in screens, rendered inside AppShell. */
export function AppScreens() {
  const { t } = useT();
  const { user, refresh, logout } = useSession();
  const [, navigate] = useLocation();
  const search = new URLSearchParams(useSearch());
  const how = search.has('how');
  const fromReport = reportOf(search);
  const toSettings = { href: '/settings', label: t('nav.settings') };
  if (!user) return null;
  return (
    <Switch>
      {DEMO && (
        <Route path={DEMO_HIDDEN_SETTINGS}>
          <Redirect to="/settings" replace />
        </Route>
      )}
      <Route path="/">
        <Screen wide large title={t('nav.today')}>
          <TodayScreen />
        </Screen>
      </Route>
      <Route path="/diary">
        <Redirect to={`/diary/${localToday()}`} replace />
      </Route>
      <Route path="/diary/:date">
        {({ date }) => (
          <Screen
            wide
            large
            title={t('nav.diary')}
            action={
              diaryDay(date, localToday()) === localToday()
                ? undefined
                : {
                    label: t('diary.today_btn'),
                    onClick: () =>
                      navigate(`/diary/${localToday()}`, { replace: true }),
                  }
            }
          >
            <DiaryScreen date={date} />
          </Screen>
        )}
      </Route>
      <Route path="/week">
        <Redirect to={periodPath('week', localToday())} replace />
      </Route>
      <Route path={STREAKS_PATH}>
        <StreaksRoute />
      </Route>
      <Route path={AWARDS_PATH}>
        <AwardsRoute />
      </Route>
      <Route path="/week/:id">
        {({ id }) => (
          <Screen
            wide
            large
            title={t('nav.week')}
            aside={<WeekNavHead mode="week" id={id} />}
          >
            <WeekScreen mode="week" id={id} />
          </Screen>
        )}
      </Route>
      <Route path="/month/:id">
        {({ id }) => (
          <Screen
            wide
            large
            title={t('nav.week')}
            aside={<WeekNavHead mode="month" id={id} />}
          >
            <WeekScreen mode="month" id={id} />
          </Screen>
        )}
      </Route>
      <Route path={REPORT_PATH}>
        <Screen
          wide
          title={t('report.title')}
          back={{ href: '/week', label: t('nav.week') }}
        >
          <ReportScreen />
        </Screen>
      </Route>
      <Route path={REPORTS_PATH}>
        {/* Opened from the week or the profile (OCT-153 1.1), back to it. */}
        <Screen
          wide
          large
          title={t('report.mine')}
          back={
            search.get('from') === 'profile'
              ? { href: '/profile', label: t('nav.profile') }
              : { href: '/week', label: t('nav.week') }
          }
        >
          <ReportListScreen />
        </Screen>
      </Route>
      <Route path={`${REPORTS_PATH}/:id`}>
        {({ id }) => (
          <Screen
            wide
            title={t('report.title')}
            back={{
              href:
                search.get('from') === 'profile'
                  ? `${REPORTS_PATH}?from=profile`
                  : REPORTS_PATH,
              label: t('report.mine'),
            }}
          >
            <SavedReportScreen key={id} id={Number(id)} />
          </Screen>
        )}
      </Route>
      <Route path={CHECKIN_PATH}>
        <Screen
          large
          title={t('checkin.title')}
          back={{ href: '/weight', label: t('weight_card.title') }}
        >
          <CheckinScreen />
        </Screen>
      </Route>
      <Route path="/weight">
        {/* No tab: back to where it was opened, Today or the profile (OCT-189 §3). */}
        <Screen
          wide
          title={t('weight_card.title')}
          back={
            search.get('from') === 'profile'
              ? { href: '/profile', label: t('nav.profile') }
              : { href: '/', label: t('nav.today') }
          }
        >
          <WeightScreen onSetGoal={() => navigate(GOAL_PATH)} />
        </Screen>
      </Route>
      <Route path="/profile">
        {/* 8.20 is /profile?how: the same Screen, so ProfileScreen and its draft stay mounted. */}
        <Screen
          {...(how
            ? {
                title: t('norm.how'),
                back: { href: '/profile', label: t('nav.profile') },
              }
            : {
                wide: true,
                large: true,
                title: t('nav.profile'),
                action: {
                  icon: Settings2,
                  label: t('nav.settings'),
                  href: '/settings',
                  mobileOnly: true,
                },
              })}
        >
          <ProfileScreen />
        </Screen>
      </Route>
      <Route path={SUPPLEMENTS_PATH}>
        {/* 2.1: back to where it was opened, Today or the profile, like /weight. */}
        <Screen
          title={t('supplements.title')}
          back={
            search.get('from') === 'profile'
              ? { href: '/profile', label: t('nav.profile') }
              : { href: '/', label: t('nav.today') }
          }
        >
          <SupplementsList />
        </Screen>
      </Route>
      <Route path="/kitchen">
        <KitchenScreen />
      </Route>
      <Route path={NEW_RECIPE_PATH}>
        <RecipeEditorScreen />
      </Route>
      <Route path={PASTE_PATH}>
        <AiPasteScreen />
      </Route>
      <Route path="/kitchen/:id/edit">
        {({ id }) => <RecipeEditorScreen key={id} id={id} />}
      </Route>
      <Route path="/kitchen/:id/lighter">
        {({ id }) => <LighterScreen id={id} />}
      </Route>
      <Route path="/kitchen/people/:person/:id">
        {({ person, id }) => (
          <OtherRecipeScreen key={`${person}:${id}`} person={person} id={id} />
        )}
      </Route>
      <Route path="/kitchen/:id">{({ id }) => <RecipeScreen id={id} />}</Route>
      <Route path="/settings">
        <Screen
          wide
          title={t('settings.title')}
          back={{ href: '/profile', label: t('nav.profile'), mobileOnly: true }}
        >
          <SettingsRoute user={user} onLogout={logout} onRenamed={refresh} />
        </Screen>
      </Route>
      <Route path={AI_SETTINGS_PATH}>
        <Screen wide title={t('settings.ai')} back={toSettings}>
          <AiScreen user={user} />
        </Screen>
      </Route>
      <Route path={WHATS_NEW_PATH}>
        <Screen
          large
          title={t('about.whats_new')}
          back={{ href: ABOUT_PATH, label: t('about.title') }}
        >
          <WhatsNewScreen />
        </Screen>
      </Route>
      <Route path={PEOPLE_PATH}>
        <Screen title={t('people.title')} back={toSettings}>
          <PeopleScreen />
        </Screen>
      </Route>
      {/* An invitation link: the same screen, which asks about the code (ADR-0072 §2). */}
      <Route path={JOIN_PATH}>
        <Screen title={t('people.title')} back={toSettings}>
          <PeopleScreen />
        </Screen>
      </Route>
      <Route path={`${PEOPLE_PATH}/:id`}>
        {({ id }) => (
          <Screen
            title={t('people.person')}
            titleHidden
            back={{ href: PEOPLE_PATH, label: t('people.title') }}
          >
            <PersonScreen key={id} id={Number(id)} />
          </Screen>
        )}
      </Route>
      <Route path={ABOUT_PATH}>
        <Screen title={t('about.title')} back={toSettings}>
          <AboutScreen />
        </Screen>
      </Route>
      <Route path={DRINKS_PATH}>
        <Screen title={t('drink_list.title')} back={toSettings}>
          <DrinksScreen />
        </Screen>
      </Route>
      <Route path={REPORT_SETTINGS_PATH}>
        <Screen
          title={t('settings.report.title')}
          back={
            fromReport
              ? { href: fromReport, label: t('report.title') }
              : toSettings
          }
        >
          <ReportSettingsScreen />
        </Screen>
      </Route>
      <Route path="/settings/passkeys">
        <Screen title={t('passkeys.title')} back={toSettings}>
          <PasskeysScreen user={user} onChanged={refresh} />
        </Screen>
      </Route>
      <Route path="/settings/password">
        <Screen
          title={t(
            user.methods.includes('password')
              ? 'password.change'
              : 'password.set',
          )}
          back={toSettings}
        >
          <PasswordScreen
            user={user}
            onDone={async () => {
              await refresh();
              navigate('/settings');
            }}
          />
        </Screen>
      </Route>
      <Route path={INTEGRATIONS_PATH}>
        <Screen title={t('settings.integrations')} back={toSettings}>
          <IntegrationsScreen />
        </Screen>
      </Route>
      {NATIVE && (
        <Route path={REMINDERS_PATH}>
          <Screen title={t('settings.reminders.title')} back={toSettings}>
            <RemindersScreen />
          </Screen>
        </Route>
      )}
      {NATIVE && (
        <Route path={HEALTH_PATH}>
          <Screen
            title={t(healthKey('screen_title'))}
            back={{
              href: INTEGRATIONS_PATH,
              label: t('settings.integrations'),
            }}
          >
            <HealthScreen />
          </Screen>
        </Route>
      )}
      <Route path={BARCODE_PATH}>
        <Screen
          title={t('integr.barcode.title')}
          back={{ href: INTEGRATIONS_PATH, label: t('settings.integrations') }}
        >
          <BarcodeIntegrationScreen />
        </Screen>
      </Route>
      <Route path={IMPORT_PATH}>
        <Screen
          title={t('integr.import.title')}
          back={{ href: INTEGRATIONS_PATH, label: t('settings.integrations') }}
        >
          <ImportScreen />
        </Screen>
      </Route>
      <Route path={EXPORT_PATH}>
        <Screen
          title={t('integr.export.title')}
          back={{ href: INTEGRATIONS_PATH, label: t('settings.integrations') }}
        >
          <ExportScreen />
        </Screen>
      </Route>
      <Route path={TOKENS_PATH}>
        <Screen
          title={t('integr.tokens.title')}
          back={{ href: INTEGRATIONS_PATH, label: t('settings.integrations') }}
        >
          <TokensScreen />
        </Screen>
      </Route>
      <Route path={WEBHOOKS_PATH}>
        <Screen
          title={t('integr.webhooks.title')}
          back={{ href: INTEGRATIONS_PATH, label: t('settings.integrations') }}
        >
          <WebhooksScreen />
        </Screen>
      </Route>
      <Route path={MCP_PATH}>
        <Screen
          title={t('integr.mcp.title')}
          back={{ href: INTEGRATIONS_PATH, label: t('settings.integrations') }}
        >
          <McpRoute />
        </Screen>
      </Route>
      <Route path={`${WEBHOOKS_PATH}/:id`}>
        {({ id }) => (
          <Screen
            title={t('integr.webhooks.one')}
            back={{ href: WEBHOOKS_PATH, label: t('integr.webhooks.title') }}
          >
            <WebhookScreen id={id} />
          </Screen>
        )}
      </Route>
      {user.role !== 'admin' && (
        <Route path="/settings/admin/*">
          <Redirect to="/settings" replace />
        </Route>
      )}
      <Route path="/settings/admin/ai">
        <Screen wide title={t('settings.ai_provider')} back={toSettings}>
          <AiProviderScreen />
        </Screen>
      </Route>
      <Route path={INVITES_PATH}>
        {/* «Invite» is the row under the list (OCT-13 §7), not a navbar action too. */}
        <Screen title={t('invites.title')} back={toSettings}>
          <InvitesScreen />
        </Screen>
      </Route>
      <Route path="/settings/admin/users">
        <Screen title={t('users.title')} back={toSettings}>
          <UsersScreen selfId={user.id} />
        </Screen>
      </Route>
      <Route path="/settings/admin/integrations">
        <Screen title={t('settings.server_integrations')} back={toSettings}>
          <AdminIntegrationsScreen />
        </Screen>
      </Route>
      <Route path="/settings/admin/blocks">
        <Screen title={t('blocks.title')} back={toSettings}>
          <BlocksScreen />
        </Screen>
      </Route>
      <Route path="/settings/admin/*">
        <Redirect to="/settings" replace />
      </Route>
      <Route>
        <Redirect to="/" replace />
      </Route>
    </Switch>
  );
}

/** Only the MCP screen needs the config, so other screens render without its provider. */
function SettingsRoute(
  props: Omit<ComponentProps<typeof SettingsScreen>, 'publicUrl'>,
) {
  // Not ConfigProvider: Settings opens offline too, the card waits for the answer instead.
  const [publicUrl, setPublicUrl] = useState<string | null>();
  useEffect(() => {
    api('/api/config', configResponseSchema).then(
      (config) => setPublicUrl(config.publicUrl),
      () => {},
    );
  }, []);
  return <SettingsScreen {...props} publicUrl={publicUrl} />;
}

function OauthConsent() {
  return (
    <AuthLayout offlineBar>
      <OauthConsentScreen search={useSearch()} />
    </AuthLayout>
  );
}

function McpConfigScreen() {
  return <McpScreen publicUrl={useConfig().publicUrl} />;
}

function McpRoute() {
  return (
    <ConfigProvider>
      <McpConfigScreen />
    </ConfigProvider>
  );
}

/**
 * Sign-in; a signed-in user goes on to `next` (AC-5.3) before the config is needed,
 * so an offline start from the local copy never waits for /api/config.
 */
function Login() {
  const { user, signedIn } = useSession();
  const params = new URLSearchParams(useSearch());
  if (user) return <Redirect to={safeNext(params.get('next'))} replace />;
  // The app has no sign-in form: the server address, then the server's own page in the browser.
  if (NATIVE)
    return (
      <AuthLayout>
        {/* Keyed: a `connect` link while the screen is open fills the new address. */}
        <NativeConnect
          key={params.get('url')}
          onSignedIn={signedIn}
          expired={params.has('expired')}
          url={params.get('url')}
        />
      </AuthLayout>
    );
  return (
    <ConfigProvider>
      <AuthLayout offlineBar>
        <LoginForm
          onSignedIn={signedIn}
          expired={params.has('expired')}
          oauth={safeNext(params.get('next')).startsWith('/oauth/authorize?')}
        />
      </AuthLayout>
    </ConfigProvider>
  );
}

/** The address screen once the auth-session plugin is loaded. */
function NativeConnect(props: {
  onSignedIn: () => Promise<void>;
  expired: boolean;
  url: string | null;
}) {
  const [plugin, setPlugin] = useState<AuthSessionPlugin>();
  useEffect(() => {
    void authSession().then((r) => setPlugin(r?.plugin));
  }, []);
  return plugin ? <ConnectScreen plugin={plugin} {...props} /> : null;
}

/**
 * Sign-in for the native app, opened in the system browser (ADR-0048 §3). A web session in this
 * browser is neither needed nor touched: the app gets its own.
 */
function NativeLogin() {
  const challenge = new URLSearchParams(useSearch()).get('challenge') ?? '';
  return (
    <ConfigProvider>
      <AuthLayout offlineBar>
        <LoginForm
          onSignedIn={async () => {}}
          expired={false}
          nativeChallenge={challenge}
        />
      </AuthLayout>
    </ConfigProvider>
  );
}

function LoginForm({
  onSignedIn,
  expired,
  oauth = false,
  nativeChallenge,
}: {
  onSignedIn: () => Promise<void>;
  expired: boolean;
  /** On the way to an assistant's consent page (OCT-1019 §2). */
  oauth?: boolean;
  nativeChallenge?: string;
}) {
  const config = useConfig();
  const [queued, setQueued] = useState(0);
  // The expired user's queue waits on this device and goes out after sign-in (3.7).
  useEffect(() => {
    const last = getLastUser();
    if (expired && last) void pendingOf(last.id).then(setQueued, () => {});
  }, [expired]);
  if (setupPending(config)) return <Redirect to="/setup" replace />;
  return (
    <LoginScreen
      config={config}
      onSignedIn={onSignedIn}
      notice={
        expired ? { kind: 'expired' } : oauth ? { kind: 'oauth' } : undefined
      }
      queued={queued}
      nativeChallenge={nativeChallenge}
    />
  );
}

/** `?photo=` → recognition; no photo → manual entry on the edit screen. */
export function MealNew() {
  const search = useSearch();
  const photoId = new URLSearchParams(search).get('photo');
  const { pending } = useCapture();
  // The chosen photo is still being prepared and uploaded: the screen shows that (OCT-370).
  if (!photoId && pending)
    return <RecognitionScreen key={pending.url} pending={pending} />;
  if (!photoId)
    return (
      <Redirect
        to={search ? `${MEAL_EDIT_PATH}?${search}` : MEAL_EDIT_PATH}
        replace
        state={{ manual: 'user' } satisfies MealEditState}
      />
    );
  // A new photo (retake, drop, paste) restarts the screen.
  return <RecognitionScreen key={photoId} photoId={photoId} />;
}

/** Invite, recovery link or open registration; on success straight to Today (OCT-13 §6). */
function Register({ kind }: { kind: RegisterKind }) {
  const config = useConfig();
  const { user, signedIn, logout } = useSession();
  const { t } = useT();
  // Set before the session refresh, so the new user goes to Today instead of seeing 2.5.
  const [done, setDone] = useState(false);
  // Unsent changes of the signed-in user: the same warning as sign-out in settings (4.6).
  const [queued, setQueued] = useState(0);

  async function signOut() {
    if (!user) return;
    let count = 0;
    const db = await openUserDb(user.id).catch(() => null);
    if (db) {
      try {
        // The whole queue, awards and challenges too; only the user's own entries are warned about.
        if (navigator.onLine && (await db.count('outbox')) > 0)
          await flush(db).catch(() => {});
        count = await pendingCount(db);
      } finally {
        // An open connection would block the delete in clearLocal.
        db.close();
      }
    }
    if (count > 0) setQueued(count);
    else await logout({ stay: true });
  }
  // No admin yet: only the wizard can make an account (OCT-242 AC-3.1).
  if (setupPending(config)) return <Redirect to="/setup" replace />;
  if (user && (done || kind === 'open')) return <Redirect to="/" replace />;
  if (kind === 'open' && config.registration !== 'open')
    return <Redirect to="/login" replace />;
  return (
    <AuthLayout>
      <RegisterScreen
        kind={kind}
        config={config}
        token={location.hash.slice(1)}
        user={user}
        onSignedIn={async () => {
          setDone(true);
          await signedIn();
        }}
        onSignOut={signOut}
      />
      <ConfirmDialog
        open={queued > 0}
        title={t('logout.confirm.title')}
        body={t('logout.confirm.queue', { count: queued })}
        confirmLabel={t('logout.confirm.queue_ok')}
        stack
        onConfirm={() => {
          setQueued(0);
          void logout({ stay: true });
        }}
        onCancel={() => setQueued(0)}
      />
    </AuthLayout>
  );
}

/** No admin yet and nothing to fix in the configuration: the wizard instead of sign-in. */
const setupPending = (config: ConfigResponse) =>
  config.setupRequired && !config.setupError;

/** The first-run wizard; once there is an admin, or with a setup error, sign-in takes over (OCT-242). */
function Setup() {
  const config = useConfig();
  const { signedIn } = useSession();
  // The config is read once: after step 2 the wizard stays for step 3, a reload goes to the app.
  if (!setupPending(config)) return <Redirect to="/login" replace />;
  return (
    <AuthLayout offlineBar>
      <SetupScreen config={config} onSignedIn={signedIn} />
    </AuthLayout>
  );
}

function SignedIn() {
  useJoinCapture();
  const { user } = useSession();
  return (
    <AuthGate>
      {/* Above the meal flow too: «Retake» opens the camera in the same tap (iOS). */}
      <CaptureProvider>
        {NATIVE && <ConnectLink />}
        {/* Above the Switch: the meal screens and cooking mode are outside AppShell (OCT-1348). */}
        {NATIVE && <HealthSync />}
        {NATIVE && <RemindersSync />}
        <UndoDeleteProvider>
          <ConflictProvider>
            <Switch>
              {/* A modal flow over the whole screen, without the tab bar (OCT-16 §1). */}
              <Route path={MEAL_NEW_PATH}>
                <MealNew />
              </Route>
              <Route path={MEAL_EDIT_PATH}>
                <MealEditRoute />
              </Route>
              {/* After the two above: «new» is not a clientId. */}
              <Route path="/meal/:clientId">
                {({ clientId }) => <MealEditExisting clientId={clientId} />}
              </Route>
              <Route path="/meal/:clientId/recalc">
                {({ clientId }) => <MealRecalc clientId={clientId} />}
              </Route>
              {/* Cooking mode: full screen too (OCT-160 4.1). */}
              <Route path="/kitchen/:id/cook">
                {({ id }) => <CookScreen id={id} />}
              </Route>
              <Route path="/kitchen/people/:person/:id/cook">
                {({ person, id }) => (
                  <OtherCookScreen
                    key={`${person}:${id}`}
                    person={person}
                    id={id}
                  />
                )}
              </Route>
              {/* An assistant's OAuth consent: a page of its own, no app chrome (ADR-0063 §4). */}
              <Route path="/oauth/authorize">
                <OauthConsent />
              </Route>
              <Route>
                <AppShell email={user?.email}>
                  <AwardCelebration />
                  <AppScreens />
                </AppShell>
              </Route>
            </Switch>
          </ConflictProvider>
        </UndoDeleteProvider>
      </CaptureProvider>
    </AuthGate>
  );
}

export function Routes() {
  return (
    <>
      {NATIVE && <DeepLinks />}
      <Switch>
        {DEMO && (
          <Route path={DEMO_HIDDEN_AUTH}>
            <Redirect to="/" replace />
          </Route>
        )}
        <Route path="/login">
          {/* Only sign-in needs the config: the signed-in app must start offline (E-8.10). */}
          <Login />
        </Route>
        <Route path="/native-login">
          <NativeLogin />
        </Route>
        <Route path="/invite">
          <ConfigProvider>
            <Register kind="invite" />
          </ConfigProvider>
        </Route>
        <Route path="/recover">
          <ConfigProvider>
            <Register kind="recovery" />
          </ConfigProvider>
        </Route>
        <Route path="/setup">
          {/* Its own key: the config is read again on the way from or to another auth route. */}
          <ConfigProvider key="setup">
            <Setup />
          </ConfigProvider>
        </Route>
        <Route path="/register">
          <ConfigProvider>
            <Register kind="open" />
          </ConfigProvider>
        </Route>
        <Route>
          <SignedIn />
        </Route>
      </Switch>
    </>
  );
}
