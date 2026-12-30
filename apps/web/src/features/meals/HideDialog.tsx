import type { Split } from '@oct/shared';
import { useT } from '../../i18n';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { statusOf, type SplitPending } from '../../ui/SplitList/SplitList';
import type { SendBlock } from '../../ui/SplitSheet/SplitSheet';
import { NotTakenBack } from './SplitAgainDialog';

/** «Remove from the list?» about an accepted offer or one whose given part is not back (OCT-1532 §2). */
export function HideDialog({
  split,
  block,
  pending,
  onHide,
  onCancel,
}: {
  split: Split;
  /** Why the given part can't come back now. */
  block?: SendBlock;
  pending?: SplitPending['action'];
  onHide: (takeBack: boolean) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const status = statusOf(split);
  const common = {
    open: true,
    title: t('split.hide_ask.title'),
    onCancel,
  };
  if (status === 'accepted')
    return (
      <ConfirmDialog
        {...common}
        tone="primary"
        body={t(
          split.toName === null
            ? 'split.hide_ask.accepted_gone'
            : 'split.hide_ask.accepted',
        )}
        confirmLabel={t(pending ? 'split.hiding' : 'split.hide')}
        pending={pending && 'confirm'}
        onConfirm={() => onHide(false)}
      />
    );
  const reason = block && block !== 'demo' ? block : undefined;
  const body = (
    <>
      <NotTakenBack splits={[split]} />{' '}
      {reason && `${t(`split.later.${reason}`)} `}
      {t('split.hide_ask.open')}
    </>
  );
  const keep = t(pending === 'hide' ? 'split.hiding' : 'split.hide_ask.keep');
  return reason ? (
    <ConfirmDialog
      {...common}
      stack
      body={body}
      confirmLabel={keep}
      pending={pending && 'confirm'}
      onConfirm={() => onHide(false)}
    />
  ) : (
    <ConfirmDialog
      {...common}
      tone="primary"
      body={body}
      confirmLabel={t(
        pending === 'restore' ? 'split.restoring' : 'split.hide_ask.restore',
      )}
      onConfirm={() => onHide(true)}
      secondaryLabel={keep}
      onSecondary={() => onHide(false)}
      pending={pending && (pending === 'restore' ? 'confirm' : 'secondary')}
    />
  );
}
