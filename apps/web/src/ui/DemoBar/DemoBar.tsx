import { useState } from 'react';
import { ChevronLeft, TriangleAlert } from 'lucide-react';
import { useT } from '../../i18n';
import { ConfirmDialog } from '../ConfirmDialog/ConfirmDialog';
import './DemoBar.css';

type Props = {
  /** Inside the site's frame: no «Back», «Get your own» asks the site (ADR-0043 §5). */
  framed: boolean;
  /** No IndexedDB: the data lasts until the tab closes. */
  noStore: boolean;
  /** The site's page, with a trailing slash. */
  siteUrl: string;
  /** After the confirm. */
  onReset: () => void;
};

/** «Get your own»: inside the site's frame the site handles it, else its install section. */
export function DemoInstall({
  framed,
  siteUrl,
  className,
}: Pick<Props, 'framed' | 'siteUrl'> & { className: string }) {
  const { t } = useT();
  return framed ? (
    <button
      type="button"
      className={className}
      onClick={() =>
        window.parent.postMessage({ type: 'oct-demo:install' }, location.origin)
      }
    >
      {t('demo.install')}
    </button>
  ) : (
    <a className={className} href={`${siteUrl}#install`}>
      {t('demo.install')}
    </a>
  );
}

/** The demo's top bar (design OCT-204, Demo states): away from the camera zone at the bottom. */
export function DemoBar({ framed, noStore, siteUrl, onReset }: Props) {
  const { t } = useT();
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <header className="demo-bar" aria-label={t('demo.tag')}>
        <div className="demo-bar__lead">
          {!framed && (
            <a
              className="demo-bar__back"
              href={siteUrl}
              aria-label={t('demo.back')}
            >
              <ChevronLeft aria-hidden="true" />
            </a>
          )}
          <div className="demo-bar__txt">
            <span className="demo-bar__tag">{t('demo.tag')}</span>
            {/* The warning says the opposite: no «stays in this browser» with it. */}
            {!noStore && (
              <>
                <span className="demo-bar__sub demo-bar__sub--long">
                  {t('demo.sub')}
                </span>
                <span className="demo-bar__sub demo-bar__sub--short">
                  {t('demo.sub_short')}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="demo-bar__actions">
          <button
            type="button"
            className="demo-bar__btn"
            onClick={() => setConfirm(true)}
          >
            {t('demo.reset')}
          </button>
          <DemoInstall
            framed={framed}
            siteUrl={siteUrl}
            className="demo-bar__btn demo-bar__btn--fill"
          />
        </div>
      </header>
      {noStore && (
        <div className="demo-bar__warn" role="status">
          <TriangleAlert aria-hidden="true" />
          <span>{t('demo.no_store')}</span>
        </div>
      )}
      <ConfirmDialog
        open={confirm}
        title={t('demo.reset_title')}
        body={t('demo.reset_body')}
        confirmLabel={t('demo.reset')}
        onConfirm={() => {
          setConfirm(false);
          onReset();
        }}
        onCancel={() => setConfirm(false)}
      />
    </>
  );
}
