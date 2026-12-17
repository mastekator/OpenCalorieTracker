import { ExternalLink, Sparkles } from 'lucide-react';
import {
  AI_PROVIDERS,
  type AiConsentRequired,
  type AiConsentsResponse,
} from '@oct/shared';
import { useT } from '../../i18n';
import { Banner } from '../Banner/Banner';
import { Button } from '../Button/Button';
import { Sheet } from '../Sheet/Sheet';
import '../BarcodeConsentSheet/BarcodeConsentSheet.css';
import './ConsentSheet.css';

/** What the action that asked sends: a photo, the goal chat, recipe/dish text, meal ideas (from the fridge). */
export type ConsentWhat =
  'photo' | 'agent' | 'text' | 'ideas' | 'fridge' | 'report';

type Props = {
  open: boolean;
  /** From the 403 ai_consent_required, not the local copy: that one may be stale. */
  details: AiConsentRequired;
  what: ConsentWhat;
  /** ADR-0052 §7: the server's fallback, asked about together with the main model. */
  fallback?: AiConsentsResponse['fallback'];
  /** ADR-0052 §7: the main model's name; `details` is then the fallback, asked about alone. */
  fallbackOnly?: string;
  /** Disables «Allow» while the consent is being saved. */
  busy?: boolean;
  onAllow: () => void;
  /** «Not now», Esc, swipe down, tap outside. */
  onClose: () => void;
};

type Row = [
  'who' | 'fallback_row' | 'when' | 'route' | 'what',
  string,
  string | null | undefined,
];

const nameOf = (m: {
  provider: string;
  host?: string | null;
  providerKey: string;
}) =>
  AI_PROVIDERS[m.provider as keyof typeof AI_PROVIDERS]?.name ??
  m.host ??
  m.providerKey;

/** OCT-178 §2: asked once per provider and route before the user's data first goes out. */
export function ConsentSheet({
  open,
  details,
  what,
  fallback,
  fallbackOnly: main,
  busy,
  onAllow,
  onClose,
}: Props) {
  const { t } = useT();
  const { privacyUrl } = AI_PROVIDERS[details.provider];
  const provider = nameOf(details);
  const rows: Row[] =
    main !== undefined
      ? [
          ['who', provider, details.host],
          ['when', t('ai.consent.fb_when', { main }), null],
          ['what', t('ai.consent.fb_what'), null],
        ]
      : [
          ['who', provider, null],
          ...(fallback
            ? [['fallback_row', nameOf(fallback), fallback.host] satisfies Row]
            : []),
          ['route', t('ai.consent.route_server'), location.host],
          [
            'what',
            t(`ai.consent.what_${what}`),
            t(`ai.consent.what_${what}_sub`),
          ],
        ];
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={
        main !== undefined
          ? t('ai.consent.fb_title', { provider })
          : t('ai.consent.title', { provider })
      }
      icon={<Sparkles />}
      footer={
        <>
          <Button onClick={onAllow} disabled={busy}>
            {t('ai.consent.allow')}
          </Button>
          <Button variant="plain" onClick={onClose}>
            {t('ai.consent.not_now')}
          </Button>
        </>
      }
    >
      <div className="consent-sheet">
        <p>
          {main !== undefined
            ? t('ai.consent.fb_lead', { main })
            : t(what === 'photo' ? 'ai.consent.lead' : 'ai.consent.lead_ai')}
        </p>
        <dl className="consent-sheet__rows">
          {rows.map(([k, value, sub]) => (
            <div key={k} className="consent-sheet__row">
              <dt>{t(`ai.consent.${k}`)}</dt>
              <dd>
                {value}
                {sub && (
                  <span
                    className={`consent-sheet__sub${k === 'route' ? ' consent-sheet__sub--mono' : ''}`}
                  >
                    {sub}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
        {details.provider === 'google' && (
          <Banner tone="warning" title={t('ai.gemini.title')}>
            {t('ai.consent.gemini_body')}
          </Banner>
        )}
        <p className="consent-sheet__after">
          {main !== undefined
            ? t('ai.consent.fb_note', { main })
            : fallback
              ? t('ai.consent.both_note')
              : t('ai.consent.after')}
        </p>
        {privacyUrl && (
          <a
            className="consent-sheet__link"
            href={privacyUrl}
            target="_blank"
            rel="noreferrer"
          >
            {t('ai.privacy.policy', { provider })}
            <ExternalLink aria-hidden="true" />
          </a>
        )}
      </div>
    </Sheet>
  );
}
