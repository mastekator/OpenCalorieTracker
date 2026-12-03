import { Pencil } from 'lucide-react';
import { useT } from '../../i18n';
import { List, ListRow } from '../../ui/List/List';
import { Sheet } from '../../ui/Sheet/Sheet';

type Props = {
  open: boolean;
  onClose: () => void;
  onManual: () => void;
};

/** OCT-144 2.2: how to add a supplement; barcode and photo rows come with 8/8 and 7/8. */
export function AddSupplementSheet({ open, onClose, onManual }: Props) {
  const { t } = useT();
  return (
    <Sheet open={open} onClose={onClose} title={t('supp.add_title')}>
      <List>
        <ListRow
          icon={<Pencil aria-hidden="true" />}
          description={t('supp.way_manual_sub')}
          chevron
          onClick={onManual}
        >
          {t('supp.way_manual')}
        </ListRow>
      </List>
    </Sheet>
  );
}
