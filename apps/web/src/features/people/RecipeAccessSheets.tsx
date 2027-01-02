import type { ReactNode } from 'react';
import { BookOpen, Copy, EyeOff, Info, Sparkles } from 'lucide-react';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import { useOnline } from '../../ui/OfflineBar/OfflineBar';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useSubmit } from './PeopleSheets';
import './people.css';

/** `warn`: the one that must not be missed. */
type Fact = [icon: ReactNode, title: string, hint: string, warn?: boolean];

export function Facts({ items }: { items: Fact[] }) {
  return (
    // Safari drops the list role with `list-style: none`.
    <ul className="people-facts" role="list">
      {items.map(([icon, title, hint, warn]) => (
        <li key={title} className="people-facts__item">
          <span
            className={`people-facts__icon${warn ? ' people-facts__icon--warn' : ''}`}
            aria-hidden="true"
          >
            {icon}
          </span>
          <div>
            <b>{title}</b>
            <p className="people-facts__hint">{hint}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Before the recipes are opened: what the person will see; only its button opens them (OCT-1233 A1). */
export function OpenRecipesSheet({
  name,
  onOpen,
  onClose,
}: {
  name: string;
  onOpen: () => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useT();
  const { busy, error, run } = useSubmit();
  return (
    <Sheet
      open
      title={t('people.recipes_open_title')}
      onClose={onClose}
      footer={
        <div className="people-sheet__actions">
          {/* Here, not in the body: with large text it would be out of sight. */}
          {error && <Banner tone="danger">{t('people.recipes_failed')}</Banner>}
          <Button loading={busy} onClick={() => void run(onOpen)}>
            {t('people.recipes_open_ok')}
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
              <BookOpen />,
              t('people.recipes_all'),
              t('people.recipes_all_hint'),
            ],
            [<Copy />, t('people.recipes_use'), t('people.recipes_use_hint')],
            [<Sparkles />, t('people.recipes_ai'), t('people.recipes_ai_hint')],
            [
              <EyeOff />,
              t('people.recipes_hide'),
              t('people.recipes_hide_hint'),
            ],
          ]}
        />
      </div>
    </Sheet>
  );
}

/** For recipes opened before the checks were there: one answer for everyone in `names` (ADR-0078 §6). */
export function AllowChecksSheet({
  names,
  onAnswer,
  onClose,
}: {
  names: string[];
  onAnswer: (allow: boolean) => Promise<void>;
  /** Closed without an answer. */
  onClose: () => void;
}) {
  const { t } = useT();
  const { busy, error, run } = useSubmit();
  return (
    <Sheet
      open
      title={t('people.checks_title')}
      onClose={onClose}
      footer={
        <div className="people-sheet__actions">
          {error && <Banner tone="danger">{t(`errors.${error}`)}</Banner>}
          <Button loading={busy} onClick={() => void run(() => onAnswer(true))}>
            {t('people.checks_allow')}
          </Button>
          <Button
            variant="plain"
            disabled={busy}
            onClick={() => void run(() => onAnswer(false))}
          >
            {t('people.not_now')}
          </Button>
        </div>
      }
    >
      <div className="people-sheet">
        <p className="people-sheet__name">{names.join(', ')}</p>
        <Facts
          items={[
            [
              <Sparkles />,
              t('people.checks_fact'),
              t('people.checks_fact_hint'),
            ],
            [
              <BookOpen />,
              t('people.checks_same'),
              t('people.checks_same_hint'),
            ],
            [<Info />, t('people.checks_off'), t('people.checks_off_hint')],
          ]}
        />
      </div>
    </Sheet>
  );
}

/** For the one who got the access: what is open, where it is and how to give it up. */
export function GotRecipesSheet({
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
      title={t('people.recipes')}
      onClose={onClose}
      footer={
        <div className="people-sheet__actions">
          {!online && (
            <p className="people__note">{t('people.share_offline')}</p>
          )}
          <Button variant="tonal" onClick={onGo}>
            {t('people.recipes_got_go')}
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
              <BookOpen />,
              t('people.recipes_got_all'),
              t('people.recipes_got_all_hint'),
            ],
            [
              <Copy />,
              t('people.recipes_got_copy'),
              t('people.recipes_got_copy_hint'),
            ],
          ]}
        />
      </div>
    </Sheet>
  );
}
