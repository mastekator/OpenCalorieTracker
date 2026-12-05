import { useState } from 'react';
import { CircleAlert, Plus, Trash2 } from 'lucide-react';
import {
  adminAiStatusSchema,
  AI_PROVIDERS,
  type AdminAiStatus,
  type AiCheckResult,
  type AiProviderId,
} from '@oct/shared';
import { api, type ApiError } from '../../api/client';
import { useT } from '../../i18n';
import {
  AiSettingsForm,
  type AiDraftState,
  type AiFormStatus,
} from '../../ui/AiSettingsForm/AiSettingsForm';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { List, ListRow } from '../../ui/List/List';
import { useToast } from '../../ui/Toast/Toast';
import {
  AI_STATUS_PATH,
  codeOf,
  draftBody,
  draftOf,
  useModels,
} from './aiDraft';

export const FALLBACK_PATH = `${AI_STATUS_PATH}/fallback`;

const NONE: AiFormStatus = {
  source: null,
  provider: null,
  model: null,
  state: 'not_configured',
  keySet: false,
  keyLast4: null,
  keyUnreadable: false,
  baseUrlHost: null,
  savedInactive: false,
};

type Props = {
  status: AdminAiStatus;
  /** The server's answer after a save, a delete or a check: the status cards and the test follow it. */
  onSaved: (next: AdminAiStatus) => void;
  onReload: () => void;
};

/** «Fallback model» under the main connection (OCT-779 §1, ADR-0052 §1): the save is the check, no «Save anyway». */
export function FallbackSection({ status, onSaved, onReload }: Props) {
  const { t } = useT();
  const toast = useToast();
  const fallback = status.fallback;
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<AiDraftState>(() => draftOf(fallback));
  const [replacing, setReplacing] = useState(false);
  const [keyError, setKeyError] = useState<string>();
  const [busy, setBusy] = useState<'check' | 'save' | null>(null);
  const [failed, setFailed] = useState<AiCheckResult | null>(null);
  const [error, setError] = useState<'same' | 'no_vision' | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const { models, load: loadModels, reset: resetModels } = useModels(draft);

  const hasPrimary = status.source !== null;
  const env = fallback?.source === 'env';
  const deletable = !!fallback && !env;
  const deleteRow = deletable && (
    <List>
      <ListRow
        icon={<Trash2 />}
        danger
        chevron={false}
        onClick={() => setConfirm(true)}
      >
        {t('ai.fallback.delete')}
      </ListRow>
    </List>
  );
  const dialog = (
    <ConfirmDialog
      open={confirm}
      title={t('ai.fallback.delete_title')}
      body={t('ai.fallback.delete_body')}
      confirmLabel={t('ai.fallback.delete_confirm')}
      onConfirm={() => void remove()}
      onCancel={() => setConfirm(false)}
    />
  );

  /** The server's answer replaces the draft; the typed key is dropped from memory. */
  function show(next: AdminAiStatus) {
    onSaved(next);
    setDraft(draftOf(next.fallback));
    setReplacing(false);
    setKeyError(undefined);
    setFailed(null);
    setError(null);
  }

  function fail(err: unknown) {
    const code = codeOf(err);
    const details = (err as ApiError).details as
      | ({
          state?: AiCheckResult['state'];
          retryAfterSec?: unknown;
        } & Partial<AiCheckResult>)
      | undefined;
    if (code === 'too_many_attempts') {
      const sec = details?.retryAfterSec;
      toast({
        text: t('ai.wait', { count: typeof sec === 'number' ? sec : 10 }),
      });
    } else if (code === 'ai_fallback_same') setError('same');
    else if (code === 'ai_check_failed' && details?.state === 'no_vision')
      setError('no_vision');
    else if (code === 'ai_check_failed' && details?.state)
      setFailed({
        state: details.state,
        checkedAt: null,
        details: details.details,
      });
    else if (code === 'ai_key_required') {
      setReplacing(true);
      setKeyError(t('errors.ai_key_required'));
    } else if (code === 'ai_not_configured' || code === 'ai_env_managed')
      onReload();
    else toast({ text: t(`errors.${code}`) });
  }

  async function run(
    kind: 'check' | 'save',
    request: () => Promise<AdminAiStatus>,
  ) {
    setBusy(kind);
    setFailed(null);
    setError(null);
    try {
      show(await request());
      if (kind === 'save') setSaved(true);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setConfirm(false);
    try {
      show(await api(FALLBACK_PATH, adminAiStatusSchema, { method: 'DELETE' }));
      setAdding(false);
      setSaved(false);
    } catch (err) {
      fail(err);
    }
  }

  // Can't be added without a main model; a saved one stays, unused, until it is set (E-2).
  if (!hasPrimary && !env)
    return (
      <>
        <List
          title={t('ai.fallback.title')}
          footer={t(
            fallback ? 'ai.fallback.orphan' : 'ai.fallback.need_primary',
          )}
        >
          {fallback ? (
            <>
              <ListRow
                description={
                  AI_PROVIDERS[fallback.provider as AiProviderId]?.name ??
                  fallback.provider
                }
              >
                {t('ai.form.provider')}
              </ListRow>
              <ListRow
                description={
                  <span className="ai-form__mono">{fallback.model}</span>
                }
              >
                {t('ai.model')}
              </ListRow>
            </>
          ) : (
            <ListRow icon={<Plus />} accent disabled chevron={false}>
              {t('ai.fallback.add')}
            </ListRow>
          )}
        </List>
        {deleteRow}
        {dialog}
      </>
    );

  if (!fallback && !adding)
    return (
      <List title={t('ai.fallback.title')} footer={t('ai.fallback.hint')}>
        <ListRow
          icon={<Plus />}
          accent
          chevron={false}
          onClick={() => setAdding(true)}
        >
          {t('ai.fallback.add')}
        </ListRow>
      </List>
    );

  const formStatus: AiFormStatus = fallback
    ? {
        ...fallback,
        // The schema has no keySet for the fallback: env or a saved row always carries one.
        keySet: true,
      }
    : NONE;
  const dirty =
    !env &&
    (!fallback ||
      draft.provider !== fallback.provider ||
      draft.model !== fallback.model ||
      !!draft.apiKey ||
      !!draft.baseUrl);
  const keyOpen =
    replacing ||
    draft.provider !== formStatus.provider ||
    !formStatus.keySet ||
    !!draft.baseUrl.trim();
  const primary = status.provider as AiProviderId | null;
  const message = error ?? (failed ? null : saved && !dirty ? 'saved' : null);

  return (
    <>
      <AiSettingsForm
        status={formStatus}
        title={t('ai.fallback.title')}
        draft={draft}
        onChange={(patch) => {
          setDraft((d) => ({ ...d, ...patch }));
          if ('provider' in patch || 'apiKey' in patch || 'baseUrl' in patch)
            resetModels();
          setFailed(null);
          setError(null);
          setSaved(false);
          setKeyError(undefined);
        }}
        keyOpen={keyOpen}
        onReplaceKey={() => setReplacing(true)}
        keyError={keyError}
        dirty={dirty}
        busy={busy}
        failed={failed}
        checked={null}
        conflict={false}
        onCheck={() =>
          void run('check', () =>
            api(`${FALLBACK_PATH}/check`, adminAiStatusSchema, {
              method: 'POST',
            }),
          )
        }
        onSave={() =>
          void run('save', () =>
            api(FALLBACK_PATH, adminAiStatusSchema, {
              method: 'PUT',
              body: draftBody(draft),
            }),
          )
        }
        onReload={onReload}
        models={models}
        onLoadModels={() => void loadModels(draft)}
        providerNote={
          primary && primary !== 'chatgpt'
            ? { id: primary, text: t('ai.fallback.same_provider') }
            : undefined
        }
        sheetNote={t('ai.fallback.no_chatgpt')}
      />
      {message && (
        <p
          className={`ai-form__msg${message === 'saved' ? '' : ' ai-form__msg--error'}`}
          role={message === 'saved' ? 'status' : 'alert'}
        >
          {message !== 'saved' && <CircleAlert aria-hidden="true" />}
          {t(`ai.fallback.${message}`)}
        </p>
      )}
      {deleteRow}
      {dialog}
    </>
  );
}
