import { useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Calendar, Check, ChevronRight } from 'lucide-react';
import { useLocation } from 'wouter';
import {
  addDays,
  dietKeys,
  dishNames,
  groupDishes,
  mealIllustration,
  wholeDishes,
  type Offer,
  type OfferAccept,
  type OfferItem,
  type Units,
} from '@oct/shared';
import { ApiError } from '../../api/client';
import { acceptOffer, declineOffer } from '../../api/offers';
import { seenSplit } from '../../api/splits';
import {
  useDb,
  useOffers,
  useProfile,
  useSplitNews,
  type SplitNews,
} from '../../data/DataContext';
import { settleOffer } from '../../data/offers';
import { withSplit } from '../../data/splits';
import { usePhotoSrc } from '../../data/thumbs';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { DayGrid } from '../../ui/CopyMealSheet/DayGrid';
import { DishIllustration } from '../../ui/DishIllustration/DishIllustration';
import { List, ListRow } from '../../ui/List/List';
import { MealTypeSegment } from '../../ui/MealTypeSegment/MealTypeSegment';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { PhotoViewer } from '../../ui/PhotoViewer/PhotoViewer';
import { Sheet } from '../../ui/Sheet/Sheet';
import { ShortName } from '../../ui/ShortName/ShortName';
import { statusOf } from '../../ui/SplitList/SplitList';
import { useToast } from '../../ui/Toast/Toast';
import { restore } from '../../ui/useModalDialog';
import { useWeight } from '../../ui/weightUnits';
import { isLate, localClock } from '../diary/mealTime';
import { refusalText, restoreWhole, splitActions } from '../meals/splitActions';
import { offerDays, offerWhen, type OfferChoice } from './offerWhen';
import { SplitNewsCard, type NewsAct } from './SplitNewsCard';
import { useExpiry } from './useExpiry';
import './SplitOffers.css';

type Act = 'accept' | 'decline';
const OUTCOMES = [
  'recalled',
  'expired',
  'canceled',
  'accepted',
  'declined',
] as const;
type Outcome = (typeof OUTCOMES)[number];

type Reply =
  | { state: 'busy' | 'failed'; act: Act }
  /** Someone was faster; `mealId` when the answer brought the meal. */
  | { state: 'closed'; outcome: Outcome; mealId?: string }
  | { state: 'gone' };

/** An offer the user pressed a button of: it stays on screen until answered, even if a sync drops it. */
type Held = {
  offer: Offer;
  reply: Reply;
  /** An earlier try got no answer, so what the server says next may be about that try. */
  tried: boolean;
};

/** Why the offer can't be answered any more; undefined for a failure worth another try. */
function outcomeOf(err: unknown): Outcome | undefined {
  if (!(err instanceof ApiError)) return;
  // The sender's account is gone, and the offer with it.
  if (err.status === 404) return 'canceled';
  if (err.code !== 'offer_closed') return;
  const status = (err.details as { status?: unknown } | undefined)?.status;
  return OUTCOMES.find((o) => o === status) ?? 'canceled';
}

/** Nothing to restore any more: accepted or restored elsewhere, or the meal is gone. */
const isOver = (err: unknown) =>
  err instanceof ApiError &&
  (err.code === 'split_meal_gone' ||
    (err.code === 'split_closed' &&
      (err.details as { status?: unknown } | undefined)?.status !== 'pending'));

/**
 * Dishes others offer the user (OCT-1221 §4), then news of the user's own offers that came to
 * nothing (§3): one card on Today, the rest in a sheet.
 */
export function SplitOffers({
  today,
  units,
  hidden,
}: {
  today: string;
  units: Units;
  /** Meals just deleted, still with «Undo». */
  hidden: ReadonlySet<string>;
}) {
  const { t } = useT();
  const db = useDb();
  const toast = useToast();
  const [, navigate] = useLocation();
  const { dayName } = useWords(today);
  const offers = useOffers();
  const splits = useSplitNews();
  const diet = useProfile()?.diet;
  const limited = !!diet && (dietKeys(diet).length > 0 || !!diet.custom);
  const [held, setHeld] = useState<Record<number, Held>>({});
  const [choices, setChoices] = useState<Record<number, OfferChoice>>({});
  const [all, setAll] = useState(false);
  const [detailsId, setDetailsId] = useState<number>();
  const [declineId, setDeclineId] = useState<number>();
  const [newsActs, setNewsActs] = useState<
    Record<number, NewsAct | 'done' | undefined>
  >({});
  // A ref, not the state: a double tap lands before the re-render.
  const busy = useRef(new Set<number>());
  const root = useRef<HTMLDivElement>(null);
  useExpiry(offers);
  useExpiry(splits);

  // A passed deadline does not move the sync counter, so it is checked here too.
  const list = [
    ...(offers ?? []).filter(
      (o) => !held[o.id] && Date.parse(o.expiresAt) > Date.now(),
    ),
    ...Object.values(held).flatMap((h) =>
      h.reply.state === 'gone' ? [] : [h.offer],
    ),
  ].sort((a, b) => a.id - b.id);
  const details = list.find((o) => o.id === detailsId);
  const declining = list.find((o) => o.id === declineId);
  // Not before the offers are read: they go first.
  const news = (offers && splits ? splits : []).flatMap((split) => {
    const outcome = statusOf(split);
    return (outcome === 'declined' ||
      outcome === 'expired' ||
      outcome === 'canceled') &&
      newsActs[split.id] !== 'done' &&
      !hidden.has(split.mealClientId)
      ? [{ split, outcome }]
      : [];
  });
  if (all && !list.length && !news.length) setAll(false);

  /** The pressed button is gone: on to the next offer, in the sheet when it is open, else to the screen's title. */
  const focusNext = () => {
    // The answer may come after the user has left the screen.
    if (!root.current) return;
    const next = (
      root.current.querySelector('dialog[open]') ?? root.current
    ).querySelector<HTMLElement>('.split-offer button:not(:disabled)');
    if (next) return restore(next);
    const title = document.querySelector('h1');
    if (title) restore(title, true);
  };

  const send = async (offer: Offer, act: Act) => {
    if (busy.current.has(offer.id)) return;
    busy.current.add(offer.id);
    const tried = held[offer.id]?.tried ?? false;
    const show = (reply: Reply, failed = tried) =>
      setHeld((h) => ({
        ...h,
        [offer.id]: { offer, reply, tried: failed },
      }));
    /** The offer is answered: its sheet closes now, so a toast does not go into it. */
    const finish = (reply: Reply) => {
      flushSync(() => {
        show(reply);
        setDetailsId(undefined);
      });
      if (reply.state === 'gone') focusNext();
    };
    // The server has the answer; a failed local write only waits for the next sync.
    const settle = (meal?: Awaited<ReturnType<typeof acceptOffer>>) =>
      settleOffer(db, offer.id, meal).catch(() => {});
    show({ state: 'busy', act });
    try {
      if (act === 'decline') {
        await declineOffer(offer.id);
        await settle();
        finish({ state: 'gone' });
        return;
      }
      let status = 0;
      const meal = await acceptOffer(
        offer.id,
        offerWhen(offer, choices[offer.id]),
        (s) => (status = s),
      );
      await settle(meal);
      if (status === 200 && !tried) {
        finish({
          state: 'closed',
          outcome: 'accepted',
          mealId: meal.clientId,
        });
        return;
      }
      finish({ state: 'gone' });
      // From the answer, not the choice: a repeat returns the meal as it was first made.
      toast({
        text: t('split_offer.logged', {
          meal: t(`meal.type.${meal.mealType}`).toLowerCase(),
          day: dayName(meal.localDate),
        }),
        icon: <Check />,
        action: {
          label: t('split_offer.open'),
          onClick: () => openMeal(meal.clientId),
        },
      });
    } catch (err) {
      const outcome = outcomeOf(err);
      if (!outcome) {
        show({ state: 'failed', act }, true);
        return;
      }
      await settle();
      finish(
        act === 'decline' && outcome === 'declined'
          ? { state: 'gone' }
          : { state: 'closed', outcome },
      );
    } finally {
      busy.current.delete(offer.id);
    }
  };

  const sendNews = async (split: SplitNews, act: NewsAct) => {
    if (busy.current.has(split.id)) return;
    busy.current.add(split.id);
    const show = (state?: NewsAct | 'done') =>
      setNewsActs((acts) => ({ ...acts, [split.id]: state }));
    /** The card goes now, so a toast does not go into its closing sheet. */
    const finish = () => {
      flushSync(() => show('done'));
      focusNext();
    };
    show(act);
    try {
      if (act === 'restore') {
        const { done } = await restoreWhole(
          splitActions(db, split.mealClientId),
          split,
        );
        finish();
        toast({ text: t(done) });
      } else if ((await withSplit(db, seenSplit(split.id))).split.seen)
        finish();
      else {
        // This device's clock is ahead: for the server the offer still waits.
        show();
        toast({ text: t('split.news.keep_failed') });
      }
    } catch (err) {
      if (act === 'restore' && isOver(err)) finish();
      else show();
      toast({
        text:
          act === 'restore'
            ? refusalText(t, err, split)
            : t('split.news.keep_failed'),
      });
    } finally {
      busy.current.delete(split.id);
    }
  };
  const openMeal = (clientId: string) =>
    navigate(`/meal/${encodeURIComponent(clientId)}`);

  // Not null: the ref tells focusNext that the screen is still open.
  if (!list.length && !news.length) return <div ref={root} hidden />;

  const actsOf = (offer: Offer) => ({
    reply: held[offer.id]?.reply,
    onAccept: () => void send(offer, 'accept'),
    onDecline: () => setDeclineId(offer.id),
  });
  const newsCard = ({ split, outcome }: (typeof news)[number], more = 0) => {
    const act = newsActs[split.id];
    return (
      <SplitNewsCard
        key={split.id}
        news={split}
        outcome={outcome}
        day={
          split.meal.localDate === today
            ? undefined
            : dayName(split.meal.localDate)
        }
        act={act === 'done' ? undefined : act}
        onAct={(a) => void sendNews(split, a)}
        more={<More count={more} news onClick={() => setAll(true)} />}
      />
    );
  };
  const card = (offer: Offer, more = 0) => {
    const reply = held[offer.id]?.reply;
    return reply?.state === 'closed' ? (
      <ClosedCard
        key={offer.id}
        name={offer.fromName}
        outcome={reply.outcome}
        tried={held[offer.id]!.tried}
        more={more}
        news={news.length > 0}
        onMore={() => setAll(true)}
        onOpen={reply.mealId ? () => openMeal(reply.mealId!) : undefined}
        onClose={() => {
          flushSync(() =>
            setHeld((s) => ({
              ...s,
              [offer.id]: { ...s[offer.id]!, reply: { state: 'gone' } },
            })),
          );
          focusNext();
        }}
      />
    ) : (
      <OfferCard
        key={offer.id}
        offer={offer}
        when={offerWhen(offer, choices[offer.id])}
        today={today}
        units={units}
        limited={limited}
        more={more}
        news={news.length > 0}
        onMore={() => setAll(true)}
        onDetails={() => setDetailsId(offer.id)}
        {...actsOf(offer)}
      />
    );
  };

  return (
    <div ref={root}>
      {list[0]
        ? card(list[0], list.length + news.length - 1)
        : newsCard(news[0]!, news.length - 1)}
      {all && (
        <Sheet
          open
          title={t(news.length ? 'split.news.title' : 'split_offer.title')}
          onClose={() => setAll(false)}
        >
          <div className="split-offers">
            {list.map((o) => card(o))}
            {news.map((n) => newsCard(n))}
          </div>
        </Sheet>
      )}
      {details && (
        <OfferSheet
          offer={details}
          choice={choices[details.id] ?? {}}
          onChoice={(choice) =>
            setChoices((c) => ({
              ...c,
              [details.id]: { ...c[details.id], ...choice },
            }))
          }
          today={today}
          units={units}
          limited={limited}
          onClose={() => setDetailsId(undefined)}
          {...actsOf(details)}
        />
      )}
      <ConfirmDialog
        open={!!declining}
        title={t('split_offer.decline_ask.title')}
        body={t('split_offer.decline_ask.body', {
          name: declining?.fromName ?? '',
        })}
        confirmLabel={t('split_offer.decline')}
        tone="primary"
        stack
        onConfirm={() => {
          setDeclineId(undefined);
          if (declining) void send(declining, 'decline');
        }}
        onCancel={() => setDeclineId(undefined)}
      />
    </div>
  );
}

/** Days, times and amounts of an offer in the user's words and units. */
function useWords(today: string, units?: Units) {
  const { t, num, locale } = useT();
  const w = useWeight(units);
  const date = (day: string) =>
    new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
      timeZone: 'UTC',
    }).format(new Date(`${day}T00:00:00Z`));
  const near = (day: string) =>
    day === today
      ? 'today'
      : day === addDays(today, -1)
        ? 'yesterday'
        : undefined;
  return {
    /** «today», «yesterday», else the date. */
    dayName: (day: string) => {
      const n = near(day);
      return n ? t(`split_offer.${n}`) : date(day);
    },
    /** «Yesterday, December 21», else the date. */
    dayTitle: (day: string) => {
      const n = near(day);
      return n ? `${t(`day.${n}`)}, ${date(day)}` : date(day);
    },
    time: (when: OfferAccept) =>
      new Intl.DateTimeFormat(locale, {
        timeStyle: 'short',
        timeZone: 'UTC',
      }).format(localClock(when)),
    kcal: (items: OfferItem[]) =>
      t('meal.kcal', { n: num(items.reduce((s, i) => s + i.kcal, 0)) }),
    /** Grams and millilitres apart; a dish with kcal alone has no weight. */
    weights: (items: OfferItem[]) =>
      (['g', 'ml'] as const).flatMap((unit) => {
        const grams = items.flatMap((i) =>
          i.grams !== null && (i.unit ?? 'g') === unit ? [i.grams] : [],
        );
        return grams.length
          ? [w.as(unit).text(grams.reduce((s, g) => s + g, 0))]
          : [];
      }),
    macros: (items: OfferItem[]) => {
      const sum = (key: 'proteinG' | 'fatG' | 'carbsG') =>
        num(items.reduce((s, i) => s + i[key], 0));
      return t('report.details.pfc', {
        p: sum('proteinG'),
        f: sum('fatG'),
        c: sum('carbsG'),
      });
    },
    name: (item: { name: string }) => item.name || t('quick.untitled'),
  };
}

type ActsProps = {
  reply: Reply | undefined;
  onAccept: () => void;
  onDecline: () => void;
};

type ViewProps = ActsProps & {
  offer: Offer;
  today: string;
  units: Units;
  /** The user has dietary restrictions: say the dish was not checked against them (AC-H.3). */
  limited: boolean;
};

function OfferCard({
  offer,
  when,
  today,
  units,
  limited,
  more,
  news,
  onMore,
  onDetails,
  ...acts
}: ViewProps & {
  when: OfferAccept;
  more: number;
  news: boolean;
  onMore: () => void;
  onDetails: () => void;
}) {
  const { t } = useT();
  const words = useWords(today, units);
  const { items } = offer;
  const day = `${t(`meal.type.${when.mealType}`)}\u00a0· ${words.dayName(when.localDate)}, ${words.time(when)}${isLate(when) ? ` (${t('meal.status.late')})` : ''}`;
  return (
    <section
      className="split-offer"
      aria-label={t('split_offer.label', { name: offer.fromName })}
    >
      <p className="split-offer__from">
        {t('split_offer.from', { name: offer.fromName })}
      </p>
      <div className="split-offer__body">
        <OfferPhoto offer={offer} />
        <div className="split-offer__text">
          <p className="split-offer__names">
            {wholeDishes(items).map(words.name).join(', ')}
          </p>
          <p className="split-offer__sum">
            {[words.kcal(items), ...words.weights(items)].join(' · ')}
          </p>
          <p className="split-offer__note">{words.macros(items)}</p>
        </div>
      </div>
      {limited && <p className="split-offer__note">{t('split_offer.diet')}</p>}
      <button
        type="button"
        className="split-offer__when"
        aria-label={`${t('split_offer.where')}: ${day}`}
        onClick={onDetails}
      >
        <Calendar aria-hidden="true" />
        <span>{day}</span>
        <ChevronRight aria-hidden="true" />
      </button>
      <Acts {...acts} small />
      <More count={more} news={news} onClick={onMore} />
    </section>
  );
}

function More({
  count,
  news,
  onClick,
}: {
  count: number;
  /** Not only offers to answer: news of the user's own ones too. */
  news: boolean;
  onClick: () => void;
}) {
  const { t } = useT();
  return count > 0 ? (
    <button type="button" className="split-offer__more" onClick={onClick}>
      <span>{t(news ? 'split.news.more' : 'split_offer.more', { count })}</span>
      <ChevronRight aria-hidden="true" />
    </button>
  ) : null;
}

/** «Accept» and «Decline» with why they can't be pressed or what went wrong. */
function Acts({
  reply,
  onAccept,
  onDecline,
  small = false,
}: ActsProps & { small?: boolean }) {
  const { t } = useT();
  const online = useOnline();
  const act = reply?.state === 'busy' ? reply.act : undefined;
  return (
    <>
      {reply?.state === 'failed' && (
        <Banner tone="danger">{t(`split_offer.${reply.act}_failed`)}</Banner>
      )}
      <div
        className={`split-offer__acts${small ? '' : ' split-offer__acts--stack'}`}
      >
        <Button
          small={small}
          disabled={!online || act === 'decline'}
          loading={act === 'accept'}
          onClick={onAccept}
        >
          {t('split_offer.accept')}
        </Button>
        <Button
          variant="plain"
          small={small}
          disabled={!online || act === 'accept'}
          loading={act === 'decline'}
          onClick={onDecline}
        >
          {t('split_offer.decline')}
        </Button>
      </div>
      {!online && (
        <p className="split-offer__note">{t('split_offer.offline')}</p>
      )}
    </>
  );
}

/** The answer came too late: what became of the offer, in the card's place until «Got it» (AC-E.7). */
function ClosedCard({
  name,
  outcome,
  tried,
  more,
  news,
  onMore,
  onOpen,
  onClose,
}: {
  name: string;
  outcome: Outcome;
  tried: boolean;
  more: number;
  news: boolean;
  onMore: () => void;
  onOpen?: () => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const button = useRef<HTMLButtonElement>(null);
  // The pressed button is gone; from here a screen reader reads what happened.
  useEffect(() => {
    if (button.current) restore(button.current);
  }, []);
  // «On another device» may be untrue after a try of this one that got no answer.
  const own = tried && (outcome === 'accepted' || outcome === 'declined');
  const id = useId();
  return (
    <section
      className="split-offer split-offer--closed"
      aria-label={t('split_offer.label', { name })}
    >
      <div id={id}>
        <p className="split-offer__from">
          {t(`split_offer.closed.${outcome}`)}
        </p>
        {!own && (
          <p className="split-offer__sum">
            {t(`split_offer.closed.${outcome}_body`, { name })}
          </p>
        )}
      </div>
      <div className="split-offer__acts">
        <Button
          ref={button}
          variant="tonal"
          small
          aria-describedby={id}
          onClick={onOpen ?? onClose}
        >
          {t(onOpen ? 'split_offer.open_entry' : 'common.got_it')}
        </Button>
      </div>
      <More count={more} news={news} onClick={onMore} />
    </section>
  );
}

/** The photo, a tap opens it whole; offline, without one or when it fails — the dish's illustration. */
function OfferPhoto({ offer, large }: { offer: Offer; large?: boolean }) {
  const { t } = useT();
  const online = useOnline();
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  const photo = online ? offer.photo : null;
  const src = usePhotoSrc(photo?.id, 'offer');
  const full = usePhotoSrc(open && photo?.full ? photo.id : null, 'full');
  useEffect(() => setBroken(false), [online]);
  if (!src || broken)
    return large ? null : (
      <DishIllustration
        id={mealIllustration(wholeDishes(offer.items))}
        size="var(--thumb-size)"
      />
    );
  return (
    <>
      <button
        type="button"
        className={`split-offer__photo${large ? ' split-offer__photo--large' : ''}`}
        aria-label={t('photoViewer.open')}
        onClick={() => setOpen(true)}
      >
        <img src={src} alt="" onError={() => setBroken(true)} />
      </button>
      <PhotoViewer
        open={open}
        onClose={() => setOpen(false)}
        preview={src}
        // Sent as a preview: that is the whole photo there is, not an expired one.
        full={photo?.full ? full : src}
        title={t('split_offer.from', { name: offer.fromName })}
        alt={dishNames(offer.items).join(', ')}
      />
    </>
  );
}

/** A ref: scrolls to what has just appeared (jsdom has no scrolling). */
const intoView = (el: HTMLElement | null) =>
  el?.scrollIntoView?.({ block: 'nearest' });

/** A row, or a dish with parts as their sum. */
function OfferDish({
  dish,
  items,
  count,
  words,
}: {
  dish: Pick<OfferItem, 'name' | 'illustration'>;
  items: OfferItem[];
  /** «3 parts» of a dish with parts. */
  count?: string;
  words: ReturnType<typeof useWords>;
}) {
  return (
    <div className="split-offer__dish">
      <DishIllustration id={dish.illustration} />
      <div className="split-offer__text">
        <p className="split-offer__dish-head">
          <span>{words.name(dish)}</span>
          <span>{words.kcal(items)}</span>
        </p>
        <p className="split-offer__note">
          {[
            ...(count ? [count] : []),
            ...words.weights(items),
            words.macros(items),
          ].join(' · ')}
        </p>
      </div>
    </div>
  );
}

/** Every dish on its own, with its parts, and where the meal goes (OCT-1221 §4 «Details»). */
function OfferSheet({
  offer,
  choice,
  onChoice,
  today,
  units,
  limited,
  onClose,
  ...acts
}: ViewProps & {
  choice: OfferChoice;
  onChoice: (choice: OfferChoice) => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const words = useWords(today, units);
  const [picking, setPicking] = useState(false);
  const { items } = offer;
  const { eaten, before, night } = offerDays(offer);
  const when = offerWhen(offer, choice);
  return (
    <Sheet
      open
      onClose={onClose}
      title={<ShortName text={t('split_offer.from')} name={offer.fromName} />}
      footer={<Acts {...acts} />}
    >
      <div className="split-offers">
        <OfferPhoto offer={offer} large />
        <List
          footer={[
            t('split_offer.sum', {
              list: [words.kcal(items), ...words.weights(items)].join(', '),
            }),
            items.some((i) => i.estimated) && t('split_offer.estimated'),
            limited && t('split_offer.diet'),
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {groupDishes(items).map(({ partOf, items: parts, at }) => {
            const count = t('edit.group.parts', { count: parts.length });
            return (
              <li key={at[0]} className="list__item split-offer__item">
                <OfferDish
                  dish={partOf ?? parts[0]!}
                  items={parts}
                  count={partOf ? count : undefined}
                  words={words}
                />
                {partOf && (
                  <ul className="split-offer__parts" aria-label={count}>
                    {parts.map((part, i) => (
                      <li key={i} className="split-offer__item">
                        <OfferDish dish={part} items={[part]} words={words} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </List>
        <section className="split-offer__where">
          <h3 className="list__title" id="split-offer-where">
            {t('split_offer.where')}
          </h3>
          <MealTypeSegment
            value={when.mealType}
            onChange={(mealType) => onChoice({ mealType })}
          />
          {night ? (
            <ul
              className="list__rows"
              role="radiogroup"
              aria-label={t('split_offer.day')}
            >
              {[before, eaten].map((day) => (
                <li key={day} className="list__item" role="none">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={day === when.localDate}
                    className="list-row list-row--interactive"
                    onClick={() => onChoice({ day })}
                  >
                    <span className="list-row__label">
                      {words.dayTitle(day)}
                      <span className="list-row__description">
                        {day === before
                          ? t('split_offer.late')
                          : words.time(when)}
                      </span>
                    </span>
                    <span className="split-offer__check" aria-hidden="true">
                      {day === when.localDate && <Check />}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <>
              <List>
                <ListRow
                  icon={<Calendar aria-hidden="true" />}
                  description={words.time(when)}
                  expanded={picking}
                  onClick={() => setPicking(!picking)}
                >
                  {words.dayTitle(when.localDate)}
                </ListRow>
              </List>
              {picking && (
                // Opens under the pinned buttons on a phone: bring it into view.
                <div ref={intoView}>
                  <DayGrid
                    today={today}
                    date={when.localDate}
                    onDate={(day) => onChoice({ day })}
                    labelledBy="split-offer-where"
                  />
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </Sheet>
  );
}
