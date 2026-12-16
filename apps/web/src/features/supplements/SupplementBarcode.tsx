import { useEffect, useRef, useState } from 'react';
import { CloudOff, SearchX } from 'lucide-react';
import {
  barcodeLookupSchema,
  normalizeGtin,
  parseServing,
  type Product,
} from '@oct/shared';
import { api, ApiError, isDemoOff } from '../../api/client';
import { useDb, useIntegrations, useSettings } from '../../data/DataContext';
import { flush, patchSettings } from '../../data/outbox';
import type { BarcodeResult } from '../../data/products';
import { useT } from '../../i18n';
import { BarcodeField } from '../../ui/BarcodeField/BarcodeField';
import { Button } from '../../ui/Button/Button';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import type { SupplementDraft } from './SupplementForm';

/**
 * GET /api/barcodes/:code, only the number leaves (AC-3.8). Not `lookupProduct`: that keeps
 * the product on the device, and a supplement would turn up in the food search.
 */
export async function lookupSupplement(
  code: string,
  signal?: AbortSignal,
): Promise<BarcodeResult> {
  try {
    return await api(`/api/barcodes/${code}`, barcodeLookupSchema, { signal });
  } catch (err) {
    // The demo's sheet says it; BarcodeField shows no answer of its own.
    if (!(err instanceof ApiError) || isDemoOff(err)) throw err;
    return {
      product: null,
      from: null,
      off: err.status === 0 ? 'offline' : 'down',
    };
  }
}

/**
 * The barcode row of «Add» (OCT-144 3.6): none when the admin forbade lookups or the user
 * answered «Not now»; `ask` while the user never decided.
 */
/** `open`: the «Add» sheet is open; the admin's switch is asked only then. */
export function useBarcodeWay(open: boolean) {
  const db = useDb();
  const settings = useSettings();
  const blocked = useIntegrations(open)?.barcode.blocked ?? false;
  const barcode =
    !settings || blocked
      ? undefined
      : settings.offEnabled
        ? ('on' as const)
        : settings.offHintAt
          ? undefined
          : ('ask' as const);
  const onBarcodeConsent = (enable: boolean) => {
    const offHintAt = new Date().toISOString();
    void patchSettings(
      db,
      enable ? { offEnabled: true, offHintAt } : { offHintAt },
    )
      // The server looks up only once the switch got there.
      .then(() => (enable ? flush(db) : undefined))
      .catch(() => {});
  };
  return { barcode, onBarcodeConsent };
}

/** OCT-144 3.3: what the database has, nothing guessed; the dose from the serving text. */
export function productDraft(p: Product): SupplementDraft {
  const brand = p.brand?.trim();
  const own = p.name?.trim();
  const name =
    brand && own && !own.toLowerCase().includes(brand.toLowerCase())
      ? `${brand} ${own}`
      : own || brand;
  const dose = p.servingText ? parseServing(p.servingText) : null;
  return {
    mode: 'barcode',
    name: name ? name.slice(0, 80) : null,
    doseAmount: dose?.amount ?? null,
    doseUnit: dose?.unit ?? null,
  };
}

type Props = {
  /** Found: the filled form (3.3); no draft: a blank one. */
  onDone: (draft?: SupplementDraft) => void;
  /** «Take a photo» after a miss. */
  onPhoto?: () => void;
  lookup?: (code: string, signal?: AbortSignal) => Promise<BarcodeResult>;
};

/** OCT-144 3.4–3.6 and D.2: barcode digits → the form; a miss offers the other ways. */
export function SupplementBarcode({
  onDone,
  onPhoto,
  lookup = lookupSupplement,
}: Props) {
  const { t } = useT();
  const [value, setValue] = useState('');
  const [miss, setMiss] = useState<BarcodeResult>();
  const [retrying, setRetrying] = useState(false);
  // The code in the field now; '' once this screen is gone.
  const current = useRef('');
  current.current = normalizeGtin(value) ?? '';
  useEffect(() => () => void (current.current = ''), []);

  const answer = (r: BarcodeResult) => {
    // OCT-1041: the typed code is saved with the supplement.
    if (r.product)
      onDone({ ...productDraft(r.product), barcode: current.current });
    else setMiss(r);
  };
  const retry = async () => {
    const code = normalizeGtin(value);
    if (!code) return;
    setRetrying(true);
    const r = await lookup(code).catch(() => miss!);
    setRetrying(false);
    // Digits changed or the screen closed meanwhile: the answer is stale.
    if (current.current === code) answer(r);
  };

  const down = miss?.off === 'down' || miss?.off === 'offline';
  const body =
    miss?.off === 'offline'
      ? t('supp.need_net')
      : down
        ? t('supp.bc_down_retry')
        : miss?.off === 'disabled' || miss?.off === 'blocked'
          ? t(`manual_dish.barcode.off_${miss.off}`)
          : normalizeGtin(value);

  return (
    <div className="supp-barcode">
      <BarcodeField
        quiet
        value={value}
        onChange={(v) => {
          setValue(v);
          setMiss(undefined);
        }}
        lookup={lookup}
        onResult={answer}
      />
      {miss && (
        <ScreenState
          icon={down ? <CloudOff /> : <SearchX />}
          tone={down ? 'warning' : 'neutral'}
          role="status"
          title={t(down ? 'supp.bc_down' : 'supp.bc_not_found')}
          action={
            <>
              {onPhoto && (
                <Button onClick={onPhoto}>{t('supp.way_snap')}</Button>
              )}
              <Button
                variant={onPhoto ? 'tonal' : 'primary'}
                // the typed code goes to the form
                onClick={() =>
                  current.current
                    ? onDone({ mode: 'code', barcode: current.current })
                    : onDone()
                }
              >
                {t('supp.way_manual')}
              </Button>
              {down && (
                <Button
                  variant="plain"
                  loading={retrying}
                  onClick={() => void retry()}
                >
                  {t('common.retry')}
                </Button>
              )}
            </>
          }
        >
          {body}
        </ScreenState>
      )}
    </div>
  );
}
