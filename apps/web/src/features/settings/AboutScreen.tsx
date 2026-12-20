import { ExternalLink, Gift, Info } from 'lucide-react';
import { useT } from '../../i18n';
import { List, ListRow } from '../../ui/List/List';
import { WHATS_NEW_PATH } from '../whatsnew/WhatsNewScreen';
import './settings.css';

export const ABOUT_PATH = '/settings/about';

const REPO_URL = 'https://github.com/mastekator/OpenCalorieTracker';
const LICENSE_URL = `${REPO_URL}/blob/main/LICENSE`;
const USDA_URL = 'https://fdc.nal.usda.gov/';
const ODBL_URL = 'https://opendatacommons.org/licenses/odbl/1-0/';

type ItemProps = {
  title: string;
  body: string;
  link: string;
  href: string;
  /** Accessible name when `link` alone is ambiguous («License» twice). It includes `link` (WCAG 2.5.3). */
  label?: string;
};

/** OCT-587 §6: a source with its terms and an external link, opened in a new tab. */
function AboutItem({ title, body, link, href, label = link }: ItemProps) {
  const { t } = useT();
  return (
    <li className="list__item about">
      <span>{title}</span>
      <small>{body}</small>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('about.new_tab', { name: label })}
      >
        {link}
        <ExternalLink aria-hidden="true" />
      </a>
    </li>
  );
}

/** OCT-605: version, license, source code and the product data attribution. Static, works offline. */
export function AboutScreen() {
  const { t } = useT();
  return (
    <div className="settings">
      <List title={t('settings.group.app')}>
        <ListRow value={__APP_VERSION__}>{t('about.version')}</ListRow>
        <ListRow icon={<Gift />} href={WHATS_NEW_PATH}>
          {t('about.whats_new')}
        </ListRow>
        <AboutItem
          title={t('about.license')}
          body={t('about.license_body')}
          link={t('about.license_link')}
          label={t('about.license_agpl')}
          href={LICENSE_URL}
        />
        <AboutItem
          title={t('about.code')}
          body={t('about.code_body')}
          link="GitHub"
          href={REPO_URL}
        />
      </List>
      <List
        title={t('about.data')}
        footer={
          <span className="about__note">
            <Info aria-hidden="true" />
            {t('about.private')}
          </span>
        }
      >
        <AboutItem
          title={t('about.base')}
          body={t('about.base_body', {
            sources: t('about.usda'),
          })}
          link={t('about.source')}
          href={USDA_URL}
        />
        <AboutItem
          title="Open Food Facts"
          body={t('about.off_body')}
          link={t('about.license_link')}
          label={t('about.license_odbl')}
          href={ODBL_URL}
        />
      </List>
    </div>
  );
}
