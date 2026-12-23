import {
  entryDay,
  movedTime,
  type MealType,
  type Offer,
  type OfferAccept,
} from '@oct/shared';

/** What the user changed before accepting. */
export type OfferChoice = { mealType?: MealType; day?: string };

/** The device's zone at the moment of eating, not now: the clocks may have changed since. */
const offsetAt = (iso: string) => -new Date(iso).getTimezoneOffset();

/**
 * The day the food was eaten on, by this device's clock, and for a night meal (00:00–03:59) the day
 * before, which it may belong to. `chosen` is the one picked in advance (ADR-0073 §4).
 */
export function offerDays(offer: Offer) {
  const offset = offsetAt(offer.eatenAt);
  const at = Date.parse(offer.eatenAt);
  const eaten = entryDay(at, offset, 'today');
  const before = entryDay(at, offset, 'yesterday');
  const night = before !== eaten;
  return { eaten, before, night, chosen: offer.prevDay ? before : eaten };
}

/** When and as what the offer is logged. */
export function offerWhen(
  offer: Offer,
  choice: OfferChoice = {},
  now = Date.now(),
): OfferAccept {
  const { eaten, before, chosen } = offerDays(offer);
  const localDate = choice.day ?? chosen;
  const at = { eatenAt: offer.eatenAt, tzOffsetMin: offsetAt(offer.eatenAt) };
  return {
    ...(localDate === eaten || localDate === before
      ? at
      : movedTime(at, localDate, now)),
    localDate,
    mealType: choice.mealType ?? offer.mealType,
  };
}
