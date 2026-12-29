import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useHeld } from './useHeld';

afterEach(cleanup);

function Probe({ q = 'day', value }: { q?: string; value: string }) {
  return (
    <>
      <p>{useHeld(q, value, '.inside')}</p>
      <div className="inside">
        <button>In</button>
      </div>
      <button>Out</button>
    </>
  );
}

it('a press inside the selector holds the data until the click', () => {
  const { rerender } = render(<Probe value="old" />);
  const button = screen.getByText('In');
  fireEvent.pointerDown(button);
  rerender(<Probe value="new" />);
  expect(screen.getByText('old')).toBeTruthy();
  fireEvent.pointerUp(button);
  expect(screen.getByText('old')).toBeTruthy();
  fireEvent.click(button);
  expect(screen.getByText('new')).toBeTruthy();
});

it('a press outside the selector does not hold the data', () => {
  const { rerender } = render(<Probe value="old" />);
  fireEvent.pointerDown(screen.getByText('Out'));
  rerender(<Probe value="new" />);
  expect(screen.getByText('new')).toBeTruthy();
});

it('a new day is shown even during a press', () => {
  const { rerender } = render(<Probe value="old" />);
  fireEvent.pointerDown(screen.getByText('In'));
  rerender(<Probe q="next day" value="new" />);
  expect(screen.getByText('new')).toBeTruthy();
});
