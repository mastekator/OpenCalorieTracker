import { useId } from 'react';
import type { Finding, ReportDataV2, ReviewTextV2, Units } from '@oct/shared';
import { ArrowUpRight, Check, ChevronRight, Minus } from 'lucide-react';
import { useT } from '../../i18n';
import { Skeleton } from '../../ui/Skeleton/Skeleton';
import {
  asksLevel,
  isActivity,
  reviewLists,
  useReviewFormat,
} from './templateReview';
import { LevelLink, StepNote } from './WeightWhyCard';
import './RetroList.css';

type Props = {
  data: ReportDataV2;
  /** The AI's text; null: the templates speak. */
  text: ReviewTextV2 | null;
  units: Units;
  /** The AI is writing: a placeholder instead of the items. */
  writing?: boolean;
  /** The sections a tap can lead to; without it the items are plain text. */
  targets?: ReadonlySet<ReportTarget>;
  onOpen?: (target: ReportTarget) => void;
  /** «Check the level in your profile». */
  onProfile?: () => void;
};

export type ReportTarget = Finding['details'];
type Item = ReviewTextV2['good'][number];

const ICONS = { good: Check, improve: ArrowUpRight, gap: Minus };
type Kind = keyof typeof ICONS;

function Part({
  kind,
  items,
  open,
  onLevel,
}: {
  kind: Kind;
  items: Item[];
  /** What a tap on the item does; null: it leads nowhere. */
  open: (item: Item) => (() => void) | null;
  /** The step about movement also leads to the profile's level. */
  onLevel?: () => void;
}) {
  const { t } = useT();
  const titleId = useId();
  const Icon = ICONS[kind];
  // The caller hides an empty part; an empty «improve» says the period was even.
  return (
    <section className="retro" aria-labelledby={titleId}>
      <h2 id={titleId} className="retro__title">
        {t(`report.share.${kind}`)}
      </h2>
      {items.length ? (
        <ul className="retro__list">
          {items.map((item, i) => {
            const { text, step } = item;
            const onOpen = open(item);
            const level = onLevel && step && isActivity(item) && (
              <LevelLink onClick={onLevel} />
            );
            return (
              <li key={i} className="retro__item">
                <span className={`retro__mark retro__mark--${kind}`}>
                  <Icon aria-hidden="true" />
                </span>
                {onOpen ? (
                  <div className="retro__body">
                    <button
                      type="button"
                      className="retro__text retro__link"
                      onClick={onOpen}
                    >
                      <span>{text}</span>
                      <ChevronRight aria-hidden="true" />
                    </button>
                    {step && <StepNote>{step}</StepNote>}
                    {level}
                  </div>
                ) : step ? (
                  <div className="retro__body">
                    {/* One phrase for a screen reader: «{text}. Step: {step}». */}
                    <span className="retro__spoken">
                      {`${text.replace(/[^.!?…]$/, '$&.')} ${t('report.why.step')}: ${step}`}
                    </span>
                    <p className="retro__text" aria-hidden="true">
                      {text}
                    </p>
                    <div aria-hidden="true">
                      <StepNote>{step}</StepNote>
                    </div>
                    {level}
                  </div>
                ) : (
                  <p className="retro__text">{text}</p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="retro__even">
          <Check aria-hidden="true" />
          {t('report.even')}
        </p>
      )}
    </section>
  );
}

/** What went well, what to improve, the gaps in the diary (OCT-925 §1). */
export function RetroList({
  data,
  text,
  units,
  writing,
  targets,
  onOpen,
  onProfile,
}: Props) {
  const f = useReviewFormat(units);
  if (writing)
    return (
      <div className="retro__list retro__list--writing" aria-hidden="true">
        {['70%', '92%', '55%'].map((w) => (
          <Skeleton key={w} width={w} height="var(--text-body-size)" />
        ))}
      </div>
    );
  const { good, improve, gaps, even } = reviewLists(data, text, f);
  // An observation of the AI's own names days: they are in the calendar.
  const open = ({ ref }: Item) => {
    const target =
      'finding' in ref
        ? data.findings.find((x) => x.id === ref.finding)?.details
        : 'calendar';
    return target && onOpen && targets?.has(target)
      ? () => onOpen(target)
      : null;
  };
  return (
    <>
      {good.length > 0 && <Part kind="good" items={good} open={open} />}
      {(improve.length > 0 || even) && (
        <Part
          kind="improve"
          items={improve}
          open={open}
          onLevel={asksLevel(data) ? onProfile : undefined}
        />
      )}
      {gaps.length > 0 && <Part kind="gap" items={gaps} open={open} />}
    </>
  );
}
