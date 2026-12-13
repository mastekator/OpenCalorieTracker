import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  Pencil,
  ScanBarcode,
  ScanText,
} from 'lucide-react';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { List, ListRow } from '../../ui/List/List';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { BarcodeConsentSheet } from '../../ui/BarcodeConsentSheet/BarcodeConsentSheet';
import { Sheet } from '../../ui/Sheet/Sheet';
import { DESKTOP_MEDIA } from '../../styles/breakpoints';
import type { SupplementDraft } from './SupplementForm';
import { SupplementBarcode } from './SupplementBarcode';
import { SupplementPhotoFlow, type Step } from './SupplementPhotoFlow';
import './SupplementPhotoFlow.css';

type Props = {
  open: boolean;
  onClose: () => void;
  /** Opens the form: blank, or filled from a photo or the barcode digits. */
  onManual: (draft?: SupplementDraft) => void;
  /** AI recognition is ready: the photo reads the label too (AC-3.1). */
  photo?: boolean;
  /** Barcode lookups (3.6): `on`, `ask` — consent first; none — off. */
  barcode?: 'on' | 'ask';
  /** The consent sheet's answer (4.4). */
  onBarcodeConsent?: (enable: boolean) => void;
};

const hasFiles = (event: DragEvent) =>
  event.dataTransfer?.types.includes('Files') === true;

/** OCT-144 2.2 and OCT-929: «Take a photo» (barcode + label) and «Enter manually». */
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
  const [file, setFile] = useState<File | null>(null);
  // OCT-1041: the miss the digits were opened from — «Back» shows it again, the photo is not resent.
  const [miss, setMiss] = useState<{ file: File; step: Step } | null>(null);
  const [resume, setResume] = useState<Step>();
  // Barcode: the consent sheet (4.4) before a photo or the digits, or the digits sheet (3.6).
  const [barcode, setBarcode] = useState<
    'consent-photo' | 'consent-digits' | 'digits' | null
  >(null);
  // Outside the sheets: a closed Sheet unmounts its children, and «Take a photo» on the digits
  // screen opens the picker after the «Add» sheet is gone.
  const input = useRef<HTMLInputElement>(null);
  const desktop = window.matchMedia?.(DESKTOP_MEDIA).matches === true;
  // OCT-929: the row is there when the photo can tell something: the label (AI) or the barcode.
  const snap = photo || !!way;
  const zone = snap && desktop && online;
  const found = (draft?: SupplementDraft) => {
    setBarcode(null);
    setMiss(null);
    onManual(draft);
  };
  // Without AI the photo only looks the barcode up, so consent comes first (OCT-929).
  const takePhoto = () => {
    setMiss(null);
    if (!photo && way === 'ask') return setBarcode('consent-photo');
    setBarcode(null);
    input.current?.click();
  };
  const toDigits = () =>
    setBarcode(way === 'ask' ? 'consent-digits' : 'digits');

  // D.2: while «Add» is open, a dropped or pasted image is a supplement photo, not a meal photo
  // (the capture phase runs before the window-wide meal handlers).
  useEffect(() => {
    if (!open || file || barcode || !zone) return;
    const stop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const drop = (event: DragEvent) => {
      stop(event);
      const f = event.dataTransfer?.files[0];
      if (f) setFile(f); // not an image → prepareImage fails → 4.8
    };
    const paste = (event: ClipboardEvent) => {
      const f = Array.from(event.clipboardData?.files ?? []).find((x) =>
        x.type.startsWith('image/'),
      );
      if (!f) return;
      event.preventDefault();
      event.stopPropagation();
      setFile(f);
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
  }, [open, file, barcode, zone]);

  const snapSub = !online
    ? t('supp.need_net')
    : photo && way === 'on'
      ? t('supp.way_snap_sub')
      : photo
        ? t('supp.way_photo_sub')
        : t('supp.way_snap_sub_bc');

  return (
    <>
      <Sheet
        open={open && !file && !barcode}
        onClose={onClose}
        title={t('supp.add_title')}
      >
        {snap && desktop && (
          <div className="add-supp__desk">
            <button
              type="button"
              className="add-supp__drop"
              disabled={!online}
              onClick={takePhoto}
            >
              <ScanText aria-hidden="true" />
              <strong>{t('supp.drop')}</strong>
              {online ? t('supp.drop_sub') : t('supp.need_net')}
            </button>
            {way && online && (
              <Button
                variant="plain"
                small
                onClick={() => {
                  setMiss(null);
                  toDigits();
                }}
              >
                <ScanBarcode aria-hidden="true" />
                {t('supp.bc_enter')}
              </Button>
            )}
          </div>
        )}
        <List>
          {snap && !desktop && (
            <ListRow
              icon={<Camera aria-hidden="true" />}
              description={snapSub}
              disabled={!online}
              chevron
              onClick={() => {
                if (online) takePhoto();
              }}
            >
              {t('supp.way_snap')}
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
      </Sheet>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const f = event.target.files?.[0];
          event.target.value = '';
          if (f) setFile(f);
        }}
      />
      <BarcodeConsentSheet
        open={
          open && (barcode === 'consent-photo' || barcode === 'consent-digits')
        }
        onEnable={() => {
          onBarcodeConsent?.(true);
          if (barcode === 'consent-digits') return setBarcode('digits');
          setBarcode(null);
          input.current?.click();
        }}
        onClose={() => {
          onBarcodeConsent?.(false);
          setBarcode(null);
          setMiss(null);
        }}
      />
      {open && barcode === 'digits' && (
        <Sheet
          open
          onClose={() => {
            setBarcode(null);
            setMiss(null);
            onClose();
          }}
          title={t('supp.bc_title')}
          action={
            miss
              ? {
                  label: t('supp.bc_back'),
                  icon: ChevronLeft,
                  onClick: () => {
                    setBarcode(null);
                    setResume(miss.step);
                    setFile(miss.file);
                    setMiss(null);
                  },
                }
              : undefined
          }
        >
          <SupplementBarcode
            onDone={found}
            onPhoto={snap ? takePhoto : undefined}
          />
        </Sheet>
      )}
      {open && file && (
        <SupplementPhotoFlow
          file={file}
          ai={photo}
          resume={resume}
          onDone={(draft) => {
            setFile(null);
            setResume(undefined);
            onManual(draft);
          }}
          onDigits={
            way
              ? (step) => {
                  setMiss({ file, step });
                  setFile(null);
                  setResume(undefined);
                  toDigits();
                }
              : undefined
          }
          onClose={() => {
            setFile(null);
            setResume(undefined);
            onClose();
          }}
        />
      )}
    </>
  );
}
