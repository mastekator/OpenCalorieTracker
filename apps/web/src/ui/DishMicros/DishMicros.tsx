import { Camera, Plus } from 'lucide-react';
import {
  isEstimate,
  MICRO_KEYS,
  microSign,
  type MicroKey,
  type Micros,
  type Units,
} from '@oct/shared';
import { Signed } from '../../features/micros/MicrosLine';
import { microNum, microUnit } from '../../features/micros/share';
import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { useWeight } from '../weightUnits';
import './DishMicros.css';

/** Sources with a «How it was counted» line; others show the list only (OCT-819). */
const SOURCES = ['food', 'barcode', 'recipe', 'ai', 'label', 'manual'] as const;

type Props = {
  /** The dish's micros at its current weight; a missing key is «no data». */
  micros?: Micros | null;
  /** The dish's source (a meal item's `source`). */
  source: string;
  /** The current weight as text, e.g. «250 g». */
  amount: string;
  /** For the grams of a composite dish's ingredients. */
  units?: Units;
  /** Opens «From the package» (ADR-0064 §6); none: the module's entry isn't offered here. */
  onPack?: () => void;
};

/** Sources whose micros the package may fill: barcode, label, typed by hand (OCT-920 §7). */
const PACK_SOURCES: readonly string[] = ['barcode', 'label', 'manual'];

/** «Dish» sheet with the micros module on: fiber and micronutrients for the current weight (ADR-0053 §8). */
export function DishMicros({ micros, source, amount, units, onPack }: Props) {
  const { t, locale } = useT();
  const w = useWeight(units);
  const value = (k: MicroKey, v: number, estimated: boolean) =>
    `${microNum(locale, v, estimated)}\u00a0${t(`micros.unit.${microUnit(k)}`)}`;
  const noData = (
    <span className="dish-micros__nodata">{t('micros.no_data')}</span>
  );
  const estimated = MICRO_KEYS.filter((k) => isEstimate(micros, k, source));
  // By the mark, not the source: a copy («history») or a drink keeps the estimate (ADR-0074 §4).
  const photo = estimated.length > 0 || source === 'ai';
  const src = photo ? 'ai' : SOURCES.find((s) => s === source);
  // From the package: one line when every known key is, a tag per value when only some are (ADR-0064 §2).
  const label = micros?.label ?? [];
  const allLabel =
    label.length > 0 &&
    MICRO_KEYS.every((k) => micros?.[k] === undefined || label.includes(k));
  // Any key missing: add; all eight known, some from the package: edit; all from elsewhere: none.
  const all = MICRO_KEYS.every((k) => micros?.[k] !== undefined);
  const pack =
    onPack && PACK_SOURCES.includes(source)
      ? !all
        ? 'add'
        : label.length
          ? 'edit'
          : undefined
      : undefined;
  // The model's fiber alone is no estimate of vitamins and minerals.
  const found = estimated.some((k) => k !== 'fiberG');
  // A value from the package: the ingredients no longer tell where the numbers come from.
  const items = label.length ? [] : (micros?.photo?.items ?? []);
  const ingredients = [...items].sort(
    (a, b) => Number(b.known) - Number(a.known) || b.grams - a.grams,
  );
  // The best covered nutrient's share; one without a share (the model's fiber) says nothing of it.
  const share = items.some((i) => !i.known)
    ? Math.max(0, ...Object.values(micros?.known ?? {}))
    : 0;
  const least = w.us ? 0.1 : 1;
  const weight = (g: number) =>
    w.show(g) < least / 2 ? `<${w.text(w.toG(least))}` : w.text(g);
  return (
    <section className="dish-micros">
      {src && (
        <p>
          {t(
            !found
              ? `micros.dish.src.${src}`
              : micros?.photo?.items?.length
                ? 'micros.dish.src_ingredients'
                : 'micros.dish.src_photo',
          )}
        </p>
      )}
      <h3 className="dish-micros__title">
        {t('micros.dish.title', { amount })}
      </h3>
      {allLabel && src !== 'label' && (
        <p>{t('micros.dish.micros_from_label')}</p>
      )}
      <dl className="dish-micros__kv">
        {MICRO_KEYS.map((k) => (
          <div key={k} className="dish-micros__row">
            <dt>
              {t(`micros.key.${k}`)}
              {k === 'sodiumMg' && estimated.includes(k) && (
                <small className="dish-micros__note">
                  {t('micros.dish.no_salt')}
                </small>
              )}
            </dt>
            <dd>
              {micros?.[k] === undefined ? (
                noData
              ) : (
                // Part of the dish has no data: a lower bound (ADR-0063 §1).
                <Signed
                  sign={microSign(
                    k,
                    estimated.includes(k),
                    micros.known?.[k] !== undefined,
                  )}
                >
                  {value(k, micros[k], estimated.includes(k))}
                </Signed>
              )}
              {!allLabel && label.includes(k) && (
                <>
                  {' '}
                  <span className="dish-micros__tag">
                    {t('micros.dish.tag_label')}
                  </span>
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {ingredients.length > 0 && (
        <div className="dish-micros__from">
          <h4>{t('micros.dish.from')}</h4>
          <ul role="list">
            {ingredients.map((i, n) => (
              <li key={n} data-out={!i.known || undefined}>
                <span>{i.name}</span>
                <span>
                  {weight(i.grams)}
                  {!i.known && (
                    <>
                      {'\u00a0· '}
                      <i>{t('micros.dish.not_counted')}</i>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {share > 0 && (
            <p>
              {t('micros.dish.share', {
                // Never «100 %» while something is not counted.
                percent: new Intl.NumberFormat(locale, {
                  style: 'percent',
                }).format(Math.min(share, 0.99)),
              })}
            </p>
          )}
        </div>
      )}
      {photo && !found && !allLabel && <p>{t('micros.dish.photo_none')}</p>}
      {pack && (
        <Button variant="plain" small onClick={onPack}>
          {pack === 'add' ? (
            <Plus aria-hidden="true" />
          ) : (
            <Camera aria-hidden="true" />
          )}
          {t(
            pack === 'add'
              ? 'micros.dish.add_from_pack'
              : 'micros.dish.edit_from_pack',
          )}
        </Button>
      )}
    </section>
  );
}
