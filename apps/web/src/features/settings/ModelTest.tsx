import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import {
  AI_PROVIDERS,
  aiTestRunSchema,
  aiTestRunSummarySchema,
  type AdminAiStatus,
  type AiProviderId,
  type AiTestKind,
  type AiTestRun,
} from '@oct/shared';
import { api, type ApiError } from '../../api/client';
import { useT } from '../../i18n';
import {
  AiSettingsForm,
  type AiDraftState,
} from '../../ui/AiSettingsForm/AiSettingsForm';
import { Button } from '../../ui/Button/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { copyText, CopySheet } from '../../ui/CopySheet/CopySheet';
import { ModelTestCard } from '../../ui/ModelTestCard/ModelTestCard';
import { Segment } from '../../ui/Segment/Segment';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useToast } from '../../ui/Toast/Toast';
import {
  AI_STATUS_PATH,
  codeOf,
  draftBody,
  draftOf,
  useModels,
} from './aiDraft';

export const TESTS_PATH = `${AI_STATUS_PATH}/tests`;
export const POLL_MS = 2000;
export const MODELS_MD_URL =
  'https://github.com/mastekator/OpenCalorieTracker/blob/main/docs/MODELS.md';

/** Copies a done run's MODELS.md row or report; where the browser refuses, the sheet to copy by hand. */
export function useCopyRun() {
  const { t } = useT();
  const toast = useToast();
  const [copy, setCopy] = useState<{ text: string; title: string } | null>(
    null,
  );

  async function copyOut(run: AiTestRun, kind: 'row' | 'report') {
    const text = kind === 'row' ? run.modelsMdRow : run.report;
    if (!text) return;
    if (await copyText(text))
      toast(
        kind === 'row'
          ? {
              text: t('ai.test.copied'),
              action: {
                label: t('ai.test.open'),
                onClick: () => window.open(MODELS_MD_URL, '_blank', 'noopener'),
              },
            }
          : { text: t('ai.test.copied_report') },
      );
    else
      setCopy({
        text,
        title: t(kind === 'row' ? 'ai.test.sheet_row' : 'ai.test.sheet_report'),
      });
  }

  const sheet = (
    <CopySheet
      text={copy?.text ?? null}
      title={copy?.title ?? ''}
      onClose={() => setCopy(null)}
    />
  );
  return [copyOut, sheet] as const;
}

type Props = {
  status: AdminAiStatus;
  /** The screen's form: a run tests it as it is, saved or not (OCT-248 §4). */
  draft: AiDraftState;
  dirty: boolean;
  /** «Photos | Reports»: «Model comparison» shows the same kind (ADR-0059 §5). */
  kind: AiTestKind;
  onKind: (kind: AiTestKind) => void;
  /** A run left «running»: «Model comparison» reads its list again. */
  onFinished?: () => void;
};

/** «Model test» block: starts a run on the server, follows it every 2 s, copies its MODELS.md row. */
export function ModelTest({
  status,
  draft,
  dirty,
  kind,
  onKind,
  onFinished,
}: Props) {
  const { t } = useT();
  const toast = useToast();
  const [run, setRun] = useState<AiTestRun | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [starting, setStarting] = useState(false);
  const [copyOut, copySheet] = useCopyRun();
  // «Another model for the test» under .env: its draft and key live only while the sheet is open.
  const [other, setOther] = useState<AiDraftState | null>(null);
  const [replacing, setReplacing] = useState(false);
  const {
    models,
    load: loadModels,
    reset: resetModels,
  } = useModels(other ?? draftOf(null));
  const env = status.source === 'env';
  // Main or the saved fallback (ADR-0052 §6); «Other» is the sheet above.
  const [target, setTarget] = useState<'primary' | 'fallback'>('primary');
  const report = kind === 'report';
  const fallback = !report && target === 'fallback' ? status.fallback : null;
  const tested = fallback ? draftOf(fallback) : draft;
  const count = report ? status.reportCaseCount : status.testPhotoCount;

  const show = useCallback(async (id: number) => {
    setRun(await api(`${TESTS_PATH}/${id}`, aiTestRunSchema));
  }, []);

  // The run going on, else the latest of the kind: closing the screen does not stop it (AC-2.5).
  useEffect(() => {
    api(TESTS_PATH, z.array(aiTestRunSummarySchema))
      .then((list) => {
        const latest =
          list.find((r) => r.status === 'running') ??
          list.find((r) => r.kind === kind);
        return latest && show(latest.id);
      })
      // Nothing to show is the idle block, not an error screen.
      .catch(() => {});
  }, [show, kind]);

  // A run of the other kind going on (another window) switches the card to it.
  const runningKind = run?.status === 'running' ? run.kind : null;
  useEffect(() => {
    if (runningKind) onKind(runningKind);
  }, [runningKind, onKind]);

  const wasRunning = useRef(false);
  useEffect(() => {
    if (!run) return;
    const running = run.status === 'running';
    if (wasRunning.current && !running) onFinished?.();
    wasRunning.current = running;
  }, [run, onFinished]);

  // One timer at a time; it stops with the run or the screen.
  const runningId = run?.status === 'running' ? run.id : null;
  useEffect(() => {
    if (runningId === null) return;
    const timer = setTimeout(
      () => void show(runningId).catch(() => setRun((r) => r && { ...r })),
      POLL_MS,
    );
    return () => clearTimeout(timer);
  }, [runningId, run, show]);

  async function start() {
    const body = other
      ? draftBody(other)
      : report
        ? {
            ...draftBody(draft),
            target: 'report' as const,
            reportModel: draft.reportModel ?? null,
          }
        : fallback
          ? { ...draftBody(tested), target: 'fallback' as const }
          : draftBody(draft);
    setConfirm(false);
    setStarting(true);
    try {
      const { id } = await api(TESTS_PATH, z.object({ id: z.number() }), {
        method: 'POST',
        body,
      });
      closeOther();
      await show(id);
    } catch (err) {
      const code = codeOf(err);
      const details = (err as ApiError).details as
        { id?: unknown; retryAfterSec?: unknown } | undefined;
      if (code === 'ai_test_running' && typeof details?.id === 'number') {
        // Started from another window: show its progress (OCT-248 4.6).
        closeOther();
        toast({ text: t('errors.ai_test_running') });
        await show(details.id).catch(() => {});
      } else if (code === 'too_many_attempts') {
        const sec =
          typeof details?.retryAfterSec === 'number'
            ? details.retryAfterSec
            : 60;
        toast({ text: t('ai.test.limit', { count: Math.ceil(sec / 60) }) });
      } else toast({ text: t(`errors.${code}`) });
    } finally {
      setStarting(false);
    }
  }

  async function stop() {
    if (!run) return;
    try {
      await api(`${TESTS_PATH}/${run.id}/stop`, z.unknown(), {
        method: 'POST',
      });
      await show(run.id);
    } catch (err) {
      toast({ text: t(`errors.${codeOf(err)}`) });
    }
  }

  function closeOther() {
    setOther(null);
    setReplacing(false);
    resetModels();
  }

  const providerName = (id: AiProviderId) =>
    AI_PROVIDERS[id].name ?? t('ai.compatible');
  const otherStatus = { ...status, source: null, savedInactive: false };

  const reportTarget = draft.reportModel
    ? draft.reportModel
    : t('ai.test.report_same', { model: draft.model.trim() });

  return (
    <>
      <ModelTestCard
        // Until the switch's own run loads, the other kind's run is not shown.
        run={run?.kind === kind ? run : null}
        photoCount={count}
        kind={kind}
        kindPicker={
          <Segment
            label={t('ai.test.kind')}
            options={[
              { value: 'photos', label: t('ai.test.kind_photo') },
              { value: 'report', label: t('ai.test.kind_report') },
            ]}
            value={kind}
            onChange={onKind}
            disabled={starting || run?.status === 'running'}
          />
        }
        picker={
          !report &&
          status.fallback && (
            <Segment
              label={t('ai.test.target')}
              options={[
                { value: 'primary', label: t('ai.test.target_main') },
                { value: 'fallback', label: t('ai.test.target_fallback') },
                { value: 'other', label: t('ai.test.target_other') },
              ]}
              value={other ? 'other' : target}
              onChange={(v) =>
                v === 'other' ? setOther(draftOf(status)) : setTarget(v)
              }
            />
          )
        }
        target={
          report
            ? reportTarget
            : [providerName(tested.provider), tested.model.trim()]
                .filter(Boolean)
                .join(' · ')
        }
        targetNote={
          fallback
            ? undefined
            : env
              ? t('ai.test.current')
              : dirty
                ? t('ai.test.unsaved')
                : undefined
        }
        onTarget={
          env && !fallback && !report
            ? () => setOther(draftOf(status))
            : undefined
        }
        disabled={!tested.model.trim()}
        starting={starting && !other}
        onStart={() => setConfirm(true)}
        onStop={() => void stop()}
        onCopy={(kind) => run && void copyOut(run, kind)}
      />
      <Sheet
        open={other !== null}
        onClose={closeOther}
        title={t('ai.test.other_model')}
        footer={
          <Button
            loading={starting}
            disabled={!other?.model.trim()}
            onClick={() => setConfirm(true)}
          >
            {t('ai.test.start')}
          </Button>
        }
      >
        {other && (
          <AiSettingsForm
            status={otherStatus}
            draft={other}
            onChange={(patch) => {
              setOther((d) => d && { ...d, ...patch });
              if (
                'provider' in patch ||
                'apiKey' in patch ||
                'baseUrl' in patch
              )
                resetModels();
            }}
            keyOpen={
              replacing ||
              other.provider !== status.provider ||
              !status.keySet ||
              !!other.baseUrl.trim()
            }
            onReplaceKey={() => setReplacing(true)}
            dirty={false}
            busy={null}
            failed={null}
            checked={null}
            conflict={false}
            onCheck={() => {}}
            onSave={() => {}}
            onSaveAnyway={() => {}}
            onReload={() => {}}
            models={models}
            onLoadModels={() => void loadModels(other)}
            actions={false}
          />
        )}
      </Sheet>
      <ConfirmDialog
        open={confirm}
        stack
        title={t(
          report ? 'ai.test.report_confirm_title' : 'ai.test.confirm_title',
        )}
        body={
          report
            ? t('ai.test.report_confirm_body', { count })
            : t('ai.test.confirm_body', { count: status.testPhotoCount })
        }
        confirmLabel={t('ai.test.run')}
        tone="primary"
        onConfirm={() => void start()}
        onCancel={() => setConfirm(false)}
      />
      {copySheet}
    </>
  );
}
