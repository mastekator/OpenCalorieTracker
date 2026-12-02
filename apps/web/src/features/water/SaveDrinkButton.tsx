import { Bookmark, Check } from 'lucide-react';
import { useT } from '../../i18n';
import './SaveDrinkButton.css';

/** OCT-627 1a/1d, 2a/2b: «Save to my drinks» under a photo drink; once saved, «In my drinks» with no action. */
export function SaveDrinkButton({
  saved = false,
  onClick,
}: {
  saved?: boolean;
  onClick: () => void;
}) {
  const { t } = useT();
  return saved ? (
    <p className="save-drink save-drink--done">
      <Check aria-hidden="true" />
      {t('water.saved_drink')}
    </p>
  ) : (
    <button type="button" className="save-drink" onClick={onClick}>
      <Bookmark aria-hidden="true" />
      {t('water.save_drink')}
    </button>
  );
}
