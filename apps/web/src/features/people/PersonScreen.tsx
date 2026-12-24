import { useId, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { BookOpen, Utensils } from 'lucide-react';
import { Redirect, useLocation } from 'wouter';
import type { Person } from '@oct/shared';
import {
  declineRecipes,
  removePerson,
  shareDishes,
  shareRecipes,
} from '../../api/people';
import { useDb, usePeople, useRecipes } from '../../data/DataContext';
import { storePerson } from '../../data/people';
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
import { PEOPLE_PATH } from './joinCode';
import { GotRecipesSheet, OpenRecipesSheet } from './RecipeAccessSheets';

/** What is asked or shown over the screen. */
type Step = 'open' | 'close' | 'got' | 'opt_out' | 'remove';

/** `/settings/people/:id`: what I open to the person, what they open to me, removing (OCT-1221 §5). */
export function PersonScreen({ id }: { id: number }) {
  const { t } = useT();
  const toast = useToast();
  const db = useDb();
  const online = useOnline();
  const hint = useId();
  const [, navigate] = useLocation();
  const people = usePeople();
  const hidden = useRecipes()?.filter((r) => r.hidden).length ?? 0;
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
    setStep(null);
    try {
      await removePerson(id);
    } catch (err) {
      if (codeOf(err) !== 'not_found') return failed(err);
    }
    toast({ text: t('people.removed') });
    await storePerson(db, id, null);
  };

  const on = (what: 'dishes' | 'recipes') =>
    turning?.what === what ? turning.on : !!person.shares[what];
  const theirs = !!person.sharesWithMe.recipes;
  const close = () => setStep(null);
  const switchFor = (
    what: 'dishes' | 'recipes',
    onChange: (on: boolean) => void,
  ) => (
    <Switch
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
      </List>
      <List title={t('people.they_share')} footer={t('people.they_only')}>
        <ListRow
          icon={<Utensils />}
          value={t(person.sharesWithMe.dishes ? 'people.on' : 'people.off')}
        >
          {t('people.dishes')}
        </ListRow>
        <TheirRecipesRow open={theirs} onClick={() => setStep('got')} />
      </List>
      <div className="settings__logout">
        <List>
          <ListRow
            danger
            chevron={false}
            disabled={!online}
            onClick={() => online && setStep('remove')}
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
          void write(() => declineRecipes(id)).catch(failed);
        }}
        onCancel={close}
      />
      <ConfirmDialog
        open={step === 'remove'}
        stack
        title={t('people.remove_title')}
        body={t('people.remove_body', { name: person.name })}
        confirmLabel={t('people.remove_ok')}
        onConfirm={() => void remove()}
        onCancel={close}
      />
    </div>
  );
}

/** Open: a button to the sheet. Closed: plain text, which takes over the focus the button had. */
function TheirRecipesRow({
  open,
  onClick,
}: {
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
      icon={<BookOpen />}
      value={t(open ? 'people.on' : 'people.off')}
      onClick={open ? onClick : undefined}
    >
      <span ref={label} tabIndex={open ? undefined : -1}>
        {t('people.recipes')}
      </span>
    </ListRow>
  );
}
