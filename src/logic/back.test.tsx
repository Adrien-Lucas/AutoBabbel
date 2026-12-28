import { cleanup, render } from '@testing-library/preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onBack, pressBack, resetBack, useBack } from './back';

afterEach(() => {
  cleanup();
  resetBack();
});

describe('back button', () => {
  it('is not used when nothing is open', () => {
    expect(pressBack()).toBe(false);
  });

  it('closes the most recent thing first', () => {
    const screen = vi.fn();
    const sheet = vi.fn();
    onBack(screen);
    const withdraw = onBack(sheet);
    expect(pressBack()).toBe(true);
    expect(sheet).toHaveBeenCalledTimes(1);
    expect(screen).not.toHaveBeenCalled();
    withdraw();
    expect(pressBack()).toBe(true);
    expect(screen).toHaveBeenCalledTimes(1);
  });

  it('follows a component: registered while active, with its latest handler', () => {
    const first = vi.fn();
    const second = vi.fn();
    const Thing = ({ active, close }: { active: boolean; close: () => void }) => {
      useBack(active, close);
      return null;
    };
    const { rerender } = render(<Thing active={false} close={first} />);
    expect(pressBack()).toBe(false);
    rerender(<Thing active close={first} />);
    rerender(<Thing active close={second} />);
    expect(pressBack()).toBe(true);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    rerender(<Thing active={false} close={second} />);
    expect(pressBack()).toBe(false);
  });
});
