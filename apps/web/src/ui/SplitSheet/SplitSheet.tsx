import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  ChartPie,
  ChevronRight,
  Image,
  Minus,
  Plus,
  TriangleAlert,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  splitItems,
  SPLIT_PARTS_MAX as MAX_PARTS,
  type MealItemInput,
  type Person,
  type Units,
} from '@oct/shared';
import { useT } from '../../i18n';
import { Banner } from '../Banner/Banner';
import { Button } from '../Button/Button';
import { List, ListRow } from '../List/List';
import { PersonMark } from '../PersonMark/PersonMark';
import { Sheet } from '../Sheet/Sheet';
import { ShortName } from '../ShortName/ShortName';
import { Switch } from '../Switch/Switch';
import { usePressRepeat } from '../usePressRepeat';
import { useWeight } from '../weightUnits';
import '../WeightStepper/WeightStepper.css';
import './SplitSheet.css';

const MIN_PARTS = 2;
/** The most recent people; the rest under «Show all». */
const PEOPLE_SHOWN = 3;

/** Why nothing can be sent now. */
export type SendBlock = 'demo' | 'offline' | 'unsynced' | 'conflict';

/** What «Send» was pressed with. */
export type SendChoice = {
  person: Person;
  parts: number;
  mine: number;
  withPhoto: boolean;
};

/** Sending a part to a person (OCT-1262). */
export type Sending = {
  /** The people I share dishes with, the last one shared with first. */
  people: Person[];
  /** Connected to someone, but «Dishes» may be off for everyone (E-11). */
  connected: boolean;
  /** Who the meal came from would be in `people`, but is left out: says so (OCT-1534 §4). */
  notListed?: boolean;
  block?: SendBlock;
  /** The meal has a photo; its preview once loaded. */
  photo?: { src?: string };
  /** One dish of several: the photo shows the others too (AC-B.12). */
  partial: boolean;
  busy: boolean;
  /** Why the last try failed; `photo`: it may go without the photo. */
  error?: { text: string; photo: boolean } | null;
  onSend: (choice: SendChoice) => void;
  /** To the People section, `add`: with the sheet for adding open. */
  onPeople: (add: boolean) => void;
};

type Props = {
  /** What is split, e.g. «Dinner» or the dish's name. */
  subject: string;
  /** The dishes as they are on the screen, unsaved edits included. */
  items: MealItemInput[];
  units: Units;
  /** «Keep my share»: how many parts, and how many of them are mine. */
  onKeep: (parts: number, mine: number) => void;
  /** None: only my share can be kept. */
  sending?: Sending;
  onClose: () => void;
};

/** Sheet «Split» (OCT-1221): two counters and what each side gets. The screen mounts it while open. */
export function SplitSheet({
  subject,
  items,
  units,
  onKeep,
  sending,
  onClose,
}: Props) {
  const { t, num, locale } = useT();
  const w = useWeight(units);
  const reasonId = useId();
  const [parts, setParts] = useState(MIN_PARTS);
  const [mine, setMine] = useState(1);
  // By id: whoever leaves the list while it is open is not replaced by someone else.
  const [who, setWho] = useState(() =>
    sending?.block ? null : (sending?.people[0]?.id ?? null),
  );
  const [withPhoto, setWithPhoto] = useState(true);
  const warned = !!sending?.photo && sending.partial && withPhoto;
  const warningId = useId();
  const person = sending?.people.find((p) => p.id === who);
  const error = sending?.error;
  const errorRef = useRef<HTMLDivElement>(null);
  // It is above the counters, the button that failed is under them.
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error]);

  // One part of every dish is the smallest share there is: the first count that fails is the limit.
  let max = MAX_PARTS;
  let small: MealItemInput | undefined;
  for (let n = MIN_PARTS; n <= MAX_PARTS && !small; n++) {
    small = items.find((i) => !splitItems([i], n, 1));
    if (small) max = n - 1;
  }
  const split = splitItems(items, parts, mine);

  const changeParts = (n: number) => {
    setParts(n);
    setMine((m) => Math.min(m, n - 1));
  };

  const kcalOf = (list: MealItemInput[]) =>
    list.reduce((s, i) => s + i.kcal, 0);
  /** «325 g · 200 ml»; a dish with only kcal has no weight. */
  const weightOf = (list: MealItemInput[]) =>
    (['g', 'ml'] as const).flatMap((unit) => {
      const dishes = list.flatMap((i) =>
        i.source !== 'quick' && (i.unit ?? 'g') === unit ? [i.grams] : [],
      );
      return dishes.length
        ? [w.as(unit).text(dishes.reduce((s, g) => s + g, 0))]
        : [];
    });
  const whole = Math.round(kcalOf(items));
  const kept = split ? Math.round(kcalOf(split.mine)) : 0;
  const sides = split && [
    { key: 'mine', n: mine, kcal: kept, items: split.mine },
    // The rest of the rounded whole, so the two numbers add up on screen.
    { key: 'rest', n: parts - mine, kcal: whole - kept, items: split.given },
  ];
  const send = (photo: boolean) =>
    person &&
    sending?.onSend({
      person,
      parts,
      mine,
      withPhoto: photo && !!sending.photo,
    });

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('split.title')}
      footer={
        person && sending ? (
          <div className="split__foot">
            {/* Here, not under the switch: it has to be seen before «Send» on a short screen too. */}
            {warned && (
              <p id={warningId} className="split__warning split__note">
                <TriangleAlert aria-hidden="true" />
                <span>
                  <ShortName text={t('split.photo_whole')} name={person.name} />
                </span>
              </p>
            )}
            <Button
              disabled={!split || !!sending.block}
              loading={sending.busy}
              onClick={() => send(withPhoto)}
            >
              {t(sending.busy ? 'split.sending' : 'split.send')}
            </Button>
            <p className="split__note">
              <ShortName text={t('split.notice')} name={person.name} />
            </p>
          </div>
        ) : (
          <Button
            disabled={!split || sending?.busy}
            onClick={() => onKeep(parts, mine)}
          >
            {t('split.keep')}
          </Button>
        )
      }
    >
      <div className="split">
        <p className="split__subject">
          {subject} · {num(whole)}
          {'\u00a0'}
          {t('today.kcal')}
        </p>
        {error && (
          <div ref={errorRef}>
            <Banner
              tone="danger"
              actions={
                error.photo &&
                person && (
                  <Button
                    small
                    variant="plain"
                    disabled={!split || !!sending.block || sending.busy}
                    onClick={() => send(false)}
                  >
                    {t('split.no_photo')}
                  </Button>
                )
              }
            >
              {error.text}
            </Banner>
          </div>
        )}
        {sending && (
          <Who sending={sending} selected={person?.id} onSelect={setWho} />
        )}
        <div className="split__parts">
          <Plate parts={parts} mine={mine} sent={!!person} />
          <div className="split__counters">
            <Counter
              label={t('split.total')}
              value={parts}
              min={MIN_PARTS}
              max={max}
              describedBy={small && reasonId}
              onChange={changeParts}
            />
            <Counter
              label={t('split.mine')}
              value={mine}
              min={1}
              max={split ? parts - 1 : 1}
              onChange={setMine}
            />
          </div>
        </div>
        {small && (
          <p id={reasonId} className="split__note">
            {t(max < MIN_PARTS ? 'split.too_small' : 'split.limit', {
              count: max,
              min:
                small.source === 'quick'
                  ? `1\u00a0${t('today.kcal')}`
                  : `${new Intl.NumberFormat(locale).format(0.1)}\u00a0${t(`unit.${small.unit ?? 'g'}`)}`,
              dish: small.name || t('quick.untitled'),
            })}
          </p>
        )}
        {sides && (
          <div className="split__sides tabular-nums" aria-live="polite">
            {/* With people to choose from, the rest goes to one of them or is nobody's. */}
            {(sending && !person ? sides.slice(0, 1) : sides).map((s) => (
              <div key={s.key} className="split__side">
                <p className="split__who">
                  <i className={`split__key split__key--${s.key}`} />
                  <span>
                    {s.key === 'mine' ? (
                      t('split.me')
                    ) : person ? (
                      <span className="split__name">{person.name}</span>
                    ) : (
                      t('split.rest')
                    )}
                  </span>
                </p>
                <p className="split__kcal">
                  {num(s.kcal)}
                  {'\u00a0'}
                  {t('today.kcal')}
                </p>
                <p className="split__note">
                  {[
                    ...weightOf(s.items),
                    t('split.of', { n: s.n, total: parts }),
                  ].join(' · ')}
                </p>
              </div>
            ))}
          </div>
        )}
        {person && sending?.photo && (
          <List>
            <ListRow
              icon={
                sending.photo.src ? (
                  <img
                    className="split__photo"
                    src={sending.photo.src}
                    alt=""
                    onError={(e) =>
                      (e.currentTarget.style.visibility = 'hidden')
                    }
                  />
                ) : (
                  <Image aria-hidden="true" />
                )
              }
              value={
                <Switch
                  label={t('split.photo')}
                  checked={withPhoto}
                  onChange={setWithPhoto}
                  aria-describedby={warned ? warningId : undefined}
                />
              }
            >
              {t('split.photo')}
            </ListRow>
          </List>
        )}
      </div>
    </Sheet>
  );
}

/** «Split with»: people, «Just my share», and a way to People when there is nobody to send to. */
function Who({
  sending: { people, connected, notListed, block, onPeople },
  selected,
  onSelect,
}: {
  sending: Sending;
  selected?: number;
  onSelect: (id: number | null) => void;
}) {
  const { t } = useT();
  const [all, setAll] = useState(false);
  const footerId = useId();
  const row = (
    id: number | null,
    mark: ReactNode,
    name: ReactNode,
    note?: string,
    disabled?: boolean,
  ) => (
    <li key={id} className="list__item" role="none">
      <button
        type="button"
        role="radio"
        aria-checked={(selected ?? null) === id}
        aria-disabled={disabled || undefined}
        className="list-row list-row--icon list-row--interactive"
        onClick={() => disabled || onSelect(id)}
      >
        <span className="list-row__icon">{mark}</span>
        <span className="list-row__label">
          {name}
          {note && <span className="list-row__description">{note}</span>}
        </span>
        <span className="split__radio" aria-hidden="true" />
      </button>
    </li>
  );
  const more = !all && people.length > PEOPLE_SHOWN;
  return (
    <section className="list">
      <h3 className="list__title">{t('split.with')}</h3>
      <div className="list__rows">
        <ul
          className="split__people"
          role="radiogroup"
          aria-label={t('split.with')}
          aria-describedby={notListed ? footerId : undefined}
        >
          {(more ? people.slice(0, PEOPLE_SHOWN) : people).map((p) =>
            row(
              p.id,
              <PersonMark name={p.name} />,
              <span className="split__name">{p.name}</span>,
              block && t(`split.block.${block}`),
              !!block,
            ),
          )}
          {row(
            null,
            <span className="person-mark split__me">
              <ChartPie aria-hidden="true" />
            </span>,
            t('split.only'),
            t('split.only_hint'),
          )}
        </ul>
        {more ? (
          <button
            type="button"
            className="list-row list-row--accent list-row--interactive split__more"
            onClick={() => setAll(true)}
          >
            {t('split.show_all', { count: people.length })}
          </button>
        ) : people.length ? null : block === 'demo' ? (
          <p className="list-row split__more split__note">
            {t('split.block.demo')}
          </p>
        ) : (
          <button
            type="button"
            className={`list-row list-row--interactive split__more${connected ? '' : ' list-row--accent'}`}
            onClick={() => onPeople(!connected)}
          >
            {connected ? (
              <Users aria-hidden="true" />
            ) : (
              <UserPlus aria-hidden="true" />
            )}
            <span className="list-row__label">
              {t(connected ? 'split.open_people' : 'people.add')}
              {/* Untrue with a sender left out of the list: dishes are shared with them. */}
              {connected && !notListed && (
                <span className="list-row__description">
                  {t('split.open_people_hint')}
                </span>
              )}
            </span>
            {connected && (
              <ChevronRight className="list-row__chevron" aria-hidden="true" />
            )}
          </button>
        )}
      </div>
      {notListed && (
        <p id={footerId} className="list__footer">
          {t('split.from.not_listed')}
        </p>
      )}
    </section>
  );
}

function Counter({
  label,
  value,
  min,
  max,
  describedBy,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  describedBy?: string;
  onChange: (value: number) => void;
}) {
  const { t } = useT();
  const to = (v: number) => {
    const next = Math.max(min, Math.min(max, v));
    // At the edge the button disables and may never get pointerup: end the repeat here.
    if (next === value || max < min) return repeat.stop();
    onChange(next);
  };
  const repeat = usePressRepeat((dir) => to(value + dir));
  const onKeyDown = (e: KeyboardEvent) => {
    const next = {
      ArrowUp: value + 1,
      ArrowRight: value + 1,
      ArrowDown: value - 1,
      ArrowLeft: value - 1,
      Home: min,
      End: max,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    to(next);
  };
  return (
    <div className="split__counter">
      <span aria-hidden="true">{label}</span>
      <div className="stepper__row">
        <button
          type="button"
          className="stepper__button"
          aria-label={t('split.fewer', { what: label })}
          disabled={value <= min}
          {...repeat.bind(-1)}
        >
          <Minus aria-hidden="true" />
        </button>
        <span
          className="split__value tabular-nums"
          role="spinbutton"
          tabIndex={0}
          aria-label={label}
          aria-valuenow={value}
          aria-valuemin={min}
          aria-valuemax={Math.max(min, max)}
          aria-describedby={describedBy}
          onKeyDown={onKeyDown}
        >
          {value}
        </span>
        <button
          type="button"
          className="stepper__button"
          aria-label={t('split.more', { what: label })}
          disabled={value >= max}
          {...repeat.bind(1)}
        >
          <Plus aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** The parts as slices; my ones are filled. The counters and the numbers say the same in words. */
function Plate({
  parts,
  mine,
  sent,
}: {
  parts: number;
  mine: number;
  /** The rest goes to someone: a solid rim. */
  sent: boolean;
}) {
  const at = (i: number) => {
    const a = (i / parts) * 2 * Math.PI - Math.PI / 2;
    return `${60 + 50 * Math.cos(a)} ${60 + 50 * Math.sin(a)}`;
  };
  return (
    <svg className="split__plate" viewBox="0 0 120 120" aria-hidden="true">
      {Array.from({ length: parts }, (_, i) => (
        <path
          key={i}
          className={i < mine ? 'split__slice--mine' : 'split__slice'}
          d={`M60 60 ${at(i)}A50 50 0 0 1 ${at(i + 1)}z`}
        />
      ))}
      <circle
        className={`split__rim${sent ? ' split__rim--sent' : ''}`}
        cx="60"
        cy="60"
        r="57"
      />
    </svg>
  );
}
