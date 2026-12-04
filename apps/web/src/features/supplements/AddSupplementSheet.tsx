import { useEffect, useRef, useState } from 'react';
import { Pencil, ScanBarcode, ScanText } from 'lucide-react';
import { useT } from '../../i18n';
import { List, ListRow } from '../../ui/List/List';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { BarcodeConsentSheet } from '../../ui/BarcodeConsentSheet/BarcodeConsentSheet';
import { Sheet } from '../../ui/Sheet/Sheet';
import { DESKTOP_MEDIA } from '../../styles/breakpoints';
import type { SupplementDraft } from './SupplementForm';
import { SupplementBarcode } from './SupplementBarcode';
import { SupplementPhotoFlow } from './SupplementPhotoFlow';
import './SupplementPhotoFlow.css';

type Props = {
  open: boolean;
  onClose: () => void;
  /** Opens the form: blank, or filled from a label photo (4.3–4.8). */
  onManual: (draft?: SupplementDraft) => void;
  /** AI recognition is ready: the «By photo» row, on desktop the photo zone (AC-3.1). */
  photo?: boolean;
  /** The barcode row (3.6): `on` — lookups on, `ask` — consent first; none — no row. */
  barcode?: 'on' | 'ask';
  /** The consent sheet's answer (4.4). */
  onBarcodeConsent?: (enable: boolean) => void;
};

const hasFiles = (event: DragEvent) =>
  event.dataTransfer?.types.includes('Files') === true;

/** OCT-144 2.2 and D.2: how to add a supplement. */
export function AddSupplementSheet({
  open,
  onClose,
  onManual,
  photo = false,
  barcode: way,
  onBarcodeConsent,
}: Props) {
  const { t } = useT();
  const online = useOnline();
  // The photo flow: true starts at the hint (4.1), a file goes straight to reading.
  const [flow, setFlow] = useState<File | true | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const desktop = window.matchMedia?.(DESKTOP_MEDIA).matches === true;
  const zone = photo && desktop && online;
  // Barcode: the consent sheet (4.4) or the digits sheet (3.6).
  const [barcode, setBarcode] = useState<'consent' | 'digits' | null>(null);
  // D.2: on desktop the digits field sits in the dialog itself.
  const inline = way === 'on' && desktop && online;
  const found = (draft?: SupplementDraft) => {
    setBarcode(null);
    onManual(draft);
  };
  const toPhoto = photo
    ? () => {
        setBarcode(null);
        setFlow(true);
      }
    : undefined;

  // D.2: while «Add» is open, a dropped or pasted image is a label photo, not a meal photo
  // (the capture phase runs before the window-wide meal handlers).
  useEffect(() => {
    if (!open || flow || barcode || !zone) return;
    const stop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const drop = (event: DragEvent) => {
      stop(event);
      const file = event.dataTransfer?.files[0];
      if (file) setFlow(file); // not an image → prepareImage fails → 4.8
    };
    const paste = (event: ClipboardEvent) => {
      const file = Array.from(event.clipboardData?.files ?? []).find((f) =>
        f.type.startsWith('image/'),
      );
      if (!file) return;
      event.preventDefault();
      event.stopPropagation();
      setFlow(file);
    };
    const drag = ['dragenter', 'dragover', 'dragleave'] as const;
    drag.forEach((e) => window.addEventListener(e, stop, true));
    window.addEventListener('drop', drop, true);
    window.addEventListener('paste', paste, true);
    return () => {
      drag.forEach((e) => window.removeEventListener(e, stop, true));
      window.removeEventListener('drop', drop, true);
      window.removeEventListener('paste', paste, true);
    };
  }, [open, flow, barcode, zone]);

  return (
    <>
      <Sheet
        open={open && !flow && !barcode}
        onClose={onClose}
        title={t('supp.add_title')}
      >
        {inline && <SupplementBarcode onDone={found} onPhoto={toPhoto} />}
        {photo && desktop && (
          <button
            type="button"
            className="add-supp__drop"
            disabled={!online}
            onClick={() => input.current?.click()}
          >
            <ScanText aria-hidden="true" />
            <strong>{t('supp.drop')}</strong>
            {online ? t('supp.drop_sub') : t('supp.need_net')}
          </button>
        )}
        <List>
          {way && !inline && (
            <ListRow
              icon={<ScanBarcode aria-hidden="true" />}
              description={
                online ? t('supp.way_barcode_sub') : t('supp.need_net')
              }
              disabled={!online}
              chevron
              onClick={() => {
                if (online) setBarcode(way === 'on' ? 'digits' : 'consent');
              }}
            >
              {t('supp.way_barcode')}
            </ListRow>
          )}
          {photo && !desktop && (
            <ListRow
              icon={<ScanText aria-hidden="true" />}
              description={
                online ? t('supp.way_photo_sub') : t('supp.need_net')
              }
              disabled={!online}
              chevron
              onClick={() => {
                if (online) setFlow(true);
              }}
            >
              {t('supp.way_photo')}
            </ListRow>
          )}
          <ListRow
            icon={<Pencil aria-hidden="true" />}
            description={t('supp.way_manual_sub')}
            chevron
            onClick={() => onManual()}
          >
            {t('supp.way_manual')}
          </ListRow>
        </List>
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) setFlow(file);
          }}
        />
      </Sheet>
      <BarcodeConsentSheet
        open={open && barcode === 'consent'}
        onEnable={() => {
          onBarcodeConsent?.(true);
          setBarcode(desktop ? null : 'digits');
        }}
        onClose={() => {
          onBarcodeConsent?.(false);
          setBarcode(null);
        }}
      />
      {open && barcode === 'digits' && (
        <Sheet
          open
          onClose={() => {
            setBarcode(null);
            onClose();
          }}
          title={t('supp.bc_title')}
        >
          <SupplementBarcode onDone={found} onPhoto={toPhoto} />
        </Sheet>
      )}
      {open && flow && (
        <SupplementPhotoFlow
          file={flow === true ? undefined : flow}
          onDone={(draft) => {
            setFlow(null);
            onManual(draft);
          }}
          onClose={() => {
            setFlow(null);
            onClose();
          }}
        />
      )}
    </>
  );
}
