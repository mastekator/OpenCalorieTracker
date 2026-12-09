import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { AiReportCard, ReportBar, type AiCardState } from './AiReportCard';

afterEach(cleanup);

const TEXT = {
  happened: ['Ate 2 181 kcal a day', 'Pizza 4 times', 'Weekends above'],
  weight: 'Down 0.8 kg by trend',
  toTry: ['Plan Saturday dinner', 'Add vegetables to pasta'],
};

const show = (state: AiCardState) =>
  renderLoaded(
    <I18nProvider>
      <AiReportCard state={state} />
    </I18nProvider>,
  );

describe('AiReportCard (OCT-743)', () => {
  it('idle: says what is sent and toggles the profile switch', async () => {
    const onUseProfile = vi.fn();
    await show({ kind: 'idle', useProfile: true, onUseProfile });
    expect(
      screen.getByText(
        /dishes, grams and times.*No photos, notes, name or email/,
      ),
    ).toBeTruthy();
    const sw = screen.getByRole('switch', { name: /Use my profile/ });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(sw);
    expect(onUseProfile).toHaveBeenCalledWith(false);
  });

  it('busy: a status line and aria-busy', async () => {
    await show({ kind: 'busy' });
    expect(screen.getByRole('status').textContent).toBe('Writing the review…');
    expect(screen.getByRole('region').getAttribute('aria-busy')).toBe('true');
  });

  it('error: the 1.7 banner; 429 says the provider is busy', async () => {
    await show({ kind: 'error' });
    expect(screen.getByRole('alert').textContent).toContain(
      'The provider didn’t respond',
    );
    cleanup();
    await show({ kind: 'error', busy: true });
    expect(screen.getByRole('alert').textContent).toContain(
      'The provider is busy',
    );
  });

  it('unavailable: the notice banner', async () => {
    await show({ kind: 'unavailable' });
    expect(screen.getByRole('status').textContent).toContain(
      'AI review isn’t available',
    );
  });

  it('done: what happened without the weight line (OCT-749), numbered steps, who wrote it, create again', async () => {
    const onRegenerate = vi.fn();
    await show({
      kind: 'done',
      text: TEXT,
      lowIntake: false,
      by: 'Text: Ollama, llama3.1 · 1 Nov',
      onRegenerate,
    });
    const [happened, steps] = screen.getAllByRole('list');
    expect(happened!.children).toHaveLength(3);
    expect(screen.queryByText(TEXT.weight!)).toBeNull();
    expect(steps!.firstElementChild!.textContent).toBe('Plan Saturday dinner');
    expect(screen.getByText('Text: Ollama, llama3.1 · 1 Nov')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create again' }));
    expect(onRegenerate).toHaveBeenCalled();
  });

  it('lowIntake: the fixed dictionary step comes first, whatever the model wrote', async () => {
    await show({
      kind: 'done',
      text: TEXT,
      lowIntake: true,
      by: null,
      onRegenerate: () => {},
    });
    const steps = screen.getAllByRole('list')[1]!;
    expect(steps.children).toHaveLength(3);
    expect(steps.firstElementChild!.textContent).toMatch(
      /^First, don’t cut calories further/,
    );
  });

  it('the bottom bar shows the reason above the action (offline, limit)', async () => {
    await renderLoaded(
      <I18nProvider>
        <ReportBar reason="Can’t create a review offline">
          <button disabled>Create report</button>
        </ReportBar>
      </I18nProvider>,
    );
    expect(screen.getByText('Can’t create a review offline')).toBeTruthy();
  });
});
