let keyboard = false;

/** Whether the last input was a key, not a tap or a click. */
export const viaKeyboard = () => keyboard;

// On <html> for base.css: a date or time in WebKit has focus but never :focus-visible.
if (typeof document !== 'undefined') {
  const set = (on: boolean) => {
    keyboard = on;
    document.documentElement.toggleAttribute('data-keyboard', on);
  };
  document.addEventListener('pointerdown', () => set(false), true);
  document.addEventListener('keydown', () => set(true), true);
}
