import {
  IDEA_KCAL_CAP,
  IDEA_WISH_MAX,
  type IdeaRemaining,
  type MealIdeasRequest,
  type MealType,
  type Ranked,
} from '@oct/shared';
import { useId, useState, type ReactNode } from 'react';
import { useT } from '../../i18n';
import { useDesktop } from '../../styles/breakpoints';
import { Badge } from '../../ui/Badge/Badge';
import { Button } from '../../ui/Button/Button';
import { ChoiceChips } from '../../ui/ChoiceChips/ChoiceChips';
import { Field } from '../../ui/Field/Field';
import { List, ListRow } from '../../ui/List/List';
import { MealTypeSegment } from '../../ui/MealTypeSegment/MealTypeSegment';
import { Sheet } from '../../ui/Sheet/Sheet';
import type { OwnDish } from './ownIdeas';
import './IdeasSheet.css';

export type IdeaChip = MealIdeasRequest['chips'][number];
/** What the user asks for; kept by the caller, so «Back» from a draft brings it back. */
export type IdeasForm = { mealType: MealType; chips: IdeaChip[]; wish: string };

type Props = {
  open: boolean;
  onClose: () => void;
  /** What is left today, clamped at 0; no macros: the norm is kcal only (E-3). */
  remaining: IdeaRemaining;
  /** «From your dishes», ranked; empty: no block. */
  own: readonly Ranked<OwnDish>[];
  form: IdeasForm;
  onForm: (form: IdeasForm) => void;
  /** «Log» on one of the user's dishes: a meal draft with it. */
  onLog: (own: OwnDish) => void;
};

const MACROS = [
  ['p', 'proteinG'],
  ['f', 'fatG'],
  ['c', 'carbsG'],
] as const;

/** «What to eat?» (ADR-0054 §3, OCT-783 D–F): what is left, the request, the user's own dishes. */
export function IdeasSheet({
  open,
  onClose,
  remaining,
  own,
  form,
  onForm,
  onLog,
}: Props) {
  const { t, num } = useT();
  const desktop = useDesktop();
  const chipsId = useId();
  // The phone keyboard takes half the screen: the own dishes fold while typing (OCT-783 F).
  const [typing, setTyping] = useState(false);
  const kcalOnly = remaining.proteinG === undefined;
  const r = (n: number) => num(Math.round(n));
  // An overshoot reads as «+N», as text, not only colour (AC-C.3).
  const leftOf = (n: number): ReactNode =>
    Math.round(n) < 0 ? <span className="ideas__over">+{r(-n)}</span> : r(n);

  return (
    <Sheet open={open} onClose={onClose} title={t('ideas.title')} full fit>
      <div className="ideas">
        <p className="ideas__left">
          {kcalOnly
            ? t('ideas.left_kcal', { kcal: r(remaining.kcal) })
            : t('ideas.left', {
                kcal: r(remaining.kcal),
                p: r(remaining.proteinG ?? 0),
                f: r(remaining.fatG ?? 0),
                c: r(remaining.carbsG ?? 0),
              })}
        </p>
        <MealTypeSegment
          value={form.mealType}
          onChange={(mealType) => onForm({ ...form, mealType })}
        />
        <span id={chipsId} className="ideas__sr">
          {t('ideas.options')}
        </span>
        <ChoiceChips
          multiple
          labelledBy={chipsId}
          options={[
            { value: 'noCook', label: t('ideas.no_cook') },
            { value: 'quick', label: t('ideas.quick') },
          ]}
          value={form.chips}
          onChange={(chips) => onForm({ ...form, chips })}
        />
        <Field
          label={t('ideas.wish')}
          placeholder={t('ideas.wish_placeholder')}
          maxLength={IDEA_WISH_MAX}
          value={form.wish}
          onChange={(e) => onForm({ ...form, wish: e.target.value })}
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
        />
        {remaining.kcal > IDEA_KCAL_CAP && (
          <p className="ideas__hint">
            {t('ideas.one_meal', { max: num(IDEA_KCAL_CAP) })}
          </p>
        )}
        {own.length > 0 && !(typing && !desktop) && (
          <List title={t('ideas.mine')}>
            {own.map((o) => (
              <ListRow
                key={o.name}
                description={
                  <>
                    <span className="ideas__line">
                      {'recipe' in o
                        ? t('ideas.serving')
                        : t('ideas.grams', { n: r(o.grams) })}
                      {' · '}
                      <b>{t('ideas.kcal', { n: r(o.totals.kcal) })}</b>
                    </span>
                    {!kcalOnly && (
                      <span className="ideas__line">
                        {MACROS.map(([k, key]) =>
                          t(`ideas.${k}`, { n: r(o.totals[key]) }),
                        ).join(' · ')}
                        {'\u00a0'}
                        {t('ideas.g')}
                      </span>
                    )}
                    <span className="ideas__line">
                      {t('ideas.left_after')} {leftOf(o.left.kcal)}
                      {'\u00a0'}
                      {t('today.kcal')}
                      {!kcalOnly &&
                        MACROS.map(([k, key]) => (
                          <span key={k}>
                            {' · '}
                            {t(`ideas.${k}`, { n: '' })}
                            {leftOf(o.left[key] ?? 0)}
                          </span>
                        ))}
                      {!kcalOnly && `\u00a0${t('ideas.g')}`}
                    </span>
                  </>
                }
                action={
                  <Button
                    variant="plain"
                    small
                    aria-label={t('ideas.log_label', { name: o.name })}
                    onClick={() => onLog(o)}
                  >
                    {t('ideas.log')}
                  </Button>
                }
              >
                {o.name}{' '}
                <Badge>{t('recipe' in o ? 'ideas.recipe' : 'ideas.had')}</Badge>
              </ListRow>
            ))}
          </List>
        )}
      </div>
    </Sheet>
  );
}
