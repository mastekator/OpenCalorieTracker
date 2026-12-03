import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { HOLD_MS, useHoldMenu } from './useHoldMenu';

const onOpen = vi.fn();
const onTap = vi.fn();

function Item() {
  const { bind } = useHoldMenu(onOpen);
  return (
    <div data-testid="anchor">
      <button type="button" {...bind('a', onTap)}>
        Item
      </button>
    </div>
  );
}

describe('useHoldMenu', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    render(<Item />);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
  });
  const item = () => screen.getByRole('button', { name: 'Item' });

  it('a hold opens the menu at the parent, the click that ends it is no tap', () => {
    fireEvent.pointerDown(item(), { button: 0, clientX: 5, clientY: 5 });
    act(() => void vi.advanceTimersByTime(HOLD_MS - 1));
    expect(onOpen).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1));
    expect(onOpen).toHaveBeenCalledWith('a', screen.getByTestId('anchor'));
    fireEvent.pointerUp(item());
    fireEvent.click(item(), { detail: 1 });
    expect(onTap).not.toHaveBeenCalled();
    // The next plain tap counts again.
    fireEvent.pointerDown(item(), { button: 0 });
    fireEvent.pointerUp(item());
    fireEvent.click(item(), { detail: 1 });
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('a move past the slop cancels the hold; a short press is a tap', () => {
    fireEvent.pointerDown(item(), { button: 0, clientX: 5, clientY: 5 });
    fireEvent.pointerMove(item(), { clientX: 16, clientY: 5 });
    act(() => void vi.advanceTimersByTime(HOLD_MS * 2));
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.pointerUp(item());
    fireEvent.click(item(), { detail: 1 });
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('right click, Shift+F10 and the menu key open it; Enter after a hold still taps', () => {
    expect(item().getAttribute('aria-keyshortcuts')).toBe('Shift+F10');
    fireEvent.contextMenu(item());
    fireEvent.keyDown(item(), { key: 'F10', shiftKey: true });
    fireEvent.keyDown(item(), { key: 'ContextMenu' });
    fireEvent.keyDown(item(), { key: 'F10' });
    expect(onOpen).toHaveBeenCalledTimes(3);
    fireEvent.click(item(), { detail: 0 });
    expect(onTap).toHaveBeenCalledTimes(1);
  });
});
