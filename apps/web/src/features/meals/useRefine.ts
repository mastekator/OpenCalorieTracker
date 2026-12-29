import { useEffect, useRef, useState } from 'react';
import {
  refineResponseSchema,
  uuid,
  type RefineRequest,
  type AiSource,
  type RefineResponse,
} from '@oct/shared';
import {
  aiSourceOf,
  api,
  ApiError,
  isDemoOff,
  isKeyRejected,
  type ClientErrorCode,
} from '../../api/client';
import { SLOW_MS, TIMEOUT_MS, whenBack } from './RecognitionScreen';
import { useAiConsent } from '../ai/AiConsent';

export type RefineState =
  | { status: 'idle' | 'busy' | 'slow' }
  | {
      status: 'error';
      code: ClientErrorCode;
      aiSource?: AiSource;
      keyRejected: boolean;
    };

export type RefineInput = Omit<RefineRequest, 'requestId' | 'sessionId'>;

const IDLE: RefineState = { status: 'idle' };

/**
 * POST /api/ai/refine for the edit screen (ADR-0020 §9). One `sessionId` per opening of the
 * screen, a new `requestId` per request. «Cancel» and unmount drop a late answer; a request
 * dropped in the background or offline is retried once, silently, with the same `requestId`.
 * `S` is what «Undo» brings back: the list and `recalced` before the last successful step.
 */
export function useRefine<S>() {
  const [sessionId] = useState(uuid);
  const withConsent = useAiConsent();
  const [state, setState] = useState<RefineState>(IDLE);
  const [undoTo, setUndoTo] = useState<{ snapshot: S } | null>(null);
  // What the last request was sent with, `patch`es since included.
  const asked = useRef<S | null>(null);
  // Refinements left in this session from the last answer; null: no limit or not known yet (ADR-0020 §6).
  const [left, setLeft] = useState<number | null>(null);
  const current = useRef<AbortController | null>(null);
  // A request the client gave up on by its timeout: the same input asks again with its requestId,
  // so the server answers from its cache instead of a second paid call (OCT-883).
  const timedOut = useRef<{ key: string; requestId: string } | null>(null);

  useEffect(() => () => current.current?.abort(), []);

  const cancel = () => {
    current.current?.abort();
    current.current = null;
    timedOut.current = null;
    setState(IDLE);
  };

  /** Resolves with the answer, or null after an error (in `state`) or «Cancel». */
  async function run(input: RefineInput, snapshot: S) {
    current.current?.abort();
    const ctrl = new AbortController();
    current.current = ctrl;
    asked.current = snapshot;
    const key = JSON.stringify(input);
    const requestId =
      timedOut.current?.key === key ? timedOut.current.requestId : uuid();
    timedOut.current = null;
    const body: RefineRequest = { ...input, requestId, sessionId };
    setState({ status: 'busy' });
    const slow = setTimeout(
      () => setState((s) => (s.status === 'busy' ? { status: 'slow' } : s)),
      SLOW_MS,
    );
    ctrl.signal.addEventListener('abort', () => clearTimeout(slow));
    let resumed = false;

    const call = async (): Promise<RefineResponse> => {
      // setTimeout, not AbortSignal.timeout: fake timers drive it in tests.
      const timeout = new AbortController();
      const timer = setTimeout(
        () => timeout.abort(new DOMException('Timed out', 'TimeoutError')),
        TIMEOUT_MS,
      );
      try {
        return await withConsent(input.photoId ? 'refine' : 'refine_text', () =>
          api('/api/ai/refine', refineResponseSchema, {
            method: 'POST',
            body,
            signal: AbortSignal.any([ctrl.signal, timeout.signal]),
          }),
        );
      } catch (err) {
        if (err instanceof ApiError && err.status === 0 && !resumed) {
          // The server answers the same requestId from its cache: no second paid call (E-6.2).
          resumed = true;
          // whenBack never settles once aborted; «Cancel» must still end `run`.
          await new Promise<void>((resolve, reject) => {
            ctrl.signal.addEventListener('abort', reject);
            void whenBack(ctrl.signal).then(resolve);
          });
          return call();
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      const res = await call();
      if (ctrl.signal.aborted) return null;
      setUndoTo({ snapshot: asked.current! });
      setLeft(res.left);
      setState(IDLE);
      return res;
    } catch (err) {
      if (ctrl.signal.aborted) return null;
      if (err instanceof DOMException && err.name === 'TimeoutError')
        timedOut.current = { key, requestId };
      // Not an error to show: the screen says so under the field instead.
      if (err instanceof ApiError && err.code === 'refine_limit_reached') {
        setLeft(0);
        setState(IDLE);
        return null;
      }
      if (isDemoOff(err)) {
        setState(IDLE);
        return null;
      }
      // A client timeout (not an ApiError) reads as the AI being down, as on recognition.
      setState({
        status: 'error',
        code: err instanceof ApiError ? err.code : 'ai_unavailable',
        aiSource: aiSourceOf(err),
        keyRejected: isKeyRejected(err),
      });
      return null;
    } finally {
      clearTimeout(slow);
      if (current.current === ctrl) current.current = null;
    }
  }

  /** The list before the last successful step, once; null when there is nothing to undo. */
  const undo = () => {
    setUndoTo(null);
    return undoTo?.snapshot ?? null;
  };

  /** A local step (an answer chip): «Undo» brings `snapshot` back, no request (ADR-0020 §4). */
  const remember = (snapshot: S) => setUndoTo({ snapshot });

  /** A change that is not an edit, so «Undo» keeps it: applied to every kept snapshot. */
  const patch = (change: (snapshot: S) => S) => {
    if (asked.current) asked.current = change(asked.current);
    setUndoTo((to) => to && { snapshot: change(to.snapshot) });
  };

  return {
    sessionId,
    state,
    run,
    cancel,
    undo,
    remember,
    patch,
    asked,
    canUndo: !!undoTo,
    limitReached: left === 0,
  };
}
