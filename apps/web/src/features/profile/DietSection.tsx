import { useId } from 'react';
import {
  DIET_AVOIDS,
  DIET_CUSTOM_MAX,
  DIET_TYPES,
  type Diet,
} from '@oct/shared';
import { useT } from '../../i18n';
import { ChoiceChips } from '../../ui/ChoiceChips/ChoiceChips';
import { FormRow } from '../../ui/FormList/FormList';
import { List } from '../../ui/List/List';
import { SEP } from '../../i18n/translate';

// The counter shows from here (OCT-150 P.4).
const COUNT_FROM = 80;

type Props = {
  value: Diet;
  onChange: (value: Diet) => void;
  /** The note says what AI does with them and what it is sent (AC-1.6, OCT-1235 AC-E.4). */
  aiEnabled: boolean;
};

/** «Dietary restrictions», the last group of the profile (OCT-150 §1). Disabled by the form's fieldset offline. */
export function DietSection({ value, onChange, aiEnabled }: Props) {
  const { t } = useT();
  const id = useId();
  const custom = value.custom ?? '';
  const typeHint =
    value.type !== 'none' && t(`profile.diet.hints.${value.type}`);
  return (
    <List
      title={t('profile.diet.title')}
      footer={
        aiEnabled
          ? `${t('profile.diet.hint')} ${t('profile.diet.hint_ai')}`
          : t('profile.diet.hint_no_ai')
      }
    >
      <FormRow
        label={<span id={`${id}-type`}>{t('profile.diet.type')}</span>}
        stacked
      >
        <ChoiceChips
          labelledBy={`${id}-type`}
          describedBy={typeHint ? `${id}-type-hint` : undefined}
          options={DIET_TYPES.map((v) => ({
            value: v,
            label: t(`profile.diet.types.${v}`),
          }))}
          value={value.type}
          onChange={(type) => onChange({ ...value, type })}
        />
        {typeHint && (
          <span id={`${id}-type-hint`} className="profile__diet-note">
            {typeHint}
          </span>
        )}
      </FormRow>
      <FormRow
        label={
          <span id={`${id}-extra`}>
            {t('profile.diet.extra')}
            {'\u00a0'}
            <span className="profile__diet-muted">
              {SEP}
              {t('profile.diet.extra_note')}
            </span>
          </span>
        }
        stacked
      >
        <ChoiceChips
          multiple
          labelledBy={`${id}-extra`}
          options={DIET_AVOIDS.map((v) => ({
            value: v,
            label: t(`profile.diet.avoids.${v}`),
          }))}
          value={value.avoid}
          onChange={(avoid) => onChange({ ...value, avoid })}
        />
      </FormRow>
      <FormRow label={t('profile.diet.custom')} stacked>
        <textarea
          className="profile__diet-custom"
          aria-label={t('profile.diet.custom_a11y')}
          aria-describedby={
            custom.length >= COUNT_FROM ? `${id}-count` : undefined
          }
          placeholder={t('profile.diet.placeholder')}
          value={custom}
          maxLength={DIET_CUSTOM_MAX}
          rows={1}
          onChange={(e) => onChange({ ...value, custom: e.target.value })}
        />
        {custom.length >= COUNT_FROM && (
          <span
            id={`${id}-count`}
            className="profile__diet-count"
            aria-live="polite"
          >
            {t('profile.diet.counter', { n: custom.length })}
          </span>
        )}
      </FormRow>
    </List>
  );
}

/** Same restrictions as saved: order of `avoid` and edge spaces of `custom` don't count. */
export function sameDiet(a: Diet, b: Diet) {
  const norm = (d: Diet) =>
    JSON.stringify([
      d.type,
      DIET_AVOIDS.filter((x) => d.avoid.includes(x)),
      d.custom?.trim() || null,
    ]);
  return norm(a) === norm(b);
}
