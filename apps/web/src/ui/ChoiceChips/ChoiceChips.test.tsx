import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { ChoiceChips } from './ChoiceChips';

const options = [
  { value: 'a', label: 'A' },
  { value: 'b', label: 'B' },
  { value: 'c', label: 'C' },
] as const;
type V = (typeof options)[number]['value'];

function Single() {
  const [value, setValue] = useState<V>('a');
  return (
    <>
      <span id="l">Type</span>
      <ChoiceChips
        labelledBy="l"
        options={options}
        value={value}
        onChange={setValue}
      />
    </>
  );
}
function Multi() {
  const [value, setValue] = useState<V[]>([]);
  return (
    <>
      <span id="l">Also</span>
      <ChoiceChips
        multiple
        labelledBy="l"
        options={options}
        value={value}
        onChange={setValue}
      />
      <output>{value.join(',')}</output>
    </>
  );
}
const checked = (name: string, role: 'radio' | 'checkbox') =>
  screen.getByRole(role, { name }).getAttribute('aria-checked');

afterEach(cleanup);

describe('ChoiceChips', () => {
  it('single: a named radio group, one tab stop, arrows move and select', () => {
    render(<Single />);
    screen.getByRole('radiogroup', { name: 'Type' });
    expect(checked('A', 'radio')).toBe('true');
    expect(screen.getByRole('radio', { name: 'B' }).tabIndex).toBe(-1);
    fireEvent.keyDown(screen.getByRole('radio', { name: 'A' }), {
      key: 'ArrowLeft',
    });
    expect(checked('C', 'radio')).toBe('true');
    expect(document.activeElement).toBe(
      screen.getByRole('radio', { name: 'C' }),
    );
    fireEvent.click(screen.getByRole('radio', { name: 'B' }));
    expect(checked('B', 'radio')).toBe('true');
    expect(checked('C', 'radio')).toBe('false');
  });

  it('multiple: checkboxes toggle, value keeps the option order', () => {
    render(<Multi />);
    screen.getByRole('group', { name: 'Also' });
    fireEvent.click(screen.getByRole('checkbox', { name: 'C' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'A' }));
    expect(screen.getByRole('status').textContent).toBe('a,c');
    expect(checked('A', 'checkbox')).toBe('true');
    fireEvent.click(screen.getByRole('checkbox', { name: 'C' }));
    expect(screen.getByRole('status').textContent).toBe('a');
    // Every chip is a tab stop; arrows do nothing.
    expect(screen.getByRole('checkbox', { name: 'B' }).tabIndex).toBe(0);
  });
});
