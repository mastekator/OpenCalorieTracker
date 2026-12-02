import { useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'wouter';
import {
  BookOpen,
  Ellipsis,
  Pencil,
  Plus,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import {
  readyAgeDays,
  type DishItemInput,
  type MealType,
  type ReadyDishPatch,
  type Recipe,
  type Units,
} from '@oct/shared';
import type { ReadyLeft } from '../../data/DataContext';
import { useT } from '../../i18n';
import { List, ListRow } from '../../ui/List/List';
import { PortionSheet } from '../../ui/PortionSheet/PortionSheet';
import { RecipeThumb } from '../../ui/RecipeThumb/RecipeThumb';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useToast } from '../../ui/Toast/Toast';
import { useSwipeDelete } from '../../ui/useSwipeDelete';
import { useWeight } from '../../ui/weightUnits';
import { useLeftText } from '../kitchen/FinishSheet';
import { useWeightFormat } from '../weight/format';
import { ReadyLeftSheet } from './ReadyLeftSheet';
import '../../ui/RecipeRow/RecipeRow.css';
import './ReadyBlock.css';

/** Older than this many days: «Standing for n days — check it» (OCT-629 §6, AC-9). */
const STALE_DAYS = 3;

type Props = {
  /** Visible leftovers, oldest cooked first; the block is not drawn without them. */
  ready: ReadyLeft[];
  /** Group title: «Cooked at home» on Today and in the manual sheet, «Cooked» in Kitchen. */
  title: string;
  /** For the photo; a dish whose recipe is gone shows its illustration. */
  recipes?: Recipe[];
  /** `YYYY-MM-DD`: «today», «yesterday» or the date of cooking. */
  today: string;
  units?: Units;
  /** «Change» and «Throw out» are online only (ADR-0047 §3). */
  online: boolean;
  /** PATCH /api/ready-dishes/:id; throws on failure. */
  onSave: (id: number, patch: ReadyDishPatch) => Promise<unknown>;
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
  recipes,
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
  const [open, setOpen] = useState<number | null>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  if (!ready.length) return null;
  const recipeOf = (r: ReadyLeft) =>
    recipes?.find((x) => x.id === r.dish.recipeId);
  const byId = (id: number | null) => ready.find((r) => r.dish.id === id);
  const current = byId(open);
  const acting = byId(menu);
  const changing = byId(editing);

  const log = (r: ReadyLeft) => (onOpen ? onOpen(r) : setOpen(r.dish.id));

  const discard = (r: ReadyLeft) => {
    if (!online) return;
    const { id, name } = r.dish;
    void onSave(id, { discarded: true }).then(
      () =>
        toast({
          text: t('ready.discarded', { name }),
          ms: 5000,
          action: {
            label: t('common.undo'),
            onClick: () =>
              void onSave(id, { discarded: false }).catch(() =>
                toast({ text: t('ready.undo_error') }),
              ),
          },
        }),
      () => toast({ text: t('ready.discard_error') }),
    );
  };

  return (
    <>
      <List title={title}>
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
                online ? 'ready.act.edit_sub' : 'ready.act.offline',
              )}
              disabled={!online}
              onClick={() => {
                if (!online) return; // aria-disabled rows still click
                setMenu(null);
                setEditing(acting.dish.id);
              }}
            >
              {t('ready.act.edit')}
            </ListRow>
            {/* Over an unsaved meal (`onOpen`) leaving for the recipe would drop the draft. */}
            {acting.dish.recipeId !== null && !onOpen && (
              <ListRow
                icon={<BookOpen />}
                chevron={false}
                onClick={() => navigate(`/kitchen/${acting.dish.recipeId}`)}
              >
                {t('ready.act.recipe')}
              </ListRow>
            )}
            <ListRow
              icon={<Trash2 />}
              chevron={false}
              danger
              description={online ? undefined : t('ready.act.offline')}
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
          onClose={() => setEditing(null)}
          onSave={async (leftG) => {
            await onSave(changing.dish.id, { leftG });
            setEditing(null);
          }}
        />
      )}
      {current && onLog && (
        <PortionSheet
          open
          log
          recipe={recipeOf(current)}
          ready={current}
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
  const { t, num } = useT();
  const leftText = useLeftText(units);
  const { when } = useWeightFormat('metric');
  const { offset, dragging, remove, bind, confirm } = useSwipeDelete(onDiscard);
  const { name, cookedAt, servingG } = r.dish;
  const left = leftText(r.leftG, servingG);
  const age = readyAgeDays(cookedAt, now ?? new Date());
  const date = when(new Date(cookedAt).toLocaleDateString('sv'), today);
  const stale =
    age > STALE_DAYS ? t('ready.stale', { count: age, n: num(age) }) : '';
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
              when: date,
              stale: stale && `${stale}. `,
            })}
            onClick={onLog}
          >
            <RecipeThumb recipe={recipe ?? { name, photoId: null }} />
            <span className="recipe-row__main">
              <span className="recipe-row__name">{name}</span>
              <span className="recipe-row__kcal">
                {left} · {date}
              </span>
              {stale && (
                <span className="ready-row__stale">
                  <TriangleAlert aria-hidden="true" />
                  {stale}
                </span>
              )}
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
