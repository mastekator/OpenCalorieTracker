import { useLayoutEffect, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, waitFor, within } from 'storybook/test';
import type { MeResponse, Supplement } from '@oct/shared';
import {
  checkSegments,
  largerText,
  largestText,
} from '../../../.storybook/largeText';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { ToastProvider } from '../../ui/Toast/Toast';
import { EDGE, LONG_NAME, MULTI } from './fixtures';
import { SupplementForm } from './SupplementForm';

const user = { id: 33, role: 'user', locale: 'en' } as MeResponse;
const omega: Supplement = {
  id: 1,
  name: 'Omega-3 Solgar',
  doseAmount: 1,
  doseUnit: 'capsule',
  timesPerDay: 2,
  note: 'after meals',
  barcode: null,
  position: 0,
  activeFrom: '2026-11-01',
  stoppedOn: null,
  rev: 1,
};

/** Puts `list` into the local copy; `online = false` fakes no network. */
const seed =
  (list: Supplement[], online = true) =>
  async () => {
    const db = await openUserDb(user.id);
    await db.clear('supplements');
    for (const s of list) await db.put('supplements', s);
    db.close();
    if (online) return;
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });
    return () => void delete (navigator as { onLine?: boolean }).onLine;
  };

const meta = {
  title: 'Screens/Supplements/SupplementForm',
  component: SupplementForm,
  decorators: [
    (Story) => (
      <ToastProvider>
        <DataProvider user={user}>
          <Story />
        </DataProvider>
      </ToastProvider>
    ),
  ],
  args: { onClose: () => {} },
  beforeEach: seed([]),
} satisfies Meta<typeof SupplementForm>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };
const ru = { locale: 'ru' };
const narrow = { viewport: { value: 'phone320' } };
const body = () => within(document.body);
const save = async () =>
  fireEvent.click(
    await body().findByRole('button', { name: /^(Save|Сохранить)$/ }),
  );

/** 2.3: a new supplement, name in focus, once a day. */
export const New: Story = {};
export const NewDark: Story = { globals: dark };
export const NewDesktop: Story = { globals: desktop };
export const NewRu: Story = { globals: ru };
/** 2.5: «Save» without a name — the field is marked, the amount stays. */
export const NameError: Story = {
  play: async () => {
    fireEvent.change(await body().findByPlaceholderText(/Amount|Сколько/), {
      target: { value: '1' },
    });
    await save();
  },
};
export const NameErrorDark: Story = { ...NameError, globals: dark };
/** 2.4: edit, with «Stopped taking» and «Delete». */
export const Edit: Story = {
  args: { supplement: omega },
  beforeEach: seed([omega]),
};
export const EditDark: Story = { ...Edit, globals: dark };
export const EditDesktop: Story = { ...Edit, globals: desktop };
export const EditRu: Story = { ...Edit, globals: ru };
/** 2.5: «Delete» asks first. */
export const DeleteConfirm: Story = {
  ...Edit,
  play: async () => {
    fireEvent.click(await body().findByText(/^(Delete|Удалить)$/));
  },
};
export const DeleteConfirmDark: Story = { ...DeleteConfirm, globals: dark };
/** 2.7: the 31st supplement — the limit alert, no request. */
export const Limit: Story = {
  beforeEach: seed(
    Array.from({ length: 30 }, (_, i) => ({
      ...omega,
      id: i + 1,
      position: i,
    })),
  ),
  play: async () => {
    fireEvent.change(await body().findByPlaceholderText(/Vitamin D3/), {
      target: { value: 'Zinc' },
    });
    await new Promise((r) => setTimeout(r, 100)); // the local list loads
    await save();
  },
};
export const LimitDark: Story = { ...Limit, globals: dark };
/** 2.6: offline — «Save» and the actions off, the bar says why. */
export const Offline: Story = {
  args: { supplement: omega },
  beforeEach: seed([omega], false),
};
export const OfflineDark: Story = { ...Offline, globals: dark };
/** 4.3: filled from the label — «From the label — please check». */
export const FromLabel: Story = {
  args: {
    draft: {
      mode: 'label',
      name: 'Vitamin D3',
      doseAmount: 2000,
      doseUnit: 'iu',
    },
  },
};
export const FromLabelDark: Story = { ...FromLabel, globals: dark };
export const FromLabelRu: Story = { ...FromLabel, globals: ru };
/** 4.5: «Fix» a guess — warning frames until each field is edited. */
export const FixGuess: Story = {
  args: {
    draft: {
      mode: 'guess',
      name: 'Vitamin D3 2000 IU',
      doseAmount: 2000,
      doseUnit: 'iu',
    },
  },
};
export const FixGuessDark: Story = { ...FixGuess, globals: dark };
export const FixGuessDesktop: Story = { ...FixGuess, globals: desktop };
/** 4.6: no dose on the bottle — the dose field says so. */
export const NoDose: Story = {
  args: {
    draft: {
      mode: 'label',
      name: 'Magnesium B6',
      doseAmount: null,
      doseUnit: null,
    },
  },
};
export const NoDoseDark: Story = { ...NoDose, globals: dark };
/** 4.8: the AI failed — the reason over an empty form. */
export const AiError: Story = {
  args: { draft: { mode: 'error', error: 'ai_unavailable' } },
};
export const AiErrorDark: Story = { ...AiError, globals: dark };
export const AiErrorRu: Story = { ...AiError, globals: ru };

/** 3.3: found by barcode, no dose in the database — «Dose from a label photo» with AI. */
export const FromBarcode: Story = {
  args: {
    photo: true,
    draft: {
      mode: 'barcode',
      name: 'Solgar Vitamin D3 2000 IU',
      doseAmount: null,
      doseUnit: null,
    },
  },
};
export const FromBarcodeDark: Story = { ...FromBarcode, globals: dark };
export const FromBarcodeRu: Story = { ...FromBarcode, globals: ru };
/** OCT-931: name by barcode, doses from the label. */
export const FromBoth: Story = {
  args: {
    photo: true,
    draft: {
      mode: 'both',
      name: 'Solgar Vitamin D3 2000 IU',
      doseAmount: 2000,
      doseUnit: 'iu',
    },
  },
};
export const FromBothDark: Story = { ...FromBoth, globals: dark };
export const FromBothRu: Story = { ...FromBoth, globals: ru };
/** OCT-931: from the label, the barcode was read but is not in the database. */
export const FromLabelNoBarcode: Story = {
  args: {
    photo: true,
    draft: {
      mode: 'label',
      noBarcode: true,
      name: 'Vitamin D3 2000 IU',
      doseAmount: 2000,
      doseUnit: 'iu',
    },
  },
};
export const FromLabelNoBarcodeDark: Story = {
  ...FromLabelNoBarcode,
  globals: dark,
};
export const FromLabelNoBarcodeRu: Story = {
  ...FromLabelNoBarcode,
  globals: ru,
};

/** OCT-1041: the barcode read from the photo is a field of the form; it can be edited or cleared. */
export const WithBarcode: Story = {
  args: {
    draft: {
      mode: 'barcode',
      name: 'Solgar Vitamin D3 2000 IU',
      barcode: '4006381333931',
    },
  },
};
export const WithBarcodeDark: Story = { ...WithBarcode, globals: dark };
export const WithBarcodeRu: Story = { ...WithBarcode, globals: ru };
/** Edge data: 40 digits without spaces on 320 px — the input scrolls inside, the sheet does not. */
export const LongBarcodeNarrow: Story = {
  args: {
    draft: { mode: 'code', barcode: '1234567890'.repeat(4) },
  },
  globals: narrow,
  play: async () => void (await save()),
};
export const LongBarcodeNarrowDark: Story = {
  ...LongBarcodeNarrow,
  globals: { ...narrow, ...dark },
};

/** Root font at 150 %, as with large text in the browser; reset on leaving the story. */
function LargeText({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = '150%';
    return () => {
      root.style.fontSize = '';
    };
  }, []);
  return children;
}

/** OCT-1046: 320 px, 150 % text, «As needed» picked — it wraps, the page does not scroll sideways. */
/** Edge data: an 80-character name and a 40-character word without spaces. */
const longOmega: Supplement = {
  ...omega,
  timesPerDay: null,
  name: 'Omega-3 fish oil triple strength with vitamin E and lemon flavor, softgel 1000mg',
  note: 'Takewithbreakfastorlunchbutneverondinner',
};

export const LargeTextNarrow: Story = {
  args: { supplement: longOmega },
  beforeEach: seed([longOmega]),
  globals: narrow,
  decorators: [(Story) => <LargeText>{Story()}</LargeText>],
  play: async () => {
    const option = await body().findByRole('radio', {
      name: /As needed|По необходимости/,
    });
    await waitFor(() => {
      expect(document.documentElement.scrollWidth).toBe(window.innerWidth);
      // The sheet clips its overflow, so the page alone would not show it.
      const group = option.closest<HTMLElement>('[role="radiogroup"]')!;
      expect(group.scrollWidth).toBeLessThanOrEqual(group.clientWidth);
      expect(group.getBoundingClientRect().right).toBeLessThanOrEqual(
        window.innerWidth,
      );
    });
  },
};
export const LargeTextNarrowDark: Story = {
  ...LargeTextNarrow,
  globals: { ...narrow, ...dark },
};
export const LargeTextNarrowRu: Story = {
  ...LargeTextNarrow,
  globals: { ...narrow, ...ru },
};
export const LargeTextNarrowRuDark: Story = {
  ...LargeTextNarrow,
  globals: { ...narrow, ...ru, ...dark },
};

/** «As needed» stays whole at 175 and 200 % (OCT-1482). */
const timesLarge = (size: typeof largerText, locale: object): Story => ({
  ...LargeTextNarrow,
  globals: { ...narrow, ...locale },
  decorators: [size],
  play: async () => {
    await body().findByRole('radio', { name: /As needed|По необходимости/ });
    await checkSegments(document.body);
  },
});
export const Times320LargerText = timesLarge(largerText, { locale: 'en' });
export const Times320LargestText = timesLarge(largestText, { locale: 'en' });
export const Times320LargerTextRu = timesLarge(largerText, ru);
export const Times320LargestTextRu = timesLarge(largestText, ru);

/** OCT-946 B: the composition right after the dose, per one capsule. */
const multi = { ...omega, name: 'Multivitamin Daily', composition: MULTI };
export const WithComposition: Story = {
  args: { supplement: multi },
  beforeEach: seed([multi]),
};
export const WithCompositionDark: Story = {
  ...WithComposition,
  globals: dark,
};
export const WithCompositionRu: Story = { ...WithComposition, globals: ru };

/** OCT-946 Q: long names in the composition at 320 px. */
const edge = { ...omega, composition: EDGE };
export const WithCompositionNarrow: Story = {
  args: { supplement: edge },
  beforeEach: seed([edge]),
  globals: narrow,
};
export const WithCompositionNarrowDark: Story = {
  ...WithCompositionNarrow,
  globals: { ...narrow, ...dark },
};

/** OCT-946 J: a 25-line label after the photo — edit, remove, add; dropped rows in a note (OCT-965). */
export const FromLabelComposition: Story = {
  args: {
    draft: {
      mode: 'label',
      name: 'Multivitamin Daily',
      doseAmount: 1,
      doseUnit: 'tablet',
      composition: MULTI,
      compositionSource: 'label',
      dropped: [
        { name: 'Beta-carotene', reason: 'percent_only' },
        { name: 'Vitamin B12 50 000 µg', reason: 'too_high' },
        { name: 'Inositol 5 IU', reason: 'unit' },
        { name: 'Zinc', reason: 'duplicate' },
      ],
      truncated: true,
    },
  },
};
export const FromLabelCompositionDark: Story = {
  ...FromLabelComposition,
  globals: dark,
};
export const FromLabelCompositionRu: Story = {
  ...FromLabelComposition,
  globals: ru,
};
/** Edge data on 320 px: an 80-char name, a 40-char word, a dropped row with both. */
export const FromLabelCompositionNarrow: Story = {
  args: {
    draft: {
      mode: 'label',
      name: LONG_NAME,
      doseAmount: 1,
      doseUnit: 'tablet',
      composition: [...MULTI, ...EDGE].slice(-25),
      compositionSource: 'both',
      dropped: [
        { name: LONG_NAME, reason: 'percent_only' },
        {
          name: 'Pyrroloquinolinequinonedisodiumsaltblend 9000 g',
          reason: 'too_high',
        },
      ],
      truncated: true,
    },
  },
  globals: narrow,
};
export const FromLabelCompositionNarrowDark: Story = {
  ...FromLabelCompositionNarrow,
  globals: { ...narrow, ...dark },
};
export const FromLabelCompositionNarrowRu: Story = {
  ...FromLabelCompositionNarrow,
  globals: { ...narrow, ...ru },
};

/** ADR-0060 §7: the composition from the base by barcode only. */
export const FromBaseComposition: Story = {
  args: {
    draft: {
      mode: 'barcode',
      name: 'Multivitamin Daily',
      doseAmount: 1,
      doseUnit: 'tablet',
      composition: MULTI.slice(0, 6),
      compositionSource: 'base',
    },
  },
};
export const FromBaseCompositionDark: Story = {
  ...FromBaseComposition,
  globals: dark,
};
export const FromBaseCompositionRu: Story = {
  ...FromBaseComposition,
  globals: ru,
};
/** ADR-0060 §7: the label's composition completed from the base. */
export const FromBothComposition: Story = {
  args: {
    draft: {
      mode: 'both',
      name: 'Multivitamin Daily',
      doseAmount: 1,
      doseUnit: 'tablet',
      composition: MULTI,
      compositionSource: 'both',
    },
  },
};
export const FromBothCompositionDark: Story = {
  ...FromBothComposition,
  globals: dark,
};
export const FromBothCompositionRu: Story = {
  ...FromBothComposition,
  globals: ru,
};
export const FromBothCompositionRuDark: Story = {
  ...FromBothComposition,
  globals: { ...ru, ...dark },
};
