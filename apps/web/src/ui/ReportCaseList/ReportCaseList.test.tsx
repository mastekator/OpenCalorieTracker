import { afterEach, beforeEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ANSWER_CASES, REPORT_CASES } from './fixtures';
import { ReportCaseList } from './ReportCaseList';

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(cleanup);

it('opens and closes an answer; two lists of the same cases do not share ids', async () => {
  render(
    <I18nProvider>
      <ReportCaseList cases={ANSWER_CASES} />
      <ReportCaseList cases={ANSWER_CASES} />
    </I18nProvider>,
  );
  const rows = await screen.findAllByRole('button', {
    name: 'checkin:wait-spike-ru: Model answer',
  });
  expect(screen.queryByText(/Подождите неделю/)).toBeNull();
  for (const row of rows) fireEvent.click(row);
  const ids = rows.map((r) => r.getAttribute('aria-controls')!);
  expect(new Set(ids).size).toBe(2);
  for (const id of ids)
    expect(document.getElementById(id)!.textContent).toContain(
      'Подождите неделю',
    );
  fireEvent.click(rows[0]!);
  expect(rows[0]!.getAttribute('aria-expanded')).toBe('false');
  expect(document.getElementById(ids[0]!)).toBeNull();
});

it('has nothing to open in a run without answers', async () => {
  render(
    <I18nProvider>
      <ReportCaseList cases={REPORT_CASES} />
    </I18nProvider>,
  );
  await screen.findByText('month-weight-ru');
  expect(screen.queryByRole('button')).toBeNull();
  expect(document.querySelector('.report-cases__chevron')).toBeNull();
});
