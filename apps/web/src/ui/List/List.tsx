import {
  cloneElement,
  isValidElement,
  useId,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useRouter } from 'wouter';
import { Switch } from '../Switch/Switch';
import './List.css';

type ListProps = {
  /** Group title above the rows (footnote, secondary). */
  title?: ReactNode;
  /** The title, to scroll and move focus to it. */
  titleRef?: Ref<HTMLHeadingElement>;
  /** Caption under the group: explains the rows or why they are disabled. */
  footer?: ReactNode;
  /** A small plain button at the title's end, e.g. «Copy day» (OCT-592 5.1). */
  action?: ReactNode;
  children: ReactNode;
};

/** Grouped list (OCT-13 §3): a surface card of ListRow items. */
export function List({ title, titleRef, footer, action, children }: ListProps) {
  const heading = title && (
    <h2
      ref={titleRef}
      className="list__title"
      tabIndex={titleRef ? -1 : undefined}
    >
      {title}
    </h2>
  );
  return (
    <section className="list">
      {action ? (
        <div className="list__head">
          {heading}
          {action}
        </div>
      ) : (
        heading
      )}
      <ul className="list__rows">{children}</ul>
      {footer && <p className="list__footer">{footer}</p>}
    </section>
  );
}

type RowProps = {
  /** A Lucide icon element; drawn on a 30×30 accent-soft tile. */
  icon?: ReactNode;
  children: ReactNode;
  /** Second line under the label (footnote, secondary), e.g. passkey dates. */
  description?: ReactNode;
  /** Keep the description on one line, ellipsis when it does not fit. */
  descriptionNowrap?: boolean;
  /** Secondary text on the right (current value, count, badge). */
  value?: ReactNode;
  /** Defaults to true for rows that navigate or act. */
  chevron?: boolean;
  danger?: boolean;
  /** Accent-coloured action row without a chevron, e.g. «Add a passkey». */
  accent?: boolean;
  /** A row that shows more rows: chevron down and aria-expanded, e.g. «3 more days». */
  expanded?: boolean;
  /**
   * Greyed out but still focusable and clickable (aria-disabled), so a screen
   * can explain why on tap — e.g. admin rows offline show a toast (OCT-13 §7).
   */
  disabled?: boolean;
  href?: string;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  /** Marks the current item of a set, e.g. the step being cooked; tinted accent. */
  current?: 'step' | 'page';
  /** A separate button at the row's end, its own tap zone, e.g. «+» on the profile's weight row. */
  action?: ReactNode;
  /** A separate button at the row's start, its own tap zone, e.g. a drag handle (OCT-144 2.1). */
  lead?: ReactNode;
  /** Under the row, in the same item but outside its button, e.g. the step of «Activity» (OCT-1340). */
  after?: ReactNode;
  /** The button of a row with `onClick`, to move focus to it. */
  ref?: Ref<HTMLButtonElement>;
};

export function ListRow({
  icon,
  children,
  description,
  descriptionNowrap = false,
  value,
  chevron,
  danger = false,
  accent = false,
  expanded,
  disabled = false,
  href,
  onClick,
  action,
  lead,
  after,
  current,
  ref,
}: RowProps) {
  const descriptionId = useId();
  const router = useRouter();
  // A plain row whose value is a Switch: the whole row is its <label>, so a tap anywhere toggles it.
  const toggle =
    href === undefined &&
    !onClick &&
    isValidElement<{ disabled?: boolean; 'aria-describedby'?: string }>(
      value,
    ) &&
    value.type === Switch;
  const interactive =
    href !== undefined ||
    onClick !== undefined ||
    (toggle && !value.props.disabled);
  // The Switch's aria-label hides the row text, so link its description explicitly.
  const linked = toggle && Boolean(description);
  const className = `list-row${danger ? ' list-row--danger' : ''}${accent ? ' list-row--accent' : ''}${icon ? ' list-row--icon' : ''}${interactive ? ' list-row--interactive' : ''}`;
  const content = (
    <>
      {icon && <span className="list-row__icon">{icon}</span>}
      <span className="list-row__label">
        {children}
        {description && (
          <span
            id={linked ? descriptionId : undefined}
            className={`list-row__description${descriptionNowrap ? ' list-row__description--nowrap' : ''}`}
          >
            {description}
          </span>
        )}
      </span>
      {value !== undefined && (
        <span className="list-row__value">
          {linked
            ? cloneElement(value, {
                'aria-describedby': [
                  descriptionId,
                  value.props['aria-describedby'],
                ]
                  .filter(Boolean)
                  .join(' '),
              })
            : value}
        </span>
      )}
      {expanded !== undefined && (
        <ChevronDown className="list-row__chevron" aria-hidden="true" />
      )}
      {(chevron ??
        (interactive &&
          !toggle &&
          !accent &&
          !disabled &&
          expanded === undefined)) && (
        <ChevronRight className="list-row__chevron" aria-hidden="true" />
      )}
    </>
  );
  const common = {
    className,
    'aria-disabled': disabled || undefined,
    'aria-current': current,
    'aria-expanded': expanded,
  };
  let row;
  if (href !== undefined)
    row = (
      <a
        {...common}
        // App paths get the router base like wouter <Link>, so new-tab and copied links work under a base path.
        href={
          href.startsWith('/') && !href.startsWith('//')
            ? router.hrefs(router.base + href, router)
            : href
        }
        onClick={(event) => {
          if (disabled) event.preventDefault();
          onClick?.(event);
        }}
      >
        {content}
      </a>
    );
  else if (onClick)
    row = (
      <button {...common} ref={ref} type="button" onClick={onClick}>
        {content}
      </button>
    );
  else if (toggle) row = <label {...common}>{content}</label>;
  else row = <div {...common}>{content}</div>;
  return (
    <li className={`list__item${action || lead ? ' list__item--action' : ''}`}>
      {lead}
      {row}
      {action}
      {after}
    </li>
  );
}
