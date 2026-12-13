import type { Meta, StoryObj } from '@storybook/react-vite';
import { AddSupplementSheet } from './AddSupplementSheet';

const meta = {
  title: 'Screens/Supplements/AddSupplementSheet',
  component: AddSupplementSheet,
  args: { open: true, onClose: () => {}, onManual: () => {} },
} satisfies Meta<typeof AddSupplementSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

/** No navigator.onLine: «Take a photo» and the photo zone need a network. */
const offline = () => {
  Object.defineProperty(navigator, 'onLine', {
    configurable: true,
    get: () => false,
  });
  return () => void delete (navigator as { onLine?: boolean }).onLine;
};

const dark = { theme: 'dark' };
const desktop = { viewport: { value: 'desktop' } };
const ru = { locale: 'ru' };

/** Neither AI nor barcode lookups: only «Enter manually». */
export const Default: Story = {};
export const Dark: Story = { globals: dark };
export const Ru: Story = { globals: ru };
/** OCT-929: AI and barcode lookups — one «Take a photo» row for the barcode and the label. */
export const Snap: Story = { args: { photo: true, barcode: 'on' } };
export const SnapDark: Story = { ...Snap, globals: dark };
export const SnapRu: Story = { ...Snap, globals: ru };
/** No AI: the photo only looks the barcode up. */
export const SnapBarcode: Story = { args: { barcode: 'on' } };
export const SnapBarcodeDark: Story = { ...SnapBarcode, globals: dark };
export const SnapBarcodeRu: Story = { ...SnapBarcode, globals: ru };
/** AI only (lookups off by the admin or declined): the label subtitle. */
export const SnapLabel: Story = { args: { photo: true } };
export const SnapLabelDark: Story = { ...SnapLabel, globals: dark };
/** Offline: the row is off with «Needs a network». */
export const SnapOffline: Story = { ...Snap, beforeEach: offline };
export const SnapOfflineDark: Story = { ...SnapOffline, globals: dark };
/** D.2 and OCT-929: the desktop photo zone, the quiet «Enter barcode digits» under it. */
export const SnapDesktop: Story = { ...Snap, globals: desktop };
export const SnapDesktopDark: Story = {
  ...Snap,
  globals: { ...desktop, ...dark },
};
export const SnapDesktopRu: Story = {
  ...Snap,
  globals: { ...desktop, ...ru },
};
export const SnapDesktopOffline: Story = { ...SnapOffline, globals: desktop };
