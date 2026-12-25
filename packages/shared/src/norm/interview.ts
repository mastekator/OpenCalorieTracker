import { z } from 'zod';
import { lengthIn, orNull } from '../recognition.js';
import type { BodyBasis, FastGain, GoalCheck } from './body-goal.js';
import { REQUIRED_FIELDS, type NormResult } from './calculate.js';
import {
  activitySchema,
  DIET_AVOIDS,
  DIET_TYPES,
  goalSchema,
  sexSchema,
  type Diet,
  type Profile,
} from './schemas.js';

// Every field required, null for "not mentioned": Gemini rejects schemas with many optional fields (OCT-437).
const opt = orNull;

const measure = <U extends string>(units: readonly [U, ...U[]]) =>
  z.object({ value: z.number(), unit: z.enum(units) }).strict();

const heightSchema = measure(['cm', 'in', 'unspecified']);
const weightSchema = measure(['kg', 'lb', 'unspecified']);

/**
 * What the model returns for one user message (ADR-0015 §2): fields it understood
 * and a short reply. Values are not range-checked here; advanceInterview checks them.
 */
export const interviewTurnSchema = z
  .object({
    extracted: z
      .object({
        sex: opt(sexSchema),
        birthDate: opt(z.iso.date()),
        ageYears: opt(z.number().int()),
        height: opt(heightSchema),
        weight: opt(weightSchema),
        activity: opt(activitySchema),
        goal: opt(goalSchema),
        targetWeight: opt(z.union([weightSchema, z.literal('unknown')])),
        deadline: opt(z.union([z.iso.date(), z.literal('unknown')])),
        targetFatPct: opt(z.number()),
        // Dietary restrictions (ADR-0029 §4): null parts are "not mentioned"; dietSchema checks the result.
        diet: opt(
          z
            .object({
              type: opt(z.enum(DIET_TYPES)),
              avoid: opt(z.array(z.enum(DIET_AVOIDS))),
              custom: opt(z.string()),
              medical: opt(z.boolean()),
              none: opt(z.boolean()),
            })
            .strict(),
        ),
      })
      .strict(),
    reply: z.string().refine(lengthIn(1, 500)),
  })
  .strict();
export type InterviewTurn = z.infer<typeof interviewTurnSchema>;

/** A profile field the agent asks about or reports on. */
export type InterviewField = keyof Profile;
export type MeasureField = 'heightCm' | 'weightKg' | 'targetWeightKg';

/** Agent draft (stored as JSON): checked profile fields plus answers the profile cannot hold. */
export interface InterviewDraft {
  profile: Profile;
  /** "I don't know" answers, so they are not asked again. */
  unknown: ('targetWeightKg' | 'deadline')[];
  /** `${targetWeightKg}|${deadline}` already warned about (once per pair). */
  paceWarned: string | null;
  /**
   * `${targetWeightKg}|${targetFatPct}` already shown in a goal check (once per pair), plus
   * `|${deadline}` when it warned that the gain is too fast by that date.
   */
  goalChecked?: string;
  /** Restrictions to apply with the profile; absent in drafts that predate them. */
  diet?: Diet;
  /** The diet question was asked or not needed (ADR-0029 §4). */
  dietAsked?: boolean;
  /** An allergy or illness was mentioned: the summary shows a note. */
  dietMedical?: boolean;
}

export type InterviewState = 'active' | 'summary' | 'minor';

/**
 * Assistant messages. Structured kinds carry data, not text: the client renders
 * them from its dictionary. Heights and weights are in the user's units.
 */
export type AssistantMessage =
  | { kind: 'text'; text: string; ask?: InterviewField }
  | { kind: 'opening'; known: Profile; diet?: Diet }
  | { kind: 'diet_question' }
  | {
      kind: 'invalid';
      field: InterviewField;
      min?: number | string;
      max?: number | string;
    }
  | {
      kind: 'unit_check';
      field: MeasureField;
      value: number;
      asUnit: 'cm' | 'in' | 'kg' | 'lb';
      converted: number;
    }
  | {
      kind: 'pace';
      level: 'fast' | 'danger';
      deadline: string;
      safeDeadline: string | null;
    }
  | {
      /**
       * What the weight and body fat goals mean (ADR-0071 §3), masses in kg. Only the user sees it:
       * its numbers must not reach the model.
       */
      kind: 'goal_check';
      goal: Pick<Profile, 'goal' | 'sex' | 'targetWeightKg' | 'targetFatPct'>;
      /** Null without a body fat reading. */
      basis: BodyBasis | null;
      check: GoalCheck;
      /** The target weight at the default pace; null without a target weight. */
      date: string | null;
      /** To gain too fast; absent in messages that predate it. */
      fast?: FastGain;
      /** The question the reply before it asks. */
      ask?: InterviewField;
    }
  | { kind: 'minor' }
  | { kind: 'limit' }
  | {
      kind: 'summary';
      draft: Profile;
      norm: Extract<NormResult, { status: 'ok' }>;
      diet?: Diet;
      medical?: boolean;
      /** Current body composition; absent without a reading. */
      basis?: BodyBasis;
    }
  | { kind: 'edit' };

export type ChatMessage =
  | { role: 'user'; kind: 'text'; text: string }
  | ({ role: 'assistant' } & AssistantMessage);

/** POST /api/norm-agent/messages: a new user message, or a retry of the last one after an error. */
export const agentMessageRequestSchema = z.union([
  z.object({ text: z.string().trim().min(1).max(500) }).strict(),
  z.object({ retry: z.literal(true) }).strict(),
]);
export type AgentMessageRequest = z.infer<typeof agentMessageRequestSchema>;

/** Norm agent responses (ADR-0015 §5): the whole dialog on GET, the turn's new messages otherwise. */
export interface AgentResponse {
  messages: ChatMessage[];
  draft: InterviewDraft;
  state: InterviewState;
  userTurns: number;
}

/**
 * First missing field in question order; target and deadline only for lose/gain, "unknown" counts as answered.
 * The diet question comes last, once.
 */
export function nextField({
  profile: p,
  unknown,
  dietAsked,
}: Pick<InterviewDraft, 'profile' | 'unknown' | 'dietAsked'>):
  InterviewField | 'diet' | null {
  const required = REQUIRED_FIELDS.find((k) => p[k] === null);
  if (required) return required;
  const diet = dietAsked ? null : 'diet';
  if (p.goal === 'maintain') return diet;
  if (p.targetWeightKg === null)
    return unknown.includes('targetWeightKg') ? diet : 'targetWeightKg';
  if (p.deadline === null && !unknown.includes('deadline')) return 'deadline';
  return diet;
}
