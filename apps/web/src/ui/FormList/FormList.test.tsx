import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { List } from '../List/List';
import {
  FormRow,
  HeightFtIn,
  InlineDate,
  InlineNumber,
  parseDecimal,
} from './FormList';

afterEach(cleanup);

describe('parseDecimal', () => {
  it('reads comma and dot as the same number', () => {
    expect(parseDecimal('80,5')).toBe(80.5);
    expect(parseDecimal('80.5')).toBe(80.5);
    expect(parseDecimal('80,')).toBe(80);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal(',')).toBeNull();
  });
});

describe('InlineNumber', () => {
  it('reports the same number for a comma and a dot, rejects letters', async () => {
    const onChange = vi.fn();
    render(
      <List>
        <FormRow label="Weight">
          <InlineNumber
            label="Weight"
            value={null}
            onChange={onChange}
            unit="kg"
            decimals={1}
          />
        </FormRow>
      </List>,
      { wrapper: I18nProvider },
    );
    const input = await screen.findByRole('textbox', { name: 'Weight' });
    expect(input.getAttribute('inputmode')).toBe('decimal');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '80,5' } });
    fireEvent.change(input, { target: { value: '80.5' } });
    expect(onChange.mock.calls).toEqual([[80.5], [80.5]]);
    fireEvent.change(input, { target: { value: '80a' } });
    expect(onChange).toHaveBeenCalledTimes(2);
    expect((input as HTMLInputElement).value).toBe('80.5');
  });

  it('drops trailing zeros with minDecimals 0 and keeps the unit when empty', async () => {
    const { rerender } = render(
      <InlineNumber
        label="Eggs"
        value={8}
        onChange={() => {}}
        unit="pcs"
        decimals={1}
        minDecimals={0}
        unitAlways
      />,
      { wrapper: I18nProvider },
    );
    const input = await screen.findByRole('textbox', { name: 'Eggs' });
    expect((input as HTMLInputElement).value).toBe('8');
    rerender(
      <InlineNumber
        label="Eggs"
        value={null}
        onChange={() => {}}
        unit="pcs"
        decimals={1}
        minDecimals={0}
        unitAlways
      />,
    );
    expect((input as HTMLInputElement).value).toBe('');
    expect(screen.getByText('pcs')).toBeTruthy();
  });

  it('shows the value with its decimals when not focused', async () => {
    render(
      <InlineNumber
        label="Weight"
        value={80}
        onChange={() => {}}
        decimals={1}
      />,
      { wrapper: I18nProvider },
    );
    const input = await screen.findByRole('textbox', { name: 'Weight' });
    expect((input as HTMLInputElement).value).toBe('80.0');
  });

  it('shows the unit with the first digit, but always describes the field with it', async () => {
    const { rerender } = render(
      <InlineNumber
        label="Weight"
        value={null}
        onChange={() => {}}
        unit="kg"
      />,
      { wrapper: I18nProvider },
    );
    const input = await screen.findByRole('textbox', { name: 'Weight' });
    const unit = screen.getByText('kg');
    fireEvent.focus(input);
    expect(unit.hidden).toBe(true);
    expect(input.getAttribute('aria-describedby')).toBe(unit.id);
    fireEvent.change(input, { target: { value: '8' } });
    expect(unit.hidden).toBe(false);
    rerender(
      <InlineNumber
        label="Weight"
        value={8}
        onChange={() => {}}
        unit="kg"
        errorId="why"
      />,
    );
    expect(input.getAttribute('aria-describedby')).toBe(unit.id);
    rerender(
      <InlineNumber
        label="Weight"
        value={8}
        onChange={() => {}}
        unit="kg"
        error
        errorId="why"
      />,
    );
    expect(input.getAttribute('aria-describedby')).toBe(`${unit.id} why`);
  });

  it('is as wide as the placeholder when empty', async () => {
    render(
      <InlineNumber
        label="Height"
        value={null}
        onChange={() => {}}
        placeholder="Указать"
      />,
      { wrapper: I18nProvider },
    );
    const input = await screen.findByRole('textbox', { name: 'Height' });
    expect((input as HTMLInputElement).size).toBe('Указать'.length);
  });
});

describe('InlineDate', () => {
  it('points to the error only while it has one', async () => {
    const date = (error: boolean) => (
      <InlineDate
        label="Birth"
        value="1996-03-14"
        onChange={() => {}}
        error={error}
        errorId="why"
      />
    );
    const { rerender } = render(date(false), { wrapper: I18nProvider });
    const input = await screen.findByLabelText('Birth');
    expect(input.getAttribute('aria-describedby')).toBeNull();
    rerender(date(true));
    expect(input.getAttribute('aria-describedby')).toBe('why');
  });
});

describe('HeightFtIn', () => {
  function Harness() {
    const [value, setValue] = useState<{
      ft: number | null;
      in: number | null;
    }>({ ft: 5, in: 11 });
    return (
      <HeightFtIn
        label="Height"
        value={value}
        onChange={setValue}
        errorId="why"
      />
    );
  }

  it('marks 12 inches as an error, 11 is fine', async () => {
    render(<Harness />, { wrapper: I18nProvider });
    const inches = await screen.findByRole('textbox', {
      name: 'Height, inches',
    });
    expect(inches.getAttribute('aria-invalid')).toBeNull();
    fireEvent.focus(inches);
    fireEvent.change(inches, { target: { value: '12' } });
    expect(inches.getAttribute('aria-invalid')).toBe('true');
    expect(inches.getAttribute('aria-describedby')).toMatch(/ why$/);
    const feet = screen.getByRole('textbox', { name: 'Height, feet' });
    expect(feet.getAttribute('aria-describedby')).not.toContain('why');
    // Whole numbers only.
    fireEvent.change(inches, { target: { value: '1.5' } });
    expect((inches as HTMLInputElement).value).toBe('12');
  });
});
