import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { WheelPicker, type WheelColumn } from './WheelPicker';
import { dateColumns, numberOptions, setDatePart } from './columns';

afterEach(cleanup);

function NumberHost({
  onChange,
  disabled,
}: {
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  const [v, setV] = useState(170);
  const columns: WheelColumn[] = [
    {
      key: 'h',
      label: 'Height',
      value: v,
      unit: 'cm',
      options: numberOptions(168, 172, 1, (n) => `${n}`),
    },
  ];
  return (
    <WheelPicker
      columns={columns}
      disabled={disabled}
      onChange={(_, n) => {
        onChange(n);
        setV(n);
      }}
    />
  );
}

describe('WheelPicker', () => {
  it('is a named spinbutton with value, text and limits', () => {
    render(<NumberHost onChange={() => {}} />);
    const s = screen.getByRole('spinbutton', { name: 'Height' });
    expect(s.getAttribute('aria-valuenow')).toBe('170');
    expect(s.getAttribute('aria-valuetext')).toBe('170');
    expect(s.getAttribute('aria-valuemin')).toBe('168');
    expect(s.getAttribute('aria-valuemax')).toBe('172');
    expect(s.tabIndex).toBe(0);
  });

  it('steps with arrows, pages and jumps with Home/End, never past the ends', () => {
    const onChange = vi.fn();
    render(<NumberHost onChange={onChange} />);
    const s = screen.getByRole('spinbutton', { name: 'Height' });
    fireEvent.keyDown(s, { key: 'ArrowUp' });
    expect(s.getAttribute('aria-valuenow')).toBe('171');
    fireEvent.keyDown(s, { key: 'ArrowDown' });
    fireEvent.keyDown(s, { key: 'ArrowDown' });
    expect(s.getAttribute('aria-valuenow')).toBe('169');
    fireEvent.keyDown(s, { key: 'PageUp' });
    expect(s.getAttribute('aria-valuenow')).toBe('172');
    fireEvent.keyDown(s, { key: 'ArrowUp' });
    fireEvent.keyDown(s, { key: 'Home' });
    expect(s.getAttribute('aria-valuenow')).toBe('168');
    fireEvent.keyDown(s, { key: 'PageDown' });
    fireEvent.keyDown(s, { key: 'End' });
    expect(onChange.mock.calls.map((c) => c[0])).toEqual([
      171, 170, 169, 172, 168, 172,
    ]);
  });

  it('scrolls to the value once laid out, as inside a Sheet that opens after mount', async () => {
    let h = 0;
    const rect = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(() => ({ height: h }) as DOMRect);
    const scrollTo = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
      value: scrollTo,
      configurable: true,
    });
    try {
      render(<NumberHost onChange={() => {}} />);
      expect(scrollTo).not.toHaveBeenCalled();
      h = 40;
      await new Promise((r) => requestAnimationFrame(r));
      expect(scrollTo).toHaveBeenCalledWith({ top: 80, behavior: 'auto' });
    } finally {
      rect.mockRestore();
      delete (HTMLElement.prototype as Partial<HTMLElement>).scrollTo;
    }
  });

  it('picks a tapped row', () => {
    const onChange = vi.fn();
    render(<NumberHost onChange={onChange} />);
    fireEvent.click(screen.getByText('168'));
    expect(onChange).toHaveBeenCalledWith(168);
  });

  it('is out of the tab order and ignores keys when disabled', () => {
    const onChange = vi.fn();
    render(<NumberHost onChange={onChange} disabled />);
    const s = screen.getByRole('spinbutton', { name: 'Height' });
    expect(s.hasAttribute('tabindex')).toBe(false);
    expect(s.getAttribute('aria-disabled')).toBe('true');
    fireEvent.keyDown(s, { key: 'ArrowUp' });
    fireEvent.click(screen.getByText('168'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('rolls 31 March to 28 February when the month moves', () => {
    function DateHost() {
      const [d, setD] = useState('2023-03-31');
      const [min, max] = ['1926-12-15', '2026-12-14'];
      return (
        <WheelPicker
          columns={dateColumns('en-US', d, min, max, {
            day: 'Day',
            month: 'Month',
            year: 'Year',
          })}
          onChange={(k, n) => setD(setDatePart(d, k, n, min, max))}
        />
      );
    }
    render(<DateHost />);
    const month = screen.getByRole('spinbutton', { name: 'Month' });
    expect(month.getAttribute('aria-valuetext')).toBe('March');
    fireEvent.keyDown(month, { key: 'ArrowDown' });
    expect(month.getAttribute('aria-valuetext')).toBe('February');
    const day = screen.getByRole('spinbutton', { name: 'Day' });
    expect(day.getAttribute('aria-valuenow')).toBe('28');
    expect(day.getAttribute('aria-valuemax')).toBe('28');
  });
});
