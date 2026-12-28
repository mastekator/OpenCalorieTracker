import { useLayoutEffect, useRef, useState } from 'react';
import { CircleQuestionMark, Search } from 'lucide-react';
import type {
  Diet,
  RecipeCheck as StoredCheck,
  RecipeCheckItem,
  RecipeCheckState,
} from '@oct/shared';
import { ApiError } from '../../api/client';
import { useT } from '../../i18n';
import { Banner } from '../Banner/Banner';
import { Button } from '../Button/Button';
import { List, ListRow } from '../List/List';
import './RecipeCheck.css';

const SHOWN_NAMES = 3;
/** The check goes back to its button: «Not now» was the user's answer, the demo has its own sheet. */
const QUIET = ['ai_consent_required', 'demo_unavailable'];

type Props = {
  /** What was found, only while it holds for these ingredients and restrictions. */
  items: RecipeCheckItem[] | null;
  /** Why an earlier result is not shown. */
  stale?: Exclude<RecipeCheckState, 'fresh'>;
  diet: Diet;
  online: boolean;
  /** Another person's recipe: they are not told, and its names are not the user's to change. */
  theirs?: boolean;
  /** Without it (no AI) there is no button, a result still shows. */
  onCheck?: () => Promise<StoredCheck>;
  /** What came back, to turn into `items` or `stale`. */
  onAnswer: (check: StoredCheck) => void;
};

/** One place above the ingredients: the button, the wait, the error or the result (OCT-1305). */
export function RecipeCheck({
  items,
  stale,
  diet,
  online,
  theirs = false,
  onCheck,
  onAnswer,
}: Props) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const root = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  const phase = items
    ? 'result'
    : !onCheck
      ? 'none'
      : busy
        ? 'busy'
        : error && online
          ? 'error'
          : 'button';
  // The pressed button is gone: the focus goes to what took its place, without scrolling.
  useLayoutEffect(() => {
    const el = root.current;
    if (focused.current && el && !el.contains(document.activeElement))
      el.querySelector<HTMLElement>('h2, button')?.focus({
        preventScroll: true,
      });
    focused.current = false;
  }, [phase]);
  if (phase === 'none') return null;

  const keepFocus = () => {
    focused.current = !!root.current?.contains(document.activeElement);
  };
  const check = () => {
    if (!onCheck || busy || !online) return;
    keepFocus();
    setBusy(true);
    setError(undefined);
    onCheck().then(
      (answer) => {
        keepFocus();
        setBusy(false);
        onAnswer(answer);
      },
      (err: unknown) => {
        keepFocus();
        setBusy(false);
        const code = err instanceof ApiError ? err.code : 'internal';
        if (!QUIET.includes(code)) setError(code);
      },
    );
  };

  return (
    // The error is an alert of its own.
    <div ref={root} role={phase === 'error' ? undefined : 'status'}>
      {items ? (
        <Result items={items} diet={diet} theirs={theirs} />
      ) : phase === 'error' ? (
        <Banner
          tone="danger"
          title={t('recipe.check.fail')}
          actions={
            <Button small variant="plain" onClick={check}>
              {t('common.retry')}
            </Button>
          }
        >
          {t(`errors.${error as ApiError['code']}`)}
        </Banner>
      ) : (
        <List>
          <ListRow
            accent
            icon={
              busy ? (
                <span className="button__spinner" aria-hidden="true" />
              ) : (
                <Search aria-hidden="true" />
              )
            }
            disabled={busy || !online}
            onClick={check}
            description={t(
              busy
                ? 'recipe.check.busy_sub'
                : !online
                  ? stale === 'recipe_changed'
                    ? 'recipe.check.offline_changed'
                    : 'recipe.check.offline'
                  : `recipe.check.${stale ?? (theirs ? 'sub_theirs' : 'sub')}`,
            )}
          >
            <span className="recipe-check__label">
              {t(busy ? 'recipe.check.busy' : 'recipe.check.btn')}
            </span>
          </ListRow>
        </List>
      )}
    </div>
  );
}

/** Never «safe»: no tick, no green, and what was not checked is always said (AC-B.4–B.6). */
function Result({
  items,
  diet,
  theirs,
}: {
  items: RecipeCheckItem[];
  diet: Diet;
  theirs: boolean;
}) {
  const { t, num } = useT();
  const found = items.filter((i) => i.mark).map((i) => i.name);
  const unclear = items.filter((i) => i.unclear).length;
  const nothing = unclear === items.length;
  const Icon = nothing ? CircleQuestionMark : Search;
  const names = found.slice(0, SHOWN_NAMES).join(', ');
  const more = found.length - SHOWN_NAMES;
  return (
    <section className="recipe-check">
      <Icon aria-hidden="true" />
      <h2 tabIndex={-1}>
        {found.length
          ? t('recipe.check.found', { n: num(found.length) })
          : t(nothing ? 'recipe.check.all_unclear' : 'recipe.check.none')}
      </h2>
      <p>
        {found.length
          ? more > 0
            ? t('recipe.check.more', { names, n: num(more) })
            : names
          : t(
              !nothing
                ? 'recipe.check.none_sub'
                : theirs
                  ? 'recipe.check.all_unclear_sub_theirs'
                  : 'recipe.check.all_unclear_sub',
            )}
      </p>
      {unclear > 0 && !nothing && (
        <p>{t('recipe.check.unclear_n', { n: num(unclear) })}</p>
      )}
      <p className="recipe-check__note">
        {[
          t('recipe.check.note'),
          diet.avoid.includes('kosher') && t('recipe.check.note_kosher'),
          diet.avoid.includes('halal') && t('recipe.check.note_halal'),
        ]
          .filter(Boolean)
          .join(' ')}
      </p>
    </section>
  );
}
