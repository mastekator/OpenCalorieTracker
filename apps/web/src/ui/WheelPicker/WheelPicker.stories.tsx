import { useLayoutEffect, useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { within } from 'storybook/test';
import { addDays, addYears, unitRanges } from '@oct/shared';
import { useT } from '../../i18n';
import { WheelPicker, type WheelColumn } from './WheelPicker';
import {
  dateColumns,
  ftInColumns,
  numberOptions,
  setDatePart,
  setFtIn,
} from './columns';

type Kind = 'cm' | 'kg' | 'ftin' | 'birth' | 'deadline';
// Fixed "today" keeps screenshots stable; birth and deadline limits follow birthDateError and deadlineError.
const TODAY = '2026-12-14';
const LIMITS = {
  birth: [addDays(addYears(TODAY, -101), 1), TODAY],
  deadline: [addDays(TODAY, 14), addYears(TODAY, 2)],
} as const;
const START = {
  cm: 170,
  kg: 70.4,
  ftin: 67,
  birth: '1990-01-31',
  deadline: '2027-03-14',
};

function Demo({ kind, disabled }: { kind: Kind; disabled?: boolean }) {
  const { t, locale } = useT();
  const [v, setV] = useState<number | string>(START[kind]);
  const sep = locale === 'ru' ? ',' : '.';
  let columns: WheelColumn[];
  let onChange: (key: string, n: number) => void;

  if (kind === 'birth' || kind === 'deadline') {
    const [min, max] = LIMITS[kind];
    columns = dateColumns(locale, String(v), min, max, {
      day: t('field.day'),
      month: t('field.month'),
      year: t('field.year'),
    });
    onChange = (k, n) => setV(setDatePart(String(v), k, n, min, max));
  } else if (kind === 'ftin') {
    const range = unitRanges('us').height;
    columns = ftInColumns(range, Number(v), {
      feet: `${t('field.height')}, ${t('field.feet')}`,
      inches: `${t('field.height')}, ${t('field.inches')}`,
    });
    onChange = (k, n) => setV(setFtIn(Number(v), k, n, range));
  } else if (kind === 'kg') {
    const { min, max } = unitRanges('metric').weight;
    const whole = Math.floor(Number(v));
    const tenths = Math.round((Number(v) - whole) * 10);
    columns = [
      {
        key: 'whole',
        label: t('field.weight'),
        value: whole,
        align: 'end',
        options: numberOptions(min, max),
      },
      {
        key: 'tenths',
        label: `${t('field.weight')}, 0${sep}1`,
        value: tenths,
        align: 'start',
        unit: t('unit.kg'),
        options: numberOptions(
          0,
          whole === max ? 0 : 9,
          1,
          (n) => `${sep}${n}`,
        ),
      },
    ];
    onChange = (k, n) =>
      setV(Math.min(max, k === 'whole' ? n + tenths / 10 : whole + n / 10));
  } else {
    const { min, max } = unitRanges('metric').height;
    columns = [
      {
        key: 'cm',
        label: t('field.height'),
        value: Number(v),
        unit: t('unit.cm'),
        options: numberOptions(min, max),
      },
    ];
    onChange = (_, n) => setV(n);
  }

  return (
    <div style={{ display: 'grid', gap: 'var(--space-2)' }}>
      <WheelPicker columns={columns} onChange={onChange} disabled={disabled} />
      <code style={{ font: 'var(--text-footnote-size) monospace' }}>
        value = {v}
      </code>
    </div>
  );
}

/** iOS «Larger Text» scales the root font size; rem tokens follow it. */
function LargeText({ size, children }: { size: string; children: ReactNode }) {
  useLayoutEffect(() => {
    document.documentElement.style.fontSize = size;
    return () => {
      document.documentElement.style.fontSize = '';
    };
  }, []);
  return children;
}

const meta = {
  title: 'UI/WheelPicker',
  component: Demo,
  args: { kind: 'cm' },
  argTypes: {
    kind: {
      control: 'inline-radio',
      options: ['cm', 'kg', 'ftin', 'birth', 'deadline'],
    },
  },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Scroll, tap a row or ↑/↓, PageUp/PageDown, Home/End. */
export const Centimetres: Story = {};
export const NumberDark: Story = { globals: { theme: 'dark' } };
/** Whole kilograms + tenths. */
export const Weight: Story = { args: { kind: 'kg' } };
/** Inches stop at 3′ 4″ and 8′ 2″. */
export const FeetInches: Story = { args: { kind: 'ftin' } };
export const FeetInchesDark: Story = {
  args: { kind: 'ftin' },
  globals: { theme: 'dark' },
};
/** Month day year; 31 January → February rolls the day to 28. */
export const DateEnglish: Story = { args: { kind: 'birth' } };
export const DateRussian: Story = {
  args: { kind: 'birth' },
  globals: { locale: 'ru' },
};
export const DateRussianDark: Story = {
  args: { kind: 'birth' },
  globals: { locale: 'ru', theme: 'dark' },
};
/** Only the next two years; the first two weeks are not on the wheel. */
export const Deadline: Story = { args: { kind: 'deadline' } };
/** Three columns at 150% text still fit 320 px. */
export const DateLargeText: Story = {
  args: { kind: 'birth' },
  globals: { locale: 'ru' },
  decorators: [
    (S) => (
      <LargeText size="150%">
        <S />
      </LargeText>
    ),
  ],
};
/** 200% text at 320 px: the wheel shrinks, a long month ends with an ellipsis. */
export const DateHugeText320: Story = {
  args: { kind: 'birth' },
  globals: { viewport: { value: 'phone320' } },
  decorators: [
    (S) => (
      <LargeText size="200%">
        <S />
      </LargeText>
    ),
  ],
};
export const Disabled: Story = { args: { kind: 'birth', disabled: true } };
export const FocusVisible: Story = {
  play: async ({ canvasElement }) => {
    (await within(canvasElement).findByRole('spinbutton')).focus();
  },
};
