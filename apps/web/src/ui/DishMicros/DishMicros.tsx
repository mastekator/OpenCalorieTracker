import { MICRO_KEYS, type MicroKey, type Micros } from '@oct/shared';
import { Spoken } from '../../features/micros/MicrosLine';
import { microNum, microUnit } from '../../features/micros/share';
import { useT } from '../../i18n';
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
};

/** «Dish» sheet with the micros module on: fiber and micronutrients for the current weight (ADR-0053 §8). */
export function DishMicros({ micros, source, amount }: Props) {
  const { t, locale } = useT();
  const value = (k: MicroKey, v: number) =>
    `${microNum(locale, v)}\u00a0${t(`micros.unit.${microUnit(k)}`)}`;
  const noData = (
    <span className="dish-micros__nodata">{t('micros.no_data')}</span>
  );
  const src = SOURCES.find((s) => s === source);
  const fiber = micros?.fiberG;
  // From the package: one line when every known key is, a tag per value when only some are (ADR-0064 §2).
  const label = micros?.label ?? [];
  const allLabel =
    label.length > 0 &&
    MICRO_KEYS.every((k) => micros?.[k] === undefined || label.includes(k));
  return (
    <section className="dish-micros">
      {src && <p>{t(`micros.dish.src.${src}`)}</p>}
      {src === 'ai' ? (
        <>
          <dl className="dish-micros__kv">
            <dt>{t('micros.key.fiberG')}</dt>
            <dd>
              {fiber === undefined ? (
                noData
              ) : (
                <>
                  ≈{'\u00a0'}
                  {value('fiberG', fiber)}{' '}
                  <span className="dish-micros__tag">
                    {t('micros.dish.ai_estimate')}
                  </span>
                </>
              )}
            </dd>
            <dt>{t('micros.dish.micros')}</dt>
            <dd>{noData}</dd>
          </dl>
          <p>{t('micros.dish.photo_hint')}</p>
        </>
      ) : (
        <>
          <h3 className="dish-micros__title">
            {t('micros.dish.title', { amount })}
          </h3>
          {allLabel && src !== 'label' && (
            <p>{t('micros.dish.micros_from_label')}</p>
          )}
          <dl className="dish-micros__kv">
            {MICRO_KEYS.map((k) => (
              <div key={k} className="dish-micros__row">
                <dt>{t(`micros.key.${k}`)}</dt>
                <dd>
                  {micros?.[k] === undefined ? (
                    noData
                  ) : micros.known?.[k] === undefined ? (
                    value(k, micros[k])
                  ) : (
                    // Part of the recipe has no data: a lower bound (ADR-0063 §1).
                    <Spoken
                      shown={`≥\u00a0${value(k, micros[k])}`}
                      spoken={t('micros.at_least', {
                        pct: value(k, micros[k]),
                      })}
                    />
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
        </>
      )}
    </section>
  );
}
