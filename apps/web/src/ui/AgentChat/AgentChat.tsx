import { useId, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import {
  ArrowUp,
  Calendar,
  Info,
  Keyboard,
  Sparkles,
  Target,
  type LucideIcon,
} from 'lucide-react';
import {
  cmToFtIn,
  round1,
  weightFromKg,
  type BodyBasis,
  type Diet,
  type NormResult,
  type Profile,
  type Units,
} from '@oct/shared';
import { useT } from '../../i18n';
import { DESKTOP_MEDIA } from '../../styles/breakpoints';
import { Banner } from '../Banner/Banner';
import { Button } from '../Button/Button';
import { MacroSplit } from '../MacroSplit/MacroSplit';
import './AgentChat.css';
import { SEP } from '../../i18n/translate';

/** Same limit as agentMessageRequestSchema. */
const MAX_LENGTH = 500;

function Avatar() {
  return (
    <span className="chat-msg__avatar" aria-hidden="true">
      <Sparkles />
    </span>
  );
}

/** The message list; new messages are announced politely. */
export function ChatFeed({ children }: { children: ReactNode }) {
  return (
    <div className="chat-feed" role="log" aria-live="polite">
      {children}
    </div>
  );
}

/** Agent message: icon and plain text, no bubble (OCT-22 §3). Strings render as text: model output never becomes HTML or a link. */
export function AgentMessage({ children }: { children: ReactNode }) {
  return (
    <div className="chat-msg chat-msg--agent">
      <Avatar />
      <div className="chat-msg__text">
        {typeof children === 'string'
          ? children
              .split('\n')
              .filter((line) => line.trim())
              .map((line, i) => <p key={i}>{line}</p>)
          : children}
      </div>
    </div>
  );
}

/** Centred footnote in the feed: the disclaimer as the first message (9.1). */
export function ChatNote({ children }: { children: ReactNode }) {
  return (
    <p className="chat-note">
      <Info aria-hidden="true" />
      {children}
    </p>
  );
}

export function UserMessage({ children }: { children: string }) {
  return <p className="chat-msg chat-msg--user">{children}</p>;
}

export type QuickReply = { text: string; primary?: boolean; icon?: LucideIcon };

/** Capsules under the last question; a tap answers with the capsule's text. */
export function QuickReplies({
  replies,
  onPick,
}: {
  replies: readonly QuickReply[];
  onPick: (text: string, index: number) => void;
}) {
  return (
    <div className="chat-replies">
      {replies.map(({ text, primary, icon: Icon }, i) => (
        <button
          key={i}
          type="button"
          className={`chat-reply${primary ? ' chat-reply--primary' : ''}`}
          onClick={() => onPick(text, i)}
        >
          {Icon && <Icon aria-hidden="true" />}
          {text}
        </button>
      ))}
    </div>
  );
}

export function TypingIndicator() {
  const { t } = useT();
  return (
    <div className="chat-msg chat-msg--agent">
      <Avatar />
      <div className="chat-typing" role="status">
        <i aria-hidden="true" />
        <i aria-hidden="true" />
        <i aria-hidden="true" />
        <span className="chat-typing__label">{t('chat.typing')}</span>
      </div>
    </div>
  );
}

type ComposerProps = {
  value: string;
  onChange: (value: string) => void;
  /** Called with the trimmed text; never with an empty one. */
  onSend: (text: string) => void;
  /** Disables input and shows this text instead of the placeholder (9.8, 9.11). */
  disabledText?: string;
  /** The button back to the answer field (OCT-984): «Enter a number», «Give a date». */
  mode?: { label: string; icon: LucideIcon; onClick: () => void };
};

/** Answer field and round send button. Enter sends; Shift + Enter is a new line on desktop only (D.2). */
export function Composer({
  value,
  onChange,
  onSend,
  disabledText,
  mode,
}: ComposerProps) {
  const { t } = useT();
  const text = value.trim();
  const disabled = disabledText !== undefined;
  const send = () => {
    if (text && !disabled) onSend(text);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    if (event.shiftKey && window.matchMedia?.(DESKTOP_MEDIA).matches) return;
    event.preventDefault();
    send();
  };
  const form = (
    <form
      className="chat-composer"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <textarea
        className="chat-composer__field"
        rows={1}
        maxLength={MAX_LENGTH}
        enterKeyHint="send"
        aria-label={t('chat.placeholder')}
        placeholder={disabledText ?? t('chat.placeholder')}
        disabled={disabled}
        value={disabled ? '' : value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <button
        type="submit"
        className="chat-composer__send"
        aria-label={t('chat.send')}
        disabled={disabled || !text}
      >
        <ArrowUp aria-hidden="true" />
      </button>
    </form>
  );
  if (!mode) return form;
  return (
    <div className="chat-answer">
      <button
        type="button"
        className="chat-answer__mode"
        aria-label={mode.label}
        disabled={disabled}
        onClick={mode.onClick}
      >
        <mode.icon aria-hidden="true" />
      </button>
      {form}
    </div>
  );
}

type DockProps = {
  /** Group name and the caption above the value: «Height». */
  label: string;
  /** Caption when it says more than the name: «Date of birth · 36 years». */
  caption?: string;
  /** The field: InlineNumber, InlineDate or HeightFtIn; unused with `wheel`. */
  children?: ReactNode;
  /** Phone (OCT-984): a WheelPicker under the row instead of the field, Send shows `value`. */
  wheel?: ReactNode;
  /** The reply Send carries in wheel mode: «180 cm»; null before the wheel is touched. */
  value?: string | null;
  /** An empty date: a calendar icon at the end. */
  calendar?: boolean;
  canSend: boolean;
  /** Waiting for the reply or offline: the value stays on screen, faded. */
  disabled?: boolean;
  /** Out of the limits: under the field, the value stays. */
  error?: string | null;
  /** Under the field when there is no error: «The assistant can’t reply offline». */
  note?: string;
  onSend: () => void;
  /** «Answer in text». */
  onText: () => void;
  ref?: Ref<HTMLFormElement>;
};

/** Answer dock (OCT-984): the asked value in a field instead of typing it; Enter sends. */
export function AnswerDock({
  label,
  caption,
  children,
  wheel,
  value,
  calendar,
  canSend,
  disabled = false,
  error,
  note,
  onSend,
  onText,
  ref,
}: DockProps) {
  const { t } = useT();
  // The design puts the note above the row when the wheel is under it.
  const note_ = error ? (
    <p className="chat-answer__note chat-answer__note--error" role="alert">
      {error}
    </p>
  ) : (
    note && <p className="chat-answer__note">{note}</p>
  );
  return (
    <form
      ref={ref}
      className="chat-answer-dock"
      role="group"
      aria-label={label}
      tabIndex={-1}
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend && !disabled) onSend();
      }}
    >
      {wheel && note_}
      <div className="chat-answer">
        <button
          type="button"
          className="chat-answer__mode"
          aria-label={t('chat.dock.to_text')}
          disabled={disabled}
          onClick={onText}
        >
          <Keyboard aria-hidden="true" />
        </button>
        {wheel ? (
          <button
            type="submit"
            className="chat-answer__submit"
            aria-label={
              value ? t('chat.dock.send_value', { value }) : undefined
            }
            disabled={disabled || !canSend}
          >
            <span>{value ?? t('chat.dock.spin')}</span>
            <ArrowUp aria-hidden="true" />
          </button>
        ) : (
          <>
            <label
              className={`chat-answer__field${error ? ' chat-answer__field--error' : ''}${disabled ? ' chat-answer__field--disabled' : ''}`}
            >
              <span className="chat-answer__body">
                <span className="chat-answer__label">{caption ?? label}</span>
                <span className="chat-answer__value">{children}</span>
              </span>
              {calendar && <Calendar aria-hidden="true" />}
            </label>
            <button
              type="submit"
              className="chat-composer__send"
              aria-label={t('chat.send')}
              disabled={disabled || !canSend}
            >
              <ArrowUp aria-hidden="true" />
            </button>
          </>
        )}
      </div>
      {!wheel && note_}
      {wheel}
    </form>
  );
}

/** «vegetarian, gluten-free; peanuts»: dictionary words in lower case, the user's own text as typed (OCT-150 §2); null without restrictions. */
export function dietText(
  diet: Diet,
  t: ReturnType<typeof useT>['t'],
  locale: string,
): string | null {
  const words = [
    ...(diet.type === 'none' ? [] : [t(`profile.diet.types.${diet.type}`)]),
    ...diet.avoid.map((a) => t(`profile.diet.avoids.${a}`)),
  ]
    .map((s) => s.toLocaleLowerCase(locale))
    .join(', ');
  const custom = diet.custom?.trim();
  if (!custom) return words || null;
  return words ? `${words}; ${custom}` : custom;
}

type SummaryProps = {
  draft: Profile;
  norm: Extract<NormResult, { status: 'ok' }>;
  units: Units;
  onApply: () => void;
  onFix: () => void;
  /** «How it's calculated»; hidden until the screen exists (OCT-89). */
  onHow?: () => void;
  /** Disclaimer text, unless the user hid it (8.21). */
  disclaimer?: boolean;
  applying?: boolean;
  /** 9.14: the apply request failed; the button becomes «Try again». */
  failed?: boolean;
  /** «Restrictions» row, last of the data (OCT-150 A.4); no row without it. */
  diet?: Diet;
  /** A medical reason was mentioned: the allergy note under the rows (OCT-150 A.3). */
  medical?: boolean;
  /** Current body composition; absent without a body fat reading. */
  basis?: BodyBasis;
};

/** Summary card in the chat (9.4, 9.14): collected fields in the user's units, the goal, Apply / Edit. */
export function NormSummary({
  draft,
  norm,
  units,
  onApply,
  onFix,
  onHow,
  disclaimer = false,
  applying = false,
  failed = false,
  diet,
  medical = false,
  basis,
}: SummaryProps) {
  const { t, locale } = useT();
  const titleId = useId();
  const num1 = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const weight = (kg: number) =>
    `${num1.format(weightFromKg(kg, units))} ${t(units === 'us' ? 'unit.lb' : 'unit.kg')}`;
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(iso));

  const rows: [string, string][] = [];
  if (draft.sex)
    rows.push([t('chat.summary.formula'), t(`field.${draft.sex}`)]);
  rows.push([
    t('chat.summary.age'),
    t('field.age', { count: norm.steps.ageYears }),
  ]);
  if (draft.heightCm !== null && draft.weightKg !== null) {
    const { ft, in: inches } = cmToFtIn(draft.heightCm);
    const height =
      units === 'us'
        ? `${ft}′ ${inches}″`
        : `${Math.round(draft.heightCm)} ${t('unit.cm')}`;
    rows.push([
      t('chat.summary.body'),
      `${height}${SEP}${weight(draft.weightKg)}`,
    ]);
  }
  if (draft.activity)
    rows.push([t('activity.title'), t(`activity.${draft.activity}.name`)]);
  if (draft.goal) {
    const goal = t(`goal.${draft.goal}`);
    rows.push([
      t('goal.title'),
      draft.targetWeightKg === null
        ? goal
        : t('chat.summary.goal_to', {
            goal,
            weight: weight(draft.targetWeightKg),
          }),
    ]);
  }
  const fat = (pct: number) =>
    new Intl.NumberFormat(locale, {
      style: 'percent',
      maximumFractionDigits: 1,
    }).format(pct / 100);
  const targetFat = draft.targetFatPct ?? null;
  if (targetFat !== null)
    rows.push([
      t('goal.target_fat'),
      basis
        ? `${fat(targetFat)}${SEP}${t('goal.now', { x: fat(round1(basis.fatPct)) })}`
        : fat(targetFat),
    ]);
  const pace = norm.pace;
  if (pace && draft.goal !== 'maintain') {
    const params = {
      x: weight(pace.kgPerWeek),
      p: num1.format(pace.pctPerWeek),
    };
    rows.push([
      t('goal.deadline'),
      pace.source === 'deadline' && draft.deadline
        ? t('chat.summary.deadline', {
            x: params.x,
            date: date(draft.deadline),
          })
        : pace.etaDate
          ? t('goal.eta', { ...params, date: date(pace.etaDate) })
          : t('goal.rate', params),
    ]);
  }
  if (diet)
    rows.push([
      t('chat.summary.diet'),
      dietText(diet, t, locale) ?? t('chat.summary.diet_none'),
    ]);

  return (
    <section className="chat-summary" aria-labelledby={titleId}>
      <h3 id={titleId} className="chat-summary__title">
        {t('chat.summary.title')}
      </h3>
      <dl className="chat-summary__rows">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {targetFat !== null && !basis && (
        <p className="chat-summary__note">
          {t('goal_meaning.no_progress', { pct: fat(targetFat) })}
        </p>
      )}
      {medical && <Banner>{t('chat.summary.allergy')}</Banner>}
      <p className="chat-summary__label">
        <Target aria-hidden="true" />
        {t('norm.title')}
      </p>
      <p className="chat-summary__kcal">
        <span className="chat-summary__number">
          {new Intl.NumberFormat(locale).format(norm.kcal)}
        </span>{' '}
        {t('norm.unit')}
      </p>
      <MacroSplit protein={norm.proteinG} fat={norm.fatG} carbs={norm.carbsG} />
      {pace?.level === 'fast' || pace?.level === 'danger' ? (
        <Banner tone="warning" title={t(`pace.${pace.level}.title`)}>
          {t(`pace.${pace.level}.body`)}
        </Banner>
      ) : pace?.level === 'gain_fast' ? (
        <Banner tone="warning">
          {/* Non-breaking spaces keep each date on one line. */}
          {pace.source === 'deadline' && draft.deadline && pace.etaDate
            ? t('pace.gain_fast_capped', {
                date: date(draft.deadline).replaceAll(' ', '\u00a0'),
                eta: date(pace.etaDate).replaceAll(' ', '\u00a0'),
              })
            : t('pace.gain_fast')}
        </Banner>
      ) : null}
      {onHow && (
        <Button variant="plain" small onClick={onHow}>
          {t('norm.how')}
        </Button>
      )}
      {disclaimer && (
        <p className="chat-summary__note">
          <Info aria-hidden="true" />
          {t('norm.disclaimer')}
        </p>
      )}
      {failed && (
        <Banner tone="danger" title={t('chat.apply_error')}>
          {t('chat.apply_error_body')}
        </Banner>
      )}
      <div className="chat-summary__actions">
        <Button loading={applying} onClick={onApply}>
          {t(failed ? 'common.retry' : 'chat.apply')}
        </Button>
        <Button variant="plain" disabled={applying} onClick={onFix}>
          {t('chat.fix')}
        </Button>
      </div>
    </section>
  );
}
