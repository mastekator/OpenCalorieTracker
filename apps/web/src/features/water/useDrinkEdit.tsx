import { useEffect, useState } from 'react';
import type { DrinkEntry, Units } from '@oct/shared';
import {
  useAiStatus,
  useDb,
  useMealStatus,
  useSettings,
} from '../../data/DataContext';
import {
  deleteDrinkEntry,
  drinkEntryEditable,
  editDrinkEntry,
} from '../../data/outbox';
import { useT } from '../../i18n';
import { NATIVE } from '../../native/flag';
import { usePackRead } from '../micros/usePackRead';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { useToday } from '../diary/useToday';
import { useUndoDelete } from '../diary/undoDelete';
import { DrinkEntrySheet } from './DrinkEntrySheet';
import { useDrinkTiles } from './drinkTiles';

/** The drink entry edit sheet (ADR-0051 §5): `open` an entry, render `sheet` once per screen. */
export function useDrinkEdit(units: Units) {
  const db = useDb();
  const { t } = useT();
  const today = useToday();
  const tiles = useDrinkTiles(today);
  const online = useOnline();
  const { hide } = useUndoDelete();
  const [entry, setEntry] = useState<DrinkEntry | null>(null);
  const [editable, setEditable] = useState(true);
  const clientId = entry?.clientId;
  const microsOn = useSettings()?.microsEnabled;
  // The cached status only: a request of its own on Today's mount is one too many.
  const vision = useAiStatus(false).status?.recognition === 'ready';
  const packRead = usePackRead();
  const status = useMealStatus(`drink:${clientId}`);
  // Again on online/offline: the fields come alive with the network (AC-1.9).
  useEffect(() => {
    if (!clientId) return;
    let live = true;
    void drinkEntryEditable(db, clientId).then((v) => live && setEditable(v));
    return () => {
      live = false;
    };
  }, [db, clientId, online]);

  const sheet = (
    <DrinkEntrySheet
      entry={entry}
      tiles={tiles ?? []}
      units={units}
      today={today}
      locked={!editable}
      // The background runner may have sent it: no edit, but a delete can wait in the queue.
      deletable={NATIVE && status === 'pending'}
      onSave={(patch) => editDrinkEntry(db, entry!.clientId, patch)}
      onDelete={() => {
        const id = entry!.clientId;
        setEntry(null);
        hide(id, t('water.deleted'), () => deleteDrinkEntry(db, id));
      }}
      onClose={() => setEntry(null)}
      packMicros={
        microsOn ? { read: vision ? packRead : undefined } : undefined
      }
    />
  );
  const open = (e: DrinkEntry) => {
    // Until the queue is read: a sent entry offline stays locked rather than flash editable.
    setEditable(navigator.onLine);
    setEntry(e);
  };
  return { open, sheet };
}
