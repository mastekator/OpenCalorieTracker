import { useId, useState } from 'react';
import { Utensils, WifiOff } from 'lucide-react';
import { Redirect } from 'wouter';
import { removePerson, shareDishes } from '../../api/people';
import { useDb, usePeople } from '../../data/DataContext';
import { storePerson } from '../../data/people';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { List, ListRow } from '../../ui/List/List';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { PersonMark } from '../../ui/PersonMark/PersonMark';
import { Switch } from '../../ui/Switch/Switch';
import { useToast } from '../../ui/Toast/Toast';
import { codeOf } from '../admin/useAdminList';
import '../settings/settings.css';
import './people.css';
import { PEOPLE_PATH } from './joinCode';

/** `/settings/people/:id`: what I open to the person, what they open to me, removing (OCT-1221 §5). */
export function PersonScreen({ id }: { id: number }) {
  const { t } = useT();
  const toast = useToast();
  const db = useDb();
  const online = useOnline();
  const hint = useId();
  const people = usePeople();
  /** The switch's new position while the server answers. */
  const [turning, setTurning] = useState<boolean | null>(null);
  const [asking, setAsking] = useState(false);

  if (!people) return null;
  const person = people.find((p) => p.id === id);
  // Removed here or by the other person.
  if (!person) return <Redirect to={PEOPLE_PATH} replace />;

  /** Runs a write; a 404 means the other person has removed the connection. */
  const act = async (write: () => Promise<void>) => {
    try {
      await write();
    } catch (err) {
      const code = codeOf(err);
      if (code === 'not_found') {
        toast({ text: t('people.removed') });
        return storePerson(db, id, null);
      }
      toast({ text: t(`errors.${code}`) });
    }
  };
  const share = async (on: boolean) => {
    if (turning !== null) return;
    setTurning(on);
    await act(async () => storePerson(db, id, await shareDishes(id, on)));
    setTurning(null);
  };
  const remove = () => {
    setAsking(false);
    void act(async () => {
      await removePerson(id);
      toast({ text: t('people.removed') });
      await storePerson(db, id, null);
    });
  };

  const on = turning ?? person.shares.dishes;
  return (
    <div className="settings">
      {!online && (
        <Banner icon={<WifiOff aria-hidden="true" />}>
          {t('people.offline')}
        </Banner>
      )}
      <div className="people-head">
        <PersonMark name={person.name} large />
        <h2 className="people-head__name">{person.name}</h2>
      </div>
      <List
        title={t('people.i_share')}
        footer={
          <span id={hint}>
            {on
              ? t('people.dishes_on')
              : t('people.dishes_off', { name: person.name })}
          </span>
        }
      >
        <ListRow
          icon={<Utensils />}
          disabled={!online}
          value={
            <Switch
              checked={on}
              onChange={(v) => void share(v)}
              label={`${t('people.i_share')}: ${t('people.dishes')}`}
              aria-disabled={!online}
              aria-describedby={hint}
            />
          }
        >
          {t('people.dishes')}
        </ListRow>
      </List>
      <List title={t('people.they_share')} footer={t('people.they_only')}>
        <ListRow
          icon={<Utensils />}
          value={t(person.sharesWithMe.dishes ? 'people.on' : 'people.off')}
        >
          {t('people.dishes')}
        </ListRow>
      </List>
      <div className="settings__logout">
        <List>
          <ListRow
            danger
            chevron={false}
            disabled={!online}
            onClick={() => online && setAsking(true)}
          >
            {t('people.remove')}
          </ListRow>
        </List>
      </div>
      <ConfirmDialog
        open={asking}
        stack
        title={t('people.remove_title')}
        body={t('people.remove_body', { name: person.name })}
        confirmLabel={t('people.remove_ok')}
        onConfirm={remove}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}
