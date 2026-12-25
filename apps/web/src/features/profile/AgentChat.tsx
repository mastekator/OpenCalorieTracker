import { isAndroid } from '../../app/install';
import { WheelPicker } from '../../ui/WheelPicker/WheelPicker';
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Calendar, Ellipsis, Hash, Pencil } from 'lucide-react';
import { useLocation } from 'wouter';
import { z } from 'zod';
import {
  activitySchema,
  addDays,
  addYears,
  ageYears,
  cmToFtIn,
  goalSchema,
  REQUIRED_FIELDS,
  weightFromKg,
  type AgentResponse,
  type AssistantMessage,
  type ChatMessage,
  type InterviewField,
  type InterviewState,
  type Profile,
  type ProfileResponse,
  type Units,
  type AiSource,
  DIET_TYPES,
} from '@oct/shared';
import {
  aiSourceOf,
  api,
  ApiError,
  isDemoOff,
  isKeyRejected,
} from '../../api/client';
import { useT } from '../../i18n';
import {
  AgentMessage,
  AnswerDock,
  ChatFeed,
  ChatNote,
  Composer,
  dietText,
  NormSummary,
  QuickReplies,
  TypingIndicator,
  UserMessage,
  type QuickReply,
} from '../../ui/AgentChat/AgentChat';
import { Banner } from '../../ui/Banner/Banner';
import { Button } from '../../ui/Button/Button';
import {
  HeightFtIn,
  InlineDate,
  InlineNumber,
} from '../../ui/FormList/FormList';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { HowCalculated } from '../../ui/HowCalculated/HowCalculated';
import { OfflineBar, useOnline } from '../../ui/OfflineBar/OfflineBar';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useToast } from '../../ui/Toast/Toast';
import { useAiConsent } from '../ai/AiConsent';
import { AI_SETTINGS_PATH } from '../settings/AiScreen';
import {
  answerError,
  answerText,
  answerWheel,
  NO_ANSWER,
  type Answer,
  type DockField,
} from './answer';
import { SEP } from '../../i18n/translate';
import { useWeightFormat } from '../weight/format';
import { GoalCheckCard } from './GoalMeaning';

const DOCK_FIELDS = new Set<InterviewField>([
  'birthDate',
  'heightCm',
  'weightKg',
  'targetWeightKg',
  'deadline',
]);

// Our own server: trust the shape, as data/sync.ts does.
const agentResponse = z.custom<AgentResponse>();
const profileResponse = z.custom<ProfileResponse>();
const noContent = z.custom<undefined>();

/** 9.10: the model is gone, the form takes over (E-5.2). */
const AI_DOWN = new Set([
  'ai_unavailable',
  'ai_quota_exceeded',
  'ai_not_configured',
  'ai_consent_required', // «Not now»: the form (OCT-178 2.4)
]);

/** 9.9 retry banner, 9.10 AI gone, `agent_closed`: only the form or a fresh start. */
type Failure = 'retry' | 'ai_down' | 'closed';

type Props = {
  open: boolean;
  /** × and swipe down: no question asked, the dialog stays on the server (AC-5.10). */
  onClose: () => void;
  units: Units;
  /** Local date, YYYY-MM-DD. */
  today: string;
  /** The manual goal in force: applying replaces it, so 9.5 asks first. */
  manualKcal: number | null;
  disclaimerHidden: boolean;
  /** Body fat has been measured: the chat may ask to send body composition (ADR-0071 §2). */
  hasFat?: boolean;
  /** The saved profile from POST /apply; the screen closes the chat. */
  onApplied: (profile: ProfileResponse) => void;
  /** 9.8 «Set my own goal». */
  onManual: () => void;
  /** «Go to the form» (9.10, 9.12, 9.13): the screen closes the chat and puts the draft into the form. */
  onForm: (draft: Profile | null) => void;
};

type Rendered = {
  node: ReactNode;
  replies?: (QuickReply & { act?: () => void })[];
};

/** Norm assistant chat (OCT-22 §3, ADR-0015 §5): the dialog from the server, structured messages from the dictionary. */
export function AgentChat({
  open,
  onClose,
  units,
  today,
  manualKcal,
  disclaimerHidden,
  hasFat = false,
  onApplied,
  onManual,
  onForm,
}: Props) {
  const { t, locale } = useT();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [state, setState] = useState<InterviewState>('active');
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applyFailed, setApplyFailed] = useState(false);
  const [how, setHow] = useState(false);
  const [draft, setDraft] = useState<Profile | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  // Why the AI is gone, to say whose it is (ADR-0031 §2).
  const [down, setDown] = useState<{
    code: string;
    source?: AiSource;
    keyBad: boolean;
  }>();
  const [, navigate] = useLocation();
  const [menu, setMenu] = useState(false);
  // «Continue here» (9.12) hides the offer's capsules; the server makes it once.
  const [dismissed, setDismissed] = useState(-1);
  // The last text sent, until the server has answered it.
  const pending = useRef<string | null>(null);
  // Answer dock (OCT-984): values per field, kept after sending so a failed one is still there.
  const [answers, setAnswers] = useState<Partial<Record<DockField, Answer>>>(
    {},
  );
  const [ageMode, setAgeMode] = useState(false);
  // «My weight changed» opens the weight field for this message, nothing is sent.
  const [weightFor, setWeightFor] = useState(-1);
  // Text instead of the field, chosen for this question.
  const [textFor, setTextFor] = useState<{ at: number; on: boolean }>();
  const [tried, setTried] = useState(false);
  const dockRef = useRef<HTMLDivElement>(null);
  // Phone: a wheel instead of the field (OCT-984); read once, no subscription.
  const [coarse] = useState(
    () => window.matchMedia?.('(pointer: coarse)').matches ?? false,
  );
  const focusNext = useRef(false);
  const online = useOnline();
  const toast = useToast();
  const withConsent = useAiConsent();
  const endRef = useRef<HTMLDivElement>(null);

  const close = useRef(onClose);
  close.current = onClose;
  const take = (r: AgentResponse) => {
    setState(r.state);
    setDraft(r.draft.profile);
  };
  const load = useCallback(
    () =>
      api('/api/norm-agent', agentResponse).then(
        (r) => {
          setMessages(r.messages);
          take(r);
          return r.messages;
        },
        (err: unknown) => {
          // The demo's sheet offers the form: no empty chat behind it.
          if (isDemoOff(err)) close.current();
          return null;
        },
      ),
    [],
  );
  useEffect(() => {
    if (!open) return;
    setMessages([]);
    setHow(false);
    setApplyFailed(false);
    setFailure(null);
    setDismissed(-1);
    setAnswers({});
    setAgeMode(false);
    setWeightFor(-1);
    pending.current = null;
    void load();
  }, [open, load]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages, typing]);

  /** A new message, or `null` to retry the last one (9.9): the server already has it, so nothing is added. */
  async function turn(body: string | null) {
    if (typing) return;
    setFailure(null);
    if (body !== null) {
      pending.current = body;
      setMessages((m) => [...m, { role: 'user', kind: 'text', text: body }]);
    }
    setTyping(true);
    try {
      const r = await withConsent(
        'agent',
        () =>
          api('/api/norm-agent/messages', agentResponse, {
            method: 'POST',
            body: body === null ? { retry: true } : { text: body },
          }),
        { data: 'body', ask: hasFat },
      );
      // A new turn's messages start with the saved copy of the user's one.
      setMessages((m) => [
        ...(body === null ? m : m.slice(0, -1)),
        ...r.messages,
      ]);
      take(r);
      pending.current = null;
    } catch (error) {
      await fail(error);
    } finally {
      setTyping(false);
    }
  }

  async function fail(error: unknown) {
    const code = error instanceof ApiError ? error.code : 'internal';
    if (AI_DOWN.has(code)) {
      setDown({
        code,
        source: aiSourceOf(error),
        keyBad: isKeyRejected(error),
      });
      return setFailure('ai_down');
    }
    if (code === 'agent_closed') return setFailure('closed');
    if (code !== 'agent_not_ready') return setFailure('retry');
    // Nothing to answer: either the reply is saved already (the response was lost)
    // or the message never reached the server. Show the saved dialog, keep the text.
    const sent = pending.current;
    pending.current = null;
    const saved = await load();
    if (
      sent &&
      saved &&
      saved.findLast((m) => m.role === 'user')?.text !== sent
    )
      setText(sent);
  }

  async function restart() {
    setMenu(false);
    try {
      await api('/api/norm-agent', noContent, { method: 'DELETE' });
    } catch {
      // The dialog stays as it was.
      return toast({ text: t('chat.retry_error') });
    }
    setMessages([]);
    setFailure(null);
    setDismissed(-1);
    setAnswers({});
    setAgeMode(false);
    setWeightFor(-1);
    pending.current = null;
    await load();
  }

  async function edit() {
    try {
      const r = await api('/api/norm-agent/edit', agentResponse, {
        method: 'POST',
      });
      setMessages((m) => [...m, ...r.messages]);
      setApplyFailed(false);
      setState(r.state);
    } catch {
      await load();
    }
  }

  async function apply() {
    setConfirm(false);
    setApplying(true);
    setApplyFailed(false);
    try {
      onApplied(
        await api('/api/norm-agent/apply', profileResponse, { method: 'POST' }),
      );
    } catch {
      setApplyFailed(true);
    } finally {
      setApplying(false);
    }
  }

  const num1 = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const { near, fat01 } = useWeightFormat(units);
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(iso));
  const weightUnit = t(units === 'us' ? 'unit.lb' : 'unit.kg');
  const height = (cm: number) => {
    if (units === 'metric') return `${Math.round(cm)}\u00a0${t('unit.cm')}`;
    const { ft, in: inches } = cmToFtIn(cm);
    return `${ft}′\u00a0${inches}″`;
  };
  const weight = (kg: number) =>
    // No-break space: a value never wraps away from its unit.
    `${num1.format(weightFromKg(kg, units))}\u00a0${weightUnit}`;

  const capsules = (ask: InterviewField | undefined): Rendered['replies'] => {
    if (ask === 'sex')
      return [{ text: t('field.male') }, { text: t('field.female') }];
    if (ask === 'activity')
      return activitySchema.options.map((a) => ({
        text: t(`activity.${a}.name`),
      }));
    if (ask === 'goal')
      return goalSchema.options.map((g) => ({ text: t(`goal.${g}`) }));
    if (ask === 'targetWeightKg' || ask === 'deadline')
      return [{ text: t('chat.dont_know') }];
    // Only switch the field; nothing is sent (OCT-984).
    if (ask === 'birthDate')
      return [
        {
          text: t(ageMode ? 'chat.dock.give_date' : 'chat.dock.only_age'),
          act: () => {
            focusNext.current = true;
            setAgeMode(!ageMode);
          },
        },
      ];
    return [];
  };

  /** 9.6: what the saved profile already says. */
  const lower = (s: string) => s.toLocaleLowerCase(locale);
  const knownGoal = (p: Profile, kind: NonNullable<Profile['goal']>) => {
    const goal = lower(t(`goal.${kind}`));
    const to = p.targetWeightKg === null ? null : weight(p.targetWeightKg);
    // A dialog saved before the body fat goal existed has no such field.
    if (p.targetFatPct == null)
      return to ? t('chat.summary.goal_to', { goal, weight: to }) : goal;
    const fat = fat01(p.targetFatPct);
    if (to) return t('chat.known_goal_both', { goal, weight: to, fat });
    return kind === 'maintain'
      ? t('chat.known_goal_hold', { fat })
      : t('chat.known_goal_fat', { goal, fat });
  };
  const known = (p: Profile, diet: string | null) =>
    [
      p.sex && t(`chat.known_sex.${p.sex}`),
      p.birthDate && t('field.age', { count: ageYears(p.birthDate, today) }),
      p.heightCm !== null && height(p.heightCm),
      p.weightKg !== null && weight(p.weightKg),
      p.activity &&
        t('chat.known_activity', {
          name: lower(t(`activity.${p.activity}.name`)),
        }),
      p.goal && t('chat.known_goal', { name: knownGoal(p, p.goal) }),
      diet && t('chat.known_diet', { name: diet }),
    ]
      .filter((s): s is string => !!s)
      .join(', ');

  const invalidText = (m: Extract<AssistantMessage, { kind: 'invalid' }>) => {
    const { field, min, max } = m;
    if (field === 'birthDate') return t('chat.invalid.birthDate');
    if (field === 'deadline' && min !== undefined && max !== undefined)
      return t('chat.invalid.deadline', {
        min: date(String(min)),
        max: date(String(max)),
      });
    const fmt = (n: number | string | undefined) => num1.format(Number(n));
    if (field === 'targetWeightKg')
      return max !== undefined
        ? t('chat.invalid.target_max', { max: fmt(max), unit: weightUnit })
        : t('chat.invalid.target_min', { min: fmt(min), unit: weightUnit });
    if (field === 'targetFatPct')
      return min === undefined
        ? t('chat.invalid.fat_max', { max: fat01(Number(max)) })
        : t('chat.invalid.fat_range', {
            min: fat01(Number(min)),
            max: fat01(Number(max)),
          });
    if (field === 'heightCm' || field === 'weightKg')
      return t('chat.invalid.range', {
        field: t(field === 'heightCm' ? 'field.height' : 'field.weight'),
        min: fmt(min),
        max: fmt(max),
        unit:
          field === 'weightKg'
            ? weightUnit
            : t(units === 'us' ? 'unit.in' : 'unit.cm'),
      });
    return t('chat.invalid.fallback');
  };

  const lastSummary = messages.findLast(
    (m) => m.role === 'assistant' && m.kind === 'summary',
  ) as Extract<AssistantMessage, { kind: 'summary' }> | undefined;

  function render(m: ChatMessage, last: boolean): Rendered {
    if (m.role === 'user') return { node: <UserMessage>{m.text}</UserMessage> };
    switch (m.kind) {
      case 'text':
        return {
          node: <AgentMessage>{m.text}</AgentMessage>,
          replies: capsules(m.ask),
        };
      case 'opening': {
        // Only a new user gets the greeting; a known profile is confirmed first, the target and deadline come next turn.
        const ask = REQUIRED_FIELDS.find((k) => m.known[k] === null);
        const note = !disclaimerHidden && (
          <ChatNote>{t('norm.disclaimer')}</ChatNote>
        );
        if (ask)
          return {
            node: (
              <>
                {note}
                <AgentMessage>
                  {`${t('chat.greeting')}\n${t(`chat.ask.${ask}`)}`}
                </AgentMessage>
              </>
            ),
            replies: capsules(ask),
          };
        const diet = m.diet ? dietText(m.diet, t, locale) : null;
        return {
          node: (
            <>
              {note}
              <AgentMessage>
                {t('chat.known', { list: known(m.known, diet) })}
              </AgentMessage>
            </>
          ),
          replies: [
            { text: t('chat.known_ok') },
            {
              text: t('chat.known_weight'),
              act: () => {
                const kg = m.known.weightKg;
                setAnswers((a) => ({
                  ...a,
                  weightKg: {
                    ...NO_ANSWER,
                    num: kg === null ? null : weightFromKg(kg, units),
                  },
                }));
                focusNext.current = true;
                setWeightFor(lastIndex);
              },
            },
            { text: t('chat.known_goal_change') },
            ...(diet ? [{ text: t('chat.known_diet_change') }] : []),
          ],
        };
      }
      case 'invalid':
        return {
          node: <AgentMessage>{invalidText(m)}</AgentMessage>,
          replies: capsules(m.field),
        };
      case 'unit_check': {
        const own = { cm: 'in', in: 'cm', kg: 'lb', lb: 'kg' } as const;
        const unit = t(`chat.units.${m.asUnit}`);
        return {
          node: (
            <AgentMessage>
              {t('chat.unit_check', {
                value: num1.format(m.value),
                unit,
                converted: num1.format(m.converted),
                own: t(`unit.${own[m.asUnit]}`),
              })}
            </AgentMessage>
          ),
          replies: [
            { text: t('chat.unit_yes', { unit }) },
            {
              text: t('chat.unit_no', {
                unit: t(`chat.units.${own[m.asUnit]}`),
              }),
            },
          ],
        };
      }
      case 'pace': {
        const keep = { text: t('chat.pace_keep', { date: date(m.deadline) }) };
        return {
          node: (
            <AgentMessage>
              {`${t(`pace.${m.level}.title`)}. ${t(`pace.${m.level}.body`)}\n${
                m.safeDeadline
                  ? t('chat.pace_safe', { date: date(m.safeDeadline) })
                  : t('chat.pace_no_safe')
              }`}
            </AgentMessage>
          ),
          replies: m.safeDeadline
            ? [
                { text: t('chat.pace_to', { date: date(m.safeDeadline) }) },
                keep,
              ]
            : [keep],
        };
      }
      case 'goal_check': {
        const { mismatch, lowFat, fastLeanGain, weightAtFat, fatAtWeight } =
          m.check;
        const use = (x: string) => ({ text: t('goal_meaning.use', { x }) });
        const byWeight =
          mismatch && weightAtFat?.offer ? [use(weight(weightAtFat.kg))] : [];
        const byFat =
          mismatch && fatAtWeight?.offer ? [use(fat01(fatAtWeight.pct))] : [];
        return {
          node: (
            <div className="chat-card">
              <GoalCheckCard
                goal={m.goal}
                basis={m.basis}
                check={m.check}
                fast={m.fast}
                units={units}
                today={today}
                chat={{ date: m.date }}
              />
            </div>
          ),
          replies: [
            ...(mismatch === 'lean_gain'
              ? [...byFat, ...byWeight]
              : [...byWeight, ...byFat]),
            ...(m.fast?.later
              ? [
                  {
                    text: t('chat.pace_to', {
                      date: near(m.fast.later, today),
                    }),
                  },
                ]
              : []),
            // With a question it would not be clear what the answer is to.
            ...(!m.ask && (mismatch || lowFat || fastLeanGain)
              ? [{ text: t('goal_meaning.keep') }]
              : []),
            ...(capsules(m.ask) ?? []),
          ],
        };
      }
      case 'minor':
        return {
          node: (
            <AgentMessage>{`${t('norm.minor')}\n${t('norm.minor_body')}`}</AgentMessage>
          ),
          replies: [
            {
              text: t('chat.manual'),
              primary: true,
              icon: Pencil,
              act: onManual,
            },
          ],
        };
      case 'summary': {
        const card = (
          <NormSummary
            draft={m.draft}
            norm={m.norm}
            units={units}
            disclaimer={!disclaimerHidden}
            applying={last && applying}
            failed={last && applyFailed}
            diet={m.diet}
            medical={m.medical}
            basis={m.basis}
            onApply={() => (manualKcal === null ? apply() : setConfirm(true))}
            onFix={edit}
            onHow={() => setHow(true)}
          />
        );
        // An earlier summary stays readable but can't be acted on.
        return { node: last ? card : <div inert>{card}</div> };
      }
      case 'diet_question':
        // Answers go as text; the server's model reads them (ADR-0029 §4).
        return {
          node: <AgentMessage>{t('chat.diet_question')}</AgentMessage>,
          replies: DIET_TYPES.map((v) => ({
            text: t(`profile.diet.types.${v}`),
          })),
        };
      case 'edit':
        return { node: <AgentMessage>{t('chat.edit')}</AgentMessage> };
      case 'limit':
        return {
          node: <AgentMessage>{t('chat.limit')}</AgentMessage>,
          replies: [
            {
              text: t('chat.to_form'),
              primary: true,
              act: () => onForm(draft),
            },
            { text: t('chat.continue'), act: () => setDismissed(lastIndex) },
          ],
        };
    }
  }

  const lastIndex = messages.length - 1;
  const lastReplies =
    lastIndex >= 0 && !typing && !failure && dismissed !== lastIndex
      ? render(messages[lastIndex]!, true).replies
      : [];

  // The field for what the last assistant message asks (OCT-984); it stays, faded, while the reply is awaited.
  const askAt = messages.findLastIndex((m) => m.role === 'assistant');
  const asking = messages[askAt];
  let asked: InterviewField | undefined;
  if (asking?.role === 'assistant') {
    if (asking.kind === 'text' || asking.kind === 'goal_check')
      asked = asking.ask;
    else if (asking.kind === 'invalid') asked = asking.field;
    else if (asking.kind === 'opening')
      asked = REQUIRED_FIELDS.find((k) => asking.known[k] === null);
  }
  const weightChanged = askAt >= 0 && weightFor === askAt;
  if (weightChanged) asked = 'weightKg';
  const dock: DockField | null =
    asked && DOCK_FIELDS.has(asked)
      ? asked === 'birthDate' && ageMode
        ? 'age'
        : (asked as DockField)
      : null;
  // A new question opens the field, unless unsent text is waiting.
  const textMode =
    textFor?.at === askAt ? textFor.on : text.trim() !== '' || !dock;
  const ctx = { t, locale, units };
  const isDate = dock === 'birthDate' || dock === 'deadline';
  // Android keeps its own date dialog; the wheel's start is not an answer until touched.
  const wheel =
    dock && coarse && !(isDate && isAndroid())
      ? answerWheel(dock, answers[dock] ?? NO_ANSWER, {
          ...ctx,
          today,
          draft,
        })
      : null;
  const answer =
    (dock && answers[dock] && (wheel?.value ?? answers[dock])) ?? NO_ANSWER;
  const reply = dock && answerText(dock, answer, ctx);
  const error = dock && answerError(dock, answer, { ...ctx, today, draft });
  const shownError = tried ? error : null;
  const dockOff = typing || !online;
  const setAnswer = (a: Answer) => {
    setTried(false);
    if (dock) setAnswers((all) => ({ ...all, [dock]: a }));
  };
  const sendAnswer = () => {
    if (!reply) return;
    if (error) {
      setTried(true);
      const input = dockRef.current?.querySelector('input');
      input?.focus();
      input?.select();
      return;
    }
    // Focus on the group, so the reply is in view; the next field takes it (OCT-984).
    dockRef.current?.querySelector<HTMLElement>('[role="group"]')?.focus();
    void turn(weightChanged ? `${t('chat.known_weight')}: ${reply}` : reply);
  };

  // Layout effect: the next field takes focus in the same commit, no frame on the form (OCT-1105).
  useLayoutEffect(() => {
    const root = dockRef.current;
    if (!root) return;
    if (!focusNext.current && !root.contains(document.activeElement)) return;
    focusNext.current = false;
    root
      .querySelector<HTMLElement>('textarea, input, [role="spinbutton"]')
      ?.focus();
  }, [askAt, dock, textMode]);

  const dockLabel =
    dock &&
    t(
      (
        {
          birthDate: 'field.birth',
          age: 'chat.dock.age',
          heightCm: 'field.height',
          weightKg: 'field.weight',
          targetWeightKg: 'chat.dock.target',
          deadline: 'chat.dock.deadline',
        } as const
      )[dock],
    );
  let dockField: ReactNode = null;
  if (dock === 'birthDate' || dock === 'deadline')
    dockField = (
      <InlineDate
        label={dockLabel!}
        value={answer.date}
        onChange={(date) => setAnswer({ ...answer, date })}
        min={dock === 'deadline' ? addDays(today, 14) : undefined}
        max={dock === 'deadline' ? addYears(today, 2) : today}
        error={!!shownError}
        readOnly={dockOff}
      />
    );
  else if (dock === 'heightCm' && units === 'us')
    dockField = (
      <HeightFtIn
        label={dockLabel!}
        value={{ ft: answer.ft, in: answer.in }}
        onChange={(v) => setAnswer({ ...answer, ...v })}
        error={!!shownError}
        readOnly={dockOff}
      />
    );
  else if (dock)
    dockField = (
      <InlineNumber
        label={dockLabel!}
        value={answer.num}
        onChange={(num) => setAnswer({ ...answer, num })}
        unit={
          dock === 'age'
            ? undefined
            : dock === 'heightCm'
              ? t('unit.cm')
              : weightUnit
        }
        decimals={dock === 'weightKg' || dock === 'targetWeightKg' ? 1 : 0}
        minDecimals={0}
        error={!!shownError}
        readOnly={dockOff}
      />
    );

  // No footer under «How it’s calculated» or the summary (9.4).
  let footer: ReactNode;
  if (how || state === 'summary') footer = null;
  else if (failure === 'ai_down') {
    const own = down?.source === 'own_key';
    const keyBad = down?.keyBad;
    footer = (
      <>
        {keyBad ? (
          <Banner tone="danger">{t('chat.key_bad')}</Banner>
        ) : own && down.code === 'ai_quota_exceeded' ? (
          <Banner tone="warning">{t('chat.key_quota')}</Banner>
        ) : (
          <Banner
            title={t(
              down?.code === 'ai_quota_exceeded'
                ? 'errors.ai_quota_exceeded'
                : down?.source === 'server' && down.code === 'ai_unavailable'
                  ? 'chat.server_down'
                  : 'chat.ai_down',
            )}
          >
            {t('chat.ai_down_body')}
          </Banner>
        )}
        <Button onClick={() => onForm(draft)}>{t('chat.fill_form')}</Button>
        {keyBad && (
          <Button variant="plain" onClick={() => navigate(AI_SETTINGS_PATH)}>
            {t('chat.ai_settings')}
          </Button>
        )}
      </>
    );
  } else if (failure === 'closed')
    footer = (
      <>
        <Button onClick={() => onForm(draft)}>{t('chat.to_form')}</Button>
        <Button variant="plain" onClick={() => void restart()}>
          {t('chat.restart')}
        </Button>
      </>
    );
  else
    footer = (
      // `display: contents`: a handle for focus, no box of its own.
      <div ref={dockRef} className="chat-dock">
        {dock && !textMode ? (
          <AnswerDock
            label={dockLabel!}
            caption={
              dock === 'birthDate' && answer.date && answer.date <= today
                ? `${dockLabel}${SEP}${t('field.age', { count: ageYears(answer.date, today) })}`
                : undefined
            }
            calendar={isDate && !answer.date}
            canSend={!!reply}
            wheel={
              wheel && (
                <WheelPicker
                  columns={wheel.columns}
                  onChange={(key, n) => setAnswer(wheel.pick(key, n))}
                  disabled={dockOff}
                />
              )
            }
            value={wheel && reply}
            disabled={dockOff}
            error={shownError}
            note={online ? undefined : t('chat.offline_disabled')}
            onSend={sendAnswer}
            onText={() => {
              focusNext.current = true;
              setTextFor({ at: askAt, on: true });
            }}
          >
            {!wheel && dockField}
          </AnswerDock>
        ) : (
          <Composer
            value={text}
            onChange={(value) => {
              setText(value);
              if (dock && textFor?.at !== askAt)
                setTextFor({ at: askAt, on: true });
            }}
            onSend={(body) => {
              setText('');
              void turn(body);
            }}
            disabledText={
              !online
                ? t('chat.offline_disabled')
                : state === 'minor'
                  ? t('chat.minor_disabled')
                  : undefined
            }
            mode={
              dock
                ? {
                    label: t(
                      isDate ? 'chat.dock.give_date' : 'chat.dock.to_number',
                    ),
                    icon: isDate ? Calendar : Hash,
                    onClick: () => {
                      focusNext.current = true;
                      setTextFor({ at: askAt, on: false });
                    },
                  }
                : undefined
            }
          />
        )}
      </div>
    );

  return (
    <>
      <Sheet
        open={open}
        full
        title={t('chat.title')}
        onClose={onClose}
        action={{
          label: t('chat.more'),
          icon: Ellipsis,
          onClick: () => setMenu(true),
        }}
        footer={footer}
      >
        {!online && <OfflineBar variant="chat" />}
        {how && lastSummary ? (
          <>
            <Button variant="plain" small onClick={() => setHow(false)}>
              {t('chat.back')}
            </Button>
            <HowCalculated
              units={units}
              manualKcal={manualKcal}
              profile={lastSummary.draft}
              norm={lastSummary.norm}
            />
          </>
        ) : (
          <ChatFeed>
            {messages.map((m, i) => (
              <Fragment key={i}>{render(m, i === lastIndex).node}</Fragment>
            ))}
            {lastReplies && lastReplies.length > 0 && (
              <QuickReplies
                replies={lastReplies}
                onPick={(reply, i) => {
                  const act = lastReplies[i]!.act;
                  if (act) act();
                  else void turn(reply);
                }}
              />
            )}
            {typing && <TypingIndicator />}
            {failure === 'retry' && online && (
              <Banner
                tone="danger"
                title={t('chat.retry_error')}
                actions={
                  <Button small onClick={() => void turn(null)}>
                    {t('common.retry')}
                  </Button>
                }
              />
            )}
            <div ref={endRef} />
          </ChatFeed>
        )}
      </Sheet>
      <Sheet
        open={menu}
        title={t('chat.more')}
        onClose={() => setMenu(false)}
        footer={
          <>
            <Button
              variant="tonal"
              onClick={() => {
                setMenu(false);
                onForm(draft);
              }}
            >
              {t('chat.to_form')}
            </Button>
            <Button variant="danger-plain" onClick={() => void restart()}>
              {t('chat.restart')}
            </Button>
            <Button variant="plain" onClick={() => setMenu(false)}>
              {t('common.cancel')}
            </Button>
          </>
        }
      >
        {/* 9.13: the note is the confirmation, no second dialog. */}
        <p>{t('chat.restart_note')}</p>
      </Sheet>
      <ConfirmDialog
        open={confirm}
        tone="primary"
        title={t('chat.replace.title', {
          n: new Intl.NumberFormat(locale).format(lastSummary?.norm.kcal ?? 0),
        })}
        body={t('chat.replace.body', {
          m: new Intl.NumberFormat(locale).format(manualKcal ?? 0),
        })}
        confirmLabel={t('chat.replace.confirm')}
        onConfirm={() => void apply()}
        onCancel={() => setConfirm(false)}
      />
    </>
  );
}
