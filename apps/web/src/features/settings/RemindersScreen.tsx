import { useEffect, useId, useState } from 'react';
import { useLocation } from 'wouter';
import { mealTypeSchema, type MealType } from '@oct/shared';
import { askLeave } from '../../app/LeaveGuard';
import { useUserId } from '../../app/SessionContext';
import { useDb } from '../../data/DataContext';
import { useT } from '../../i18n';
import { healthPlugin } from '../../native/health';
import {
  listenReminderTaps,
  notificationsAllowed,
  startReminderSync,
  useReminders,
  type Reminders,
} from '../../native/reminders';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { ChoiceChips } from '../../ui/ChoiceChips/ChoiceChips';
import { List, ListRow } from '../../ui/List/List';
import { Switch } from '../../ui/Switch/Switch';
import './settings.css';
import './RemindersScreen.css';

export const REMINDERS_PATH = '/settings/reminders';

/** Keeps the phone's meal reminders in step with the diary (ADR-0048 §8); app build only. */
export function RemindersSync() {
  const db = useDb();
  const userId = useUserId();
  const { t } = useT();
  const [, navigate] = useLocation();
  useEffect(
    () =>
      userId === undefined
        ? undefined
        : startReminderSync(db, userId, (meal) =>
            t('settings.reminders.notify', {
              meal: t(`meal.type.${meal}`).toLowerCase(),
            }),
          ),
    [db, userId, t],
  );
  useEffect(
    () => listenReminderTaps(() => askLeave(() => navigate('/?capture'))),
    [],
  );
  return null;
}

const DAYS = ['0', '1', '2', '3', '4', '5', '6'] as const;
// 2024-01-01 is a Monday: day i of our week (0 = Monday) is January 1 + i.
const dayName = (locale: string, i: number) =>
  new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(
    new Date(2024, 0, 1 + i),
  );

type ViewProps = {
  value: Reminders;
  denied: boolean;
  /** Where the phone has no «Open Settings» for us yet (Android until OCT-737). */
  canOpenSettings: boolean;
  onToggle: (on: boolean) => void;
  onChange: (value: Reminders) => void;
  onOpenSettings: () => void;
};

/** «Reminders» (OCT-164 §4): off by default, 4 meals with a time and weekdays. */
export function RemindersView({
  value,
  denied,
  canOpenSettings,
  onToggle,
  onChange,
  onOpenSettings,
}: ViewProps) {
  const { t, locale } = useT();
  const id = useId();
  const on = value.on && !denied;
  const meal = (type: MealType, patch: Partial<Reminders['meals'][MealType]>) =>
    onChange({
      ...value,
      meals: { ...value.meals, [type]: { ...value.meals[type], ...patch } },
    });
  return (
    <div className="settings">
      <List>
        <ListRow
          description={denied ? undefined : t('settings.reminders.sub')}
          value={
            <Switch
              checked={on}
              onChange={onToggle}
              label={t('settings.reminders.switch')}
            />
          }
        >
          {t('settings.reminders.switch')}
        </ListRow>
      </List>
      {denied ? (
        <Banner
          tone="warning"
          title={t('settings.reminders.denied_title')}
          actions={
            canOpenSettings && (
              <Button variant="tonal" small onClick={onOpenSettings}>
                {t('integr.health.open_settings')}
              </Button>
            )
          }
        >
          {t(
            canOpenSettings
              ? 'settings.reminders.denied_body'
              : 'settings.reminders.denied_body_android',
          )}
        </Banner>
      ) : (
        <List footer={t('settings.reminders.note')}>
          {mealTypeSchema.options.map((type) => {
            const r = value.meals[type];
            const name = t(`meal.type.${type}`);
            return (
              <li key={type} className="reminders__row">
                <fieldset
                  className="reminders__meal"
                  disabled={!on}
                  data-off={!r.on || undefined}
                >
                  <div className="reminders__head">
                    <span className="reminders__name">{name}</span>
                    <input
                      type="time"
                      className="reminders__time"
                      aria-label={t('settings.reminders.time', { meal: name })}
                      required
                      value={r.time}
                      disabled={!r.on}
                      onChange={(e) =>
                        e.target.value && meal(type, { time: e.target.value })
                      }
                    />
                    <Switch
                      checked={r.on}
                      disabled={!on}
                      onChange={(v) => meal(type, { on: v })}
                      label={name}
                    />
                  </div>
                  <span id={`${id}-${type}`} hidden>
                    {t('settings.reminders.days')}
                  </span>
                  <fieldset className="reminders__days" disabled={!r.on}>
                    <ChoiceChips
                      multiple
                      labelledBy={`${id}-${type}`}
                      options={DAYS.map((d, i) => ({
                        value: d,
                        label: dayName(locale, i),
                      }))}
                      value={r.days.map(String)}
                      onChange={(days) =>
                        meal(type, { days: days.map(Number) })
                      }
                    />
                  </fieldset>
                </fieldset>
              </li>
            );
          })}
        </List>
      )}
    </div>
  );
}

export function RemindersScreen() {
  const userId = useUserId();
  const [value, save] = useReminders(userId);
  const [denied, setDenied] = useState(false);
  const [canOpenSettings, setCanOpenSettings] = useState(false);
  useEffect(() => {
    void import('@capacitor/core').then(({ Capacitor }) =>
      setCanOpenSettings(Capacitor.getPlatform() === 'ios'),
    );
  }, []);
  // Back from the phone's Settings: check the permission again (OCT-164 «back with it → on»).
  const [returns, setReturns] = useState(0);
  useEffect(() => {
    if (import.meta.env.MODE !== 'native') return;
    let stopped = false;
    let remove: (() => Promise<void>) | undefined;
    void import('@capacitor/app')
      .then(({ App }) =>
        App.addListener('appStateChange', (state) => {
          if (state.isActive) setReturns((n) => n + 1);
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
  }, []);
  // A permission revoked in the system keeps the saved switch on; the screen shows the refusal.
  useEffect(() => {
    if (value?.on)
      void notificationsAllowed(false).then((ok) => setDenied(!ok));
  }, [value?.on, returns]);
  if (!value) return null;
  return (
    <RemindersView
      value={value}
      denied={denied}
      canOpenSettings={canOpenSettings}
      onToggle={async (next) => {
        if (!next) {
          setDenied(false);
          return save({ ...value, on: false });
        }
        const ok = await notificationsAllowed(true).catch(() => false);
        setDenied(!ok);
        save({ ...value, on: true });
      }}
      onChange={save}
      onOpenSettings={() =>
        void healthPlugin().then((h) => h?.plugin.openSettings())
      }
    />
  );
}
