import { useEffect, useRef, useState } from 'react';
import { Link2, UserPlus, Users } from 'lucide-react';
import { useLocation } from 'wouter';
import type {
  NewPeopleInvite,
  PeopleInvite,
  Person,
  PersonShares,
} from '@oct/shared';
import type { ClientErrorCode } from '../../api/client';
import {
  checkPeopleCode,
  createPeopleInvite,
  listPeopleInvites,
  setAccountName,
  withdrawPeopleInvite,
} from '../../api/people';
import { useSession } from '../../app/SessionContext';
import { useDb, usePeople } from '../../data/DataContext';
import { storePerson } from '../../data/people';
import { pullFresh } from '../../data/sync';
import { DEMO } from '../../demo/flag';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { List, ListRow } from '../../ui/List/List';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { PersonMark } from '../../ui/PersonMark/PersonMark';
import { ScreenState } from '../../ui/ScreenState/ScreenState';
import { restore } from '../../ui/useModalDialog';
import { useToast } from '../../ui/Toast/Toast';
import { codeOf } from '../admin/useAdminList';
import '../settings/settings.css';
import './people.css';
import {
  clearJoinCode,
  PEOPLE_PATH,
  useJoinCode,
  type PeopleState,
} from './joinCode';
import {
  AddPersonSheet,
  ConnectSheet,
  InviteReadySheet,
  NameSheet,
} from './PeopleSheets';
import { useValidUntil } from './validUntil';

/** Someone's invitation, checked; `fromLink`: the code came with the opened link, not by hand. */
export type Found = { code: string; name: string; fromLink: boolean };
type Next = { kind: 'create' } | { kind: 'connect'; found: Found };
type Step =
  | { kind: 'add'; focusCode: boolean }
  | { kind: 'name'; next: Next }
  | { kind: 'ready'; invite: NewPeopleInvite }
  | { kind: 'connect'; found: Found };

/** Answers that no retry changes: the link's code is of no more use. */
const FINAL: ClientErrorCode[] = [
  'invite_invalid',
  'invite_own',
  'already_linked',
];

/** Settings → People, and `/people/join` with a link's code (OCT-1221 §5, ADR-0072). */
export function PeopleScreen() {
  return DEMO ? <PeopleDemo /> : <People />;
}

/** The demo has one user and no server: only what the section is for (OCT-1259). */
export function PeopleDemo() {
  const { t } = useT();
  return (
    <ScreenState icon={<Users />} title={t('people.empty_title')}>
      {t('people.demo')}
    </ScreenState>
  );
}

const SHARES = ['dishes', 'recipes', 'fridge'] as const;
/** «You share: dishes, fridge». */
const sharedText = (t: ReturnType<typeof useT>['t'], shares: PersonShares) => {
  const what = SHARES.filter((k) => shares[k]);
  return what.length
    ? t('people.you_share', {
        what: what.map((k) => t(`people.you_share_${k}`)).join(', '),
      })
    : t('people.you_share_no');
};

function People() {
  const { t } = useT();
  const toast = useToast();
  const db = useDb();
  const online = useOnline();
  const [, navigate] = useLocation();
  const { user, refresh } = useSession();
  const people = usePeople();
  const { invites, reload, drop } = useInvites(people);
  const validUntil = useValidUntil();
  const [step, setStep] = useState<Step | null>(() =>
    online && (history.state as PeopleState | null)?.add
      ? { kind: 'add', focusCode: false }
      : null,
  );
  // Asked for once: not again on a reload or «Back».
  useEffect(() => {
    if ((history.state as PeopleState | null)?.add)
      history.replaceState(null, '');
  }, []);
  // The name just saved here; the session catches up with it, unless the network drops.
  const [savedName, setSavedName] = useState<string | null>(null);
  const myName = savedName ?? user?.name;
  const empty = people?.length === 0 && !invites.length;

  // A withdrawn invitation takes the focused button with it; the empty screen has its own «Add».
  const addButton = useRef<HTMLButtonElement>(null);
  const [withdrawn, setWithdrawn] = useState(0);
  useEffect(() => {
    if (withdrawn && document.activeElement === document.body)
      if (addButton.current) restore(addButton.current);
  }, [withdrawn, empty]);
  // The new person's row comes from the local database, after the sheet has returned its focus.
  const [joined, setJoined] = useState<number | null>(null);
  const joinedRow = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!joinedRow.current) return;
    restore(joinedRow.current);
    setJoined(null);
  }, [joined, people]);

  /** Both sides see the other's name, so it comes first (ADR-0072 §3). */
  const connect = (found: Found) =>
    setStep(
      myName
        ? { kind: 'connect', found }
        : { kind: 'name', next: { kind: 'connect', found } },
    );
  const create = async () => {
    const invite = await createPeopleInvite();
    setStep({ kind: 'ready', invite });
    reload();
  };
  const saveName = async (name: string, next: Next) => {
    setSavedName((await setAccountName(name)).name);
    await refresh();
    if (next.kind === 'create') await create();
    else setStep(next);
  };
  const dismiss = (found: Found) => {
    if (found.fromLink) clearJoinCode(found.code);
    setStep(null);
  };

  const link = useOpenedLink(online, connect, () => setStep(null));

  async function withdraw(invite: PeopleInvite) {
    try {
      await withdrawPeopleInvite(invite.id);
      toast({ text: t('people.invite_withdrawn') });
      gone(invite);
    } catch (err) {
      const code = codeOf(err);
      // Used or expired meanwhile; a used one has brought a person.
      if (code === 'not_found') {
        void pullFresh(db).catch(() => {});
        gone(invite);
      } else reload();
      toast({
        text:
          code === 'not_found' ? t('people.invite_gone') : t(`errors.${code}`),
      });
    }
  }
  const gone = (invite: PeopleInvite) => {
    drop(invite.id);
    setWithdrawn((n) => n + 1);
  };

  const add = (focusCode: boolean) => () => setStep({ kind: 'add', focusCode });

  return (
    <div className="settings">
      {link}
      {empty ? (
        <ScreenState
          icon={<Users />}
          title={t('people.empty_title')}
          action={
            <>
              <Button ref={addButton} disabled={!online} onClick={add(false)}>
                <UserPlus aria-hidden="true" />
                {t('people.add')}
              </Button>
              <Button variant="plain" disabled={!online} onClick={add(true)}>
                {t('people.have_code')}
              </Button>
              {!online && <p className="people__note">{t('people.offline')}</p>}
            </>
          }
        >
          {t('people.empty_body')}
        </ScreenState>
      ) : (
        <>
          {!!people?.length && (
            <List>
              {people.map((p) => (
                <ListRow
                  key={p.id}
                  ref={p.id === joined ? joinedRow : undefined}
                  icon={<PersonMark name={p.name} />}
                  description={sharedText(t, p.shares)}
                  onClick={() => navigate(`${PEOPLE_PATH}/${p.id}`)}
                >
                  {p.name}
                </ListRow>
              ))}
            </List>
          )}
          {invites.length > 0 && (
            <List title={t('people.pending')}>
              {invites.map((i) => {
                const until = t('people.valid_until', {
                  when: validUntil(i.expiresAt),
                });
                return (
                  <ListRow
                    key={i.id}
                    icon={<Link2 />}
                    description={until}
                    value={
                      <Button
                        small
                        variant="plain"
                        aria-label={`${t('people.withdraw')}: ${until}`}
                        onClick={() => void withdraw(i)}
                      >
                        {t('people.withdraw')}
                      </Button>
                    }
                  >
                    {t('people.invitation')}
                  </ListRow>
                );
              })}
            </List>
          )}
          <Button
            ref={addButton}
            variant="tonal"
            disabled={!online}
            onClick={add(false)}
          >
            <UserPlus aria-hidden="true" />
            {t('people.add')}
          </Button>
          <p className="people__note">
            {t(online ? 'people.privacy' : 'people.offline')}
          </p>
        </>
      )}

      {step?.kind === 'add' && (
        <AddPersonSheet
          focusCode={step.focusCode}
          onInvite={async () => {
            if (myName) await create();
            else setStep({ kind: 'name', next: { kind: 'create' } });
          }}
          onCode={async (code) => {
            const { name } = await checkPeopleCode(code);
            connect({ code, name, fromLink: false });
          }}
          onClose={() => setStep(null)}
        />
      )}
      {step?.kind === 'name' && (
        <NameSheet
          onSave={(name) => saveName(name, step.next)}
          onClose={() =>
            step.next.kind === 'connect'
              ? dismiss(step.next.found)
              : setStep(null)
          }
        />
      )}
      {step?.kind === 'ready' && (
        <InviteReadySheet
          invite={step.invite}
          myName={myName ?? ''}
          onClose={() => setStep(null)}
        />
      )}
      {step?.kind === 'connect' && (
        <ConnectSheet
          found={step.found}
          myName={myName ?? ''}
          onConnected={(person) => {
            dismiss(step.found);
            setJoined(person.id);
            void storePerson(db, person.id, person);
            toast({ text: t('people.connected', { name: person.name }) });
          }}
          onClose={() => dismiss(step.found)}
        />
      )}
    </div>
  );
}

/** Own open invitations: read from the server each time, none without a network. */
function useInvites(people: Person[] | undefined) {
  const online = useOnline();
  const [invites, setInvites] = useState<PeopleInvite[]>([]);
  const [reads, setReads] = useState(0);
  // A used invitation leaves the list together with the person it brought.
  const ids = people?.map((p) => p.id).join();
  useEffect(() => {
    if (!online) return setInvites([]);
    let live = true;
    listPeopleInvites().then(
      (list) => live && setInvites(list),
      () => {}, // the group just does not show; the people are on the device
    );
    return () => {
      live = false;
    };
  }, [online, reads, ids]);
  const reload = () => setReads((n) => n + 1);
  const drop = (id: number) => {
    setInvites((list) => list.filter((i) => i.id !== id));
    reload();
  };
  return { invites, reload, drop };
}

/** Checks the code of an opened link once there is a network; returns the banner about it. */
function useOpenedLink(
  online: boolean,
  onFound: (found: Found) => void,
  onStart: () => void,
) {
  const { t } = useT();
  const code = useJoinCode();
  const [error, setError] = useState<ClientErrorCode | null>(null);
  const [checking, setChecking] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const found = useRef<string | null>(null);

  useEffect(() => {
    if (!code) found.current = null; // the same link may be opened again later
    // Already on the screen: the network coming back must not restart it.
    if (!code || !online || found.current === code) return;
    let live = true;
    onStart();
    setError(null);
    setChecking(true);
    checkPeopleCode(code).then(
      ({ name }) => {
        if (!live) return;
        found.current = code;
        setChecking(false);
        onFound({ code, name, fromLink: true });
      },
      (err: unknown) => {
        if (!live) return;
        setChecking(false);
        setError(codeOf(err));
        if (FINAL.includes(codeOf(err))) clearJoinCode(code);
      },
    );
    return () => {
      live = false;
      setChecking(false);
    };
  }, [code, online, attempt]);

  if (code && !online)
    return (
      <Banner icon={<Link2 aria-hidden="true" />}>
        {t('people.link_offline')}
      </Banner>
    );
  if (checking)
    return (
      <Banner icon={<Link2 aria-hidden="true" />}>
        {t('people.link_checking')}
      </Banner>
    );
  if (error)
    return (
      <Banner
        tone="warning"
        onClose={() => {
          setError(null);
          if (code) clearJoinCode(code);
        }}
        actions={
          code && (
            <Button
              small
              variant="tonal"
              onClick={() => setAttempt((n) => n + 1)}
            >
              {t('common.retry')}
            </Button>
          )
        }
      >
        {t(`errors.${error}`)}
      </Banner>
    );
  return null;
}
