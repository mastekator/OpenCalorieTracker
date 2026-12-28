import { ChevronLeft, type LucideIcon } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Link } from 'wouter';
import './NavBar.css';

/**
 * With an icon: a 44×44 icon button, the label read by screen readers; without one: the label as text.
 * mobileOnly: hidden inside the app shell from 1024px, where the sidebar already offers it.
 */
type Action = { icon?: LucideIcon; label: string; mobileOnly?: boolean } & (
  | { href: string; onClick?: never; disabled?: never }
  /** disabled: offline «Save» of the recipe editor (E-10.5); the offline bar says why. */
  | { onClick: () => void; href?: never; disabled?: boolean }
);

type Props = {
  title: string;
  /** The centred title is kept for screen readers but not shown, e.g. until the page's own title scrolls under the bar (OCT-160 2.1, 2.2). */
  titleHidden?: boolean;
  /** Root screens: a 34 pt title under the bar instead of a centred one. */
  large?: boolean;
  /** Nested screens: chevron + the previous screen's name. */
  back?: { href: string; label: string; mobileOnly?: boolean };
  /** Instead of `back`: an icon action on the left, e.g. «×» of a full-screen mode (OCT-160 4.1). */
  start?: Action;
  /** One action on the right; on a root screen (`large` without `back`) in the large title's row. */
  action?: Action;
  /** With `large`: controls in the large title's row, on its right (OCT-19 D.3). */
  aside?: ReactNode;
};

function ActionButton({
  icon: Icon,
  label,
  href,
  onClick,
  mobileOnly,
  disabled,
}: Action) {
  const className = `navbar__action${Icon ? '' : ' navbar__action--text'}${mobileOnly ? ' navbar--mobile-only' : ''}`;
  const content = Icon ? <Icon aria-hidden="true" /> : label;
  const ariaLabel = Icon ? label : undefined;
  return href !== undefined ? (
    <Link href={href} className={className} aria-label={ariaLabel}>
      {content}
    </Link>
  ) : (
    <button
      type="button"
      className={className}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
    >
      {content}
    </button>
  );
}

export function NavBar({
  title,
  titleHidden = false,
  large = false,
  back,
  start,
  action,
  aside,
}: Props) {
  const right = action ? <ActionButton {...action} /> : null;
  const bar = !large || !!back;
  const ref = useRef<HTMLElement>(null);
  // Layout effect: a screen that scrolls on mount needs the height already (--under-navbar).
  // By title: React keeps the same bar from one screen to the next.
  useLayoutEffect(() => {
    const el = ref.current;
    const root = document.documentElement.style;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () =>
      root.setProperty('--navbar-measured', `${el.offsetHeight}px`);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.removeProperty('--navbar-measured');
    };
  }, [title, large]);
  return (
    <header ref={ref} className={`navbar${large ? ' navbar--large' : ''}`}>
      {/* Root screens have nothing for the bar: the action sits in the title's row (OCT-303). */}
      {bar && (
        <div
          className={`navbar__bar${titleHidden ? ' navbar__bar--untitled' : ''}`}
        >
          <div className="navbar__start">
            {start && <ActionButton {...start} />}
            {back && (
              <Link
                href={back.href}
                className={`navbar__back${back.mobileOnly ? ' navbar--mobile-only' : ''}`}
                aria-label={back.label}
              >
                <ChevronLeft aria-hidden="true" />
                <span>{back.label}</span>
              </Link>
            )}
          </div>
          {!large && (
            <h1 className={titleHidden ? 'sr-only' : 'navbar__title'}>
              {title}
            </h1>
          )}
          <div className="navbar__end">{right}</div>
        </div>
      )}
      {large && (
        <div className="navbar__large-row">
          {/* Takes the focus when the last offer card goes (OCT-1335). */}
          <h1 tabIndex={-1} className="navbar__large-title">
            {title}
          </h1>
          {(aside || (!bar && right)) && (
            <div className="navbar__aside">
              {aside}
              {!bar && right}
            </div>
          )}
        </div>
      )}
    </header>
  );
}
