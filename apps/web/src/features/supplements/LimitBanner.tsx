import { SUPPLEMENTS_LIMIT } from '@oct/shared';
import { ApiError } from '../../api/client';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';

/** The server's 409 for the 31st active supplement (AC-2.4). */
export const isLimitError = (err: unknown) =>
  err instanceof ApiError && err.code === 'limit_reached';

/** OCT-144 2.7: «Up to 30 supplements», in the form and on the list. */
export function LimitBanner() {
  const { t } = useT();
  return (
    <Banner tone="danger" title={t('supp.limit', { max: SUPPLEMENTS_LIMIT })}>
      {t('supp.limit_text')}
    </Banner>
  );
}
