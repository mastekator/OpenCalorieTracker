import {
  NoObjectGeneratedError,
  TypeValidationError,
  type FinishReason,
  type LanguageModelUsage,
} from 'ai';
import type { CheckinText, ReviewAnswerV2 } from '@oct/shared';
import { finishText } from '../common.js';
import { redactSecrets } from '../status.js';

const ANSWER_MAX = 20_000;

export interface CaseOptions {
  /** Cut out of the answer. */
  apiKey?: string;
  signal?: AbortSignal;
  onUsage?: (u: { inputTokens: number; outputTokens: number }) => void;
}

/** What a model wrote for a report case; empty lists are left out. */
export function answerText(a: ReviewAnswerV2 | CheckinText) {
  const section = (title: string, lines: string[]) =>
    lines.length ? [`${title}\n${lines.join('\n')}`] : [];
  if (!('takeaway' in a))
    return [
      ...section('What happened', [a.happened]),
      ...section('To try', [a.toTry]),
      ...section('Move', a.move ? [a.move] : []),
    ].join('\n\n');
  const step = (s: string | null) => (s ? [`  Step: ${s}`] : []);
  const list = (items: ReviewAnswerV2['good']) =>
    items.flatMap((it) => [`- ${it.text}`, ...step(it.step)]);
  return [
    a.takeaway,
    ...section('Weight', [
      ...(a.weight?.items ?? []).flatMap((it) => [
        `- ${it.text} (${it.likelihood})`,
        ...step(it.step),
      ]),
      ...step(a.weight?.step ?? null),
    ]),
    ...section('Good', list(a.good)),
    ...section('To improve', list(a.improve)),
    ...section('Gaps', list(a.gaps)),
  ].join('\n\n');
}

/** The fields the schema refused, "takeaway, good.0.text"; a rule on the whole answer gives its message. */
function wrongFields(err: TypeValidationError) {
  const { issues = [] } = (err.cause ?? {}) as {
    issues?: { path: PropertyKey[]; message: string }[];
  };
  const names = issues.map((i) => i.path.join('.') || i.message);
  return `wrong fields${names.length ? ` (${[...new Set(names)].join(', ')})` : ''}`;
}

const notParsed = (text: string, finish: string, why: string) =>
  `answer not parsed: ${text.trim() ? why : 'empty'}, finish reason ${finish}, ${text.length.toLocaleString('en-US')} characters`;

/**
 * One request of a report case, never repeated: the test measures the first answer. An answer that
 * does not parse is the model's failure, so it comes back as a problem with the raw text; provider
 * errors are thrown (ADR-0092 §2).
 */
export async function scoreAnswer<T extends ReviewAnswerV2 | CheckinText>(
  request: (
    /** For `generateText`: a parse error does not carry the provider's own reason. */
    onStepEnd: (step: { rawFinishReason: string | undefined }) => void,
  ) => Promise<{
    text: string;
    finishReason: FinishReason;
    usage: LanguageModelUsage;
    readonly output: T;
  }>,
  problemsOf: (output: T) => string[],
  { apiKey, onUsage }: CaseOptions,
) {
  const count = (u: LanguageModelUsage | undefined) =>
    onUsage?.({
      inputTokens: u?.inputTokens ?? 0,
      outputTokens: u?.outputTokens ?? 0,
    });
  const scored = (problems: string[], answer: string) => ({
    problems,
    answer: redactSecrets(answer, apiKey, ANSWER_MAX),
  });
  let raw: string | undefined;
  const finish = (reason: FinishReason | undefined) =>
    finishText(reason, raw && redactSecrets(raw, apiKey));
  let res;
  try {
    res = await request((step) => {
      raw = step.rawFinishReason;
    });
  } catch (err) {
    if (!NoObjectGeneratedError.isInstance(err)) throw err;
    count(err.usage);
    const text = err.text ?? '';
    const why = TypeValidationError.isInstance(err.cause)
      ? wrongFields(err.cause)
      : 'not valid JSON';
    return scored([notParsed(text, finish(err.finishReason), why)], text);
  }
  count(res.usage);
  let output: T;
  try {
    output = res.output;
  } catch {
    // The SDK does not parse an empty answer that ended by anything but `stop`; its error has no reason.
    return scored(
      [notParsed(res.text, finish(res.finishReason), 'no final answer')],
      res.text,
    );
  }
  return scored(problemsOf(output), answerText(output));
}
