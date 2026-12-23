import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { largerText, textRect } from '../../../.storybook/largeText';
import {
  FULL_DAY,
  LOW_DAY,
  PARTIAL_DAY,
  PHOTO_BIG_DAY,
  PHOTO_DAY,
  SUPPS_DAY,
  SUPPS_EDGE,
} from './fixtures';
import { MicrosSheet } from './MicrosSheet';

const meta = {
  title: 'Micros/MicrosSheet',
  component: MicrosSheet,
  args: {
    open: true,
    onClose: fn(),
    day: null,
    date: '2026-12-03',
    meals: FULL_DAY,
    profile: { sex: 'female', birthDate: '1994-05-01' },
    onProfile: fn(),
    onMeal: fn(),
    onSupplement: fn(),
  },
} satisfies Meta<typeof MicrosSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };

/** D: a normal day — coverage line, «≥» under full coverage, vitamin D without data. */
export const Normal: Story = {};
export const NormalDark: Story = { globals: dark };
export const NormalDesktop: Story = { globals: desktop };
export const NormalDesktopDark: Story = { globals: { ...dark, ...desktop } };

/** E: too little data, sex not set — notice, sums without %, the profile link. */
export const LowNoSex: Story = {
  args: { meals: LOW_DAY, profile: { sex: null, birthDate: null } },
};
export const LowNoSexDark: Story = { ...LowNoSex, globals: dark };

/** F: an empty day. */
export const Empty: Story = { args: { meals: [] } };
export const EmptyDark: Story = { ...Empty, globals: dark };

/** A past day from the diary: its date in the title. */
export const PastDay: Story = { args: { day: '2026-12-03' } };

/** G: a nutrient — top 3 dishes and the ones without data. */
export const TopSources: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByRole('button', { name: /^(Potassium|Калий)/ }),
    );
  },
};
export const TopSourcesDark: Story = { ...TopSources, globals: dark };
export const TopSourcesDesktop: Story = { ...TopSources, globals: desktop };

/** A recipe portion with a gap in its data: «≥» on its value, an 80-character name, 320 px. */
export const TopSourcesPartial: Story = {
  ...TopSources,
  args: { meals: PARTIAL_DAY },
  globals: { viewport: { value: 'phone320' } },
};
export const TopSourcesPartialDark: Story = {
  ...TopSourcesPartial,
  globals: { ...TopSourcesPartial.globals, ...dark },
};

/** A regular day by photo (ADR-0074 §6): «≈», «≥» and the salt note at sodium. */
export const Photo: Story = { args: { meals: PHOTO_DAY } };
export const PhotoDark: Story = { ...Photo, globals: dark };
export const PhotoDesktop: Story = { ...Photo, globals: desktop };
const narrowRu = { viewport: { value: 'phone320' }, locale: 'ru' };
export const Photo320Russian: Story = { ...Photo, globals: narrowRu };
/** 320 px, 175 % text, five digits: the sum breaks after «/», clear of the chevron. */
export const Photo320LargeText: Story = {
  args: { meals: PHOTO_BIG_DAY },
  globals: narrowRu,
  decorators: [largerText],
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await body.findByRole('button', { name: /^(Sodium|Натрий)/ });
    const sums = document.querySelectorAll('.micros__amount');
    await expect(sums).toHaveLength(8);
    for (const sum of sums) {
      const chevron = sum
        .closest('.list-row')!
        .querySelector('.list-row__chevron')!;
      await expect(textRect(sum).right).toBeLessThanOrEqual(
        chevron.getBoundingClientRect().left,
      );
    }
  },
};
export const Photo320LargeTextDark: Story = {
  ...Photo320LargeText,
  globals: { ...narrowRu, ...dark },
};
export const Photo320LargeTextEnglish: Story = {
  ...Photo320LargeText,
  globals: { ...narrowRu, locale: 'en' },
};
/** Sodium: why it is a lower bound; an 80-character name with a 40-character word. */
export const TopSourcesPhoto: Story = {
  ...Photo,
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByRole('button', { name: /^(Sodium|Натрий)/ }),
    );
  },
};
export const TopSourcesPhotoDark: Story = { ...TopSourcesPhoto, globals: dark };
export const TopSourcesPhoto320Russian: Story = {
  ...TopSourcesPhoto,
  globals: narrowRu,
};

/** OCT-946 K: food plus supplements, the split, the UL note, «More from supplements». */
export const WithSupplements: Story = { args: { supplements: SUPPS_DAY } };
export const WithSupplementsDark: Story = { ...WithSupplements, globals: dark };
export const WithSupplementsDesktop: Story = {
  ...WithSupplements,
  globals: desktop,
};

/** OCT-946 L: little food data, supplements alone reach the reference for C and D. */
export const LowWithSupplements: Story = {
  args: { meals: LOW_DAY, supplements: SUPPS_DAY },
};
export const LowWithSupplementsDark: Story = {
  ...LowWithSupplements,
  globals: dark,
};

/** OCT-946 M/N: a supplement among the top sources; the UL note with its basis. */
export const TopSourcesSupplement: Story = {
  args: { supplements: SUPPS_DAY },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByRole('button', { name: /^(Vitamin D|Витамин D)/ }),
    );
  },
};
export const TopSourcesSupplementDark: Story = {
  ...TopSourcesSupplement,
  globals: dark,
};

/** OCT-946 R: an 80-character name, a 40-character word and 5 digits at 320 px. */
export const EdgeSupplements: Story = {
  args: { supplements: SUPPS_EDGE },
  globals: { viewport: { value: 'phone320' } },
};
export const EdgeSupplementsDark: Story = {
  ...EdgeSupplements,
  globals: { ...EdgeSupplements.globals, ...dark },
};
export const EdgeTopSources: Story = {
  ...EdgeSupplements,
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByRole('button', { name: /^(Vitamin C|Витамин C)/ }),
    );
  },
};

const estimate = { idle: 6, online: true, onRun: fn() };

/** OCT-1272: dishes without data under the coverage line; on a day with too little data the card says so itself. */
export const EstimateCard: Story = { args: { estimate } };
export const EstimateCardLow: Story = {
  args: { meals: LOW_DAY, day: '2026-12-03', estimate },
};
export const EstimateCardLowDark: Story = { ...EstimateCardLow, globals: dark };
export const EstimateCardDesktop: Story = {
  ...EstimateCardLow,
  globals: desktop,
};
export const EstimateFailed: Story = {
  args: {
    meals: LOW_DAY,
    estimate: { error: 'ai_unavailable', online: true, onRun: fn() },
  },
};
