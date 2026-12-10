import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import type { ReportDataV2, ReviewTextV2 } from '@oct/shared';
import { I18nProvider } from '../../i18n';
import { renderLoaded } from '../../test-utils';
import { BY_WEIGHT, EVEN, REVIEW_RETRO } from './fixtures';
import { RetroList } from './RetroList';

afterEach(cleanup);

const show = (
  data: ReportDataV2,
  text: ReviewTextV2 | null = null,
  writing = false,
) =>
  renderLoaded(
    <I18nProvider>
      <RetroList data={data} text={text} units="metric" writing={writing} />
    </I18nProvider>,
  );
const titles = () => screen.queryAllByRole('heading').map((h) => h.textContent);
const EVEN_TEXT = /steady period/;
const improveOf = (data: ReportDataV2) =>
  data.findings.filter((f) => f.kind === 'improve');

describe('RetroList (OCT-954)', () => {
  it('three parts in order; an item with a step is read as one phrase', async () => {
    await show(BY_WEIGHT.off, REVIEW_RETRO);
    expect(titles()).toEqual([
      'What went well',
      'What to improve',
      'Gaps in the diary',
    ]);
    const item = screen
      .getAllByRole('listitem')
      .find((li) => li.textContent.includes('Saturdays'))!;
    const heard = item.cloneNode(true) as HTMLElement;
    heard.querySelectorAll('[aria-hidden="true"]').forEach((x) => x.remove());
    expect(heard.textContent).toBe(
      'Saturdays are 600 kcal above the target. Next step: Plan Saturday dinner ahead: half of the Margherita pizza.',
    );
  });

  it('an even period: the line instead of items', async () => {
    await show(EVEN);
    expect(titles()).toContain('What to improve');
    expect(screen.getByText(EVEN_TEXT)).toBeTruthy();
  });

  it.each([
    ['no target', { norm: null }],
    ['low intake', { lowIntake: true }],
    ['too few days', { summary: { ...EVEN.summary, daysWithMeals: 2 } }],
  ])('not even: %s', async (_, patch) => {
    await show({ ...EVEN, ...patch });
    expect(titles()).not.toContain('What to improve');
  });

  it('the AI skipped the findings: the templates name them', async () => {
    expect(improveOf(BY_WEIGHT.off).length).toBeGreaterThan(0);
    await show(BY_WEIGHT.off, { ...REVIEW_RETRO, improve: [] });
    expect(titles()).toContain('What to improve');
    expect(screen.queryByText(EVEN_TEXT)).toBeNull();
  });

  it('all the findings are in the weight block: no part, not «even»', async () => {
    const named = improveOf(BY_WEIGHT.off).map((f) => ({
      ref: { finding: f.id },
      text: 'x',
      step: null,
      likelihood: 'low' as const,
    }));
    const data: ReportDataV2 = {
      ...BY_WEIGHT.off,
      weightBlock: { verdict: 'slower', reasons: [] },
    };
    await show(data, {
      ...REVIEW_RETRO,
      improve: [],
      weight: { items: named, step: null },
    });
    expect(titles()).toEqual(['What went well', 'Gaps in the diary']);
  });

  it('being written: nothing to read yet', async () => {
    await show(BY_WEIGHT.off, null, true);
    expect(titles()).toEqual([]);
  });

  it('a tap leads to the numbers behind the item (OCT-938)', async () => {
    const onOpen = vi.fn();
    const step = 'Plan Saturday dinner ahead';
    const item = (ref: ReviewTextV2['good'][number]['ref'], text: string) => ({
      ref,
      text,
      step: null as string | null,
    });
    const any = BY_WEIGHT.off.findings[0]!;
    await renderLoaded(
      <I18nProvider>
        <RetroList
          data={{
            ...BY_WEIGHT.off,
            takeaway: null,
            findings: [
              { ...any, id: 'macro.protein', details: 'macros' },
              { ...any, id: 'meal.late', details: 'meals' },
              ...BY_WEIGHT.off.findings.filter((f) => f.kind === 'gap'),
            ],
          }}
          text={{
            ...REVIEW_RETRO,
            good: [item({ finding: 'unknown' }, 'Unknown')],
            improve: [
              { ...item({ finding: 'macro.protein' }, 'Protein'), step },
              item({ finding: 'meal.late' }, 'Late'),
            ],
            gaps: [
              item({ finding: 'gap.empty' }, 'Empty days'),
              item({ days: ['2026-10-10'] }, 'Own'),
            ],
          }}
          units="metric"
          targets={new Set(['macros', 'calendar'])}
          onOpen={onOpen}
        />
      </I18nProvider>,
    );
    const buttons = screen.getAllByRole('button');
    // The step is not a part of the button's name.
    expect(buttons.map((b) => b.textContent)).toEqual([
      'Protein',
      'Empty days',
      'Own',
    ]);
    expect(screen.getByText(step)).toBeTruthy();
    buttons.forEach((b) => fireEvent.click(b));
    expect(onOpen.mock.calls).toEqual([['macros'], ['calendar'], ['calendar']]);
  });
});
