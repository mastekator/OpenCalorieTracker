import type { Meta, StoryObj } from '@storybook/react-vite';
import { AddSupplementSheet } from './AddSupplementSheet';

const meta = {
  title: 'Screens/Supplements/AddSupplementSheet',
  component: AddSupplementSheet,
  args: { open: true, onClose: () => {}, onManual: () => {} },
} satisfies Meta<typeof AddSupplementSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

/** No navigator.onLine: «By photo» and the photo zone need a network. */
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

/** 2.2 without AI: no «By photo» row (AC-3.1). */
export const Default: Story = {};
export const Dark: Story = { globals: dark };
export const Desktop: Story = { globals: desktop };
export const Ru: Story = { globals: ru };
/** 2.2 with AI: «By photo» above «Enter manually». */
export const Photo: Story = { args: { photo: true } };
export const PhotoDark: Story = { ...Photo, globals: dark };
export const PhotoRu: Story = { ...Photo, globals: ru };
/** Offline: «By photo» is off with «Needs a network». */
export const PhotoOffline: Story = { ...Photo, beforeEach: offline };
export const PhotoOfflineDark: Story = { ...PhotoOffline, globals: dark };
/** D.2: the desktop photo zone — drop, ⌘V or choose. */
export const PhotoDesktop: Story = { ...Photo, globals: desktop };
export const PhotoDesktopDark: Story = {
  ...Photo,
  globals: { ...desktop, ...dark },
};
export const PhotoDesktopRu: Story = {
  ...Photo,
  globals: { ...desktop, ...ru },
};
export const PhotoDesktopOffline: Story = { ...PhotoOffline, globals: desktop };
/** 2.2 with barcode lookups on: «By barcode» first. */
export const Barcode: Story = { args: { photo: true, barcode: 'on' } };
export const BarcodeDark: Story = { ...Barcode, globals: dark };
export const BarcodeRu: Story = { ...Barcode, globals: ru };
/** Offline: «By barcode» is off with «Needs a network» (AC-3.4). */
export const BarcodeOffline: Story = { ...Barcode, beforeEach: offline };
export const BarcodeOfflineDark: Story = { ...BarcodeOffline, globals: dark };
/** D.2: on desktop the digits field sits in the dialog itself. */
export const BarcodeDesktop: Story = { ...Barcode, globals: desktop };
export const BarcodeDesktopDark: Story = {
  ...Barcode,
  globals: { ...desktop, ...dark },
};
export const BarcodeDesktopRu: Story = {
  ...Barcode,
  globals: { ...desktop, ...ru },
};
