import { expect, userEvent, waitFor } from 'storybook/test';

const PICKERS =
  'input:is([type=date], [type=time], [type=datetime-local]):enabled';

/** For a story's play: the first date or time gets focus from the keyboard, and only `ring` shows it. */
export async function focusPicker(
  canvasElement: HTMLElement,
  ring = '.picker-cover',
) {
  // A sheet is outside the canvas.
  const body = canvasElement.ownerDocument.body;
  const input = await waitFor(() => {
    const found = body.querySelector<HTMLInputElement>(PICKERS);
    if (!found) throw new Error('No date or time yet');
    return found;
  });
  await userEvent.keyboard('{Shift}');
  input.focus();
  const outlined: Element[] = [];
  for (let el = input.parentElement; el && el !== body; el = el.parentElement)
    if (getComputedStyle(el).outlineStyle === 'solid') outlined.push(el);
  // A field that is not transparent has the ring itself.
  if (ring === 'input') {
    await expect(getComputedStyle(input).outlineStyle).toBe('solid');
    await expect(outlined).toEqual([]);
  } else await expect(outlined).toEqual([input.closest(ring)]);
}
