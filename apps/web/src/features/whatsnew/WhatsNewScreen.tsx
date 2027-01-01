import { useEffect, useState } from 'react';
import { useT } from '../../i18n';
import { Badge } from '../../ui/Badge/Badge';
import type { WhatsNewEntry } from './entries';
import {
  compareVersions,
  isNewSince,
  markWhatsNewSeen,
  whatsNewSeen,
} from './seen';
import './whatsnew.css';

export const WHATS_NEW_PATH = '/settings/about/whats-new';

/** OCT-1194 / ADR-0067 §2: every version, newest first, in the interface language or else English. `entries` and `seen` only for stories and tests. */
export function WhatsNewScreen({
  entries,
  seen: seenProp,
}: {
  entries?: WhatsNewEntry[];
  seen?: string;
}) {
  const { t, locale } = useT();
  const [list, setList] = useState(entries);
  // OCT-1203: «New» from the mark before this visit; the visit itself marks the update seen (no card on Today, no tags next time).
  const [seen] = useState(() => seenProp ?? whatsNewSeen());
  useEffect(() => markWhatsNewSeen(), []);
  useEffect(() => {
    // Its own chunk: the texts load only on this screen and are precached like other chunks.
    if (!entries)
      void import('./entries').then((m) =>
        // An entry may be written before its release.
        setList(
          m.ENTRIES.filter(
            (e) => compareVersions(e.version, __APP_VERSION__) <= 0,
          ),
        ),
      );
  }, [entries]);
  if (!list) return null;
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return (
    <div className="whats-new">
      {list.map((e) => {
        const lang = e[locale] ? locale : 'en';
        const text = e[lang]!;
        const id = `v-${e.version.replace(/\./g, '-')}`;
        return (
          <section
            key={e.version}
            className="whats-new__ver"
            aria-labelledby={id}
            lang={lang}
          >
            <div className="whats-new__head">
              <h2 id={id} lang={locale}>
                {/* The space outside the span: a name of «Version 0.8.1», not «Version0.8.1». */}
                <span className="sr-only">{t('about.version')}</span>{' '}
                {e.version}
              </h2>
              <span className="whats-new__date" lang={locale}>
                {date.format(new Date(e.date))}
              </span>
              {isNewSince(e.version, seen) && (
                <span lang={locale}>
                  <Badge tone="new">{t('whats_new.new')}</Badge>
                </span>
              )}
            </div>
            <p className="whats-new__summary">{text.summary}</p>
            <ul>
              {text.items.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </section>
        );
      })}
      <p className="whats-new__end">{t('about.whats_new_end')}</p>
    </div>
  );
}
