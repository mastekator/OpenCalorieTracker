import type { Meta, StoryContext, StoryObj } from '@storybook/react-vite';
import type { AccountSettings, MeResponse } from '@oct/shared';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { ToastProvider } from '../../ui/Toast/Toast';
import { ReportSettingsScreen } from './ReportSettingsScreen';

const user = { id: 38, role: 'user', locale: 'en' } as MeResponse;

// The app takes the language from the settings, so they carry the toolbar's.
const seed =
  (settings: Partial<AccountSettings>) =>
  async ({ globals }: Pick<StoryContext, 'globals'>) => {
    const db = await openUserDb(user.id);
    await db.put(
      'kv',
      {
        units: 'metric',
        locale: globals.locale,
        ...settings,
      } as AccountSettings,
      'settings',
    );
    db.close();
  };

/** OCT-925 §8: what of the user goes into a report. */
const meta = {
  title: 'Settings/Reports',
  component: ReportSettingsScreen,
  decorators: [
    (Story) => (
      <ToastProvider>
        <DataProvider user={user}>
          <div style={{ maxWidth: 'var(--content-max-width)' }}>
            <Story />
          </div>
        </DataProvider>
      </ToastProvider>
    ),
  ],
  beforeEach: seed({ reportWeight: true, reportProfile: true }),
} satisfies Meta<typeof ReportSettingsScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = { theme: 'dark' };
const ru = { locale: 'ru' };
const w320 = { viewport: { value: 'phone320' } };

export const On: Story = {};
export const OnDark: Story = { globals: dark };
export const OnRussian: Story = { globals: ru };
export const OnNarrow: Story = { globals: { ...w320, ...ru } };
export const WeightOff: Story = {
  beforeEach: seed({ reportWeight: false, reportProfile: true }),
};
export const WeightOffDark: Story = { ...WeightOff, globals: dark };
export const WeightOffRussian: Story = { ...WeightOff, globals: ru };
/** OCT-1102: body composition off by itself. */
export const BodyOff: Story = {
  beforeEach: seed({ reportWeight: true, reportBody: false }),
};
export const BodyOffDark: Story = { ...BodyOff, globals: dark };
/** OCT-1339: activity off by itself. */
export const ActivityOff: Story = {
  beforeEach: seed({ reportActivity: false }),
};
export const ActivityOffDark: Story = {
  ...ActivityOff,
  globals: { ...dark, ...ru },
};
/** Weight off: body composition is inert, its own position stays. */
export const WeightOffNarrow: Story = {
  ...WeightOff,
  globals: { ...w320, ...ru },
};
export const WeightOffDesktop: Story = {
  ...WeightOff,
  globals: { viewport: { value: 'desktop' } },
};
