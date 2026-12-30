import { groupDishes, sumDay } from '@oct/shared';
import { useId, type ReactNode } from 'react';
import type { SplitNews } from '../../data/DataContext';
import { useT } from '../../i18n';
import { SEP } from '../../i18n/translate';
import { Button } from '../../ui/Button/Button';
import { useSendBlock } from '../meals/splitActions';
import './SplitOffers.css';

export type NewsAct = 'restore' | 'keep';

/** The sender's own offer came to nothing (OCT-1221 §3): my part stays, one tap restores the whole. */
export function SplitNewsCard({
  news,
  outcome,
  day,
  act,
  onAct,
  more,
}: {
  news: SplitNews;
  outcome: 'declined' | 'expired' | 'canceled';
  /** The meal's day, unless it is today. */
  day?: string;
  /** The request on its way. */
  act?: NewsAct;
  onAct: (act: NewsAct) => void;
  more?: ReactNode;
}) {
  const { t, num } = useT();
  const id = useId();
  const block = useSendBlock(news.mealClientId);
  const { meal, dishName } = news;
  // Recognized again, the entry is the whole: there is no share in it and nothing to take back.
  const part = !!meal.split && !news.whole;
  // Two dishes or parts with one name, or a renamed one: which is mine is unknown.
  const [mine, other] =
    dishName === null
      ? [meal]
      : [
          ...meal.items.filter((item) => item.name === dishName),
          ...groupDishes(meal.items).flatMap(({ partOf, items }) =>
            partOf?.name === dishName ? [sumDay(items)] : [],
          ),
        ];
  return (
    <section
      className="split-offer split-offer--closed"
      aria-labelledby={`${id}-title`}
    >
      <div id={id}>
        <p id={`${id}-title`} className="split-offer__from">
          {t(`split.news.${outcome}`, {
            name: news.toName ?? t('split.no_name'),
          })}
        </p>
        <p className="split-offer__note">
          {[
            dishName === null
              ? t(`split.whole.${meal.mealType}`)
              : dishName || t('quick.untitled'),
            day,
          ]
            .filter(Boolean)
            .join(SEP)}
        </p>
        {part && (
          <p className="split-offer__sum">
            {mine && !other
              ? t('split.news.kept_kcal', {
                  kcal: t('meal.kcal', { n: num(mine.kcal) }),
                })
              : t('split.news.kept')}
          </p>
        )}
      </div>
      <div className="split-offer__acts">
        {part && (
          <Button
            variant="tonal"
            small
            aria-describedby={id}
            disabled={!!block || act === 'keep'}
            loading={act === 'restore'}
            onClick={() => onAct('restore')}
          >
            {t('split.restore')}
          </Button>
        )}
        <Button
          variant={part ? 'plain' : 'tonal'}
          small
          aria-describedby={id}
          disabled={block === 'offline' || act === 'restore'}
          loading={act === 'keep'}
          onClick={() => onAct('keep')}
        >
          {t('split.news.keep')}
        </Button>
      </div>
      {block && block !== 'demo' && (part || block === 'offline') && (
        <p className="split-offer__note">{t(`split.later.${block}`)}</p>
      )}
      {more}
    </section>
  );
}
