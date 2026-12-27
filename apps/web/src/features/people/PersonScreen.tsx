import { useId, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { BookOpen, Refrigerator, Search, Utensils } from 'lucide-react';
import { Redirect, useLocation } from 'wouter';
import type { FridgeItem, Person, PersonShares } from '@oct/shared';
import {
  declineShare,
  removePerson,
  shareDishes,
  shareFridge,
  shareRecipes,
} from '../../api/people';
import {
  chooseFridge,
  refreshBoth,
  useDb,
  useFridges,
  usePeople,
  useReadyDishes,
  useRecipes,
} from '../../data/DataContext';
import { answerRecipeChecks, storePerson } from '../../data/people';
import { useT } from '../../i18n';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { List, ListRow } from '../../ui/List/List';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { PersonMark } from '../../ui/PersonMark/PersonMark';
import { Switch } from '../../ui/Switch/Switch';
import { useToast } from '../../ui/Toast/Toast';
import { restore } from '../../ui/useModalDialog';
import { codeOf } from '../admin/useAdminList';
import '../settings/settings.css';
import './people.css';
import {
  EndFridgeSheet,
  GotFridgeSheet,
  OpenFridgeSheet,
  type EndingFridge,
} from './FridgeAccessSheets';
import { PEOPLE_PATH } from './joinCode';
import {
  AllowChecksSheet,
  GotRecipesSheet,
  OpenRecipesSheet,
} from './RecipeAccessSheets';

/** What is asked or shown over the screen. */
type Step =
  | 'open'
  | 'close'
  | 'checks'
  | 'got'
  | 'opt_out'
  | 'open_fridge'
  | 'close_fridge'
  | 'got_fridge'
  | 'leave_fridge'
  | 'remove';

type Shared = keyof PersonShares;

/** `/settings/people/:id`: what I open to the person, what they open to me, removing (OCT-1221 §5). */
export function PersonScreen({ id }: { id: number }) {
  const { t } = useT();
  const toast = useToast();
  const db = useDb();
  const online = useOnline();
  const hint = useId();
  const recipesId = useId();
  const [, navigate] = useLocation();
  const people = usePeople();
  const hidden = useRecipes()?.filter((r) => r.hidden).length ?? 0;
  const fridges = useFridges();
  const ready = useReadyDishes();
  /** A switch's new position while the server answers. */
  const [turning, setTurning] = useState<{
    what: 'dishes' | 'recipes';
    on: boolean;
  } | null>(null);
  const [step, setStep] = useState<Step | null>(null);

  if (!people) return null;
  const person = people.find((p) => p.id === id);
  // Removed here or by the other person.
  if (!person) return <Redirect to={PEOPLE_PATH} replace />;

  /** Runs a write; a 404 means the other person has removed the connection. */
  const write = async (send: () => Promise<Person>) => {
    try {
      await storePerson(db, id, await send());
    } catch (err) {
      if (codeOf(err) !== 'not_found') throw err;
      flushSync(() => setStep(null)); // else the toast lands in the closing sheet
      toast({ text: t('people.removed') });
      await storePerson(db, id, null);
    }
  };
  const failed = (err: unknown) => toast({ text: t(`errors.${codeOf(err)}`) });
  const turn = async (what: 'dishes' | 'recipes', on: boolean) => {
    if (turning) return;
    setTurning({ what, on });
    await write(() =>
      what === 'dishes' ? shareDishes(id, on) : shareRecipes(id, on),
    ).catch(failed);
    setTurning(null);
  };
  const remove = async () => {
    try {
      await removePerson(id);
    } catch (err) {
      if (codeOf(err) !== 'not_found') throw err;
    }
    flushSync(() => setStep(null)); // else the toast lands in the closing sheet
    toast({ text: t('people.removed') });
    await storePerson(db, id, null);
  };

  const on = (what: Shared) =>
    turning?.what === what ? turning.on : !!person.shares[what];
  const theirs = !!person.sharesWithMe.recipes;
  const close = () => setStep(null);
  /** Every sheet about an ending shows numbers: brought up to date meanwhile. */
  const ask = (next: Step) => {
    setStep(next);
    if (person.shares.fridge || person.sharesWithMe.fridge)
      void refreshBoth(db, id);
  };
  /** By what is on this device: `addedBy` is the other person in one's own fridge, «me» in theirs. */
  const ending = (mine: boolean): EndingFridge => {
    const items = mine
      ? fridges?.own
      : fridges?.others.find((o) => o.id === id)?.items;
    const dishes = ready?.filter((r) => r.person === (mine ? undefined : id));
    const by = mine ? id : 'me';
    // Like «At home»: what ran out is not counted, and it is not copied.
    const home = items?.filter((i: FridgeItem) => !i.deletedAt && i.qty > 0);
    return {
      mine,
      counts: home &&
        dishes && {
          whole: { items: home.length, dishes: dishes.length },
          copy: {
            items: home.filter((i) => i.addedBy === by).length,
            dishes: dishes.filter((r) => r.dish.addedBy === by).length,
          },
        },
    };
  };
  const closing = [
    ...(person.shares.fridge ? [ending(true)] : []),
    ...(person.sharesWithMe.fridge ? [ending(false)] : []),
  ];
  const answer = async (allow: boolean) => {
    const allowed = await answerRecipeChecks(db, [id], allow);
    flushSync(close); // else the toast lands in the closing sheet
    if (!allowed) return;
    toast({ text: t('people.checks_allowed') });
    // The row it was opened from goes away.
    const recipes = document.getElementById(recipesId);
    if (recipes) restore(recipes, true);
  };
  const switchFor = (what: Shared, onChange: (on: boolean) => void) => (
    <Switch
      id={what === 'recipes' ? recipesId : undefined}
      checked={on(what)}
      onChange={onChange}
      label={`${t('people.i_share')}: ${t(`people.${what}`)}`}
      aria-disabled={!online}
      aria-describedby={online ? undefined : hint}
    />
  );
  return (
    <div className="settings">
      <div className="people-head">
        <PersonMark name={person.name} large />
        <h2 className="people-head__name">{person.name}</h2>
      </div>
      <List
        title={t('people.i_share')}
        footer={
          <span id={hint}>
            {t(online ? 'people.share_note' : 'people.share_offline')}
          </span>
        }
      >
        <ListRow
          icon={<Utensils />}
          disabled={!online}
          description={t(
            on('dishes') ? 'people.dishes_on' : 'people.dishes_off',
          )}
          value={switchFor('dishes', (v) => void turn('dishes', v))}
        >
          {t('people.dishes')}
        </ListRow>
        <ListRow
          icon={<BookOpen />}
          disabled={!online}
          description={
            !on('recipes')
              ? t('people.recipes_off')
              : hidden
                ? t('people.recipes_hidden', { count: hidden })
                : t('people.recipes_on')
          }
          // Never turns by itself: the sheet or the question does it.
          value={switchFor(
            'recipes',
            (v) => !turning && setStep(v ? 'open' : 'close'),
          )}
        >
          {t('people.recipes')}
        </ListRow>
        {/* null: not asked yet; none at all: an older server. */}
        {on('recipes') &&
          (person.shares.recipeChecks === null ||
            person.shares.recipeChecks === false) && (
            <ListRow
              icon={<Search />}
              disabled={!online}
              description={t('people.checks_none')}
              onClick={() => online && !turning && setStep('checks')}
            >
              {t('people.checks')}
            </ListRow>
          )}
        <ListRow
          icon={<Refrigerator />}
          disabled={!online}
          description={t(
            on('fridge') ? 'people.fridge_on' : 'people.fridge_off',
          )}
          value={switchFor(
            'fridge',
            (v) => !turning && ask(v ? 'open_fridge' : 'close_fridge'),
          )}
        >
          {t('people.fridge')}
        </ListRow>
      </List>
      <List title={t('people.they_share')} footer={t('people.they_only')}>
        <ListRow
          icon={<Utensils />}
          value={t(person.sharesWithMe.dishes ? 'people.on' : 'people.off')}
        >
          {t('people.dishes')}
        </ListRow>
        <TheirRow what="recipes" open={theirs} onClick={() => setStep('got')} />
        <TheirRow
          what="fridge"
          open={!!person.sharesWithMe.fridge}
          onClick={() => setStep('got_fridge')}
        />
      </List>
      <div className="settings__logout">
        <List>
          <ListRow
            danger
            chevron={false}
            disabled={!online}
            onClick={() => online && ask('remove')}
          >
            {t('people.remove')}
          </ListRow>
        </List>
      </div>
      {step === 'open' && (
        <OpenRecipesSheet
          name={person.name}
          onOpen={async () => {
            await write(() => shareRecipes(id, true));
            close();
          }}
          onClose={close}
        />
      )}
      {step === 'checks' && (
        <AllowChecksSheet
          names={[person.name]}
          onAnswer={answer}
          onClose={close}
        />
      )}
      {step === 'got' && theirs && (
        <GotRecipesSheet
          name={person.name}
          onGo={() => navigate('/kitchen')}
          onOptOut={() => setStep('opt_out')}
          onClose={close}
        />
      )}
      <ConfirmDialog
        open={step === 'close'}
        stack
        title={t('people.recipes_close_title')}
        body={t('people.recipes_close_body', { name: person.name })}
        confirmLabel={t('people.recipes_close_ok')}
        onConfirm={() => {
          close();
          void turn('recipes', false);
        }}
        onCancel={close}
      />
      <ConfirmDialog
        open={step === 'opt_out'}
        stack
        title={t('people.recipes_opt_out_title')}
        body={t('people.recipes_opt_out_body')}
        confirmLabel={t('people.recipes_opt_out_ok')}
        onConfirm={() => {
          close();
          void write(() => declineShare(id, 'recipes')).catch(failed);
        }}
        onCancel={close}
      />
      {step === 'open_fridge' && (
        <OpenFridgeSheet
          name={person.name}
          onOpen={async () => {
            await write(() => shareFridge(id, true));
            close();
          }}
          onClose={close}
        />
      )}
      {step === 'got_fridge' && person.sharesWithMe.fridge && (
        <GotFridgeSheet
          name={person.name}
          onGo={async () => {
            await chooseFridge(db, id);
            navigate('/kitchen', { state: { kitchenTab: 'fridge' } });
          }}
          onOptOut={() => ask('leave_fridge')}
          onClose={close}
        />
      )}
      {step === 'close_fridge' && person.shares.fridge && (
        <EndFridgeSheet
          side="own"
          name={person.name}
          fridges={[ending(true)]}
          onEnd={async () => {
            await write(() => shareFridge(id, false));
            close();
          }}
          onClose={close}
        />
      )}
      {step === 'leave_fridge' && person.sharesWithMe.fridge && (
        <EndFridgeSheet
          side="guest"
          name={person.name}
          fridges={[ending(false)]}
          onEnd={async () => {
            await write(() => declineShare(id, 'fridge'));
            close();
          }}
          onClose={close}
        />
      )}
      {step === 'remove' && closing.length > 0 && (
        <EndFridgeSheet
          side="link"
          name={person.name}
          fridges={closing}
          onEnd={remove}
          onClose={close}
        />
      )}
      <ConfirmDialog
        open={step === 'remove' && !closing.length}
        stack
        title={t('people.remove_title')}
        body={t('people.remove_body', { name: person.name })}
        confirmLabel={t('people.remove_ok')}
        onConfirm={() => {
          close();
          void remove().catch(failed);
        }}
        onCancel={close}
      />
    </div>
  );
}

/** Open: a button to the sheet. Closed: plain text, which takes over the focus the button had. */
function TheirRow({
  what,
  open,
  onClick,
}: {
  what: 'recipes' | 'fridge';
  open: boolean;
  onClick: () => void;
}) {
  const { t } = useT();
  const label = useRef<HTMLSpanElement>(null);
  const wasOpen = useRef(open);
  useLayoutEffect(() => {
    if (wasOpen.current && !open && document.activeElement === document.body)
      restore(label.current!, true);
    wasOpen.current = open;
  }, [open]);
  return (
    <ListRow
      icon={what === 'recipes' ? <BookOpen /> : <Refrigerator />}
      value={t(open ? 'people.on' : 'people.off')}
      onClick={open ? onClick : undefined}
    >
      <span ref={label} tabIndex={open ? undefined : -1}>
        {t(`people.${what}`)}
      </span>
    </ListRow>
  );
}
