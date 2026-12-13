import { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import { useUserId } from '../../app/SessionContext';
import { useDb } from '../../data/DataContext';
import { useT } from '../../i18n';
import {
  healthAvailable,
  healthPlugin,
  startHealthSync,
  useHealthMeals,
} from '../../native/health';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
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

type ViewProps = {
  /** null while asking the phone. */
  available: boolean | null;
  on: boolean;
  denied: boolean;
  intro: boolean;
  onToggle: (on: boolean) => void;
  onContinue: () => void;
  onNotNow: () => void;
  onOpenSettings: () => void;
};

/** «Apple Health» (OCT-164 §3–4): our sheet first, the system screen only after «Continue». */
export function HealthView({
  available,
  on,
  denied,
  intro,
  onToggle,
  onContinue,
  onNotNow,
  onOpenSettings,
}: ViewProps) {
  const { t } = useT();
  if (available === null) return null;
  return (
    <div className="settings">
      {denied && (
        <Banner
          tone="warning"
          title={t('integr.health.denied_title')}
          actions={
            <Button variant="tonal" small onClick={onOpenSettings}>
              {t('integr.health.open_settings')}
            </Button>
          }
        >
          {t('integr.health.denied_body')}
        </Banner>
      )}
      <List
        title={t('integr.health.write')}
        footer={
          available ? t('integr.health.note') : t('integr.health.unavailable')
        }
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
      <Sheet
        open={intro}
        onClose={onNotNow}
        title={t('integr.health.intro_title')}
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
          <ListRow
            icon={<Activity />}
            description={t('integr.health.intro_meals_desc')}
            chevron={false}
          >
            {t('integr.health.intro_meals')}
          </ListRow>
        </List>
        <p className="settings__lead">{t('integr.health.intro_system')}</p>
      </Sheet>
    </div>
  );
}

export function HealthScreen() {
  const userId = useUserId();
  const [on, setOn] = useHealthMeals(userId);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [intro, setIntro] = useState(false);
  const [denied, setDenied] = useState(false);
  useEffect(() => void healthAvailable().then(setAvailable), []);
  const allow = async () => {
    setIntro(false);
    const plugin = (await healthPlugin())?.plugin;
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
  return (
    <HealthView
      available={available}
      on={on}
      denied={denied}
      intro={intro}
      onToggle={(value) => (value ? setIntro(true) : setOn(false))}
      onContinue={() => void allow()}
      onNotNow={() => setIntro(false)}
      onOpenSettings={() =>
        void healthPlugin().then((h) => h?.plugin.openSettings())
      }
    />
  );
}
