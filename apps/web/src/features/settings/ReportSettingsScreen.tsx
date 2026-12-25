import { Fragment, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import { useRequireOnline } from '../../app/connection';
import { useUserId } from '../../app/SessionContext';
import {
  allowedModels,
  readConsents,
  refreshConsents,
  saveExtra,
} from '../../data/aiConsents';
import { useDb, useSettings } from '../../data/DataContext';
import { readDeviceAi } from '../../data/deviceAi';
import { patchSettings } from '../../data/outbox';
import { useT } from '../../i18n';
import { healthKey } from '../../native/health';
import { List, ListRow } from '../../ui/List/List';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { Switch } from '../../ui/Switch/Switch';
import { useToast } from '../../ui/Toast/Toast';
import './settings.css';

export const REPORT_SETTINGS_PATH = '/settings/report';

/** The settings opened from a report: «Back» returns to it. */
export const reportSettingsFrom = (report: string) =>
  `${REPORT_SETTINGS_PATH}?from=${encodeURIComponent(report)}`;

/** The report to go back to; null: opened from the settings. */
export const reportOf = (search: URLSearchParams) => {
  const from = search.get('from');
  return from && /^\/reports?[/?]/.test(from) ? from : null;
};

/**
 * «Send activity to AI» (ADR-0079 §5): the answer of the «Include activity?» sheet, for the main and
 * the fallback model. Absent without AI, with a local model and before the provider is allowed:
 * turning it on would then be the whole consent without its sheet.
 */
function SendActivityRow({
  userId,
  inert,
}: {
  userId: number;
  inert: boolean;
}) {
  const { t } = useT();
  const toast = useToast();
  const online = useOnline();
  const requireOnline = useRequireOnline();
  const [consents, setConsents] = useState(() => readConsents(userId));
  const busy = useRef(false);

  useEffect(() => {
    if (!online) return;
    let live = true;
    refreshConsents(userId)
      .then((value) => live && setConsents(value))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [online, userId]);

  const models = readDeviceAi(userId) ? allowedModels(consents) : null;
  // undefined: an older server, it has nowhere to keep the answer.
  if (!models?.length || models.some((m) => m.consent.activity === undefined))
    return null;
  const allowed = models.every((m) => m.consent.activity);

  /** The switch moves once the server has stored the answer. */
  async function change(on: boolean) {
    if (busy.current) return;
    busy.current = true;
    try {
      const keys = models!.map((m) => m.model.providerKey);
      await saveExtra(userId, keys, 'activity', on);
    } catch (err) {
      toast({
        text: t(`errors.${err instanceof ApiError ? err.code : 'internal'}`),
      });
    }
    setConsents(readConsents(userId));
    busy.current = false;
  }

  return (
    <ListRow
      description={t(
        inert
          ? 'settings.report.send_activity_inert'
          : allowed
            ? 'settings.report.send_activity_on'
            : 'settings.report.send_activity_off',
      )}
      value={
        <Switch
          checked={allowed}
          onChange={(on) => requireOnline('ai', () => void change(on))()}
          label={t('settings.report.send_activity')}
          aria-disabled={inert}
        />
      }
    >
      {t('settings.report.send_activity')}
    </ListRow>
  );
}

/** «Data in the report» (OCT-925 §8): applies to the next report, works offline. */
export function ReportSettingsScreen() {
  const { t } = useT();
  const db = useDb();
  const settings = useSettings();
  const userId = useUserId();
  if (!settings) return null;
  return (
    <div className="settings">
      <List
        title={t('settings.report.data')}
        footer={t('settings.report.hint')}
      >
        {(
          [
            ['reportWeight', 'weight'],
            ['reportBody', 'body'],
            ['reportActivity', 'activity'],
            ['reportProfile', 'profile'],
          ] as const
        ).map(([key, name]) => {
          // Body composition comes with the weight only (ADR-0065 §5); its own choice is kept.
          const inert = key === 'reportBody' && settings.reportWeight === false;
          return (
            <Fragment key={key}>
              <ListRow
                description={t(
                  inert
                    ? 'settings.report.body_needs_weight'
                    : name === 'activity'
                      ? healthKey('activity_hint')
                      : `settings.report.${name}_hint`,
                )}
                value={
                  <Switch
                    checked={settings[key] !== false}
                    onChange={(on) => void patchSettings(db, { [key]: on })}
                    label={t(`settings.report.${name}`)}
                    aria-disabled={inert}
                  />
                }
              >
                {t(`settings.report.${name}`)}
              </ListRow>
              {name === 'activity' && userId !== undefined && (
                <SendActivityRow
                  userId={userId}
                  inert={settings.reportActivity === false}
                />
              )}
            </Fragment>
          );
        })}
      </List>
    </div>
  );
}
