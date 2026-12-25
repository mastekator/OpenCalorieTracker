import { useDb, useSettings } from '../../data/DataContext';
import { patchSettings } from '../../data/outbox';
import { useT } from '../../i18n';
import { healthKey } from '../../native/health';
import { List, ListRow } from '../../ui/List/List';
import { Switch } from '../../ui/Switch/Switch';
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

/** «Data in the report» (OCT-925 §8): applies to the next report, works offline. */
export function ReportSettingsScreen() {
  const { t } = useT();
  const db = useDb();
  const settings = useSettings();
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
            <ListRow
              key={key}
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
          );
        })}
      </List>
    </div>
  );
}
