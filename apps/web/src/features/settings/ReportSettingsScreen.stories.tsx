import type { Meta, StoryContext, StoryObj } from '@storybook/react-vite';
import type {
  AccountSettings,
  AiConsentsResponse,
  MeResponse,
} from '@oct/shared';
import { expect, waitFor } from 'storybook/test';
import {
  brokenWords,
  pastWindow,
  largeText,
} from '../../../.storybook/largeText';
import { SessionContext } from '../../app/SessionContext';
import { DataProvider } from '../../data/DataContext';
import { openUserDb } from '../../data/db';
import { ToastProvider } from '../../ui/Toast/Toast';
import { ReportSettingsScreen } from './ReportSettingsScreen';

const user = { id: 38, role: 'user', locale: 'en' } as MeResponse;

// The app takes the language from the settings, so they carry the toolbar's.
// `activity`: the stored answer about sending it to AI; undefined: no AI provider allowed.
const seed =
  (settings: Partial<AccountSettings>, activity?: boolean) =>
  async ({ globals }: Pick<StoryContext, 'globals'>) => {
    localStorage.setItem(
      `oct.aiConsents.${user.id}`,
      JSON.stringify({
        server: {
          providerKey: 'google',
          provider: 'google',
          host: null,
          local: false,
        },
        consents:
          activity === undefined
            ? []
            : [{ providerKey: 'google', grantedAt: 0, activity }],
      } satisfies AiConsentsResponse),
    );
    const db = await openUserDb(user.id);
    await db.put(
      'kv',
      {
        units: 'metric',
        locale: globals.locale,
        theme: globals.theme,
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
      <SessionContext
        value={{
          user,
          refresh: async () => {},
          signedIn: async () => {},
          logout: async () => {},
        }}
      >
        <ToastProvider>
          <DataProvider user={user}>
            <div style={{ maxWidth: 'var(--content-max-width)' }}>
              <Story />
            </div>
          </DataProvider>
        </ToastProvider>
      </SessionContext>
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
/** OCT-1341: «Send activity to AI», the same answer as on the sheet before the report. */
export const SendActivity: Story = { beforeEach: seed({}, true) };
export const SendActivityDark: Story = { ...SendActivity, globals: dark };
export const SendActivityRussian: Story = { ...SendActivity, globals: ru };
export const SendActivityOff: Story = { beforeEach: seed({}, false) };
export const SendActivityOffRussianDark: Story = {
  ...SendActivityOff,
  globals: { ...dark, ...ru },
};
/** «Activity» is off: the choice stays, but does nothing. */
export const SendActivityInert: Story = {
  beforeEach: seed({ reportActivity: false }, true),
};
export const SendActivityInertRussianDark: Story = {
  ...SendActivityInert,
  globals: { ...dark, ...ru },
};
/** 320 px with 150 % text. */
export const SendActivityLargeText: Story = {
  ...SendActivity,
  globals: { ...w320, ...ru },
  decorators: [largeText],
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('[role="switch"]')).toHaveLength(5),
    );
    await expect(pastWindow(canvasElement, '.list *')).toEqual([]);
    for (const label of canvasElement.querySelectorAll('.list-row__label'))
      await expect(brokenWords(label)).toEqual([]);
  },
};
