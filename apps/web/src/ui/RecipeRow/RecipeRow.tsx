import { ChevronRight, EyeOff, TriangleAlert, Users } from 'lucide-react';
import { Link } from 'wouter';
import { per100, servingG, fromPer100, type Recipe } from '@oct/shared';
import { useT } from '../../i18n';
import { Badge } from '../Badge/Badge';
import { RecipeThumb } from '../RecipeThumb/RecipeThumb';
import './RecipeRow.css';
import { SEP } from '../../i18n/translate';

type Props = {
  /** `author`: whose it is, when not the user's own (OCT-1233 A2). */
  recipe: Recipe & { personId?: number; author?: string };
  href: string;
  /** A line under the kcal: «Missing: …» in «Can cook» (OCT-791 N). */
  note?: string;
};

/** A recipe in the kitchen list (OCT-160 1.2): photo or illustration, kcal per 100 g and per serving. */
export function RecipeRow({ recipe, href, note }: Props) {
  const { t, num } = useT();
  const p100 = per100(recipe);
  const serving = servingG(recipe);
  const kcal = [
    t('recipes.per100', { k: num(p100.kcal) }),
    serving !== null &&
      t('recipes.perPortion', { k: num(fromPer100(p100, serving).kcal) }),
  ]
    .filter(Boolean)
    .join(SEP);
  return (
    <li className="list__item">
      <Link href={href} className="list-row list-row--interactive">
        <RecipeThumb recipe={recipe} />
        <span className="recipe-row__main">
          <span className="recipe-row__name">{recipe.name}</span>
          {recipe.author !== undefined && (
            <span className="recipe-row__author">
              <Users aria-hidden="true" />
              <span className="sr-only">
                {t('recipes.author', { name: recipe.author })}
              </span>
              <span className="recipe-row__author-name" aria-hidden="true">
                {recipe.author}
              </span>
            </span>
          )}
          <span className="recipe-row__kcal">{kcal}</span>
          {note && (
            <span className="recipe-row__note">
              <TriangleAlert aria-hidden="true" />
              {note}
            </span>
          )}
          {recipe.hidden && (
            <span>
              <Badge>
                <EyeOff aria-hidden="true" />
                {t('recipe.hide.badge')}
              </Badge>
            </span>
          )}
          {recipe.per100 && (
            <span>
              <Badge>{t('recipes.no_ingredients')}</Badge>
            </span>
          )}
        </span>
        <ChevronRight className="list-row__chevron" aria-hidden="true" />
      </Link>
    </li>
  );
}
