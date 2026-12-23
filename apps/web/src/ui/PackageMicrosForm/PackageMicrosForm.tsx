import { Fragment, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Camera, CircleCheck } from 'lucide-react';
import {
  MICRO_KEYS,
  IU_PER_MCG_D,
  MICRO_MAX_100,
  SALT_PER_SODIUM,
  type MicroKey,
  type Micros,
} from '@oct/shared';
import {
  packPer100,
  type Pack100,
  type PackUnit,
} from '../../features/micros/pack';
import { microNum, microUnit } from '../../features/micros/share';
import type { AiLimitKey } from '../../api/client';
import type { PackResult } from '../../features/micros/usePackRead';
import { useT } from '../../i18n';
import { Banner } from '../Banner/Banner';
import { Button } from '../Button/Button';
import { FormRow, InlineNumber } from '../FormList/FormList';
import { List } from '../List/List';
import { useOnline } from '../OfflineBar/OfflineBar';
import { Segment } from '../Segment/Segment';
import { Sheet } from '../Sheet/Sheet';
import '../DishMicros/DishMicros.css';
import './PackageMicrosForm.css';

type Basis = '100' | 'serving';
/** The keys with a second unit: sodium as salt, vitamin D in IU. */
type Alt = { sodiumMg?: 'salt'; vitDMcg?: 'iu' };

type Props = {
  /** «Name · amount» of the entry. */
  product: string;
  unit: 'g' | 'ml';
  /** The entry's weight: the serving by default. */
  grams: number;
  /** The entry's micros at `grams`, shown as «now …» under each name. */
  micros?: Micros | null;
  /** The dish has a barcode: the values are remembered for it (OCT-1088). */
  barcode?: boolean;
  /** Reads a photo of the table; none: no AI with photos, no button. */
  read?: (file: File) => Promise<PackResult>;
  /** The filled fields per 100 g/ml in the module's units; never empty. */
  onSave: (per100: Pack100) => void;
  /** «Back» and an empty «Save»: nothing changes. */
  onBack: () => void;
};

const SALT_MG = 1000 / SALT_PER_SODIUM; // mg of sodium in 1 g of salt
const IU_MCG = 1 / IU_PER_MCG_D;

/** «From the package» (ADR-0064 §6): the printed table typed or read from a photo, a step of the «Dish» sheet. */
export function PackageMicrosForm({
  product,
  unit,
  grams,
  micros,
  barcode,
  read,
  onSave,
  onBack,
}: Props) {
  const { t, locale } = useT();
  const online = useOnline();
  const [basis, setBasis] = useState<Basis>('100');
  const [serving, setServing] = useState<number | null>(grams);
  const [vals, setVals] = useState<Partial<Record<MicroKey, number | null>>>(
    {},
  );
  const [alt, setAlt] = useState<Alt>({});
  const [readKeys, setReadKeys] = useState<MicroKey[]>([]);
  const [state, setState] = useState<'idle' | 'reading' | 'read' | 'failed'>(
    'idle',
  );
  const [limit, setLimit] = useState<AiLimitKey>();
  const fileRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const unitOf = (k: MicroKey): PackUnit =>
    (k === 'sodiumMg' && alt.sodiumMg) ||
    (k === 'vitDMcg' && alt.vitDMcg) ||
    microUnit(k);
  const unitText = (u: PackUnit) =>
    u === 'salt'
      ? t('micros.pack.unit_salt')
      : u === 'iu'
        ? t('micros.pack.unit_iu')
        : t(`micros.unit.${u}`);
  const amount = (k: MicroKey, v: number, u: PackUnit = microUnit(k)) =>
    `${microNum(locale, v)}\u00a0${unitText(u)}`;
  const base = basis === '100' ? 100 : serving;
  const baseText =
    basis === '100'
      ? `100\u00a0${t(`fridge.unit.${unit}`)}`
      : `${microNum(locale, serving ?? 0)}\u00a0${t(`fridge.unit.${unit}`)}`;

  // Per 100 in the module's units, or the field's error (AC-B.7).
  const per100: Pack100 = {};
  const errors: Partial<Record<MicroKey | 'serving', string>> = {};
  const filled = MICRO_KEYS.filter((k) => vals[k] != null);
  if (filled.length && !base) errors.serving = t('micros.pack.serving_err');
  for (const k of filled) {
    if (!base) break;
    const v = packPer100(k, vals[k]!, unitOf(k), base);
    if (v !== undefined) per100[k] = v;
    else {
      const u = unitOf(k);
      const max = (MICRO_MAX_100[k] * base) / 100;
      errors[k] = t('micros.pack.too_much', {
        name: t(`micros.key.${k}`),
        basis: baseText,
        max: amount(
          k,
          u === 'salt' ? max / SALT_MG : u === 'iu' ? max / IU_MCG : max,
          u,
        ),
      });
    }
  }

  const save = () => {
    if (Object.keys(errors).length)
      return bodyRef.current
        ?.querySelector<HTMLInputElement>('[aria-invalid="true"]')
        ?.focus();
    if (filled.length) onSave(per100);
    else onBack();
  };

  const onFile = async (file: File | undefined) => {
    if (!file || !read) return;
    setState('reading');
    const r = await read(file);
    if (r === undefined) return setState('idle');
    if (!r || 'limit' in r) {
      flushSync(() => {
        setLimit(r?.limit);
        setState('failed');
      });
      // No scroll: the banner above says why it was not read.
      return bodyRef.current
        ?.querySelector<HTMLInputElement>('input:not([type=file])')
        ?.focus({ preventScroll: true });
    }
    const keys = MICRO_KEYS.filter((k) => r.micros[k] !== undefined);
    // The read keys only; what was typed by hand stays (OCT-920 §7).
    setBasis('serving');
    setServing(r.grams);
    setAlt((a) => ({
      ...(!keys.includes('sodiumMg') && { sodiumMg: a.sodiumMg }),
      ...(!keys.includes('vitDMcg') && { vitDMcg: a.vitDMcg }),
    }));
    setVals((v) => ({
      ...v,
      ...Object.fromEntries(keys.map((k) => [k, round2(r.micros[k]!)])),
    }));
    setReadKeys(keys);
    setState('read');
  };

  const reading = state === 'reading';
  return (
    <Sheet
      open
      onClose={onBack}
      title={t('micros.pack.title')}
      back={{ label: t('micros.pack.back'), onClick: onBack }}
      footer={<Button onClick={save}>{t('micros.pack.save')}</Button>}
    >
      <div className="pack-form" ref={bodyRef}>
        <p className="pack-form__product">{product}</p>
        {read && (
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            data-testid="pack-photo"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void onFile(file);
            }}
          />
        )}
        {read && state === 'failed' && (
          <Banner tone="warning" title={limit && t(limit)}>
            {t('micros.pack.unreadable')}
          </Banner>
        )}
        {read &&
          (reading ? (
            <p className="pack-form__reading" role="status">
              {t('micros.pack.reading')}
            </p>
          ) : (
            <div className="pack-form__shoot">
              <Button
                variant={state === 'idle' ? 'tonal' : 'plain'}
                disabled={!online}
                onClick={() => fileRef.current?.click()}
              >
                <Camera aria-hidden="true" />
                {t(
                  state === 'idle'
                    ? 'micros.pack.shoot'
                    : 'micros.pack.shoot_again',
                )}
              </Button>
              {!online && (
                <p className="pack-form__hint">{t('micros.pack.offline')}</p>
              )}
            </div>
          ))}
        {state === 'read' && (
          <Banner icon={<CircleCheck aria-hidden="true" />}>
            {t('micros.pack.read', { n: readKeys.length })}
          </Banner>
        )}
        <List
          footer={
            t('micros.pack.hint') +
            (barcode ? ` ${t('micros.pack.remember')}` : '')
          }
        >
          <FormRow label={t('micros.pack.basis')} stacked>
            <Segment<Basis>
              label={t('micros.pack.basis')}
              options={[
                {
                  value: '100',
                  label: t('micros.pack.per100', {
                    unit: t(`fridge.unit.${unit}`),
                  }),
                },
                { value: 'serving', label: t('micros.pack.per_serving') },
              ]}
              value={basis}
              onChange={setBasis}
              disabled={reading}
            />
          </FormRow>
          {basis === 'serving' && (
            <FormRow
              label={t('micros.pack.serving')}
              description={
                errors.serving && (
                  <span className="pack-form__err" role="alert">
                    {errors.serving}
                  </span>
                )
              }
            >
              <InlineNumber
                label={t('micros.pack.serving')}
                value={serving}
                onChange={setServing}
                unit={t(`fridge.unit.${unit}`)}
                unitAlways
                error={!!errors.serving}
                readOnly={reading}
              />
            </FormRow>
          )}
          {MICRO_KEYS.map((k) => {
            const u = unitOf(k);
            const name =
              u === 'salt'
                ? t('micros.pack.sodium_salt')
                : t(`micros.key.${k}`);
            const v = vals[k];
            const now = micros?.[k];
            // The typed value in the module's unit, under a switched one.
            const conv =
              v != null && (u === 'salt' || u === 'iu')
                ? t(
                    u === 'salt'
                      ? 'micros.pack.from_salt'
                      : 'micros.pack.from_iu',
                    {
                      value: amount(k, u === 'salt' ? v * SALT_MG : v * IU_MCG),
                    },
                  )
                : undefined;
            const switchable = k === 'sodiumMg' || k === 'vitDMcg';
            return (
              <Fragment key={k}>
                <FormRow
                  label={
                    <>
                      {name}
                      {readKeys.includes(k) && v != null && (
                        <>
                          {' '}
                          <span className="dish-micros__tag">
                            {t('micros.dish.tag_label')}
                          </span>
                        </>
                      )}
                    </>
                  }
                  description={
                    (now !== undefined || conv) && (
                      <>
                        {now !== undefined && (
                          <span>
                            {t('micros.pack.now', { value: amount(k, now) })}
                          </span>
                        )}
                        {conv && <span role="status">{conv}</span>}
                      </>
                    )
                  }
                >
                  <span className="pack-form__value">
                    <InlineNumber
                      label={`${name}, ${unitText(u)}, ${basis === '100' ? t('micros.pack.per100', { unit: t(`fridge.unit.${unit}`) }) : t('micros.pack.per_serving')}`}
                      value={v ?? null}
                      onChange={(n) => setVals((was) => ({ ...was, [k]: n }))}
                      decimals={2}
                      minDecimals={0}
                      placeholder="—"
                      error={!!errors[k]}
                      readOnly={reading}
                    />
                    {/* One unit column for text and switch, so all fields line up (OCT-1118). */}
                    {switchable ? (
                      <Button
                        variant="plain"
                        small
                        aria-label={t('micros.pack.unit_change', {
                          unit: unitText(u),
                        })}
                        disabled={reading}
                        onClick={(e) => {
                          // Inside the row's <label>: the tap must not reach the field.
                          e.preventDefault();
                          setAlt((a) =>
                            k === 'sodiumMg'
                              ? {
                                  ...a,
                                  sodiumMg: a.sodiumMg ? undefined : 'salt',
                                }
                              : { ...a, vitDMcg: a.vitDMcg ? undefined : 'iu' },
                          );
                        }}
                      >
                        {unitText(u)}
                      </Button>
                    ) : (
                      <span className="pack-form__unit" aria-hidden="true">
                        {unitText(u)}
                      </span>
                    )}
                  </span>
                </FormRow>
                {errors[k] && (
                  <li className="list__item pack-form__err-row">
                    <p className="pack-form__err" role="alert">
                      {errors[k]}
                    </p>
                  </li>
                )}
              </Fragment>
            );
          })}
        </List>
      </div>
    </Sheet>
  );
}

const round2 = (v: number) => Math.round(v * 100) / 100;
