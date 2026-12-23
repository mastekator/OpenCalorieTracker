import { useState } from 'react';
import { useT } from '../../i18n';
import { Button } from '../../ui/Button/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog/ConfirmDialog';
import { Sheet } from '../../ui/Sheet/Sheet';
import { useLinkShare } from '../../ui/useLinkShare';
import './admin.css';

type Props = {
  url: string;
  /** Who the link is for and until when (link_ready.invite_body / recovery_body). */
  body: string;
  onClose: () => void;
};

/** 4.3 Link ready (OCT-13 §7): the only time the link is shown; closing before it is saved asks first. */
export function LinkReadySheet({ url, body, onClose }: Props) {
  const { t } = useT();
  const { canShare, linkRef, saved, manual, share, copy } = useLinkShare(url);
  const [confirm, setConfirm] = useState(false);

  return (
    <>
      <Sheet
        open
        title={t('link_ready.title')}
        onClose={() => (saved ? onClose() : setConfirm(true))}
        footer={
          <div className="link-ready__actions">
            {canShare && (
              <Button onClick={share}>{t('link_ready.share')}</Button>
            )}
            <Button variant={canShare ? 'tonal' : 'primary'} onClick={copy}>
              {t('link_ready.copy')}
            </Button>
          </div>
        }
      >
        <div className="admin-sheet">
          <p>{body}</p>
          <p className="link-ready__url" ref={linkRef}>
            {url}
          </p>
          <p role="status" className="admin-sheet__note">
            {manual && t('link_ready.copy_manual')}
          </p>
        </div>
      </Sheet>
      <ConfirmDialog
        open={confirm}
        title={t('link_ready.close_confirm')}
        confirmLabel={t('common.close')}
        onConfirm={onClose}
        onCancel={() => setConfirm(false)}
      />
    </>
  );
}
