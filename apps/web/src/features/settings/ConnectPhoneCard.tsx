import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { useT } from '../../i18n';
import './settings.css';

/** The link the app opens with the address filled in (ADR-0048 §4, native/links.ts). */
export function connectLink(publicUrl: string) {
  return `opencalorietracker://connect?url=${encodeURIComponent(publicUrl)}`;
}

/** Settings → Connect a phone (ADR-0048 §4): a QR of the server address for the phone's camera. */
export function ConnectPhoneCard({ publicUrl }: { publicUrl: string | null }) {
  const { t } = useT();
  // undefined while the QR chunk loads, null when it failed: the steps and the address stay.
  const [qr, setQr] = useState<{ size: number; path: string } | null>();

  useEffect(() => {
    if (!publicUrl) return;
    let live = true;
    import('uqr')
      .then(({ encode }) => {
        // A quiet zone of 4 modules, as cameras need (ISO/IEC 18004).
        const { size, data } = encode(connectLink(publicUrl), { border: 4 });
        let path = '';
        data.forEach((row, y) =>
          row.forEach((dark, x) => {
            if (dark) path += `M${x} ${y}h1v1h-1z`;
          }),
        );
        if (live) setQr({ size, path });
      })
      .catch(() => live && setQr(null));
    return () => {
      live = false;
    };
  }, [publicUrl]);

  if (!publicUrl) {
    const [before, after] = t('settings.connect_phone.no_url').split(
      'PUBLIC_URL',
    );
    return (
      <section className="connect-phone">
        <div className="connect-phone__text">
          <h2 className="connect-phone__title">
            {t('settings.connect_phone.title')}
          </h2>
          <p className="connect-phone__muted">
            {before}
            <code className="connect-phone__code">PUBLIC_URL</code>
            {after}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="connect-phone">
      {qr === null ? null : (
        <div className="connect-phone__qr">
          {qr && (
            <svg
              role="img"
              aria-label={t('settings.connect_phone.qr_label')}
              viewBox={`0 0 ${qr.size} ${qr.size}`}
              shapeRendering="crispEdges"
            >
              <path d={qr.path} />
            </svg>
          )}
        </div>
      )}
      <div className="connect-phone__text">
        <h2 className="connect-phone__title">
          {t('settings.connect_phone.title')}
        </h2>
        <ol className="connect-phone__steps">
          <li>{t('settings.connect_phone.step_install')}</li>
          <li>{t('settings.connect_phone.step_scan')}</li>
          <li>{t('settings.connect_phone.step_signin')}</li>
        </ol>
        <p className="connect-phone__muted">
          {t('settings.connect_phone.manual')}{' '}
          <code className="connect-phone__code connect-phone__url">
            {publicUrl}
          </code>
        </p>
        <p className="connect-phone__note">
          <Lock aria-hidden="true" />
          <span>{t('settings.connect_phone.note')}</span>
        </p>
      </div>
    </section>
  );
}
