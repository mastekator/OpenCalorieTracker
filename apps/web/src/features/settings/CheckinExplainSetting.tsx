import { useContext } from 'react';
import type { AiConsentsResponse } from '@oct/shared';
import { extraGoesOut } from '../../data/aiConsents';
import {
  DataContext,
  useAiStatus,
  useDb,
  useSettings,
} from '../../data/DataContext';
import { patchSettings } from '../../data/outbox';
import { useT } from '../../i18n';
import { List, ListRow } from '../../ui/List/List';
import { Switch } from '../../ui/Switch/Switch';
import { sentKey } from '../checkin/sentKey';

/** Settings → AI → «Weekly check-in» (OCT-923): on by default, hidden without AI (ADR-0058 §7). */
export function CheckinExplainSetting({
  consents,
}: {
  consents: AiConsentsResponse | null;
}) {
  // The AI screen's own tests and stories render it without the local copy.
  return useContext(DataContext) ? <Group consents={consents} /> : null;
}

function Group({ consents }: { consents: AiConsentsResponse | null }) {
  const db = useDb();
  const settings = useSettings();
  const { status } = useAiStatus(false);
  if (!settings || !status || status.recognition === 'not_configured')
    return null;
  return (
    <CheckinExplainGroup
      on={settings.checkinExplainEnabled !== false}
      withWeight={
        settings.reportWeight !== false && settings.reportProfile !== false
      }
      withActivity={
        settings.reportActivity !== false && extraGoesOut(consents, 'activity')
      }
      onChange={(v) => void patchSettings(db, { checkinExplainEnabled: v })}
    />
  );
}

/** The group itself, for stories. */
export function CheckinExplainGroup({
  on,
  withWeight,
  withActivity,
  onChange,
}: {
  on: boolean;
  withWeight: boolean;
  withActivity: boolean;
  onChange: (on: boolean) => void;
}) {
  const { t } = useT();
  const sent = t(sentKey(withWeight, withActivity));
  return (
    <List title={t('ai_settings.checkin_group')}>
      <ListRow
        description={t(
          on
            ? 'ai_settings.checkin_explain_on'
            : 'ai_settings.checkin_explain_off',
          { sent },
        )}
        value={
          <Switch
            checked={on}
            onChange={onChange}
            label={t('ai_settings.checkin_explain')}
          />
        }
      >
        {t('ai_settings.checkin_explain')}
      </ListRow>
    </List>
  );
}
