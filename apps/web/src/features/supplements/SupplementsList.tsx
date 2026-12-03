import { useState } from 'react';
import { GripVertical, Info, Plus, WifiOff } from 'lucide-react';
import { SUPPLEMENTS_LIMIT, type Supplement } from '@oct/shared';
import {
  saveSupplement,
  useDb,
  useSupplementList,
} from '../../data/DataContext';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { formatDate } from '../../ui/FormList/FormList';
import { List, ListRow } from '../../ui/List/List';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { localToday } from '../diary/useToday';
import { AddSupplementSheet } from './AddSupplementSheet';
import { useDoseText } from './format';
import { isLimitError, LimitBanner } from './LimitBanner';
import { SupplementForm } from './SupplementForm';
import './SupplementsList.css';

export const SUPPLEMENTS_PATH = '/supplements';

/** OCT-144 2.1, 2.6, 2.7: my list — taking, not taking, the disclaimer; reorder comes with 5c. */
export function SupplementsList() {
  const { t, locale } = useT();
  const db = useDb();
  const online = useOnline();
  const list = useSupplementList();
  const doseText = useDoseText();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<Supplement | 'new' | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [limit, setLimit] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!list) return null;
  const active = list.filter((s) => s.stoppedOn === null);
  const stopped = list.filter((s) => s.stoppedOn !== null);

  const resume = async (s: Supplement) => {
    setFailed(false);
    // The server stays the judge (409); this only spares a request.
    if (active.length >= SUPPLEMENTS_LIMIT) return setLimit(true);
    setLimit(false);
    setBusy(s.id);
    try {
      await saveSupplement(db, { stopped: false, date: localToday() }, s.id);
    } catch (err) {
      if (isLimitError(err)) setLimit(true);
      else setFailed(true);
    }
    setBusy(null);
  };

  const times = (s: Supplement) =>
    s.timesPerDay === null
      ? t('supplements.as_needed')
      : t('supplements.times_day', { count: s.timesPerDay });

  return (
    <div className="supp-list">
      {!online && (
        <Banner tone="warning" icon={<WifiOff aria-hidden="true" />}>
          {t('supp.offline_list')}
        </Banner>
      )}
      <List
        title={t('supp.section_active', { n: active.length })}
        footer={active.length > 1 && t('supp.reorder_hint')}
      >
        {active.map((s) => (
          <ListRow
            key={s.id}
            // Only shown until 5c makes it a drag handle.
            icon={<GripVertical aria-hidden="true" />}
            description={[doseText(s), times(s), s.note]
              .filter(Boolean)
              .join(' · ')}
            onClick={() => setForm(s)}
          >
            {s.name}
          </ListRow>
        ))}
        <ListRow
          accent
          disabled={!online}
          icon={<Plus aria-hidden="true" />}
          // No handler offline: the row is inert, not just greyed (2.6).
          onClick={online ? () => setAdding(true) : undefined}
        >
          {t('supp.add_title')}
        </ListRow>
      </List>
      {/* Next to «Taking again», so a long list doesn't hide it. */}
      {limit && <LimitBanner />}
      {failed && <Banner tone="danger">{t('supp.error')}</Banner>}
      {stopped.length > 0 && (
        <div className="supp-list__stopped">
          <List title={t('supp.section_stopped')}>
            {stopped.map((s) => (
              <ListRow
                key={s.id}
                description={[
                  doseText(s),
                  t('supp.stopped_until', {
                    date: formatDate(s.stoppedOn!, locale),
                  }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                action={
                  <span className="supp-list__resume">
                    <Button
                      variant="tonal"
                      small
                      disabled={!online}
                      loading={busy === s.id}
                      onClick={() => void resume(s)}
                    >
                      {t('supp.resume')}
                    </Button>
                  </span>
                }
              >
                {s.name}
              </ListRow>
            ))}
          </List>
        </div>
      )}
      <p className="supp-list__disclaimer">
        <Info aria-hidden="true" />
        {t('supp.disclaimer')}
      </p>
      <AddSupplementSheet
        open={adding}
        onClose={() => setAdding(false)}
        onManual={() => {
          setAdding(false);
          setForm('new');
        }}
      />
      {form && (
        <SupplementForm
          supplement={form === 'new' ? undefined : form}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  );
}
