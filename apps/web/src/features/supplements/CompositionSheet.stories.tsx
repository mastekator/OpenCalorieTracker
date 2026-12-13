import type { Meta, StoryObj } from '@storybook/react-vite';
import { fireEvent, within } from 'storybook/test';
import { EDGE, MULTI } from './fixtures';
import { CompositionSheet } from './CompositionSheet';

const meta = {
  title: 'Screens/Supplements/CompositionSheet',
  component: CompositionSheet,
  args: { rows: [], index: null, onDone: () => {}, onClose: () => {} },
} satisfies Meta<typeof CompositionSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const narrow = { viewport: { value: 'phone320' } };
const body = () => within(document.body);
const search = (value: string) => async () =>
  void fireEvent.change(await body().findByRole('searchbox'), {
    target: { value },
  });
const done = async () =>
  void fireEvent.click(
    await body().findByRole('button', { name: /^(Done|Готово)$/ }),
  );

/** C: the whole list, 27 substances. */
export const Search: Story = {};
export const SearchDark: Story = { globals: dark };
export const SearchRu: Story = { globals: ru };

/** D: found by a synonym. */
export const Found: Story = { play: search('d3') };
export const FoundDark: Story = { ...Found, globals: dark };
export const FoundRu: Story = { play: search('фолиевая'), globals: ru };

/** E: not in the list, offer a custom one. */
export const NotFound: Story = { play: search('ashwagandha') };
export const NotFoundDark: Story = { ...NotFound, globals: dark };

/** F: vitamin D in IU, converted to µg under the field. */
export const VitaminDIu: Story = { args: { rows: MULTI, index: 2 } };
export const VitaminDIuDark: Story = { ...VitaminDIu, globals: dark };
export const VitaminDIuRu: Story = { ...VitaminDIu, globals: ru };

/** G: vitamin E in IU is not added up. */
export const VitaminEIu: Story = { args: { rows: MULTI, index: 3 } };
export const VitaminEIuDark: Story = { ...VitaminEIu, globals: dark };

/** H: above the per-serving limit, the error is at the field. */
export const TooMuch: Story = {
  args: {
    rows: [{ key: 'vitDMcg', amount: 20000, unit: 'mcg' }],
    index: 0,
  },
  play: done,
};
export const TooMuchDark: Story = { ...TooMuch, globals: dark };
export const TooMuchRu: Story = { ...TooMuch, globals: ru };

/** I: a custom ingredient. */
export const Custom: Story = {
  args: {
    rows: [{ name: 'Ashwagandha (root extract)', amount: 600, unit: 'mg' }],
    index: 0,
  },
};
export const CustomDark: Story = { ...Custom, globals: dark };

/** Q: an 80-char name and a 40-char word at 320 px. */
export const EdgeNarrow: Story = {
  args: { rows: EDGE, index: 0 },
  globals: narrow,
};
export const EdgeWordNarrow: Story = {
  // The search step: the word typed in, as the play does.
  args: { rows: EDGE, index: null },
  globals: narrow,
  play: search('Pyrroloquinolinequinonedisodiumsaltblend'),
};
export const EdgeNarrowDark: Story = {
  ...EdgeNarrow,
  globals: { ...narrow, ...dark },
};
