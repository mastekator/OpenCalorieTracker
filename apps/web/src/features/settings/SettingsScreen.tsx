import { useEffect, useState } from 'react';
import {
  Download,
  Droplet,
  Bell,
  Pill,
  Wheat,
  FileText,
  Flame,
  Globe,
  GlobeLock,
  Image,
  Info,
  KeyRound,
  Lock,
  Moon,
  Plug,
  Ruler,
  Shield,
  Sparkle,
  UserPlus,
  UserRound,
  Users,
  WifiOff,
} from 'lucide-react';
import { useLocation } from 'wouter';
import {
  adminAiStatusSchema,
  BUILTIN_DRINKS,
  LOCALES,
  type AiProviderState,
  type AiStatus,
  type Locale,
  type MeResponse,
  type PhotoRetentionDays,
} from '@oct/shared';
import { api, ApiError } from '../../api/client';
import { useRequireOnline } from '../../app/connection';
import {
  appUrl,
  currentInstallPlatform,
  useInstallPrompt,
  type InstallPlatform,
} from '../../app/install';
import { applyTheme } from '../../app/theme';
import { DEMO } from '../../demo/flag';
import { NATIVE } from '../../native/flag';
import {
  useAiStatus,
  useCustomDrinks,
  useDb,
  usePeople,
  useSettings,
  useStreaks,
} from '../../data/DataContext';
import { useDeviceAi } from '../../data/deviceAi';
import {
  expiringPhotos,
  patchSettings,
  putPhotoRetention,
} from '../../data/outbox';
import { setAccountName } from '../../api/people';
import { PEOPLE_PATH } from '../people/joinCode';
import { NameSheet } from '../people/PeopleSheets';
import { DESKTOP_MEDIA } from '../../styles/breakpoints';
import { useT } from '../../i18n';
import { useToday } from '../diary/useToday';
import { Badge } from '../../ui/Badge/Badge';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { InstallSheet } from '../../ui/InstallSheet/InstallSheet';
import { List, ListRow } from '../../ui/List/List';
import {
  RetentionSheet,
  useRetentionLabel,
} from '../../ui/RetentionSheet/RetentionSheet';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { AiStateBadge } from '../../ui/ProviderStatus/ProviderStatus';
import { SegmentedRow } from '../../ui/SegmentedRow/SegmentedRow';
import { Switch } from '../../ui/Switch/Switch';
import { useToast } from '../../ui/Toast/Toast';
import { BLOCKS_API, blocksSchema } from '../admin/BlocksScreen';
import { AI_STATUS_PATH } from './AiProviderScreen';
import { ConnectPhoneCard } from './ConnectPhoneCard';
import { ABOUT_PATH } from './AboutScreen';
import { DRINKS_PATH } from './DrinksScreen';
import { AI_SETTINGS_PATH } from './AiScreen';
import { REPORT_SETTINGS_PATH } from './ReportSettingsScreen';
import { INTEGRATIONS_PATH } from './IntegrationsScreen';
import { REMINDERS_PATH } from './RemindersScreen';
import { enabledMethods } from './methods';
import { useSignOut } from './useSignOut';
import './settings.css';

/** The admin closed the AC-1.7 hint on this device. */
export const hintClosedKey = (userId: number) => `oct.adminPwHint.${userId}`;

/** Each language in itself (AC-3.2), capitalised as a menu item: «русский» → «Русский». */
const languageName = (l: Locale) => {
  const name = new Intl.DisplayNames([l], { type: 'language' }).of(l) ?? l;
  return name.charAt(0).toLocaleUpperCase(l) + name.slice(1);
};
const LANGUAGES = LOCALES.map((l) => ({ value: l, label: languageName(l) }));

/** Where AI goes from here (AC-6.10, OCT-178 §1): off on this device, the server's provider, or nowhere. */
function aiText(
  t: ReturnType<typeof useT>['t'],
  deviceAi: boolean,
  status: AiStatus | null | undefined,
) {
  if (!deviceAi) return t('settings.ai_device_off');
  if (!status) return undefined;
  const provider = status.providerName ?? status.baseUrlHost;
  return status.recognition === 'ready' && provider
    ? t('settings.ai_server', { provider })
    : t('settings.recognition_off');
}

/** null (forever) is the longest. */
const longer = (a: PhotoRetentionDays, b: PhotoRetentionDays) =>
  a === null ? b !== null : b !== null && a > b;

type Props = {
  user: MeResponse;
  /** Ends the session and clears this device; called after the confirm (4.6, 4.7). */
  onLogout: () => Promise<void>;
  /** The name was changed on the server: re-reads the session. */
  onRenamed?: () => Promise<void>;
  /** iPhone install sheet; detected from the browser when omitted. */
  platform?: InstallPlatform | null;
  /** The server's PUBLIC_URL for the Connect a phone QR (ADR-0048 §4); no card until it is known. */
  publicUrl?: string | null;
};

/**
 * Screen 10 (OCT-25 §4): groups in the design's order, two columns on the desktop (D.1).
 * Language, theme and units apply at once and sync through the queue, also offline (4.8).
 */
export function SettingsScreen({
  user,
  onLogout,
  onRenamed,
  platform: given,
  publicUrl,
}: Props) {
  const { t, num, locale, setLocale } = useT();
  const db = useDb();
  const settings = useSettings();
  const ai = useAiStatus();
  const [deviceAi] = useDeviceAi(user.id);
  const prompt = useInstallPrompt();
  const [platform] = useState(() =>
    given === undefined ? currentInstallPlatform() : given,
  );
  const [installOpen, setInstallOpen] = useState(false);
  // D.1: Chrome and Edge install from the address bar on the desktop.
  const [desktop] = useState(
    () => !!window.matchMedia?.(DESKTOP_MEDIA).matches,
  );
  const toast = useToast();
  const retentionLabel = useRetentionLabel();
  const retention = settings?.photoRetentionDays ?? 30;
  const [retentionOpen, setRetentionOpen] = useState(false);
  const [shorten, setShorten] = useState<{
    days: PhotoRetentionDays;
    count: number;
  } | null>(null);
  const { signOut, setSignOut, startSignOut, confirm, queued, signOutBody } =
    useSignOut();
  const theme = settings?.theme ?? user.theme;
  const units = settings?.units ?? user.units;
  const online = useOnline();
  const [nameOpen, setNameOpen] = useState(false);
  // The name just saved here; the session catches up with it, unless the network drops.
  const [savedName, setSavedName] = useState<string | null>(null);
  const name = savedName ?? user.name;
  const water = settings?.waterEnabled ?? false;
  const supplements = settings?.supplementsEnabled ?? false;
  const micros = settings?.microsEnabled ?? false;
  const people = usePeople();
  const custom = useCustomDrinks();
  // Tiles in the Today row: built-ins not hidden and own drinks (drinkRowOrder).
  const rowCount =
    BUILTIN_DRINKS.length -
    (settings?.hiddenDrinks?.length ?? 0) +
    (custom?.length ?? 0);
  // The effective switch: off under 18 until chosen (AC-6.2).
  const streaksOn = useStreaks(useToday())?.on ?? false;
  const requireOnline = useRequireOnline();
  const [, navigate] = useLocation();
  const [hintClosed, setHintClosed] = useState(
    () => localStorage.getItem(hintClosedKey(user.id)) === '1',
  );
  // The demo has no sign-in, admin or server parts: hidden, not greyed out (ADR-0043 §5).
  const enabled = DEMO ? [] : enabledMethods(user);
  const go = (href: string) => () => navigate(href);
  // Offline these rows look inactive but still answer a tap with the reason (OCT-25 3.6, 4.8).
  const adminRow = (href: string) => requireOnline('admin', go(href));
  const authRow = (href: string) => requireOnline('auth', go(href));
  const isAdmin = !DEMO && user.role === 'admin';
  const [aiState, setAiState] = useState<AiProviderState | null>(null);
  const [blocks, setBlocks] = useState(0);
  // Free reads (no request to the provider); a failure just leaves the row without a badge.
  useEffect(() => {
    setBlocks(0);
    if (!isAdmin || !online) return setAiState(null);
    let live = true;
    api(AI_STATUS_PATH, adminAiStatusSchema)
      .then((s) => live && setAiState(s.state))
      .catch(() => {});
    api(BLOCKS_API, blocksSchema)
      .then((b) => live && setBlocks(b.length))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [isAdmin, online]);

  async function chooseRetention(days: PhotoRetentionDays) {
    setRetentionOpen(false);
    if (days === retention) return;
    const count = longer(retention, days) ? await expiringPhotos(db, days) : 0;
    if (count > 0) setShorten({ days, count });
    else await putPhotoRetention(db, days);
  }

  return (
    <div className="settings settings--columns">
      {!online && (
        <div className="settings__offline">
          <Banner icon={<WifiOff aria-hidden="true" />}>
            {t('settings.offline')}
          </Banner>
        </div>
      )}
      <div className="settings__col">
        {isAdmin &&
          user.passwordFromConfig &&
          enabled.includes('password') &&
          !hintClosed && (
            <Banner
              tone="accent"
              icon={<KeyRound aria-hidden="true" />}
              title={t('admin.hint.change_pw')}
              onClose={() => {
                localStorage.setItem(hintClosedKey(user.id), '1');
                setHintClosed(true);
              }}
            >
              <Button small variant="tonal" onClick={go('/settings/password')}>
                {t('admin.hint.cta')}
              </Button>
            </Banner>
          )}

        {isAdmin && (
          <List
            title={t('settings.group.admin')}
            footer={online ? undefined : t('admin.offline')}
          >
            <ListRow
              icon={<UserPlus />}
              disabled={!online}
              onClick={adminRow('/settings/admin/invites')}
            >
              {t('invites.title')}
            </ListRow>
            <ListRow
              icon={<Users />}
              disabled={!online}
              onClick={adminRow('/settings/admin/users')}
            >
              {t('users.title')}
            </ListRow>
            <ListRow
              icon={<Shield />}
              disabled={!online}
              value={
                blocks > 0 ? <Badge tone="err">{blocks}</Badge> : undefined
              }
              onClick={adminRow('/settings/admin/blocks')}
            >
              {t('blocks.title')}
            </ListRow>
            <ListRow
              icon={<Sparkle />}
              disabled={!online}
              value={aiState ? <AiStateBadge state={aiState} /> : undefined}
              onClick={adminRow('/settings/admin/ai')}
            >
              {t('settings.ai_provider')}
            </ListRow>
            <ListRow
              icon={<GlobeLock />}
              disabled={!online}
              onClick={adminRow('/settings/admin/integrations')}
            >
              {t('settings.server_integrations')}
            </ListRow>
          </List>
        )}

        <List title={t('settings.group.appearance')}>
          <SegmentedRow
            icon={<Globe />}
            label={t('settings.language')}
            options={LANGUAGES}
            value={locale}
            // Saved first: the sync effect in DataProvider then reads the new value, not the old.
            onChange={(l) =>
              void patchSettings(db, { locale: l }).finally(() => setLocale(l))
            }
          />
          <SegmentedRow
            icon={<Moon />}
            label={t('settings.theme')}
            options={(['system', 'light', 'dark'] as const).map((v) => ({
              value: v,
              label: t(`settings.theme_option.${v}`),
            }))}
            value={theme}
            onChange={(v) =>
              void patchSettings(db, { theme: v }).finally(() => applyTheme(v))
            }
          />
        </List>

        <List title={t('settings.group.extra')}>
          <ListRow
            icon={<Flame />}
            description={t(
              streaksOn
                ? 'settings.streaks.hint_on'
                : 'settings.streaks.hint_off',
            )}
            value={
              <Switch
                checked={streaksOn}
                // Works offline: the outbox sends it later (ADR-0032 §5).
                onChange={(on) =>
                  void patchSettings(db, { streaksEnabled: on })
                }
                label={t('settings.streaks.switch')}
              />
            }
          >
            {t('settings.streaks.switch')}
          </ListRow>
          <ListRow
            icon={<Droplet />}
            description={t(
              water ? 'settings.water.hint_on' : 'settings.water.hint_off',
            )}
            value={
              <Switch
                checked={water}
                // Needs the network, as the design says (OCT-147 3.2).
                disabled={!online}
                onChange={(on) => void patchSettings(db, { waterEnabled: on })}
                label={t('settings.water.switch')}
              />
            }
          >
            {t('settings.water.switch')}
          </ListRow>
          {water && (
            <ListRow
              // An empty tile keeps the label in line with the switch row (OCT-147 3.2).
              icon={<span className="settings__no-icon" />}
              value={t('drink_list.in_row', { n: num(rowCount) })}
              onClick={go(DRINKS_PATH)}
            >
              {t('drink_list.title')}
            </ListRow>
          )}
          <ListRow
            icon={<Pill />}
            description={t(
              supplements
                ? 'settings.supplements.hint_on'
                : 'settings.supplements.hint_off',
            )}
            value={
              <Switch
                checked={supplements}
                // Needs the network, as the design says (OCT-144 5.1, AC-1.5).
                disabled={!online}
                onChange={(on) =>
                  void patchSettings(db, { supplementsEnabled: on })
                }
                label={t('settings.supplements.switch')}
              />
            }
          >
            {t('settings.supplements.switch')}
          </ListRow>
          <ListRow
            icon={<Wheat />}
            description={t(
              micros ? 'settings.micros.hint_on' : 'settings.micros.hint_off',
            )}
            value={
              <Switch
                checked={micros}
                disabled={!online}
                onChange={(on) => void patchSettings(db, { microsEnabled: on })}
                label={t('settings.micros.switch')}
              />
            }
          >
            <span className="settings__micros">
              {t('settings.micros.switch')}
            </span>
          </ListRow>
        </List>

        <List footer={t('people.hint')}>
          <ListRow
            icon={<Users />}
            value={people?.length ? num(people.length) : undefined}
            onClick={go(PEOPLE_PATH)}
          >
            {t('people.title')}
          </ListRow>
        </List>

        {NATIVE && (
          <List title={t('settings.group.phone')}>
            <ListRow icon={<Bell />} onClick={go(REMINDERS_PATH)}>
              {t('settings.reminders.title')}
            </ListRow>
          </List>
        )}

        {!DEMO && (
          <List>
            <ListRow icon={<Plug />} onClick={go(INTEGRATIONS_PATH)}>
              {t('settings.integrations')}
            </ListRow>
          </List>
        )}

        <List
          title={t('settings.group.data')}
          footer={t('settings.units_hint')}
        >
          <ListRow
            icon={<Image />}
            description={t('settings.photos.hint')}
            value={retentionLabel(retention)}
            onClick={() => setRetentionOpen(true)}
          >
            {t('settings.photos.keep')}
          </ListRow>
          <ListRow icon={<FileText />} onClick={go(REPORT_SETTINGS_PATH)}>
            {t('settings.report.title')}
          </ListRow>
          <SegmentedRow
            icon={<Ruler />}
            label={t('settings.units')}
            options={(['metric', 'us'] as const).map((v) => ({
              value: v,
              label: t(`settings.units_option.${v}`),
            }))}
            value={units}
            onChange={(v) => void patchSettings(db, { units: v })}
          />
        </List>
        <RetentionSheet
          open={retentionOpen}
          value={retention}
          onSelect={(days) => void chooseRetention(days)}
          onClose={() => setRetentionOpen(false)}
        />
        <ConfirmDialog
          open={!!shorten}
          stack
          title={
            shorten?.days === 0
              ? t('settings.photos.shorten.title_none')
              : t('settings.photos.shorten.title', { days: shorten?.days ?? 0 })
          }
          body={
            shorten &&
            (shorten.days === 0
              ? t('settings.photos.shorten.body_none', { count: shorten.count })
              : t('settings.photos.shorten.body', {
                  count: shorten.count,
                  days: shorten.days ?? 0,
                }))
          }
          confirmLabel={t('settings.photos.shorten.ok')}
          onConfirm={() => {
            if (shorten) void putPhotoRetention(db, shorten.days);
            setShorten(null);
          }}
          onCancel={() => setShorten(null)}
        />
      </div>

      <div className="settings__col">
        {!DEMO && (
          <List title={t('settings.group.signin', { email: user.email })}>
            <ListRow
              icon={<UserRound />}
              disabled={!online}
              description={
                name && <span className="settings__name">{name}</span>
              }
              onClick={requireOnline('name', () => setNameOpen(true))}
            >
              {t('people.name_label')}
            </ListRow>
            {enabled.includes('passkey') && (
              <ListRow
                icon={<KeyRound />}
                disabled={!online}
                onClick={authRow('/settings/passkeys')}
              >
                {t('passkeys.title')}
              </ListRow>
            )}
            {enabled.includes('password') && (
              <ListRow
                icon={<Lock />}
                disabled={!online}
                onClick={authRow('/settings/password')}
              >
                {t(
                  user.methods.includes('password')
                    ? 'password.change'
                    : 'password.set',
                )}
              </ListRow>
            )}
          </List>
        )}

        {nameOpen && (
          <NameSheet
            initial={name ?? ''}
            onSave={async (next) => {
              setSavedName((await setAccountName(next)).name);
              setNameOpen(false);
              void onRenamed?.().catch(() => {});
            }}
            onClose={() => setNameOpen(false)}
          />
        )}

        {!NATIVE && !DEMO && publicUrl !== undefined && (
          <ConnectPhoneCard publicUrl={publicUrl} />
        )}

        <List title={t('settings.group.app')}>
          {DEMO ? null : platform ? (
            <ListRow icon={<Download />} onClick={() => setInstallOpen(true)}>
              {t('settings.install')}
            </ListRow>
          ) : (
            prompt.canInstall &&
            !desktop && (
              <ListRow
                icon={<Download />}
                onClick={() => void prompt.install()}
              >
                {t('settings.install')}
              </ListRow>
            )
          )}
          {/* No provider line until the first status arrives: a guessed one could be untrue (OCT-172). */}
          {DEMO ? (
            <ListRow
              icon={<Sparkle />}
              description={t('demo.ai')}
              chevron={false}
            >
              {t('settings.ai')}
            </ListRow>
          ) : (
            <ListRow
              icon={<Sparkle />}
              description={aiText(t, deviceAi, ai.status)}
              onClick={go(AI_SETTINGS_PATH)}
            >
              {t('settings.ai')}
            </ListRow>
          )}
          <ListRow icon={<Info />} onClick={go(ABOUT_PATH)}>
            {t('about.title')}
          </ListRow>
        </List>
        {DEMO && (
          <List>
            <ListRow
              value={t('demo.version', {
                version: __APP_VERSION__,
                date: new Date(__BUILD_DATE__).toLocaleDateString(locale, {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                  timeZone: 'UTC',
                }),
              })}
            >
              {t('about.version')}
            </ListRow>
          </List>
        )}
        {platform && !DEMO && (
          <InstallSheet
            open={installOpen}
            onClose={() => setInstallOpen(false)}
            variant={platform}
            url={appUrl()}
          />
        )}

        {!DEMO && (
          <div className="settings__logout">
            <List>
              <ListRow
                danger
                chevron={false}
                onClick={() => void startSignOut()}
              >
                {signOut === 'sending' ? (
                  <span className="settings__sending" aria-busy="true">
                    {/* Button's spinner, the same on every waiting action. */}
                    <span className="button__spinner" aria-hidden="true" />
                    {t('logout.sending')}
                  </span>
                ) : (
                  t('settings.logout')
                )}
              </ListRow>
            </List>
          </div>
        )}
        <ConfirmDialog
          open={confirm !== null}
          title={t('logout.confirm.title')}
          body={signOutBody()}
          confirmLabel={
            queued > 0 ? t('logout.confirm.queue_ok') : t('logout.confirm.ok')
          }
          stack={queued > 0}
          onConfirm={() =>
            void onLogout().catch((err) => {
              setSignOut(null);
              toast({
                text: t(
                  `errors.${err instanceof ApiError ? err.code : 'internal'}`,
                ),
              });
            })
          }
          onCancel={() => setSignOut(null)}
        />
      </div>
    </div>
  );
}
