import { afterEach, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { Redirect, Route, Switch } from 'wouter';
import { JOIN_CODE_KEY, useJoinCapture, useJoinCode } from './joinCode';

/** As in the app: the capture is above the gate whose redirect drops the hash. */
function Gate() {
  useJoinCapture();
  return <Redirect to="/login?next=%2Fpeople%2Fjoin" replace />;
}
function Code() {
  useJoinCapture();
  return <p>{useJoinCode()}</p>;
}

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  history.replaceState(null, '', '/');
});

it('keeps the code through the sign-in redirect and takes it out of the address', () => {
  history.replaceState(null, '', '/people/join#AAAA-BBBB');
  render(
    <Switch>
      <Route path="/login">sign-in</Route>
      <Route>
        <Gate />
      </Route>
    </Switch>,
  );
  expect(screen.getByText('sign-in')).toBeTruthy();
  expect(sessionStorage.getItem(JOIN_CODE_KEY)).toBe('AAAA-BBBB');
  expect(location.href).not.toContain('AAAA');
});

it('a second link in the same tab replaces the first code', () => {
  history.replaceState(null, '', '/people/join#AAAA-BBBB');
  render(<Code />);
  expect(screen.getByText('AAAA-BBBB')).toBeTruthy();
  history.replaceState(null, '', '/people/join#CCCC-DDDD');
  act(() => void dispatchEvent(new HashChangeEvent('hashchange')));
  expect(screen.getByText('CCCC-DDDD')).toBeTruthy();
  expect(location.hash).toBe('');
});

it('leaves the hash of other pages alone', () => {
  history.replaceState(null, '', '/invite#token');
  render(<Code />);
  expect(location.hash).toBe('#token');
  expect(sessionStorage.getItem(JOIN_CODE_KEY)).toBeNull();
});
