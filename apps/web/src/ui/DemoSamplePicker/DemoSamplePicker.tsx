import { Image } from 'lucide-react';
import type { SampleId } from '../../demo/samples';
import { useT } from '../../i18n';
import { List, ListRow } from '../List/List';
import { Sheet } from '../Sheet/Sheet';
import './DemoSamplePicker.css';

type Props = {
  open: boolean;
  onClose: () => void;
  /** The sample photos, 2×2, with the address of each file. */
  samples: { id: SampleId; src: string }[];
  onSample: (id: SampleId) => void;
  /** «Use your own photo»: the file picker, then manual entry. */
  onOwn: () => void;
};

/** The demo's camera (design OCT-204, Demo states): a sample photo to recognize, or the user's own. */
export function DemoSamplePicker({
  open,
  onClose,
  samples,
  onSample,
  onOwn,
}: Props) {
  const { t } = useT();
  return (
    <Sheet open={open} onClose={onClose} title={t('demo.samples.title')}>
      <div className="demo-samples">
        <p className="demo-samples__note">{t('demo.samples.note')}</p>
        <div className="demo-samples__grid">
          {samples.map(({ id, src }) => (
            <button
              key={id}
              type="button"
              className="demo-samples__item"
              onClick={() => onSample(id)}
            >
              <img src={src} alt="" />
              <span className="demo-samples__label">
                {t(`demo.samples.${id}.title`)}
                <small>{t(`demo.samples.${id}.sub`)}</small>
              </span>
            </button>
          ))}
        </div>
        <List>
          <ListRow
            icon={<Image aria-hidden="true" />}
            accent
            description={t('demo.samples.own_sub')}
            onClick={onOwn}
          >
            {t('demo.samples.own')}
          </ListRow>
        </List>
      </div>
    </Sheet>
  );
}
