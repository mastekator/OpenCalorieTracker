import { useT } from '../../i18n';
import { Button } from '../Button/Button';
import { DemoInstall } from '../DemoBar/DemoBar';
import { Sheet } from '../Sheet/Sheet';
import './DemoUnavailableSheet.css';

/** What the user tried: it picks the sheet's first line. */
export type DemoAction =
  | 'agent'
  | 'refine'
  | 'barcode'
  | 'check'
  | 'recipe'
  | 'ingredients'
  | 'server';

type Props = {
  /** null: closed. */
  action: DemoAction | null;
  onClose: () => void;
  framed: boolean;
  siteUrl: string;
};

/** «Not in the demo» for every AI or server action the demo has no answer to (design OCT-204, ADR-0043 §3). */
export function DemoUnavailableSheet({
  action,
  onClose,
  framed,
  siteUrl,
}: Props) {
  const { t } = useT();
  // The last action stays while the sheet closes.
  const shown = action ?? 'server';
  return (
    <Sheet
      open={action !== null}
      onClose={onClose}
      title={t(`demo.off.${shown}.title`)}
      footer={
        <>
          <Button onClick={onClose}>
            {t(shown === 'agent' ? 'demo.off.agent.form' : 'common.got_it')}
          </Button>
          <DemoInstall
            framed={framed}
            siteUrl={siteUrl}
            className="button button--tonal"
          />
        </>
      }
    >
      <p className="demo-off">{t(`demo.off.${shown}.body`)}</p>
    </Sheet>
  );
}
