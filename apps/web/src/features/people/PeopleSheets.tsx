import { useEffect, useRef, useState } from 'react';
import { Link2, Share } from 'lucide-react';
import type { NewPeopleInvite, Person } from '@oct/shared';
import type { ClientErrorCode } from '../../api/client';
import { acceptPeopleCode } from '../../api/people';
import { useT } from '../../i18n';
import { NATIVE } from '../../native/flag';
import { serverUrl } from '../../native/server';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { Field } from '../../ui/Field/Field';
import { List, ListRow } from '../../ui/List/List';
import { PersonMark } from '../../ui/PersonMark/PersonMark';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useLinkShare } from '../../ui/useLinkShare';
import { codeOf } from '../admin/useAdminList';
import { JOIN_PATH } from './joinCode';
import './people.css';
import type { Found } from './PeopleScreen';
import { useValidUntil } from './validUntil';

/** One request at a time from a sheet, with its error in the sheet. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ClientErrorCode | null>(null);
  const run = async (send: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await send();
    } catch (err) {
      setError(codeOf(err));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

/** The general text of a wrong code speaks of a link; a typed code gets its own (OCT-1259). */
function useErrorText() {
  const { t } = useT();
  return (error: ClientErrorCode, fromLink: boolean) =>
    error === 'invite_invalid' && !fromLink
      ? t('people.code_invalid')
      : t(`errors.${error}`);
}

/** «Add a person»: invite, or enter someone's code. */
export function AddPersonSheet({
  focusCode,
  onInvite,
  onCode,
  onClose,
}: {
  /** Opened by «I have a code». */
  focusCode: boolean;
  onInvite: () => Promise<void>;
  onCode: (code: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useT();
  const errorText = useErrorText();
  const invite = useSubmit();
  const check = useSubmit();
  const [code, setCode] = useState('');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusCode) field.current?.focus();
  }, [focusCode]);
  // A pasted link works too: the code is what follows «#». The server takes 64 characters at most.
  const typed = code.split('#').pop()!.trim().slice(0, 64);

  return (
    <Sheet open title={t('people.add')} onClose={onClose}>
      <form
        className="people-sheet"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed) void check.run(() => onCode(typed));
        }}
      >
        <List>
          <ListRow
            icon={<Link2 />}
            description={t('people.invite_hint')}
            disabled={invite.busy}
            onClick={() => void invite.run(onInvite)}
          >
            {t('people.invite')}
          </ListRow>
        </List>
        {invite.error && (
          <Banner tone="danger">{errorText(invite.error, true)}</Banner>
        )}
        <p className="people-sheet__or">{t('people.or')}</p>
        <Field
          ref={field}
          label={t('people.code_label')}
          placeholder="XXXX-XXXX"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          error={check.error ? errorText(check.error, false) : undefined}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
        />
        <Button type="submit" disabled={!typed} loading={check.busy}>
          {t('people.continue')}
        </Button>
      </form>
    </Sheet>
  );
}

/** «What's your name?»: before the first invitation or connection, and in Settings. */
export function NameSheet({
  initial,
  onSave,
  onClose,
}: {
  /** Settings: the current name, empty when there is none. */
  initial?: string;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useT();
  const { busy, error, run } = useSubmit();
  const [name, setName] = useState(initial ?? '');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);

  return (
    <Sheet open title={t('people.name_title')} onClose={onClose}>
      <form
        className="people-sheet"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) void run(() => onSave(name.trim()));
        }}
      >
        <p className="people__note">{t('people.name_hint')}</p>
        <Field
          ref={field}
          label={t('people.name_label')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error ? t(`errors.${error}`) : undefined}
          maxLength={100}
          autoComplete="name"
          enterKeyHint="go"
        />
        <Button type="submit" disabled={!name.trim()} loading={busy}>
          {t(initial === undefined ? 'people.continue' : 'people.name_save')}
        </Button>
      </form>
    </Sheet>
  );
}

/** The code and the link, once; closing before the link is out asks first. */
export function InviteReadySheet({
  invite,
  myName,
  onClose,
}: {
  invite: NewPeopleInvite;
  myName: string;
  onClose: () => void;
}) {
  const { t } = useT();
  const validUntil = useValidUntil();
  const [confirm, setConfirm] = useState(false);
  // The address the app is open at: the server does not know its own (ADR-0072 §2).
  const { url, canShare, linkRef, saved, manual, share, copy } = useLinkShare(
    `${NATIVE ? serverUrl() : location.origin}${JOIN_PATH}#${invite.code}`,
    invite.expiresAt,
    (when) =>
      t('link_message.people', { name: myName, code: invite.code, when }),
  );

  return (
    <>
      <Sheet
        open
        title={t('people.ready_title')}
        onClose={() => (saved ? onClose() : setConfirm(true))}
        footer={
          <div className="people-sheet__actions">
            {canShare && (
              <Button onClick={share}>
                <Share aria-hidden="true" />
                {t('people.share_link')}
              </Button>
            )}
            <Button variant={canShare ? 'tonal' : 'primary'} onClick={copy}>
              {t('people.copy_link')}
            </Button>
          </div>
        }
      >
        <div className="people-sheet">
          <div className="people-code">
            <span className="people__note">{t('people.code')}</span>
            <b className="people-code__value">{invite.code}</b>
            <span className="people__note">
              {t('people.valid_24h', { when: validUntil(invite.expiresAt) })}
            </span>
          </div>
          <p className="people__note">{t('people.ready_once')}</p>
          <p className="people__note">{t('people.ready_shown_once')}</p>
          {manual && (
            <p className="people-code__link" ref={linkRef}>
              {url}
            </p>
          )}
          <p role="status" className="people__note">
            {manual && t('link_ready.copy_manual')}
          </p>
        </div>
      </Sheet>
      <ConfirmDialog
        open={confirm}
        title={t('people.ready_close')}
        confirmLabel={t('common.close')}
        onConfirm={onClose}
        onCancel={() => setConfirm(false)}
      />
    </>
  );
}

/** Who invites and how they will see you; only here does the connection appear. */
export function ConnectSheet({
  found,
  myName,
  onConnected,
  onClose,
}: {
  found: Found;
  myName: string;
  onConnected: (person: Person) => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const errorText = useErrorText();
  const { busy, error, run } = useSubmit();
  return (
    <Sheet
      open
      title={t('people.connect_title')}
      onClose={onClose}
      footer={
        <div className="people-sheet__actions">
          <Button
            loading={busy}
            onClick={() =>
              void run(async () =>
                onConnected(await acceptPeopleCode(found.code)),
              )
            }
          >
            {t('people.connect')}
          </Button>
          <Button variant="plain" onClick={onClose}>
            {t('people.not_now')}
          </Button>
        </div>
      }
    >
      <div className="people-sheet">
        <div className="people-head">
          <PersonMark name={found.name} large />
          <h3 className="people-head__name">{found.name}</h3>
          <p className="people__note">{t('people.connect_body')}</p>
        </div>
        <List>
          <ListRow
            icon={<PersonMark name={myName} />}
            description={t('people.how_seen')}
          >
            {myName}
          </ListRow>
        </List>
        {error && (
          <Banner tone="danger">{errorText(error, found.fromLink)}</Banner>
        )}
      </div>
    </Sheet>
  );
}
