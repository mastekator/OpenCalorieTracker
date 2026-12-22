import { generateText, Output } from 'ai';
import {
  interviewTurnSchema,
  type BodyBasis,
  type ChatMessage,
  type InterviewDraft,
  type InterviewTurn,
  type Units,
} from '@oct/shared';
import {
  INTERVIEW_PROMPT_VERSION,
  interviewSystemPrompt,
  toModelMessages,
} from '../norm-agent/prompt.js';
import { callModel, type AiCall, quickReasoning } from './common.js';

export const INTERVIEW_TIMEOUT_MS = 30_000;

export interface InterviewInput {
  /** The dialog so far, ending with the user's new message. */
  history: ChatMessage[];
  draft: InterviewDraft;
  today: string;
  units: Units;
  /** Current body composition, only when the user allowed sending it (ADR-0071 §2). */
  body: BodyBasis | null;
}

/**
 * One model turn of the norm agent (ADR-0015 §2): extracted fields and a reply, not yet
 * checked (advanceInterview does that). One retry on a schema mismatch, 30 s in total;
 * provider failures become ApiError, aborting `signal` rethrows the abort as is.
 */
export async function normInterview(
  ai: AiCall,
  { history, draft, today, units, body }: InterviewInput,
  locale: string,
  signal?: AbortSignal,
): Promise<InterviewTurn> {
  return callModel(
    ai,
    {
      op: 'interview',
      promptVersion: INTERVIEW_PROMPT_VERSION,
      timeoutMs: INTERVIEW_TIMEOUT_MS,
      signal,
      // Field names only: values and texts are personal data.
      logExtra: (turn) =>
        `fields=${Object.entries(turn?.extracted ?? {})
          .filter(([, v]) => v != null)
          .map(([k]) => k)
          .join(',')}`,
    },
    async (abortSignal, model) => {
      const { output } = await generateText({
        model,
        system: interviewSystemPrompt(locale, draft, today, units, body),
        messages: toModelMessages(history),
        output: Output.object({ schema: interviewTurnSchema }),
        maxRetries: 0,
        reasoning: quickReasoning(model),
        abortSignal,
      });
      return output;
    },
  );
}
