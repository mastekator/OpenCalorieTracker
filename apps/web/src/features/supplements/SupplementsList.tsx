import { useEffect, useState } from 'react';
import { GripVertical, Info, Plus, WifiOff } from 'lucide-react';
import { SUPPLEMENTS_LIMIT, type Supplement } from '@oct/shared';
import {
  orderSupplements,
  useAiStatus,
  saveSupplement,
  useDb,
  useSupplementList,
} from '../../data/DataContext';
import { pull } from '../../data/sync';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { List, ListRow } from '../../ui/List/List';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useDragReorder } from '../../ui/useDragReorder';
import { localToday } from '../diary/useToday';
import { AddSupplementSheet } from './AddSupplementSheet';
import { stopDate, useDoseText } from './format';
import { isLimitError, LimitBanner } from './LimitBanner';
import { useBarcodeWay } from './SupplementBarcode';
import { SupplementForm, type SupplementDraft } from './SupplementForm';
import './SupplementsList.css';

export const SUPPLEMENTS_PATH = '/supplements';

/** OCT-144 2.1, 2.6, 2.7: my list — taking (reordered by drag or the handle's menu), not taking, the disclaimer. */
export function SupplementsList() {
  const { t, locale } = useT();
  const db = useDb();
  const online = useOnline();
  const list = useSupplementList();
  const doseText = useDoseText();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<Supplement | 'new' | null>(null);
  const [draft, setDraft] = useState<SupplementDraft>();
  const ai = useAiStatus(adding);
  const barcodeWay = useBarcodeWay(adding);
  const [busy, setBusy] = useState<number | null>(null);
  const [limit, setLimit] = useState(false);
  const [failed, setFailed] = useState(false);
  // The order being dragged or saved; fresh data from the server replaces it.
  const [order, setOrder] = useState<number[] | null>(null);
  const [menu, setMenu] = useState<number | null>(null);
  // One order save at a time: a later one must not land before an earlier failure.
  const [saving, setSaving] = useState(false);
  useEffect(() => setOrder(null), [list]);
  if (!list) return null;
  const listed = list.filter((s) => s.stoppedOn === null);
  const ids = order ?? listed.map((s) => s.id);
  const active = ids.flatMap((id) => listed.find((s) => s.id === id) ?? []);

  const move = (from: number, to: number) => {
    const next = active.map((s) => s.id);
    next.splice(to, 0, ...next.splice(from, 1));
    setOrder(next);
    return next;
  };
  const save = async (next: number[]) => {
    setFailed(false);
    setSaving(true);
    try {
      await orderSupplements(db, next);
    } catch {
      // Back to the server's order, not a local snapshot (it may have changed meanwhile).
      await pull(db).catch(() => {});
      setOrder(null);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };
  const menuAt = active.findIndex((s) => s.id === menu);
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
        {active.map((s, i) => (
          <ActiveRow
            key={s.id}
            index={i}
            supplement={s}
            description={[doseText(s), times(s), s.note]
              .filter(Boolean)
              .join(' · ')}
            // One supplement has nowhere to go; offline the list is read-only (2.6).
            handle={active.length > 1 ? online && !saving : undefined}
            onMove={(to) => move(i, to)}
            onEnd={() => void save(active.map((a) => a.id))}
            onMenu={() => setMenu(s.id)}
            onOpen={() => setForm(s)}
          />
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
                description={
                  <>
                    {doseText(s) && `${doseText(s)} · `}
                    <span className="supp-list__until">
                      {t('supp.stopped_until', {
                        date: stopDate(s.stoppedOn!, locale),
                      })}
                    </span>
                  </>
                }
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
      <Sheet
        open={menuAt >= 0}
        title={active[menuAt]?.name ?? ''}
        onClose={() => setMenu(null)}
        footer={
          <>
            {(
              [
                ['editor.step_up', -1],
                ['editor.step_down', 1],
              ] as const
            ).map(([label, dir]) => (
              <Button
                key={label}
                variant="plain"
                disabled={
                  saving ||
                  (dir < 0 ? menuAt <= 0 : menuAt >= active.length - 1)
                }
                onClick={() => {
                  setMenu(null);
                  void save(move(menuAt, menuAt + dir));
                }}
              >
                {t(label)}
              </Button>
            ))}
            <Button variant="plain" onClick={() => setMenu(null)}>
              {t('common.cancel')}
            </Button>
          </>
        }
      >
        {null}
      </Sheet>
      <AddSupplementSheet
        open={adding}
        {...barcodeWay}
        onClose={() => setAdding(false)}
        photo={ai.status?.recognition === 'ready'}
        onManual={(d) => {
          setAdding(false);
          setDraft(d);
          setForm('new');
        }}
      />
      {form && (
        <SupplementForm
          supplement={form === 'new' ? undefined : form}
          draft={form === 'new' ? draft : undefined}
          photo={ai.status?.recognition === 'ready'}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  );
}

type RowProps = {
  index: number;
  supplement: Supplement;
  description: string;
  /** The drag handle: enabled, disabled (offline), or none. */
  handle?: boolean;
  onMove: (to: number) => void;
  onEnd: () => void;
  onMenu: () => void;
  onOpen: () => void;
};

function ActiveRow({
  index,
  supplement,
  description,
  handle,
  onMove,
  onEnd,
  onMenu,
  onOpen,
}: RowProps) {
  const { t } = useT();
  const drag = useDragReorder({ index, onMove, onTap: onMenu, onEnd });
  return (
    <ListRow
      lead={
        handle !== undefined && (
          <button
            type="button"
            className={`list-row__lead supp-list__grip${drag.dragging ? ' supp-list__grip--dragging' : ''}`}
            aria-label={t('supp.move', { name: supplement.name })}
            aria-haspopup="dialog"
            disabled={!handle}
            {...drag.handle}
          >
            <GripVertical aria-hidden="true" />
          </button>
        )
      }
      description={description}
      onClick={onOpen}
    >
      {supplement.name}
    </ListRow>
  );
}
