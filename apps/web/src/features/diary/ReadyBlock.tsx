import { useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'wouter';
import { BookOpen, Ellipsis, Pencil, Plus, Trash2, Users } from 'lucide-react';
import {
  type DishItemInput,
  type MealType,
  type ReadyDishPatch,
  type Recipe,
  type Units,
} from '@oct/shared';
import type { OtherRecipe, ReadyLeft } from '../../data/DataContext';
import { useT } from '../../i18n';
import { List, ListRow } from '../../ui/List/List';
import { PortionSheet } from '../../ui/PortionSheet/PortionSheet';
import { RecipeThumb } from '../../ui/RecipeThumb/RecipeThumb';
import { Sheet } from '../../ui/Sheet/Sheet';
import { StaleNote, useStaleText } from '../../ui/StaleNote/StaleNote';
import { useToast } from '../../ui/Toast/Toast';
import { useSwipeDelete } from '../../ui/useSwipeDelete';
import { useWeight } from '../../ui/weightUnits';
import { useLeftText } from '../kitchen/FinishSheet';
import { otherRecipePath } from '../kitchen/otherRecipePath';
import { isGone } from '../kitchen/useChosenFridge';
import { useWeightFormat } from '../weight/format';
import { ReadyLeftSheet } from './ReadyLeftSheet';
import '../../ui/RecipeRow/RecipeRow.css';
import '../kitchen/FridgeList.css';
import './ReadyBlock.css';
import { SEP } from '../../i18n/translate';

type Props = {
  /** Visible leftovers, oldest cooked first; the block is not drawn without them. */
  ready: ReadyLeft[];
  /** Group title: «Cooked at home» on Today and in the manual sheet, «Cooked» in Kitchen. */
  title: string;
  /** No name of the fridge's owner in the title: the choice above says it. */
  unnamed?: boolean;
  /** For the photo; a dish whose recipe is gone shows its illustration. */
  recipes?: Recipe[];
  /** Recipes of others open to the user: a dish cooked by one of them opens it too (AC-C.31). */
  others?: OtherRecipe[];
  /** `YYYY-MM-DD`: «today», «yesterday» or the date of cooking. */
  today: string;
  units?: Units;
  /** «Change» and «Throw out» are online only (ADR-0047 §3). */
  online: boolean;
  /** PATCH /api/ready-dishes/:id, `person`: in whose fridge; throws on failure. */
  onSave: (
    id: number,
    patch: ReadyDishPatch,
    person?: number,
  ) => Promise<unknown>;
  /** Set: «Log a serving» hands the row to the screen (the manual sheet adds it to the meal). */
  onOpen?: (ready: ReadyLeft) => void;
  /** Otherwise the block logs itself, through the outbox; resolves to the meal's client id. */
  onLog?: (
    item: DishItemInput,
    when: { mealType: MealType; at: Date },
    photoId?: string | null,
  ) => Promise<string>;
  onUndoLog?: (clientId: string) => Promise<unknown>;
  /** Opened at, for the sheet's meal and the age; stories and tests pin it. */
  now?: Date;
};

/**
 * Cooked leftovers (ADR-0047 §5, OCT-629 2–4): a row logs a serving, «⋯» opens the
 * actions, a swipe left throws out. Today, Kitchen and the manual sheet share it.
 */
export function ReadyBlock({
  ready,
  title,
  unnamed = false,
  recipes,
  others,
  today,
  units,
  online,
  onSave,
  onOpen,
  onLog,
  onUndoLog,
  now,
}: Props) {
  const { t } = useT();
  const toast = useToast();
  const [, navigate] = useLocation();
  const w = useWeight(units);
  const [menu, setMenu] = useState<number | null>(null);
  // As opened: eaten up or closed elsewhere, it leaves the list, not the sheet with the typed value.
  const [open, setOpen] = useState<ReadyLeft | null>(null);
  const [changing, setChanging] = useState<ReadyLeft | null>(null);
  if (!ready.length && !changing && !open) return null;
  const recipeOf = (r: ReadyLeft) =>
    recipes?.find((x) => x.id === r.dish.recipeId);
  /** None: the recipe is gone or not open to the user. */
  const recipeHref = (r: ReadyLeft) => {
    if (recipeOf(r)) return `/kitchen/${r.dish.recipeId}`;
    const other = others?.find((x) => x.id === r.dish.recipeId);
    return other && otherRecipePath(other);
  };
  const byId = (id: number | null) => ready.find((r) => r.dish.id === id);
  const fresh = byId(open?.dish.id ?? null);
  const current = fresh ?? open;
  const acting = byId(menu);
  const actingHref = acting && recipeHref(acting);

  const log = (r: ReadyLeft) => (onOpen ? onOpen(r) : setOpen(r));

  const discard = (r: ReadyLeft) => {
    if (!online) return;
    const { id, name } = r.dish;
    const failed =
      (key: 'ready.undo_error' | 'ready.discard_error') => (err: unknown) =>
        toast({
          text: t(
            r.person !== undefined && isGone(err) ? 'fridge.closed' : key,
          ),
        });
    void onSave(id, { discarded: true }, r.person).then(
      () =>
        toast({
          text: t('ready.discarded', { name }),
          ms: 6000,
          action: {
            label: t('common.undo'),
            onClick: () =>
              void onSave(id, { discarded: false }, r.person).catch(
                failed('ready.undo_error'),
              ),
          },
        }),
      failed('ready.discard_error'),
    );
  };

  return (
    <>
      {!!ready.length && (
        <List
          title={[title, !unnamed && ready[0]!.whose].filter(Boolean).join(SEP)}
          footer={ready[0]!.shared && t('ready.shared_note')}
        >
          {ready.map((r) => (
            <Row
              key={r.dish.id}
              ready={r}
              recipe={recipeOf(r)}
              today={today}
              units={units}
              now={now}
              onLog={() => log(r)}
              onMenu={() => setMenu(r.dish.id)}
              onDiscard={online ? () => discard(r) : undefined}
            />
          ))}
        </List>
      )}
      {acting && (
        <Sheet open title={acting.dish.name} onClose={() => setMenu(null)}>
          <List>
            <ListRow
              icon={<Plus />}
              chevron={false}
              onClick={() => {
                setMenu(null);
                log(acting);
              }}
            >
              {t('ready.act.log')}
            </ListRow>
            <ListRow
              icon={<Pencil />}
              chevron={false}
              description={t(
                !online
                  ? 'ready.act.offline'
                  : acting.shared
                    ? 'ready.act.edit_all'
                    : 'ready.act.edit_sub',
              )}
              disabled={!online}
              onClick={() => {
                if (!online) return; // aria-disabled rows still click
                setMenu(null);
                setChanging(acting);
              }}
            >
              {t('ready.act.edit')}
            </ListRow>
            {/* Over an unsaved meal (`onOpen`) leaving for the recipe would drop the draft. */}
            {actingHref && !onOpen && (
              <ListRow
                icon={<BookOpen />}
                chevron={false}
                onClick={() => navigate(actingHref)}
              >
                {t('ready.act.recipe')}
              </ListRow>
            )}
            <ListRow
              icon={<Trash2 />}
              chevron={false}
              danger
              description={
                !online
                  ? t('ready.act.offline')
                  : acting.shared && t('ready.act.discard_all')
              }
              disabled={!online}
              onClick={() => {
                if (!online) return;
                // Closed before the toast, so it doesn't land in the closing sheet.
                flushSync(() => setMenu(null));
                discard(acting);
              }}
            >
              {t('ready.act.discard')}
            </ListRow>
          </List>
        </Sheet>
      )}
      {changing && (
        <ReadyLeftSheet
          ready={changing}
          today={today}
          units={units}
          onClose={() => setChanging(null)}
          onSave={async (leftG, basePoolG) => {
            await onSave(
              changing.dish.id,
              { leftG, basePoolG },
              changing.person,
            );
            setChanging(null);
          }}
        />
      )}
      {current && onLog && (
        <PortionSheet
          open
          log
          recipe={recipeOf(current)}
          ready={current}
          online={online}
          gone={!fresh}
          units={units}
          now={now}
          onClose={() => setOpen(null)}
          onAdd={(item, at) => {
            if (!at) return; // `log` always passes the meal and time
            void onLog(item, at, recipeOf(current)?.photoId).then(
              (clientId) => {
                // The toast must not land in the closing sheet.
                flushSync(() => setOpen(null));
                toast({
                  text: t(`ready.logged.${at.mealType}`, {
                    name: item.name,
                    w: `${w.fmt(item.grams)}\u00a0${w.u}`,
                  }),
                  ms: 5000,
                  action: onUndoLog && {
                    label: t('common.undo'),
                    onClick: () =>
                      void onUndoLog(clientId).catch(() =>
                        toast({ text: t('ready.undo_error') }),
                      ),
                  },
                });
              },
              () => toast({ text: t('portion.error') }),
            );
          }}
        />
      )}
    </>
  );
}

type RowProps = {
  ready: ReadyLeft;
  recipe?: Recipe;
  today: string;
  units?: Units;
  now?: Date;
  onLog: () => void;
  onMenu: () => void;
  /** None (offline): no swipe. */
  onDiscard?: () => void;
};

function Row({
  ready: r,
  recipe,
  today,
  units,
  now,
  onLog,
  onMenu,
  onDiscard,
}: RowProps) {
  const { t } = useT();
  const leftText = useLeftText(units);
  const { when } = useWeightFormat('metric');
  const { offset, dragging, remove, bind, confirm } = useSwipeDelete(onDiscard);
  const { name, cookedAt, servingG } = r.dish;
  const { by } = r;
  const left = leftText(r.leftG, servingG);
  const date = when(new Date(cookedAt).toLocaleDateString('sv'), today);
  const stale = useStaleText(cookedAt, now ?? new Date());
  return (
    <li className="list__item">
      <div
        className={`ready-row${dragging ? ' ready-row--dragging' : ''}${offset ? ' ready-row--shifted' : ''}`}
        {...bind}
      >
        <div className="ready-row__front">
          <button
            type="button"
            className="list-row list-row--interactive ready-row__main"
            aria-label={t('ready.row_a11y', {
              name,
              left,
              when: by ? `${date}, ${t('ready.by', { name: by })}` : date,
              stale: stale && `${stale}. `,
            })}
            onClick={onLog}
          >
            <RecipeThumb recipe={recipe ?? { name, photoId: null }} />
            <span className="recipe-row__main">
              <span className="recipe-row__name">{name}</span>
              <span className="recipe-row__kcal">
                {left}
                {SEP}
                {date}
              </span>
              {by && (
                <span className="recipe-row__kcal fridge-row__by">
                  <Users aria-hidden="true" />
                  <span className="fridge-row__name">{by}</span>
                </span>
              )}
              <StaleNote text={stale} />
            </span>
          </button>
          <button
            type="button"
            className="ready-row__more"
            aria-label={t('ready.act.title', { name })}
            onClick={onMenu}
          >
            <Ellipsis aria-hidden="true" />
          </button>
        </div>
        {onDiscard && (
          // Swipe only: «⋯» is the keyboard and screen reader path to «Throw out».
          <button
            ref={remove}
            type="button"
            className="ready-row__discard"
            aria-hidden="true"
            tabIndex={-1}
            onClick={confirm}
          >
            <Trash2 aria-hidden="true" />
            {t('ready.act.discard_short')}
          </button>
        )}
      </div>
    </li>
  );
}
