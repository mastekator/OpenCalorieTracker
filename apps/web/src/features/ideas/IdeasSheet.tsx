import {
  IDEA_KCAL_CAP,
  IDEA_MIN_KCAL,
  IDEA_WISH_MAX,
  mealTypeSchema,
  type IdeaRemaining,
  type MealIdea,
  type MealIdeasRequest,
  type MealType,
  type Ranked,
} from '@oct/shared';
import { ChevronDown, CircleCheck, Lock, Refrigerator } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { FridgeChoice } from '../../data/DataContext';
import { useT } from '../../i18n';
import { en } from '../../i18n/locales/en';
import type { Key } from '../../i18n/translate';
import { useDesktop } from '../../styles/breakpoints';
import { Badge } from '../../ui/Badge/Badge';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { DemoInstall } from '../../ui/DemoBar/DemoBar';
import { ChoiceChips } from '../../ui/ChoiceChips/ChoiceChips';
import { Field } from '../../ui/Field/Field';
import { List, ListRow } from '../../ui/List/List';
import { Sheet } from '../../ui/Sheet/Sheet';
import { Delayed, Skeleton } from '../../ui/Skeleton/Skeleton';
import { FridgeChoiceStep } from '../kitchen/FridgeChoiceStep';
import type { CookFridge } from '../kitchen/useChosenFridge';
import { IdeaCard, LeftAfter, MACROS } from './IdeaCard';
import type { OwnDish } from './ownIdeas';
import { EXCLUDE_MAX, type AiIdeas } from './useAiIdeas';
import './IdeasSheet.css';
import { SEP } from '../../i18n/translate';

export type IdeaChip = MealIdeasRequest['chips'][number];
/**
 * What the user asks for; kept by the caller, so «Back» from a draft brings it back.
 * `fridge`: from what is at home (ADR-0055 §5); `rest`: fit what is left today, only off with `fridge`.
 */
export type IdeasForm = {
  mealType: MealType;
  chips: IdeaChip[];
  wish: string;
  fridge: boolean;
  rest: boolean;
  /** Whose fridge; none: not known yet. */
  whose?: FridgeChoice;
};
type Chip = IdeaChip | 'rest' | 'fridge';

type Props = {
  open: boolean;
  onClose: () => void;
  /** What is left today, clamped at 0; no macros: the norm is kcal only (E-3). None: no norm (from the Kitchen). */
  remaining?: IdeaRemaining;
  /** Items at home for «From fridge · N»; 0 disables it; undefined: no fridge, no chip (OCT-791 P3–P4). */
  fridge?: number;
  /** Whose fridge it is and the choice of another; none: the user has only their own (AC-C.3). */
  fridges?: {
    list: readonly CookFridge[];
    person?: number;
    name?: string;
    /** No longer open to the user: nothing is chosen in the list. */
    closed: boolean;
    onChoose: (choice: FridgeChoice) => void;
  };
  /** «From your dishes», ranked; empty: no block. */
  own: readonly Ranked<OwnDish>[];
  /** From the Kitchen, instead of `own`: «Your recipes: everything at home · N», opens «Can cook» (OCT-791 P). */
  canCook?: { names: string[]; onOpen: () => void };
  form: IdeasForm;
  onForm: (form: IdeasForm) => void;
  /** «Log» on one of the user's dishes: a meal draft with it. */
  onLog: (own: OwnDish) => void;
  /** «Log» on an AI idea. */
  onLogIdea: (idea: MealIdea) => void;
  /** «To recipes» on an AI idea. */
  onRecipe: (idea: MealIdea) => void;
  /** The last AI request; with ideas shown, its message sits in the footer, in sight. */
  ai: AiIdeas;
  /** Every AI idea so far; stays through loading and errors of «More ideas». */
  ideas: readonly MealIdea[];
  /** The form `ideas` were asked with, for their title; none: `form`. */
  asked?: IdeasForm;
  /** The form or what is left changed since the last request: a note says so, the footer offers «Update ideas». */
  stale: boolean;
  onRetry: () => void;
  /** `fridge_empty`: «Add foods» opens Kitchen › Fridge instead of «Try again» (OCT-873). */
  onAddFood: () => void;
  onMore: () => void;
  onUpdate: () => void;
};

/** «What to eat?» (ADR-0054 §3, OCT-783 D–F): what is left, the request, the user's own dishes. */
export function IdeasSheet({
  open,
  onClose,
  remaining,
  fridge,
  fridges,
  own,
  canCook,
  form,
  onForm,
  onLog,
  onLogIdea,
  onRecipe,
  ai,
  ideas,
  asked = form,
  stale,
  onRetry,
  onAddFood,
  onMore,
  onUpdate,
}: Props) {
  const { t, num } = useT();
  const desktop = useDesktop();
  const chipsId = useId();
  // The phone keyboard takes half the screen: the own dishes fold while typing (OCT-783 F).
  const [typing, setTyping] = useState(false);
  const kcalOnly = !!remaining && remaining.proteinG === undefined;
  // «Fit today's budget» needs a norm and enough left (OCT-791 P).
  const restOk = !!remaining && remaining.kcal >= IDEA_MIN_KCAL;
  const r = (n: number) => num(Math.round(n));
  const [picking, setPicking] = useState(false);
  const hasRow = !!fridges;
  // The last shared fridge may close while the step is open: there is nothing to choose then.
  const choosing = picking && hasRow;
  const whoseRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open || !hasRow) setPicking(false);
  }, [open, hasRow]);
  // The pressed row is gone with its step, or for good: the focus must not fall out of the sheet.
  const titleRef = useRef<HTMLParagraphElement>(null);
  const was = useRef({ choosing, hasRow });
  useEffect(() => {
    const before = was.current;
    was.current = { choosing, hasRow };
    if (!open) return;
    if (choosing) {
      if (!before.choosing)
        document
          .querySelector<HTMLElement>('dialog[open] [data-autofocus]')
          ?.focus();
    } else if (
      before.choosing ||
      (before.hasRow && !hasRow && document.activeElement === document.body)
    )
      (whoseRef.current ?? titleRef.current)?.focus();
  }, [choosing, hasRow, open]);
  const fullRef = useRef<HTMLParagraphElement>(null);
  // With ideas shown the footer button is «Try again» itself.
  const retry = ideas.length ? undefined : (
    <button
      type="button"
      onClick={() => {
        onRetry();
        // The message goes away with this button.
        titleRef.current?.focus({ preventScroll: true });
      }}
    >
      {t('common.retry')}
    </button>
  );
  const aiBlock = () => {
    switch (ai.state) {
      case 'idle':
        return null;
      case 'demo':
        return (
          <List>
            <ListRow
              value={
                <DemoInstall
                  // The demo lives at <site>/demo/ (ADR-0043 §2), as in demo/DemoTop.
                  framed={window.parent !== window}
                  siteUrl={`${import.meta.env.BASE_URL}../`}
                  className="button button--tonal button--small"
                />
              }
            >
              {t('ideas.ai_demo')}
            </ListRow>
          </List>
        );
      case 'busy':
        return (
          <Delayed>
            <div className="idea" aria-hidden="true">
              <Skeleton width="60%" height="var(--space-3)" />
              <Skeleton width="85%" height="var(--space-3)" />
              <Skeleton width="40%" height="var(--space-3)" />
            </div>
          </Delayed>
        );
      case 'ok':
        return null;
      case 'low':
        return <Banner title={t('ideas.low', { min: num(IDEA_MIN_KCAL) })} />;
      case 'offline':
        return <Banner title={t('ideas.offline')} actions={retry} />;
      case 'declined':
        return <Banner title={t('ideas.declined')} actions={retry} />;
      case 'error':
        // Another fridge is chosen: the message was about the one before.
        if (asked.fridge && asked.whose !== form.whose) return null;
        if (ai.code === 'empty')
          return (
            <Banner
              title={t(ideas.length ? 'ideas.no_more' : 'ideas.no_fit')}
            />
          );
        if (ai.code === 'ai_invalid_response')
          return (
            <Banner tone="warning" title={t('ideas.invalid')} actions={retry} />
          );
        if (ai.code === 'fridge_closed')
          return <Banner tone="warning" title={t('fridge.closed')} />;
        return (
          <Banner
            tone="danger"
            title={t(
              ai.code in en.errors
                ? (`errors.${ai.code}` as Key)
                : 'errors.internal',
            )}
            actions={
              ai.code === 'fridge_empty' ? (
                <button type="button" onClick={onAddFood}>
                  {t('ideas.add_food')}
                </button>
              ) : (
                retry
              )
            }
          />
        );
    }
  };
  // The demo sends nothing: no line about what the provider gets.
  const lock = form.fridge && ai.state !== 'demo' && (
    <p className="ideas__hint ideas__lock">
      <Lock aria-hidden="true" />
      {t('ideas.lock')}
    </p>
  );
  const chips: Chip[] = [
    ...form.chips,
    ...(form.fridge && form.rest ? (['rest'] as const) : []),
    ...(form.fridge ? (['fridge'] as const) : []),
  ];
  const outdated = stale && ideas.length > 0;
  const full = ideas.length > EXCLUDE_MAX;
  // The hint took the place of a focused «More ideas»: the focus goes to it, not to the page.
  useLayoutEffect(() => {
    if (full && document.activeElement === document.body)
      fullRef.current?.focus({ preventScroll: true });
  }, [full]);
  // Asking again can help; the other errors need another wish or foods.
  const again =
    ai.state === 'offline' ||
    ai.state === 'declined' ||
    (ai.state === 'error' &&
      !['empty', 'fridge_empty', 'fridge_closed'].includes(ai.code));
  const footer = (ideas.length > 0 || stale) && (
    <>
      {/* Outdated ideas: only «Update ideas», or ideas for two different requests would mix. */}
      {!stale && ai.state !== 'busy' && aiBlock()}
      {stale ? (
        <Button
          onClick={() => {
            onUpdate();
            // The button goes away with the ideas.
            titleRef.current?.focus({ preventScroll: true });
          }}
        >
          {t('ideas.update')}
        </Button>
      ) : full ? (
        <p ref={fullRef} className="ideas__hint" tabIndex={-1}>
          {t('ideas.full')}
        </p>
      ) : (
        // One button for both labels, so it keeps the focus.
        <Button
          variant="plain"
          loading={ai.state === 'busy'}
          onClick={again ? onRetry : onMore}
        >
          {t(again ? 'common.retry' : 'ideas.more')}
        </Button>
      )}
    </>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t(choosing ? 'fridge.writeoff.which' : 'ideas.title')}
      full
      fit
      wide
      back={
        choosing
          ? {
              label: t('fridge.writeoff.back'),
              onClick: () => setPicking(false),
            }
          : undefined
      }
      footer={!choosing && footer}
    >
      {choosing && fridges ? (
        <FridgeChoiceStep
          list={fridges.list}
          person={fridges.person}
          closed={fridges.closed}
          onPick={(f) => {
            fridges.onChoose(f.person ?? 'mine');
            setPicking(false);
          }}
        />
      ) : (
        <div className="ideas">
          {remaining && (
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
          )}
          <div className="ideas__filters">
            {/* A chip with the system menu keeps the filters in one row on a phone (OCT-783). */}
            <span className="ideas__meal">
              <select
                className="ideas__meal-select"
                aria-label={t('edit.meal_label')}
                value={form.mealType}
                onChange={(e) =>
                  onForm({ ...form, mealType: e.target.value as MealType })
                }
              >
                {mealTypeSchema.options.map((type) => (
                  <option key={type} value={type}>
                    {t(`meal.type.${type}`)}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
            <span id={chipsId} className="sr-only">
              {t('ideas.options')}
            </span>
            <ChoiceChips
              multiple
              labelledBy={chipsId}
              options={[
                // OCT-791 P–P3: the fridge first, then the budget, then the dish filters.
                ...(fridge === undefined
                  ? []
                  : [
                      {
                        value: 'fridge' as const,
                        label: t('ideas.chip_fridge', { n: num(fridge) }),
                        // Without a norm the fridge is the only input: it stays on.
                        disabled: form.fridge ? !remaining : !fridge,
                      },
                    ]),
                // Without the fridge, what is left today is the only input: no chip to turn it off.
                ...(form.fridge
                  ? [
                      {
                        value: 'rest' as const,
                        label: t('ideas.chip_rest'),
                        disabled: !form.rest && !restOk,
                      },
                    ]
                  : []),
                { value: 'noCook', label: t('ideas.no_cook') },
                { value: 'quick', label: t('ideas.quick') },
              ]}
              value={chips}
              onChange={(next: Chip[]) => {
                // No chip while the fridge is closed or not loaded: it stays as it was.
                const on =
                  fridge === undefined ? form.fridge : next.includes('fridge');
                onForm({
                  ...form,
                  chips: next.filter(
                    (c): c is IdeaChip => c !== 'rest' && c !== 'fridge',
                  ),
                  fridge: on,
                  // Turning the fridge on keeps the budget; with it off, the budget is back on.
                  rest: !on || !form.fridge || next.includes('rest'),
                });
              }}
            />
            {fridge === 0 && (
              <p className="ideas__hint">{t('ideas.fridge_empty')}</p>
            )}
            <Field
              label={t('ideas.wish')}
              hideLabel
              placeholder={t('ideas.wish_placeholder')}
              maxLength={IDEA_WISH_MAX}
              value={form.wish}
              onChange={(e) => onForm({ ...form, wish: e.target.value })}
              // Return on the keyboard = «Update ideas» (OCT-783 F).
              onKeyDown={(e) => {
                if (e.key === 'Enter' && stale) onUpdate();
              }}
              onFocus={() => setTyping(true)}
              onBlur={() => setTyping(false)}
            />
          </div>
          {fridges && (
            <List>
              <ListRow
                ref={whoseRef}
                icon={<Refrigerator aria-hidden="true" />}
                description={fridges.name}
                onClick={() => setPicking(true)}
              >
                {t('fridge.writeoff.fridge')}
              </ListRow>
            </List>
          )}
          {remaining && remaining.kcal > IDEA_KCAL_CAP && (
            <p className="ideas__hint">
              {t('ideas.one_meal', { max: num(IDEA_KCAL_CAP) })}
            </p>
          )}
          {canCook && !(typing && !desktop) && (
            <List>
              <ListRow
                icon={<CircleCheck />}
                description={canCook.names.join(', ')}
                onClick={canCook.onOpen}
              >
                {t('ideas.can_cook', { n: num(canCook.names.length) })}
              </ListRow>
            </List>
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
                        {SEP}
                        <b>{t('ideas.kcal', { n: r(o.totals.kcal) })}</b>
                      </span>
                      {!kcalOnly && (
                        <span className="ideas__line">
                          {MACROS.map(([k, key]) =>
                            t(`ideas.${k}`, { n: r(o.totals[key]) }),
                          ).join(SEP)}
                          {'\u00a0'}
                          {t('ideas.g')}
                        </span>
                      )}
                      <span className="ideas__line">
                        <LeftAfter left={o.left} kcalOnly={kcalOnly} />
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
                  <Badge>
                    {t('recipe' in o ? 'ideas.recipe' : 'ideas.had')}
                  </Badge>
                </ListRow>
              ))}
            </List>
          )}
          {ai.state !== 'idle' && (
            <section className="ideas__block" aria-label={t('ideas.ai')}>
              {/* The demo row names the AI ideas itself. */}
              {ai.state !== 'demo' && (
                <p ref={titleRef} className="list__title" tabIndex={-1}>
                  {t(
                    !ideas.length
                      ? 'ideas.ai'
                      : !asked.fridge
                        ? 'ideas.ai_taste'
                        : typeof asked.whose === 'number'
                          ? asked.rest
                            ? 'ideas.ai_both_shared'
                            : 'ideas.ai_fridge_shared'
                          : asked.rest
                            ? 'ideas.ai_both'
                            : 'ideas.ai_fridge',
                  )}
                </p>
              )}
              {lock}
              {/* Always here, so a screen reader hears it appear. */}
              <p role="status" className={outdated ? 'ideas__hint' : 'sr-only'}>
                {outdated ? t('ideas.outdated') : ''}
              </p>
              {ideas.length > 0 && (
                <div className="ideas__ai">
                  {ideas.map((idea) => (
                    <IdeaCard
                      key={idea.name}
                      idea={idea}
                      kcalOnly={kcalOnly}
                      onLog={() => onLogIdea(idea)}
                      onRecipe={() => onRecipe(idea)}
                    />
                  ))}
                </div>
              )}
              {(!ideas.length || ai.state === 'busy') && aiBlock()}
              {/* Always here, so a screen reader hears the changes. */}
              <p
                role="status"
                className={ai.state === 'busy' ? 'ideas__hint' : 'sr-only'}
              >
                {ai.state === 'busy'
                  ? t('ideas.thinking')
                  : ai.state === 'ok' && ai.added
                    ? t('ideas.added', { count: ai.added })
                    : ''}
              </p>
            </section>
          )}
        </div>
      )}
    </Sheet>
  );
}
