import { useContext } from 'react';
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

/** Settings → AI → «Weekly check-in» (OCT-923): on by default, hidden without AI (ADR-0058 §7). */
export function CheckinExplainSetting() {
  // The AI screen's own tests and stories render it without the local copy.
  return useContext(DataContext) ? <Group /> : null;
}

function Group() {
  const { t } = useT();
  const db = useDb();
  const settings = useSettings();
  const { status } = useAiStatus(false);
  if (!settings || !status || status.recognition === 'not_configured')
    return null;
  const on = settings.checkinExplainEnabled !== false;
  const sent = t(
    settings.reportWeight !== false && settings.reportProfile !== false
      ? 'checkin.ai.sent'
      : 'checkin.ai.sent_no_weight',
  );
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
            onChange={(v) =>
              void patchSettings(db, { checkinExplainEnabled: v })
            }
            label={t('ai_settings.checkin_explain')}
          />
        }
      >
        {t('ai_settings.checkin_explain')}
      </ListRow>
    </List>
  );
}
