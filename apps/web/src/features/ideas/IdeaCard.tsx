import type { IdeaRemaining, MealIdea } from '@oct/shared';
import type { ReactNode } from 'react';
import { BookOpen, Refrigerator } from 'lucide-react';
import { useT } from '../../i18n';
import { Badge } from '../../ui/Badge/Badge';
import { Button } from '../../ui/Button/Button';
import './IdeaCard.css';
import { SEP } from '../../i18n/translate';

export const MACROS = [
  ['p', 'proteinG'],
  ['f', 'fatG'],
  ['c', 'carbsG'],
] as const;

/**
 * «Left after 160 kcal · P 15 · F +4 · C 16 g»: an overshoot reads as «+N», as text, not only colour
 * (AC-C.3). Protein over the rest is no fault: «+N» in the plain colour (ADR-0054 §2a).
 */
export function LeftAfter({
  left,
  kcalOnly,
}: {
  left: IdeaRemaining;
  kcalOnly: boolean;
}) {
  const { t, num } = useT();
  const leftOf = (n: number, warn = true): ReactNode =>
    Math.round(n) < 0 ? (
      <span className={warn ? 'ideas__over' : undefined}>
        +{num(Math.round(-n))}
      </span>
    ) : (
      num(Math.round(n))
    );
  return (
    <>
      {t('ideas.left_after')} {leftOf(left.kcal)}
      {'\u00a0'}
      {t('today.kcal')}
      {!kcalOnly &&
        MACROS.map(([k, key]) => (
          <span key={k}>
            {SEP}
            {t(`ideas.${k}`, { n: '' })}
            {leftOf(left[key] ?? 0, key !== 'proteinG')}
          </span>
        ))}
      {!kcalOnly && `\u00a0${t('ideas.g')}`}
    </>
  );
}

/** One AI idea (OCT-783 E): name, kcal and P/F/C, what is left after it, ingredients, steps. */
export function IdeaCard({
  idea,
  kcalOnly,
  dim,
  onLog,
  onRecipe,
}: {
  idea: MealIdea;
  /** The norm is kcal only: no P/F/C, no «Most protein» (E-3). */
  kcalOnly: boolean;
  /** The form changed since: the idea is outdated until «Update ideas». */
  dim?: boolean;
  /** «Log»: a meal draft of the idea (ADR-0054 §4). */
  onLog: () => void;
  /** «To recipes»: a recipe draft of the idea. */
  onRecipe: () => void;
}) {
  const { t, num } = useT();
  const r = (n: number) => num(Math.round(n));
  const missing = idea.ingredients.filter((i) => i.missing).map((i) => i.name);
  const named = idea.named;
  return (
    <article className={`idea${dim ? ' idea--dim' : ''}`}>
      <h3 className="idea__name">{idea.name}</h3>
      {named && (
        <span className="idea__badge">
          <Badge tone="neutral">{t('ideas.wish_badge')}</Badge>
        </span>
      )}
      {idea.topProtein && !named && !kcalOnly && (
        <span className="idea__badge">
          <Badge tone="ok">{t('ideas.most_protein')}</Badge>
        </span>
      )}
      <p className="idea__k">
        <b>{t('ideas.kcal', { n: r(idea.totals.kcal) })}</b>
        {!kcalOnly &&
          `${SEP}${MACROS.map(([k, key]) => t(`ideas.${k}`, { n: r(idea.totals[key]) })).join(SEP)}\u00a0${t('ideas.g')}`}
      </p>
      {named?.scaled ? (
        <p className="idea__note">
          {t('ideas.portion_smaller', { kcal: r(named.usualKcal) })}
        </p>
      ) : (
        named?.overKcal != null && (
          <p className="idea__note">
            {t('ideas.portion_over', { kcal: r(named.overKcal) })}
          </p>
        )
      )}
      {idea.servings > 1 && (
        <p className="idea__left">
          {t('ideas.servings', {
            count: idea.servings,
            kcal: r(idea.totals.kcal * idea.servings),
          })}
        </p>
      )}
      {idea.left && (
        <p className="idea__left">
          <LeftAfter left={idea.left} kcalOnly={kcalOnly} />
        </p>
      )}
      {missing.length > 0 && (
        <p className="idea__miss">
          <b>{t('ideas.missing_label')}</b> {missing.join(', ')}
        </p>
      )}
      <ul className="idea__ings">
        {idea.ingredients.map((i, n) => (
          <li key={n} className="idea__ing">
            {i.fridgeItemId && (
              <Refrigerator aria-label={t('ideas.at_home')} role="img" />
            )}
            {i.name} {t('ideas.grams', { n: r(i.grams) })}
            {i.missing && <Badge tone="warn">{t('ideas.missing')}</Badge>}
          </li>
        ))}
      </ul>
      <p className="idea__how">{idea.steps.join(' ')}</p>
      <div className="idea__act">
        <Button
          variant="tonal"
          small
          aria-label={t('ideas.log_label', { name: idea.name })}
          onClick={onLog}
        >
          {t(idea.servings > 1 ? 'ideas.log_serving' : 'ideas.log')}
        </Button>
        <Button
          variant="plain"
          small
          aria-label={t('ideas.to_recipes_label', { name: idea.name })}
          onClick={onRecipe}
        >
          <BookOpen aria-hidden="true" />
          {t('ideas.to_recipes')}
        </Button>
      </div>
    </article>
  );
}
