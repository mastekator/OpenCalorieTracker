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

/** What the action that asked sends. `photo` is any photo but a meal's: that one, `dishes`, goes with the user's names and restrictions. */
export type ConsentWhat =
  | 'dishes'
  | 'photo'
  | 'agent'
  | 'refine'
  | 'refine_text'
  | 'paste'
  | 'lighter'
  | 'recipe_micros'
  | 'day_micros'
  | 'check'
  | 'ideas'
  | 'fridge'
  | 'report';

type Props = {
  open: boolean;
  /** From the 403 ai_consent_required, not the local copy: that one may be stale. */
  details: AiConsentRequired;
  what: ConsentWhat;
  /** ADR-0052 §7: the server's fallback, asked about together with the main model. */
  fallback?: AiConsentsResponse['fallback'];
  /** ADR-0052 §7: the main model's name; `details` is then the fallback, asked about alone. */
  fallbackOnly?: string;
  /**
   * Body composition in the goal chat (ADR-0071 §2). 'with': one more row on the first consent;
   * 'only': the provider is already allowed, asked about this data alone.
   */
  body?: 'with' | 'only';
  /** Active calories in the report and the weekly explanation (ADR-0079 §5): the same two ways. */
  activity?: 'with' | 'only';
  /** Disables «Allow» while the consent is being saved. */
  busy?: boolean;
  onAllow: () => void;
  /** «Not now», Esc, swipe down, tap outside. */
  onClose: () => void;
  /** «Continue without it», «Don't send» ('only'): a refusal, unlike closing the sheet. */
  onSkip?: () => void;
};

type Row = [
  'who' | 'fallback_row' | 'when' | 'route' | 'what' | 'body_row',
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
  body,
  activity,
  busy,
  onAllow,
  onClose,
  onSkip,
}: Props) {
  const { t } = useT();
  const { privacyUrl } = AI_PROVIDERS[details.provider];
  const provider = nameOf(details);
  // Asked about this data alone, the provider is already allowed.
  const only =
    body === 'only' ? 'body' : activity === 'only' ? 'activity' : null;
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
          ...(activity === 'only'
            ? [
                [
                  'what',
                  t('ai.consent.activity_what'),
                  t('ai.consent.activity_what_sub'),
                ] satisfies Row,
              ]
            : []),
          ...(!only
            ? [
                [
                  'what',
                  t(
                    activity
                      ? 'ai.consent.what_report_activity'
                      : `ai.consent.what_${what}`,
                  ),
                  t(`ai.consent.what_${what}_sub`),
                ] satisfies Row,
              ]
            : []),
          ...(body
            ? [
                [
                  'body_row',
                  t('ai.consent.body'),
                  t('ai.consent.body_sub'),
                ] satisfies Row,
              ]
            : []),
        ];
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={
        main !== undefined
          ? t('ai.consent.fb_title', { provider })
          : only
            ? t(`ai.consent.${only}_title`)
            : t('ai.consent.title', { provider })
      }
      icon={<Sparkles />}
      footer={
        <>
          <Button onClick={onAllow} disabled={busy}>
            {t(
              only === 'activity'
                ? 'ai.consent.activity_allow'
                : 'ai.consent.allow',
            )}
          </Button>
          <Button
            variant="plain"
            onClick={onSkip ?? onClose}
            disabled={busy && !!(body || activity)}
          >
            {t(only ? `ai.consent.${only}_skip` : 'ai.consent.not_now')}
          </Button>
        </>
      }
    >
      <div className="consent-sheet">
        <p>
          {main !== undefined
            ? t('ai.consent.fb_lead', { main })
            : only
              ? t(`ai.consent.${only}_lead`, { provider })
              : t(
                  what === 'photo' || what === 'dishes'
                    ? 'ai.consent.lead'
                    : 'ai.consent.lead_ai',
                )}
        </p>
        <dl className="consent-sheet__rows">
          {rows.map(([k, value, sub]) => (
            <div key={k} className="consent-sheet__row">
              <dt>
                {k === 'body_row' && body === 'with' ? (
                  // Continues «What’s sent» above, so the label is not repeated on screen.
                  <span className="sr-only">{t('ai.consent.what')}</span>
                ) : (
                  t(`ai.consent.${k}`)
                )}
              </dt>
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
              ? t(
                  only === 'activity'
                    ? 'ai.consent.activity_both'
                    : 'ai.consent.both_note',
                )
              : t(only ? `ai.consent.${only}_after` : 'ai.consent.after')}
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
