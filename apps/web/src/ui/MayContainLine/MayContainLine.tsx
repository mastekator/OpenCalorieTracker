import { CircleQuestionMark, Info, Search } from 'lucide-react';
import { MAY_CONTAIN_KEYS, type MayContain } from '@oct/shared';
import { useT } from '../../i18n';
import './MayContainLine.css';

const isKey = (s: string): s is (typeof MAY_CONTAIN_KEYS)[number] =>
  (MAY_CONTAIN_KEYS as readonly string[]).includes(s);

/** Allergy: gluten, lactose and the user's own items read as medical and go first (OCT-705 1.2). */
const medical = (s: string) => s === 'gluten' || s === 'lactose' || !isKey(s);

/** «May contain: dairy · check the ingredients» under a dish name (ADR-0049 §4, OCT-705). */
export function MayContainLine({ mark }: { mark: MayContain }) {
  const { t } = useT();
  const items = mark.allergy
    ? [...mark.items].sort((a, b) => +medical(b) - +medical(a))
    : mark.items;
  const list = items
    .map((s) => (isKey(s) ? t(`diet.contains.${s}`) : s))
    .join(', ');
  const key = mark.allergy
    ? 'edit.diet.may_contain_allergy'
    : 'edit.diet.may_contain';
  const [before, after = ''] = t(key, { list: '\u0000' }).split('\u0000');
  return (
    // Read as one sentence, commas instead of the dot and dash (OCT-705 VoiceOver).
    <div
      className="may-contain"
      role="note"
      aria-label={t(key, { list }).replace(/\s[·—] /, ', ')}
    >
      <Search aria-hidden="true" />
      <span aria-hidden="true">
        {before}
        <b>{list}</b>
        {after}
      </span>
    </div>
  );
}

/** «Unclear from the name»: this ingredient of a checked recipe stayed unchecked (OCT-1305). */
export function UnclearLine() {
  const { t } = useT();
  return (
    <div className="may-contain">
      <CircleQuestionMark aria-hidden="true" />
      <span>{t('recipe.check.unclear')}</span>
    </div>
  );
}

/** One line above the dish list while any dish has a mark (OCT-705 AC-5). */
export function MayContainDisclaimer() {
  const { t } = useT();
  return (
    <p className="may-contain may-contain--disclaimer">
      <Info aria-hidden="true" />
      <span>{t('edit.diet.disclaimer')}</span>
    </p>
  );
}
