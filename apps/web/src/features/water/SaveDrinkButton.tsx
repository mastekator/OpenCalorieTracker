import { Bookmark, Check } from 'lucide-react';
import { useT } from '../../i18n';
import './SaveDrinkButton.css';

/** OCT-627 1a/1d, 2a/2b: «Save to my drinks» under a photo drink; once saved, «In my drinks» with no action. */
export function SaveDrinkButton({
  saved = false,
  name,
  onClick,
}: {
  saved?: boolean;
  /** Names the drink for screen readers when several buttons sit in one list. */
  name?: string;
  onClick: () => void;
}) {
  const { t } = useT();
  return saved ? (
    <p className="save-drink save-drink--done">
      <Check aria-hidden="true" />
      <span className="save-drink__sized" data-size={t('water.save_drink')}>
        <span>{t('water.saved_drink')}</span>
      </span>
    </p>
  ) : (
    <button
      type="button"
      className="save-drink"
      aria-label={name ? t('water.save_drink_label', { name }) : undefined}
      onClick={onClick}
    >
      <Bookmark aria-hidden="true" />
      {t('water.save_drink')}
    </button>
  );
}
