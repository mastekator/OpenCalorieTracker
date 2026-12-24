import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { bodyBasis, calculateNorm, type Profile } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import {
  AgentMessage,
  Composer,
  NormSummary,
  QuickReplies,
  TypingIndicator,
} from './AgentChat';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

const profile: Profile = {
  sex: 'male',
  birthDate: '1996-03-14',
  heightCm: 180.34,
  weightKg: 80,
  activity: 'moderate',
  goal: 'lose',
  targetWeightKg: 75,
  deadline: null,
};
const norm = calculateNorm(profile, '2026-11-13');
if (norm.status !== 'ok') throw new Error('fixture must give a norm');

function TestComposer({ onSend }: { onSend: (text: string) => void }) {
  const [value, setValue] = useState('');
  return <Composer value={value} onChange={setValue} onSend={onSend} />;
}

describe('AgentChat', () => {
  it('a capsule answers with its own text', async () => {
    const onPick = vi.fn();
    render(
      <QuickReplies
        replies={[{ text: 'Male' }, { text: 'Female', primary: true }]}
        onPick={onPick}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Female' }));
    expect(onPick).toHaveBeenCalledWith('Female', 1);
  });

  it('shows model markup as text, never as HTML', () => {
    const text = '<b>bold</b> <a href="https://evil.example">link</a>';
    const { container } = render(<AgentMessage>{text}</AgentMessage>);
    expect(container.querySelector('a, b')).toBeNull();
    expect(container.textContent).toBe(text);
  });

  it('splits model text into paragraphs by line breaks, still as text', () => {
    const { container } = render(
      <AgentMessage>{'First <b>x</b>\n\nSecond'}</AgentMessage>,
    );
    const ps = container.querySelectorAll('.chat-msg__text > p');
    expect([...ps].map((p) => p.textContent)).toEqual([
      'First <b>x</b>',
      'Second',
    ]);
    expect(container.querySelector('b')).toBeNull();
  });

  it('Enter sends the trimmed text; an empty field sends nothing', async () => {
    const onSend = vi.fn();
    render(<TestComposer onSend={onSend} />, { wrapper: I18nProvider });
    const field = await screen.findByRole('textbox');
    const send = screen.getByRole('button', { name: 'Send' });
    expect((send as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(field, { target: { value: '   ' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
    expect((send as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(field, { target: { value: ' 34 years ' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('34 years');
  });

  it('is disabled with its reason (9.8)', async () => {
    render(
      <Composer
        value="x"
        onChange={() => {}}
        onSend={() => {}}
        disabledText="Calculation is available from age 18"
      />,
      { wrapper: I18nProvider },
    );
    const field = (await screen.findByRole('textbox')) as HTMLTextAreaElement;
    expect(field.disabled).toBe(true);
    expect(field.placeholder).toBe('Calculation is available from age 18');
  });

  it('announces typing as a status', async () => {
    render(<TypingIndicator />, { wrapper: I18nProvider });
    expect((await screen.findByRole('status')).textContent).toBe(
      'Assistant is typing',
    );
  });

  it('shows restrictions and the allergy note only when medical (OCT-704)', async () => {
    const props = {
      draft: profile,
      norm,
      units: 'metric' as const,
      onApply: () => {},
      onFix: () => {},
    };
    const { rerender } = render(
      <NormSummary
        {...props}
        diet={{ type: 'vegetarian', avoid: ['gluten_free'], custom: 'Peanuts' }}
        medical
      />,
      { wrapper: I18nProvider },
    );
    expect(await screen.findByText('Restrictions')).toBeTruthy();
    expect(screen.getByText('vegetarian, gluten-free; Peanuts')).toBeTruthy();
    expect(screen.getByText(/We don’t check ingredients/)).toBeTruthy();

    rerender(
      <NormSummary
        {...props}
        diet={{ type: 'none', avoid: [], custom: null }}
      />,
    );
    expect(screen.getByText('none')).toBeTruthy();
    expect(screen.queryByText(/We don’t check ingredients/)).toBeNull();

    rerender(<NormSummary {...props} />);
    expect(screen.queryByText('Restrictions')).toBeNull();
  });

  it('shows the body fat goal beside the current one, or that it cannot be tracked (OCT-1244)', async () => {
    const props = { norm, units: 'metric', onApply() {}, onFix() {} } as const;
    const draft = { ...profile, targetFatPct: 15 };
    const basis = bodyBasis(
      [{ date: '2026-11-13', weightKg: 80, bodyFatPct: 21.2 }],
      '2026-11-13',
    )!;
    const { rerender } = render(
      <NormSummary {...props} draft={draft} basis={basis} />,
      { wrapper: I18nProvider },
    );
    expect(await screen.findByText('15% · now 21.2%')).toBeTruthy();
    expect(screen.getByText('Lose to 75 kg')).toBeTruthy();
    expect(screen.queryByText(/^Without body fat readings/)).toBeNull();

    rerender(<NormSummary {...props} draft={draft} />);
    expect(screen.getByText('15%')).toBeTruthy();
    expect(screen.getByText(/^Without body fat readings/)).toBeTruthy();

    // A summary saved before the goal existed has no such field.
    rerender(<NormSummary {...props} draft={profile} basis={basis} />);
    expect(screen.queryByText('Target body fat')).toBeNull();
  });

  it.each([
    ['en', /around [A-Z][a-z]{2}\u00a0\d+$/],
    ['ru', /примерно к \d+\u00a0[а-я]+\.?$/],
  ])('keeps the estimated date on one line: %s', async (locale, date) => {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    render(
      <NormSummary
        draft={profile}
        norm={norm}
        units="metric"
        onApply={() => {}}
        onFix={() => {}}
      />,
      { wrapper: I18nProvider },
    );
    const row = await screen.findByText(/around|примерно к/);
    expect(row.textContent).toMatch(date);
  });

  it('shows the summary in pounds and feet for US units', async () => {
    render(
      <NormSummary
        draft={profile}
        norm={norm}
        units="us"
        onApply={() => {}}
        onFix={() => {}}
      />,
      { wrapper: I18nProvider },
    );
    expect(await screen.findByText('5′ 11″ · 176.4 lb')).toBeTruthy();
    expect(screen.getByText('Lose to 165.3 lb')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'How it’s calculated' })).toBe(
      null,
    );
  });

  it('the deadline row starts with the date, without the body-weight share (OCT-171)', async () => {
    const dated: Profile = { ...profile, deadline: '2027-02-05' };
    const withDate = calculateNorm(dated, '2026-11-13');
    if (withDate.status !== 'ok' || withDate.pace?.source !== 'deadline')
      throw new Error('fixture must pace by the deadline');
    render(
      <NormSummary
        draft={dated}
        norm={withDate}
        units="metric"
        onApply={() => {}}
        onFix={() => {}}
      />,
      { wrapper: I18nProvider },
    );
    const row = await screen.findByText(/^by Feb 5 · ≈ [\d.]+ kg\/wk$/);
    expect(row.textContent).not.toContain('%');
    expect(row.textContent).toContain('Feb\u00a05');
  });

  it('gaining capped at gain_fast shows the deadline and the real date (OCT-173)', async () => {
    const gain: Profile = {
      ...profile,
      weightKg: 70,
      goal: 'gain',
      targetWeightKg: 75,
      deadline: '2026-12-13',
    };
    const capped = calculateNorm(gain, '2026-11-13');
    if (capped.status !== 'ok' || capped.pace?.level !== 'gain_fast')
      throw new Error('fixture must hit gain_fast');
    const props = { units: 'metric' as const, onApply() {}, onFix() {} };
    const view = render(<NormSummary draft={gain} norm={capped} {...props} />, {
      wrapper: I18nProvider,
    });
    await screen.findByText(
      /Gaining this fast adds mostly fat, so your goal is capped: you won’t make it by Dec 13, more likely by Feb 21\./,
    );
    // No deadline in the draft: the plain warning, no dates.
    view.rerender(
      <NormSummary
        draft={{ ...gain, deadline: null }}
        norm={capped}
        {...props}
      />,
    );
    await screen.findByText('Gaining this fast adds mostly fat.');
  });

  it('a failed apply shows the error and retries (9.14)', async () => {
    const onApply = vi.fn();
    render(
      <NormSummary
        draft={profile}
        norm={norm}
        units="metric"
        failed
        onApply={onApply}
        onFix={() => {}}
      />,
      { wrapper: I18nProvider },
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Couldn’t apply the goal',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onApply).toHaveBeenCalledOnce();
  });
});
