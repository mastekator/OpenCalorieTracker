import { useEffect, useState } from 'react';
import {
  Activity,
  CircleAlert,
  CircleCheck,
  Droplet,
  Flame,
  Footprints,
  RefreshCw,
  Scale,
  UserRound,
} from 'lucide-react';
import { useUserId } from '../../app/SessionContext';
import { useDb, useSettings, useWeighings } from '../../data/DataContext';
import { deleteEnergy } from '../../api/energy';
import { deleteHealthWeighings } from '../../api/weighings';
import { useT } from '../../i18n';
import {
  HEALTH_DAYS,
  healthAvailable,
  healthAndroid,
  healthKey,
  healthPlugin,
  sendEnergy,
  startHealthSync,
  useHealthEnergy,
  useHealthMeals,
  useHealthOn,
  useHealthProfile,
  useHealthStepsOn,
  useHealthSync,
  useHealthWater,
  useHealthWeighings,
  useHealthWeighingsHint,
  useWeighingsImport,
  syncHealthNow,
} from '../../native/health';
import { useToast } from '../../ui/Toast/Toast';
import { PullRefresh } from '../../ui/PullRefresh/PullRefresh';
import { flush } from '../../data/outbox';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { List, ListRow } from '../../ui/List/List';
import { Sheet } from '../../ui/Sheet/Sheet';
import { Switch } from '../../ui/Switch/Switch';
import './settings.css';

/** Writes the diary to Health while the app runs (ADR-0048 §6); mounted in the app build only. */
export function HealthSync() {
  const db = useDb();
  const userId = useUserId();
  useEffect(
    () => (userId === undefined ? undefined : startHealthSync(db, userId)),
    [db, userId],
  );
  return null;
}

/**
 * «5 minutes ago», «today at 14:20», «yesterday at 21:40», a date further back (OCT-1129). Counted on
 * each render: no ticker.
 */
export function syncedTime(
  at: number,
  now: number,
  locale: string,
  t: ReturnType<typeof useT>['t'],
) {
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return t('integr.health.synced_now');
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const time = (() => {
    if (min < 60) return rtf.format(-min, 'minute');
    const day = (d: number) => new Date(d).setHours(0, 0, 0, 0);
    const days = Math.round((day(now) - day(at)) / 86_400_000);
    return t('integr.health.synced_day', {
      day:
        days < 2
          ? rtf.format(-days, 'day')
          : new Intl.DateTimeFormat(locale, {
              day: 'numeric',
              month: 'long',
              // The year only when it is not this one: «30 September», not «30 Sept 2026».
              year:
                new Date(at).getFullYear() === new Date(now).getFullYear()
                  ? undefined
                  : 'numeric',
            }).format(at),
      time: new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(at),
    });
  })();
  return t('integr.health.synced', { time });
}

/** Pull to refresh on Today and Weight (ADR-0066 §5): the usual sync, and Health when a type is on. */
export function SyncPull() {
  const db = useDb();
  const userId = useUserId();
  const { t } = useT();
  const health = useHealthOn(userId);
  return (
    <PullRefresh
      label={health ? t(healthKey('pull')) : undefined}
      busyLabel={t(health ? healthKey('pull') : 'integr.health.syncing')}
      onRefresh={() =>
        Promise.allSettled([
          flush(db),
          health && userId !== undefined && syncHealthNow(db, userId),
        ])
      }
    />
  );
}

type Intro = 'meals' | 'profile' | 'energy' | 'weighings' | 'steps' | 'water';

type ViewProps = {
  /** null while asking the phone. */
  available: boolean | null;
  /** Android 9–13: Health Connect is to be installed or updated from Google Play. */
  installRequired?: boolean;
  /** Health Connect's words; the platform's by default. */
  android?: boolean;
  on: boolean;
  /** «Read into profile» is on. */
  profileOn?: boolean;
  /** «Burned calories» is on. */
  energyOn?: boolean;
  /** «Steps» is on: today's steps on Today, kept on this phone only. */
  stepsOn?: boolean;
  /** Turning «Burned calories» off: delete what was sent, or keep it. */
  energyOff?: boolean;
  denied: boolean;
  /** «Weigh-ins» is on. */
  weighingsOn?: boolean;
  /** The first transfer's result; absent while it runs. */
  imported?: { n: number; m: number };
  /** No network while the first transfer waits. */
  offline?: boolean;
  /** Reading or writing weight was refused. */
  weighingsDenied?: boolean;
  /** Turning «Weigh-ins» off: how many unedited ones from Health a delete would take. */
  weighingsOff?: number;
  /** The Water module is on: only then is there a «Water» row (OCT-1129). */
  waterModule?: boolean;
  /** «Water» is on. */
  waterOn?: boolean;
  /** Reading or writing water was refused. */
  waterDenied?: boolean;
  /** «Profile» was on before «Weigh-ins» existed: the hint to turn them on. */
  hint?: boolean;
  /** Our sheet before the system one, for the switch being turned on. */
  intro?: Intro;
  /** The sync line (ADR-0066 §5): the last pass that went through (ms) and the pass now. */
  sync?: { at: number | null; state: 'idle' | 'busy' | 'fail' };
  /** «Now» for the line's time; the clock by default. */
  now?: number;
  onSync?: () => void;
  onToggle: (on: boolean) => void;
  onToggleProfile?: (on: boolean) => void;
  onToggleEnergy?: (on: boolean) => void;
  onToggleSteps?: (on: boolean) => void;
  onDeleteEnergy?: () => void;
  onKeepEnergy?: () => void;
  onToggleWeighings?: (on: boolean) => void;
  onDeleteWeighings?: () => void;
  onKeepWeighings?: () => void;
  onToggleWater?: (on: boolean) => void;
  onHint?: () => void;
  onHintDismiss?: () => void;
  onContinue: () => void;
  onNotNow: () => void;
  onOpenSettings: () => void;
};

/** «Apple Health» or Health Connect (OCT-164 §3–4): our sheet first, the system screen only after «Continue». */
export function HealthView({
  available,
  installRequired,
  android = healthAndroid(),
  on,
  profileOn = false,
  energyOn = false,
  stepsOn = false,
  energyOff = false,
  denied,
  weighingsOn = false,
  imported,
  offline = false,
  weighingsDenied = false,
  weighingsOff,
  waterModule = false,
  waterOn = false,
  waterDenied = false,
  hint = false,
  intro,
  sync,
  now = Date.now(),
  onSync,
  onToggle,
  onToggleProfile,
  onToggleEnergy,
  onToggleSteps,
  onDeleteEnergy,
  onKeepEnergy,
  onToggleWeighings,
  onDeleteWeighings,
  onKeepWeighings,
  onToggleWater,
  onHint,
  onHintDismiss,
  onContinue,
  onNotNow,
  onOpenSettings,
}: ViewProps) {
  const { t, locale } = useT();
  const h = (key: Parameters<typeof healthKey>[0]) =>
    t(healthKey(key, android));
  const status = !weighingsOn ? null : imported ? (
    <span className="settings__sync" role="status">
      <CircleCheck aria-hidden="true" />
      {imported.n
        ? t('integr.health.weighings_imported', {
            count: imported.n,
            m: imported.m,
          })
        : h('weighings_none')}
    </span>
  ) : offline ? (
    <span className="settings__sync settings__sync--warn" role="status">
      <CircleAlert aria-hidden="true" />
      {t('integr.health.weighings_offline')}
    </span>
  ) : (
    <span className="settings__sync" role="status">
      <i className="settings__spin" aria-hidden="true" />
      {t('integr.health.weighings_busy')}
    </span>
  );
  if (available === null) return null;
  return (
    <div className="settings">
      {hint && (
        <Banner
          tone="accent"
          icon={<Scale />}
          title={t('integr.health.weighings_hint')}
          actions={
            <>
              <Button small onClick={onHint}>
                {t('integr.health.weighings_hint_on')}
              </Button>
              <Button variant="plain" small onClick={onHintDismiss}>
                {t('integr.health.not_now')}
              </Button>
            </>
          }
        />
      )}
      {denied && (
        <Banner
          tone="warning"
          title={h('denied_title')}
          actions={
            <Button variant="tonal" small onClick={onOpenSettings}>
              {h('open_settings')}
            </Button>
          }
        >
          {h('denied_body')}
        </Banner>
      )}
      {weighingsDenied && (
        <Banner
          tone="warning"
          title={h('weighings_denied_title')}
          actions={
            <Button variant="tonal" small onClick={onOpenSettings}>
              {h('open_settings')}
            </Button>
          }
        >
          {h('weighings_denied_body')}
        </Banner>
      )}
      {waterDenied && (
        <Banner
          tone="warning"
          title={h('water_denied_title')}
          actions={
            <Button variant="tonal" small onClick={onOpenSettings}>
              {h('open_settings')}
            </Button>
          }
        >
          {h('water_denied_body')}
        </Banner>
      )}
      {sync &&
        (on || energyOn || weighingsOn || waterOn || stepsOn || profileOn) && (
          <div
            className={`settings__refresh${sync.state === 'fail' ? ' settings__refresh--warn' : ''}`}
            role="status"
            aria-live="polite"
          >
            <span>
              {sync.state === 'busy' ? (
                <>
                  <i className="settings__spin" aria-hidden="true" />
                  {t('integr.health.syncing')}
                </>
              ) : sync.state === 'fail' ? (
                <>
                  <CircleAlert aria-hidden="true" />
                  {t('integr.health.sync_failed')}
                </>
              ) : (
                sync.at !== null && syncedTime(sync.at, now, locale, t)
              )}
            </span>
            {sync.state !== 'busy' && (
              <Button variant="plain" small onClick={onSync}>
                <RefreshCw aria-hidden="true" />
                {t('integr.health.sync')}
              </Button>
            )}
          </div>
        )}
      <List title={t('integr.health.both')} footer={h('both_note')}>
        <ListRow
          description={
            <>
              {h('weighings_desc')}
              {status}
            </>
          }
          value={
            <Switch
              checked={weighingsOn}
              disabled={!available}
              onChange={(v) => onToggleWeighings?.(v)}
              label={t('integr.health.weighings')}
            />
          }
        >
          {t('integr.health.weighings')}
        </ListRow>
        {waterModule && (
          <ListRow
            description={h('water_desc')}
            value={
              <Switch
                checked={waterOn}
                disabled={!available}
                onChange={(v) => onToggleWater?.(v)}
                label={t('integr.health.water')}
              />
            }
          >
            {t('integr.health.water')}
          </ListRow>
        )}
        <ListRow
          description={h('profile_desc')}
          value={
            <Switch
              checked={profileOn}
              disabled={!available}
              onChange={(v) => onToggleProfile?.(v)}
              label={h('profile')}
            />
          }
        >
          {h('profile')}
        </ListRow>
      </List>
      <List
        title={h('write')}
        footer={h(
          available ? 'note' : installRequired ? 'install' : 'unavailable',
        )}
      >
        <ListRow
          description={t('integr.health.meals_desc')}
          value={
            <Switch
              checked={on}
              disabled={!available}
              onChange={onToggle}
              label={t('integr.health.meals')}
            />
          }
        >
          {t('integr.health.meals')}
        </ListRow>
      </List>
      <List title={h('energy_list')} footer={h('energy_note')}>
        <ListRow
          description={t('integr.health.energy_desc')}
          value={
            <Switch
              checked={energyOn}
              disabled={!available}
              onChange={(v) => onToggleEnergy?.(v)}
              label={t('integr.health.energy')}
            />
          }
        >
          {t('integr.health.energy')}
        </ListRow>
        <ListRow
          description={t('integr.health.steps_desc')}
          value={
            <Switch
              checked={stepsOn}
              disabled={!available}
              onChange={(v) => onToggleSteps?.(v)}
              label={t('integr.health.steps')}
            />
          }
        >
          {t('integr.health.steps')}
        </ListRow>
      </List>
      {installRequired && (
        <Button variant="tonal" onClick={onOpenSettings}>
          {h('install_button')}
        </Button>
      )}
      <Sheet
        open={intro !== undefined}
        onClose={onNotNow}
        title={h('intro_title')}
        footer={
          <>
            <Button onClick={onContinue}>{t('integr.health.continue')}</Button>
            <Button variant="plain" onClick={onNotNow}>
              {t('integr.health.not_now')}
            </Button>
          </>
        }
      >
        <List>
          {intro === 'weighings' ? (
            <ListRow
              icon={<Scale />}
              description={h('intro_weighings_desc')}
              chevron={false}
            >
              {t('integr.health.weighings')}
            </ListRow>
          ) : intro === 'water' ? (
            <ListRow
              icon={<Droplet />}
              description={h('intro_water_desc')}
              chevron={false}
            >
              {t('integr.health.water')}
            </ListRow>
          ) : intro === 'steps' ? (
            <ListRow
              icon={<Footprints />}
              description={t('integr.health.intro_steps_desc')}
              chevron={false}
            >
              {t('integr.health.intro_steps')}
            </ListRow>
          ) : intro === 'energy' ? (
            <ListRow
              icon={<Flame />}
              description={t('integr.health.intro_energy_desc')}
              chevron={false}
            >
              {t('integr.health.intro_energy')}
            </ListRow>
          ) : intro === 'profile' ? (
            <ListRow
              icon={<UserRound />}
              description={h('intro_profile_desc')}
              chevron={false}
            >
              {h('intro_profile')}
            </ListRow>
          ) : (
            <ListRow
              icon={<Activity />}
              description={t('integr.health.intro_meals_desc')}
              chevron={false}
            >
              {t('integr.health.intro_meals')}
            </ListRow>
          )}
        </List>
        <p className="settings__lead">
          {h(
            intro === 'weighings'
              ? 'intro_system_weighings'
              : intro === 'water'
                ? 'intro_system_water'
                : intro === 'energy'
                  ? 'intro_system_energy'
                  : intro === 'steps'
                    ? 'intro_system_steps'
                    : intro === 'profile'
                      ? 'intro_system_profile'
                      : 'intro_system',
          )}
        </p>
      </Sheet>
      <ConfirmDialog
        open={energyOff}
        title={t('integr.health.energy_off_title')}
        body={t('integr.health.energy_off_body')}
        confirmLabel={t('integr.health.energy_delete')}
        cancelLabel={t('integr.health.energy_keep')}
        stack
        onConfirm={() => onDeleteEnergy?.()}
        onCancel={() => onKeepEnergy?.()}
      />
      <ConfirmDialog
        open={weighingsOff !== undefined}
        title={h('weighings_off_title')}
        body={t(healthKey('weighings_off_body', android), {
          count: weighingsOff ?? 0,
        })}
        confirmLabel={t('integr.health.weighings_delete', {
          count: weighingsOff ?? 0,
        })}
        cancelLabel={t('integr.health.energy_keep')}
        stack
        onConfirm={() => onDeleteWeighings?.()}
        onCancel={() => onKeepWeighings?.()}
      />
    </div>
  );
}

export function HealthScreen() {
  const { t } = useT();
  const db = useDb();
  const toast = useToast();
  const userId = useUserId();
  const weighings = useWeighings();
  const [on, setOn] = useHealthMeals(userId);
  const [profileOn, setProfileOn] = useHealthProfile(userId);
  const [energyOn, setEnergyOn] = useHealthEnergy(userId);
  const [energyOff, setEnergyOff] = useState(false);
  const [stepsOn, setStepsOn] = useHealthStepsOn(userId);
  const [weighingsOn, setWeighingsOn] = useHealthWeighings(userId);
  const [hintSeen, setHintSeen] = useHealthWeighingsHint(userId);
  const imported = useWeighingsImport(userId);
  const sync = useHealthSync(userId);
  const online = useOnline();
  const [weighingsOff, setWeighingsOff] = useState<number>();
  const [weighingsDenied, setWeighingsDenied] = useState(false);
  const [waterOn, setWaterOn] = useHealthWater(userId);
  const [waterDenied, setWaterDenied] = useState(false);
  const settings = useSettings();
  const [status, setStatus] = useState<{
    available: boolean;
    installRequired?: boolean;
  } | null>(null);
  const [intro, setIntro] = useState<Intro>();
  const [denied, setDenied] = useState(false);
  useEffect(() => void healthAvailable().then(setStatus), []);
  // Weight access revoked in the system settings: off with the refusal banner (AC-4.1). Checked on
  // open and on return to the app while this screen is open.
  useEffect(() => {
    if (!weighingsOn) return;
    let stopped = false;
    let remove: (() => Promise<void>) | undefined;
    const check = () =>
      void healthPlugin()
        .then((h) => h?.plugin.checkAuthorization())
        .then((r) => {
          if (stopped || !r || r.weighings || r.weighingsRead) return;
          setWeighingsOn(false);
          setWeighingsDenied(true);
        })
        .catch(() => {}); // unknown is not revoked: the sync skips weigh-ins meanwhile
    check();
    if (import.meta.env.MODE === 'native')
      void import('@capacitor/app')
        .then(({ App }) =>
          App.addListener('appStateChange', (state) => {
            if (state.isActive) check();
          }),
        )
        .then((l) => {
          if (stopped) void l.remove();
          else remove = () => l.remove();
        });
    return () => {
      stopped = true;
      void remove?.();
    };
  }, [weighingsOn, setWeighingsOn]);
  // What «Delete» takes: weighings from Health not edited in OCT.
  const fromHealth =
    weighings?.filter((w) => w.healthId && !w.healthEdited).length ?? 0;
  const allow = async () => {
    const asked = intro;
    setIntro(undefined);
    const plugin = (await healthPlugin())?.plugin;
    if (asked === 'energy') {
      // Like the profile, reads are never told: refused, nothing is read and nothing is sent.
      await plugin
        ?.requestAuthorization({ types: ['activeEnergy'] })
        .catch(() => undefined);
      setEnergyOn(true);
      // A failure is sent again on the next start (today and yesterday only).
      if (plugin)
        await sendEnergy(db, plugin, HEALTH_DAYS).catch(() => undefined);
      return;
    }
    if (asked === 'steps') {
      // Reads are never told: refused, the line on Today simply stays away.
      await plugin
        ?.requestAuthorization({ types: ['steps'] })
        .catch(() => undefined);
      // The switch runs a sync pass, which reads today's steps.
      setStepsOn(true);
      return;
    }
    if (asked === 'weighings') {
      // On when either way is allowed (AC-4.1): reading only still brings the scale's weight in.
      const granted = await plugin
        ?.requestAuthorization({ types: ['weighings'] })
        .then(
          (r) => r.weighings || r.weighingsRead,
          () => false,
        );
      setWeighingsDenied(!granted);
      if (granted) setWeighingsOn(true);
      return;
    }
    if (asked === 'water') {
      // Android does not tell reading apart: on when writing is allowed, as one switch covers both.
      const granted = await plugin
        ?.requestAuthorization({ types: ['water'] })
        .then(
          (r) => r.water,
          () => false,
        );
      setWaterDenied(!granted);
      if (granted) setWaterOn(true);
      return;
    }
    if (asked === 'profile') {
      // Reads are never told (Apple keeps them private): an empty profile simply changes nothing.
      // Height is written back as well; refused, only that part is skipped.
      await plugin
        ?.requestAuthorization({ types: ['profile', 'height'] })
        .catch(() => undefined);
      setProfileOn(true);
      return;
    }
    // Writing is the one thing iOS tells: refused, the switch stays off and the banner says where to allow it.
    const granted = await plugin
      ?.requestAuthorization({ types: ['meals'] })
      .then(
        (r) => r.meals,
        () => false,
      );
    setDenied(!granted);
    if (granted) setOn(true);
  };
  const removeEnergy = async () => {
    setEnergyOff(false);
    setEnergyOn(false);
    try {
      await deleteEnergy(db);
      toast({ text: t('integr.health.energy_deleted') });
    } catch {
      toast({
        text: t('integr.health.energy_delete_error'),
        action: {
          label: t('common.retry'),
          onClick: () => void removeEnergy(),
        },
      });
    }
  };
  const removeWeighings = async (n: number) => {
    setWeighingsOff(undefined);
    setWeighingsOn(false);
    try {
      await deleteHealthWeighings(db);
      toast({
        text: t(healthKey('weighings_deleted'), { count: n }),
      });
    } catch {
      toast({
        text: t('integr.health.weighings_delete_error'),
        action: {
          label: t('common.retry'),
          onClick: () => void removeWeighings(n),
        },
      });
    }
  };
  return (
    <HealthView
      available={status?.available ?? null}
      installRequired={status?.installRequired}
      on={on}
      profileOn={profileOn}
      energyOn={energyOn}
      energyOff={energyOff}
      stepsOn={stepsOn}
      denied={denied}
      weighingsOn={weighingsOn}
      imported={imported}
      offline={!online}
      weighingsDenied={weighingsDenied}
      weighingsOff={weighingsOff}
      waterModule={settings?.waterEnabled ?? false}
      waterOn={waterOn}
      waterDenied={waterDenied}
      onToggleWater={(value) => (value ? setIntro('water') : setWaterOn(false))}
      hint={profileOn && !weighingsOn && !hintSeen}
      intro={intro}
      sync={sync}
      onSync={() => userId !== undefined && void syncHealthNow(db, userId)}
      onToggle={(value) => (value ? setIntro('meals') : setOn(false))}
      onToggleProfile={(value) =>
        value ? setIntro('profile') : setProfileOn(false)
      }
      onToggleEnergy={(value) =>
        value ? setIntro('energy') : setEnergyOff(true)
      }
      onDeleteEnergy={() => void removeEnergy()}
      onToggleSteps={(value) => (value ? setIntro('steps') : setStepsOn(false))}
      onToggleWeighings={(value) =>
        value
          ? setIntro('weighings')
          : fromHealth
            ? setWeighingsOff(fromHealth)
            : setWeighingsOn(false)
      }
      onDeleteWeighings={() => void removeWeighings(weighingsOff ?? 0)}
      onKeepWeighings={() => {
        setWeighingsOff(undefined);
        setWeighingsOn(false);
      }}
      onHint={() => {
        setHintSeen(true);
        setIntro('weighings');
      }}
      onHintDismiss={() => setHintSeen(true)}
      onKeepEnergy={() => {
        setEnergyOff(false);
        setEnergyOn(false);
      }}
      onContinue={() => void allow()}
      onNotNow={() => setIntro(undefined)}
      onOpenSettings={() =>
        void healthPlugin().then((h) => h?.plugin.openSettings())
      }
    />
  );
}
