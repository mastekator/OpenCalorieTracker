import { useState } from 'react';
import { CookingPot, Eye, Refrigerator, Sparkle } from 'lucide-react';
import { isUnanswered } from '../../api/client';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useMoveText, type MoveCounts } from '../kitchen/MoveSheet';
import { useSubmit } from './PeopleSheets';
import { Facts } from './RecipeAccessSheets';
import './people.css';

/** Before the fridge is shared: four facts; only its button shares it (OCT-1233 B1, AC-A.3). */
export function OpenFridgeSheet({
  name,
  onOpen,
  onClose,
}: {
  name: string;
  onOpen: () => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useT();
  const online = useOnline();
  const { busy, error, run } = useSubmit();
  return (
    <Sheet
      open
      title={t('people.fridge_open_title')}
      onClose={onClose}
      footer={
        <div className="people-sheet__actions">
          {error && <Banner tone="danger">{t('people.recipes_failed')}</Banner>}
          {!online && (
            <p className="people__note">{t('people.share_offline')}</p>
          )}
          <Button
            loading={busy}
            disabled={!online}
            onClick={() => void run(onOpen)}
          >
            {t('people.fridge_open_ok')}
          </Button>
          <Button variant="plain" onClick={onClose}>
            {t('people.not_now')}
          </Button>
        </div>
      }
    >
      <div className="people-sheet">
        <p className="people-sheet__name">{name}</p>
        <Facts
          items={[
            [
              <Refrigerator />,
              t('people.fridge_list'),
              t('people.fridge_list_hint'),
            ],
            [
              <CookingPot />,
              t('people.fridge_dishes'),
              t('people.fridge_dishes_hint'),
            ],
            [
              <Eye />,
              t('people.fridge_left'),
              t('people.fridge_left_hint'),
              true,
            ],
            [<Sparkle />, t('people.fridge_ai'), t('people.fridge_ai_hint')],
          ]}
        />
      </div>
    </Sheet>
  );
}

/** For the one who got the access: the same warning, the way there and out (AC-A.4). */
export function GotFridgeSheet({
  name,
  onGo,
  onOptOut,
  onClose,
}: {
  name: string;
  onGo: () => void;
  onOptOut: () => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const online = useOnline();
  return (
    <Sheet
      open
      title={t('people.fridge')}
      onClose={onClose}
      footer={
        <div className="people-sheet__actions">
          {!online && (
            <p className="people__note">{t('people.share_offline')}</p>
          )}
          <Button variant="tonal" onClick={onGo}>
            {t('people.fridge_got_go')}
          </Button>
          <Button variant="danger" disabled={!online} onClick={onOptOut}>
            {t('people.recipes_got_opt_out')}
          </Button>
        </div>
      }
    >
      <div className="people-sheet">
        <p className="people-sheet__name">{name}</p>
        <Facts
          items={[
            [
              <Refrigerator />,
              t('people.fridge_got'),
              t('people.fridge_got_hint'),
            ],
            [
              <Eye />,
              t('people.fridge_got_left'),
              t('people.fridge_got_left_hint'),
              true,
            ],
            // Their cooked dishes are named to the owner's AI too (ADR-0096 §1).
            [<Sparkle />, t('people.fridge_ai'), t('people.fridge_ai_hint')],
          ]}
        />
      </div>
    </Sheet>
  );
}

/** A fridge that closes: all there is in it and what is copied; none: not loaded on this device. */
export type EndingFridge = {
  mine: boolean;
  counts?: { whole: MoveCounts; copy: MoveCounts };
};

/**
 * One sheet for the owner closing, the other person leaving and the connection removed (OCT-1233 B4):
 * what stays with each, before it is confirmed (AC-C.27).
 */
export function EndFridgeSheet({
  side,
  name,
  fridges,
  onEnd,
  onClose,
}: {
  side: 'own' | 'guest' | 'link';
  name: string;
  /** Two when both opened theirs and the connection is removed. */
  fridges: EndingFridge[];
  /** Resolves when done, the caller closes the sheet; a rejection keeps it open with the reason. */
  onEnd: () => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useT();
  const online = useOnline();
  const { busy, error, run } = useSubmit();
  const [lost, setLost] = useState(false);
  const title = {
    own: t('people.fridge_end.own_title'),
    guest: t('people.fridge_end.guest_title'),
    link: t('people.remove_title'),
  }[side];
  const ok = {
    own: t('people.fridge_end.own_ok'),
    guest: t('people.fridge_end.guest_ok'),
    link: t('people.remove'),
  }[side];
  const some = fridges.some(
    ({ counts: c }) => !c || c.copy.items > 0 || c.copy.dishes > 0,
  );
  return (
    <Sheet
      open
      title={title}
      onClose={onClose}
      footer={
        <div className="people-sheet__actions">
          {error && (
            <Banner tone="danger">
              {t(`people.fridge_end.${lost ? 'lost' : 'failed'}`)}
            </Banner>
          )}
          {!online && (
            <p className="people__note">{t('people.share_offline')}</p>
          )}
          <Button
            variant="danger"
            loading={busy}
            disabled={!online}
            onClick={() =>
              void run(() =>
                onEnd().catch((err: unknown) => {
                  setLost(isUnanswered(err));
                  throw err;
                }),
              )
            }
          >
            {ok}
          </Button>
          <Button variant="plain" onClick={onClose}>
            {t('common.cancel')}
          </Button>
        </div>
      }
    >
      <div className="people-sheet">
        <p className="people-sheet__name">{name}</p>
        {side === 'link' && (
          <p className="people__note">{t('people.fridge_end.link_body')}</p>
        )}
        {fridges.map((fridge) => (
          <Sides
            key={String(fridge.mine)}
            {...fridge}
            name={name}
            titled={fridges.length > 1}
          />
        ))}
        {some && <p className="people__note">{t('people.fridge_end.both')}</p>}
      </div>
    </Sheet>
  );
}

/** What the owner keeps and what the other person gets. */
function Sides({
  mine,
  counts,
  name,
  titled,
}: EndingFridge & { name: string; titled: boolean }) {
  const { t } = useT();
  const none =
    !!counts && !counts.copy.items && !counts.copy.dishes
      ? t(`people.fridge_end.none_${mine ? 'theirs' : 'yours'}`)
      : undefined;
  return (
    <section className="people-sheet">
      {titled && (
        <h3 className="people-sheet__name">
          {mine
            ? t('people.fridge_end.mine')
            : t('fridge.history.whose', { name })}
        </h3>
      )}
      <div className="people-sides">
        <Side
          who={mine ? t('people.fridge_end.you_keep') : name}
          counts={counts?.whole}
          what={t('people.fridge_end.whole')}
        />
        <Side
          who={mine ? name : t('people.fridge_end.you_get')}
          counts={counts?.copy}
          what={
            none ?? t(`people.fridge_end.copy_${mine ? 'theirs' : 'yours'}`)
          }
        />
      </div>
    </section>
  );
}

function Side({
  who,
  counts,
  what,
}: {
  who: string;
  counts?: MoveCounts;
  what: string;
}) {
  const { t } = useT();
  const text = useMoveText();
  // One under the other: a number must not part from its word.
  const lines =
    counts &&
    [text({ ...counts, dishes: 0 }), text({ ...counts, items: 0 })].filter(
      Boolean,
    );
  return (
    <div className="people-sides__side">
      <p className="people__note">{who}</p>
      {lines?.map((line) => (
        <b key={line}>{line}</b>
      ))}
      {lines?.length === 0 && <b>{t('people.fridge_end.nothing')}</b>}
      <p className="people__note">{what}</p>
    </div>
  );
}
