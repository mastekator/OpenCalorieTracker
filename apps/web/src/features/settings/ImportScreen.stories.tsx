import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactNode } from 'react';
import { expect, fn } from 'storybook/test';
import {
  largestText,
  largeText,
  pastBox,
  pastWindow,
} from '../../../.storybook/largeText';
import type {
  DraftPreview,
  NeedsMapping,
  PastImport,
  WeighingDraft,
  WeighingHead,
} from '../../api/imports';
import { useT } from '../../i18n';
import { Banner } from '../../ui/Banner/Banner';
import { atPath } from '../../ui/navStory';
import {
  DeleteImportDialog,
  DoneStep,
  FileLine,
  MappingStep,
  PreviewStep,
  SourceStep,
} from './ImportScreen';
import { WeighingMappingStep, WeighingPreviewStep } from './WeighingSteps';

const csv = { id: 5, file: 'diary-2024.csv', source: 'csv' as const };
const oct = { id: 5, file: 'oct-export-2026.json', source: 'oct' as const };
const head: NeedsMapping = {
  id: 5,
  needsMapping: true,
  headers: [
    'Date',
    'Meal',
    'Food',
    'Amount',
    'Protein (g)',
    'Carbs (g)',
    'Energy',
  ],
  columns: { date: 0, meal: 1, name: 2, grams: 3, protein: 4, carbs: 5 },
  sample: [['03/04/2024', 'Breakfast', 'Oatmeal', '60', '11', '54', '312']],
};
const rec = (
  localDate: string,
  mealType: 'breakfast' | 'lunch' | 'dinner',
  name: string,
  grams: number,
  kcal: number,
  p: number,
  f: number,
  c: number,
) => ({
  localDate,
  time: null,
  mealType,
  name,
  grams,
  kcal,
  proteinG: p,
  fatG: f,
  carbsG: c,
});
const preview = (all = false): DraftPreview => ({
  id: 5,
  period: { from: '2023-03-14', to: '2026-11-09' },
  days: all ? 635 : 598,
  records: all ? 4471 : 4212,
  skippedDays: all ? 0 : 37,
  skippedRecords: all ? 0 : 259,
  first: [
    rec('2023-03-14', 'breakfast', 'Oatmeal with milk', 250, 312, 11, 8, 54),
    rec('2023-03-14', 'breakfast', 'Banana', 120, 107, 1, 0, 27),
    rec('2023-03-14', 'lunch', 'Lunch total', 0, 684, 38, 24, 71),
    rec('2023-03-14', 'dinner', 'Chicken breast', 180, 297, 56, 6, 0),
  ],
  unrecognized: {
    count: 6,
    rows: [
      { line: 1208, reason: 'no_kcal' },
      { line: 3901, reason: 'bad_date' },
      { line: 4002, reason: 'no_kcal' },
      { line: 4100, reason: 'no_kcal' },
      { line: 4180, reason: 'bad_date' },
      { line: 4200, reason: 'no_kcal' },
    ],
  },
  ambiguousDates: false,
});

/** The file error banner as the screen shows it (3.6). */
function FileError({ text }: { text: string }) {
  const { t } = useT();
  return (
    <Banner tone="danger" title={t('integr.import.error_title')}>
      {t(text as 'integr.import.too_big')}
    </Banner>
  );
}

/** Import, OCT-187 3.1–3.6 and desktop 8.2. Theme and language: toolbar. */
const meta = {
  title: 'Settings/Import',
  decorators: [
    atPath,
    (Story) => (
      <div className="screen__body">
        <Story />
      </div>
    ),
  ],
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const dark = { globals: { theme: 'dark' } };
const desktop = { viewport: { value: 'desktop' } };
const column = (node: ReactNode) => <div className="screen">{node}</div>;

const past: PastImport[] = [
  { id: 2, source: 'csv', committedAt: Date.UTC(2026, 10, 20), records: 4212 },
  { id: 1, source: 'oct', committedAt: Date.UTC(2026, 9, 3), records: 1 },
];
const source = (
  banner?: ReactNode,
  online = true,
  history: PastImport[] | null = null,
  deleting: number | null = null,
) => (
  <SourceStep
    online={online}
    busy={false}
    banner={banner}
    history={history}
    deleting={deleting}
    onFile={fn()}
    onWrongFile={fn()}
    onDelete={fn()}
  />
);

/** 3.6: past imports under the sources, each with «Delete import». */
export const History: Story = { render: () => source(undefined, true, past) };
export const HistoryDark: Story = { ...History, ...dark };
export const HistoryEmpty: Story = {
  render: () => source(undefined, true, []),
};
export const HistoryEmptyDark: Story = { ...HistoryEmpty, ...dark };
/** The DELETE is in flight: that button spins, the others wait. */
export const HistoryDeleting: Story = {
  render: () => source(undefined, true, past, 2),
};
export const HistoryDeletingDark: Story = { ...HistoryDeleting, ...dark };
/** Loaded, then the connection dropped: the list stays, deleting needs the server. */
export const HistoryOffline: Story = {
  render: () => source(undefined, false, past),
};
export const HistoryOfflineDark: Story = { ...HistoryOffline, ...dark };

/** 3.7: the confirm says what goes, edited meals included. */
const confirm = (edited: number) => (
  <DeleteImportDialog
    info={{ records: 4212, edited, days: 598 }}
    onConfirm={fn()}
    onCancel={fn()}
  />
);
export const DeleteConfirm: Story = { render: () => confirm(3) };
export const DeleteConfirmDark: Story = { ...DeleteConfirm, ...dark };
export const DeleteConfirmUnedited: Story = { render: () => confirm(0) };
export const DeleteConfirmUneditedDark: Story = {
  ...DeleteConfirmUnedited,
  ...dark,
};

/** 3.1: sources, MyFitnessPal and Cronometer among them. On a desktop, the drop zone. */
export const Source: Story = { render: () => source() };
export const SourceDark: Story = { ...Source, ...dark };
export const SourceDesktop: Story = {
  render: () => column(source()),
  globals: desktop,
};
export const SourceDesktopDark: Story = {
  ...SourceDesktop,
  globals: { ...desktop, theme: 'dark' },
};
export const SourceOffline: Story = { render: () => source(undefined, false) };
export const SourceOfflineDark: Story = { ...SourceOffline, ...dark };

/** 3.6: file errors come back to the sources with a banner. */
export const ErrorWrongFile: Story = {
  render: () => source(<FileError text="integr.import.wrong_oct" />),
};
export const ErrorWrongFileDark: Story = { ...ErrorWrongFile, ...dark };
export const ErrorWrongMfp: Story = {
  render: () => source(<FileError text="integr.import.wrong_mfp" />),
};
export const ErrorWrongMfpDark: Story = { ...ErrorWrongMfp, ...dark };
export const ErrorTooBig: Story = {
  render: () => source(<FileError text="integr.import.too_big" />),
};
export const ErrorTooBigDark: Story = { ...ErrorTooBig, ...dark };
export const ErrorAlreadyImported: Story = {
  render: () => source(<FileError text="integr.import.already" />),
};
export const ErrorAlreadyImportedDark: Story = {
  ...ErrorAlreadyImported,
  ...dark,
};

const mapping = (askDate = false) => (
  <MappingStep
    draft={csv}
    head={head}
    busy={false}
    online
    banner={null}
    onNext={fn()}
    onCancel={fn()}
    askDate={askDate}
  />
);
/** 3.2: guessed columns; no kcal column, so «Next» is off. */
export const Mapping: Story = { render: () => mapping() };
export const MappingDark: Story = { ...Mapping, ...dark };
/** 3.2 (E-2): the file can't tell the date order. */
export const MappingDates: Story = { render: () => mapping(true) };
export const MappingDatesDark: Story = { ...MappingDates, ...dark };

const previewStep = (
  all = false,
  unsynced = false,
  p = preview(all),
  draft = oct,
) => (
  <PreviewStep
    draft={draft}
    preview={p}
    all={all}
    unsynced={unsynced}
    busy={false}
    committing={false}
    online
    banner={null}
    onInclude={fn()}
    onCommit={fn()}
    onCancel={fn()}
  />
);
/** 3.3: period, days, entries, skipped days, first rows, unrecognised rows. */
export const Preview: Story = { render: () => previewStep() };
export const PreviewDark: Story = { ...Preview, ...dark };

/** 80 characters with a word of 40 without spaces. */
const LONG_NAME = `my diary export ${'a'.repeat(40)} from the old phone.json`;
/** OCT-1386: 320 px, a long file name and big numbers stay inside the card. */
export const PreviewLong: Story = {
  render: () =>
    previewStep(
      false,
      false,
      { ...preview(), days: 1234, records: 12345 },
      { ...oct, file: LONG_NAME },
    ),
  globals: { viewport: { value: 'phone320' } },
  play: async ({ canvas, canvasElement }) => {
    const name = await canvas.findByText(LONG_NAME);
    await expect(
      canvasElement.querySelector('.import__file'),
    ).toHaveTextContent(/^[^$]+ · my diary/);
    await expect(pastBox(canvasElement, '.import__card')).toEqual([]);
    await expect(pastWindow(canvasElement, '.import__card')).toEqual([]);
    // Some of the name is seen whatever the source and the text size.
    const { fontSize } = getComputedStyle(name);
    await expect(name.offsetWidth).toBeGreaterThanOrEqual(
      parseFloat(fontSize) * 6,
    );
  },
};
export const PreviewLongDark: Story = {
  ...PreviewLong,
  globals: { viewport: { value: 'phone320' }, theme: 'dark' },
};
export const PreviewLongRussian: Story = {
  ...PreviewLong,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
export const PreviewLongLargest: Story = {
  ...PreviewLong,
  decorators: [largestText],
};
export const PreviewLongLargestDark: Story = {
  ...PreviewLongDark,
  decorators: [largestText],
};
export const PreviewLongLargestRussian: Story = {
  ...PreviewLongRussian,
  decorators: [largestText],
};
/** 3.4: those days too, with unsent entries on this phone (E-3). */
export const PreviewAllUnsynced: Story = {
  render: () => previewStep(true, true),
};
export const PreviewAllUnsyncedDark: Story = { ...PreviewAllUnsynced, ...dark };
/** Every day is already in the diary: nothing to import. */
export const PreviewNothing: Story = {
  render: () =>
    previewStep(false, false, {
      ...preview(),
      days: 0,
      records: 0,
      skippedDays: 598,
      skippedRecords: 4212,
      first: [],
      unrecognized: { count: 0, rows: [] },
    }),
};
export const PreviewNothingDark: Story = { ...PreviewNothing, ...dark };
/** Not one row could be read: check the file and the columns. */
export const PreviewNothingRead: Story = {
  render: () =>
    previewStep(false, false, {
      ...preview(),
      period: null,
      days: 0,
      records: 0,
      skippedDays: 0,
      skippedRecords: 0,
      first: [],
      unrecognized: {
        count: 2,
        rows: [
          { line: 2, reason: 'no_date' },
          { line: 3, reason: 'no_kcal' },
        ],
      },
    }),
};
export const PreviewNothingReadDark: Story = { ...PreviewNothingRead, ...dark };
/** 8.2: the first rows with macros. */
export const PreviewDesktop: Story = {
  render: () => column(previewStep()),
  globals: desktop,
};
export const PreviewDesktopDark: Story = {
  ...PreviewDesktop,
  globals: { ...desktop, theme: 'dark' },
};

/** 3.5: done. */
export const Done: Story = { render: () => <DoneStep records={4212} /> };
export const DoneDark: Story = { ...Done, ...dark };

/* OCT-1093 J–P: weigh-ins from CSV. */
const LONG_FILE = `${'Smart_scale_bathroom_weigh-ins_export_2023-2026_all_users'.padEnd(76, '_')}.csv`;
const LONG_COLUMN = 'Body_fat_percentage_bioimpedance_estimate';
const scale = {
  id: 9,
  file: 'scale-export-2026.csv',
  source: 'weighings' as const,
};
const wHead: WeighingHead = {
  id: 9,
  needsMapping: true,
  headers: ['Time', 'Weight', 'Body Fat', 'BMI'],
  columns: { date: 0, weight: 1, fat: 2 },
  unit: 'lb',
  sample: [
    ['2026-12-15 07:12', '172.9', '25.4', '24.1'],
    ['2026-12-14 07:30', '168.0', '', '23.9'],
    ['2026-12-13 06:58', '176.0', '25.6', '24.3'],
  ],
};
const wMapping = (head = wHead, draft = scale) => (
  <WeighingMappingStep
    file={<FileLine draft={draft} />}
    head={head}
    busy={false}
    online
    banner={null}
    onNext={fn()}
    onCancel={fn()}
  />
);
/** K: the columns guessed; the values look like pounds, the kg result shown. */
export const WeighingsMapping: Story = { render: () => wMapping() };
export const WeighingsMappingDark: Story = { ...WeighingsMapping, ...dark };
export const WeighingsMappingRussian: Story = {
  ...WeighingsMapping,
  globals: { locale: 'ru' },
};
export const WeighingsMappingDesktop: Story = {
  render: () => column(wMapping()),
  globals: desktop,
};
/** L: no weight column (an error at the field), no fat column (not an error). */
export const WeighingsMappingErrors: Story = {
  render: () => wMapping({ ...wHead, columns: { date: 0 } }),
};
export const WeighingsMappingErrorsDark: Story = {
  ...WeighingsMappingErrors,
  ...dark,
};
/** Y4: 320 px, an 80-character file name and 40+ character column names without spaces. */
export const WeighingsMappingLong: Story = {
  render: () =>
    wMapping(
      {
        ...wHead,
        headers: [
          LONG_COLUMN.replace('Body_fat', 'Measured_at'),
          `${LONG_COLUMN}_weight_kg`,
          LONG_COLUMN,
        ],
      },
      { ...scale, file: LONG_FILE },
    ),
  globals: { viewport: { value: 'phone320' } },
};
export const WeighingsMappingLongDark: Story = {
  ...WeighingsMappingLong,
  globals: { viewport: { value: 'phone320' }, theme: 'dark' },
};
/** 320 px with large text: long column names end with an ellipsis. */
export const WeighingsMappingLongLarge: Story = {
  ...WeighingsMappingLong,
  decorators: [largeText],
};
export const WeighingsMappingLongLargeDark: Story = {
  ...WeighingsMappingLongDark,
  decorators: [largeText],
};

const wPreview: WeighingDraft = {
  id: 9,
  period: { from: '2023-01-02', to: '2026-12-15' },
  weighings: 360,
  withFat: 336,
  existingDays: 26,
  sameDay: 14,
  first: [
    { date: '2023-01-02', weightKg: 78.4, bodyFatPct: 25.4 },
    { date: '2023-01-03', weightKg: 78.6, bodyFatPct: null },
    { date: '2023-01-04', weightKg: 78.3, bodyFatPct: 25.6 },
  ],
  fatOutOfRange: { count: 1, rows: [{ line: 77 }] },
  unrecognized: {
    count: 4,
    rows: [
      { line: 18, reason: 'no_weight' },
      { line: 52, reason: 'weight_out_of_range' },
      { line: 90, reason: 'bad_date' },
      { line: 91, reason: 'future_date' },
    ],
  },
  ambiguousDates: false,
};
const wPreviewStep = (p = wPreview, draft = scale) => (
  <WeighingPreviewStep
    file={<FileLine draft={draft} />}
    preview={p}
    busy={false}
    committing={false}
    online
    banner={null}
    onCommit={fn()}
    onCancel={fn()}
    onFile={fn()}
  />
);
/** M: counts, the first rows, rows with errors (fat out of range keeps the weight). */
export const WeighingsPreview: Story = { render: () => wPreviewStep() };
export const WeighingsPreviewDark: Story = { ...WeighingsPreview, ...dark };
export const WeighingsPreviewRussian: Story = {
  ...WeighingsPreview,
  globals: { locale: 'ru' },
};
export const WeighingsPreviewDesktop: Story = {
  render: () => column(wPreviewStep()),
  globals: desktop,
};
export const WeighingsPreviewDesktopDark: Story = {
  ...WeighingsPreviewDesktop,
  globals: { ...desktop, theme: 'dark' },
};
/** Y5: 320 px, 5-digit numbers, a long file name. */
export const WeighingsPreviewBig: Story = {
  render: () =>
    wPreviewStep(
      { ...wPreview, weighings: 11276, withFat: 10902, existingDays: 1204 },
      { ...scale, file: LONG_FILE },
    ),
  globals: { viewport: { value: 'phone320' } },
};
/** 320 px in Russian: the first rows' values wrap between weight and fat. */
export const WeighingsPreview320Russian: Story = {
  ...WeighingsPreview,
  globals: { viewport: { value: 'phone320' }, locale: 'ru' },
};
/** 320 px with large text: the values stay inside the card. */
export const WeighingsPreview320Large: Story = {
  ...WeighingsPreview,
  globals: { viewport: { value: 'phone320' } },
  decorators: [largeText],
};
export const WeighingsPreview320LargeDark: Story = {
  ...WeighingsPreview320Large,
  globals: { viewport: { value: 'phone320' }, theme: 'dark' },
};
/** N: every day is already there; «Pick another file» instead of Import. */
export const WeighingsNothing: Story = {
  render: () =>
    wPreviewStep({
      ...wPreview,
      weighings: 0,
      withFat: 0,
      existingDays: 120,
      sameDay: 0,
      first: [],
      fatOutOfRange: { count: 0, rows: [] },
      unrecognized: { count: 0, rows: [] },
    }),
};
export const WeighingsNothingDark: Story = { ...WeighingsNothing, ...dark };
/** O: an unreadable file — the food import's banner with its own reason. */
export const WeighingsWrongFile: Story = {
  render: () => source(<FileError text="integr.import.wrong_weighings" />),
};
/** P: done; «Open weight» opens the Body fat tab when there is fat. */
export const WeighingsDone: Story = {
  render: () => <DoneStep records={360} withFat={336} />,
};
export const WeighingsDoneDark: Story = { ...WeighingsDone, ...dark };
export const WeighingsDoneRussian: Story = {
  ...WeighingsDone,
  globals: { locale: 'ru' },
};
