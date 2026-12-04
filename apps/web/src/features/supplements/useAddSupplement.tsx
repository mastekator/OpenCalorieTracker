import { useState } from 'react';
import type { Supplement } from '@oct/shared';
import { useAiStatus } from '../../data/DataContext';
import { AddSupplementSheet } from './AddSupplementSheet';
import { useBarcodeWay } from './SupplementBarcode';
import { SupplementForm, type SupplementDraft } from './SupplementForm';

/** The «Add» sheet and the form, shared by Today and My list so a new way to add lands on both. */
export function useAddSupplement() {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<Supplement | 'new' | null>(null);
  const [draft, setDraft] = useState<SupplementDraft>();
  const ai = useAiStatus(adding);
  const barcodeWay = useBarcodeWay(adding);
  const photo = ai.status?.recognition === 'ready';
  return {
    add: () => setAdding(true),
    edit: (s: Supplement) => setForm(s),
    sheets: (
      <>
        <AddSupplementSheet
          open={adding}
          {...barcodeWay}
          onClose={() => setAdding(false)}
          photo={photo}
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
            photo={photo}
            onClose={() => setForm(null)}
          />
        )}
      </>
    ),
  };
}
