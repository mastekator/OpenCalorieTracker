import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Router, useLocation } from 'wouter';
import { Switch } from '../Switch/Switch';
import { List, ListRow } from './List';

afterEach(cleanup);

describe('List', () => {
  it('puts the action next to the title', () => {
    render(
      <List title="Meals" action={<button type="button">Copy day</button>}>
        <ListRow>Breakfast</ListRow>
      </List>,
    );
    const head = screen.getByRole('heading', { name: 'Meals' }).parentElement!;
    expect(head.className).toBe('list__head');
    expect(head.querySelector('button')?.textContent).toBe('Copy day');
  });
});

describe('ListRow', () => {
  it('is a button with onClick, a link with href, plain text otherwise', () => {
    render(
      <List title="Group">
        <ListRow onClick={() => {}}>Action</ListRow>
        <ListRow href="/invites">Invites</ListRow>
        <ListRow value="1.0">Version</ListRow>
      </List>,
    );
    expect(screen.getByRole('button', { name: 'Action' })).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Invites' }).getAttribute('href'),
    ).toBe('/invites');
    expect(screen.queryAllByRole('button')).toHaveLength(1);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('puts `after` in the same item, outside the button; without it nothing changes', () => {
    render(
      <List>
        <ListRow onClick={() => {}} after={<a href="/profile">Check</a>}>
          Activity
        </ListRow>
        <ListRow onClick={() => {}}>Plain</ListRow>
      </List>,
    );
    const button = screen.getByRole('button', { name: 'Activity' });
    const link = screen.getByRole('link', { name: 'Check' });
    expect(button.contains(link)).toBe(false);
    expect(button.nextElementSibling).toBe(link);
    const plain = screen.getByRole('button', { name: 'Plain' }).parentElement!;
    expect(plain.className).toBe('list__item');
    expect(plain.children).toHaveLength(1);
  });

  it('prefixes app paths with the router base and still navigates without it', () => {
    window.history.replaceState(null, '', '/OpenCalorieTracker/demo/');
    function Rows() {
      const [, navigate] = useLocation();
      return (
        <List>
          <ListRow
            href="/kitchen"
            onClick={(event) => {
              event.preventDefault();
              navigate('/kitchen');
            }}
          >
            Kitchen
          </ListRow>
          <ListRow href="//example.com/x">External</ListRow>
        </List>
      );
    }
    render(
      <Router base="/OpenCalorieTracker/demo">
        <Rows />
      </Router>,
    );
    const kitchen = screen.getByRole('link', { name: 'Kitchen' });
    expect(kitchen.getAttribute('href')).toBe(
      '/OpenCalorieTracker/demo/kitchen',
    );
    expect(
      screen.getByRole('link', { name: 'External' }).getAttribute('href'),
    ).toBe('//example.com/x');
    fireEvent.click(kitchen);
    expect(window.location.pathname).toBe('/OpenCalorieTracker/demo/kitchen');
    window.history.replaceState(null, '', '/');
  });

  it('stays focusable when disabled and does not navigate', () => {
    const onClick = vi.fn();
    render(
      <List>
        <ListRow href="/invites" disabled onClick={onClick}>
          Invites
        </ListRow>
      </List>,
    );
    const link = screen.getByRole('link');
    expect(link.getAttribute('aria-disabled')).toBe('true');
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    fireEvent(link, event);
    expect(event.defaultPrevented).toBe(true);
    expect(onClick).toHaveBeenCalledOnce(); // the screen can explain why (toast)
  });

  it('accent action row has no chevron; description renders under the label', () => {
    const { container } = render(
      <List>
        <ListRow onClick={() => {}} accent>
          Add
        </ListRow>
        <ListRow description="Created today">iPhone</ListRow>
      </List>,
    );
    expect(container.querySelector('.list-row__chevron')).toBeNull();
    expect(screen.getByText('Created today')).toBeTruthy();
  });

  it('descriptionNowrap keeps the description on one line', () => {
    render(
      <List>
        <ListRow description="Wrapping">A</ListRow>
        <ListRow description="One line" descriptionNowrap>
          B
        </ListRow>
      </List>,
    );
    const nowrap = 'list-row__description--nowrap';
    expect(screen.getByText('Wrapping').classList.contains(nowrap)).toBe(false);
    expect(screen.getByText('One line').classList.contains(nowrap)).toBe(true);
  });

  it('a tap anywhere on a switch row toggles the switch once', () => {
    const onChange = vi.fn();
    const off = vi.fn();
    render(
      <List>
        <ListRow
          description="Sub"
          value={<Switch checked={false} onChange={onChange} label="On" />}
        >
          On
        </ListRow>
        <ListRow
          value={<Switch checked={false} onChange={off} label="Off" disabled />}
        >
          Off
        </ListRow>
      </List>,
    );
    const on = screen.getByRole('switch', { name: 'On' });
    expect(
      document.getElementById(on.getAttribute('aria-describedby')!)
        ?.textContent,
    ).toBe('Sub');
    expect(
      screen
        .getByRole('switch', { name: 'Off' })
        .hasAttribute('aria-describedby'),
    ).toBe(false);
    fireEvent.click(screen.getByText('Sub'));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
    fireEvent.click(screen.getByRole('switch', { name: 'On' }));
    expect(onChange).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByText('Off'));
    expect(off).not.toHaveBeenCalled();
  });
});
