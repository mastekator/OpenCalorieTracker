import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { largerText, trackerLines } from '../../.storybook/largeText';
import type {
  ConfigResponse,
  InviteCheckResponse,
  MeResponse,
} from '@oct/shared';
import { AuthLayout } from './AuthLayout';
import { RegisterScreen } from './RegisterScreen';

const config: ConfigResponse = {
  version: '0.1.0',
  apiVersion: 1,
  minClientVersion: '0.8.0',
  publicUrl: 'https://food.example.com',
  authMethods: ['passkey', 'password'],
  registration: 'invite',
  setupError: null,
  setupRequired: false,
};
const SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile/15E148 Safari/604.1';
const TELEGRAM = 'Mozilla/5.0 (iPhone) Mobile/15E148 Telegram-iOS';
const valid: InviteCheckResponse = {
  kind: 'invite',
  email: 'anna@example.com',
  status: 'valid',
};
const oleg: MeResponse = {
  id: 2,
  email: 'oleg@example.com',
  name: 'Oleg',
  role: 'user',
  locale: 'en',
  theme: 'system',
  units: 'metric',
  normDisclaimerHidden: false,
  passwordFromConfig: false,
  methods: ['password'],
  enabledMethods: ['password'],
};

type Args = Parameters<typeof RegisterScreen>[0] & {
  /** What POST /api/auth/invites/check answers in this story. */
  check?: InviteCheckResponse;
};

/** Invite, recovery and new account, OCT-13 §6 (mockups 2.1–2.7). Theme and language: toolbar. */
const meta = {
  title: 'App/RegisterScreen',
  component: RegisterScreen,
  render: (args) => (
    <AuthLayout>
      <RegisterScreen {...args} />
    </AuthLayout>
  ),
  // The link check is the only request before a submit; answer it from the story.
  beforeEach: ({ args }) => {
    const original = window.fetch;
    window.fetch = async () => Response.json(args.check ?? valid);
    return () => {
      window.fetch = original;
    };
  },
  args: {
    kind: 'invite',
    config,
    token: 'story',
    user: null,
    userAgent: SAFARI,
    href: 'https://food.example.com/invite#story',
    onSignedIn: async () => {},
    onSignOut: async () => {},
  },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<typeof meta>;

const desktop = { viewport: { value: 'desktop' } };

/** 2.1 Invite: passkey by default. */
export const Invite: Story = {};
export const InviteDark: Story = { globals: { theme: 'dark' } };
export const InviteDesktop: Story = { globals: desktop };
/** 2.2 Password only: rules and repeat. */
export const InvitePassword: Story = {
  args: { config: { ...config, authMethods: ['password'] } },
};
export const InvitePasswordDark: Story = {
  ...InvitePassword,
  globals: { theme: 'dark' },
};
/** 2.3 A messenger’s built-in browser: banner, copy, password selected. */
export const InAppBrowser: Story = { args: { userAgent: TELEGRAM } };
export const InAppBrowserDark: Story = {
  ...InAppBrowser,
  globals: { theme: 'dark' },
};
/** 2.3 on Android: no browser named in the title. */
export const InAppBrowserAndroid: Story = {
  args: { userAgent: 'Mozilla/5.0 (Linux; Android 14; wv) Telegram-Android' },
};
/** 2.3 with password sign-in off: only the banner and the copy button. */
export const InAppBrowserPasskeyOnly: Story = {
  args: {
    userAgent: TELEGRAM,
    config: { ...config, authMethods: ['passkey'] },
  },
};
/** 2.4 Invalid link, one per reason. */
export const LinkExpired: Story = {
  args: { check: { kind: 'invite', email: null, status: 'expired' } },
};
export const LinkExpiredDark: Story = {
  ...LinkExpired,
  globals: { theme: 'dark' },
};
export const LinkUsed: Story = {
  args: { check: { kind: 'invite', email: null, status: 'used' } },
};
export const LinkInvalid: Story = {
  args: { check: { kind: null, email: null, status: 'invalid' } },
};
export const RecoveryLinkExpired: Story = {
  args: {
    kind: 'recovery',
    check: { kind: 'recovery', email: null, status: 'expired' },
  },
};
/** 2.5 Someone is already signed in on this device. */
export const SignedIn: Story = { args: { user: oleg } };
export const SignedInDark: Story = {
  ...SignedIn,
  globals: { theme: 'dark' },
};
/** 2.6 Recovery: no name, «New passkey | New password». */
export const Recovery: Story = {
  args: { kind: 'recovery', check: { ...valid, kind: 'recovery' } },
};
export const RecoveryDark: Story = {
  ...Recovery,
  globals: { theme: 'dark' },
};
/** 2.6 with a password: the button saves it, no new account (OCT-1528). */
export const RecoveryPassword: Story = {
  args: {
    ...Recovery.args,
    config: { ...config, authMethods: ['password'] },
  },
};
export const RecoveryPasswordDark: Story = {
  ...RecoveryPassword,
  globals: { theme: 'dark' },
};
/** 2.7 Open registration: the email is typed. */
export const OpenRegistration: Story = {
  args: { kind: 'open', token: undefined },
};
export const OpenRegistrationDark: Story = {
  ...OpenRegistration,
  globals: { theme: 'dark' },
};
export const OpenRegistrationDesktop: Story = {
  ...OpenRegistration,
  globals: desktop,
};

/** Every element of the screen ends inside the window (OCT-1180). */
const fitsWindow: Story['play'] = async ({ canvasElement }) => {
  await waitFor(() =>
    expect(canvasElement.querySelector('form')).not.toBeNull(),
  );
  for (const el of canvasElement.querySelectorAll('.login *'))
    await expect(el.getBoundingClientRect().right).toBeLessThanOrEqual(
      innerWidth + 0.5,
    );
  await expect(document.documentElement.scrollWidth).toBe(innerWidth);
  if (
    canvasElement
      .querySelector('.register__title')!
      .textContent!.includes('Tracker')
  )
    await expect(trackerLines(canvasElement, '.register__title')).toBe(1);
};
const narrow = { viewport: { value: 'phone320' } };
/** 2.1 at 320 px with text at 175 %: the title and lead wrap (OCT-1180). */
export const Invite320LargeText: Story = {
  globals: narrow,
  decorators: [largerText],
  play: fitsWindow,
};
export const Invite320LargeTextRussian: Story = {
  ...Invite320LargeText,
  globals: { ...narrow, locale: 'ru' },
};
/** 2.6 at 320 px with text at 175 %. */
export const Recovery320LargeText: Story = {
  ...Invite320LargeText,
  args: Recovery.args,
};
export const Recovery320LargeTextRussian: Story = {
  ...Recovery320LargeText,
  globals: { ...narrow, locale: 'ru' },
};
export const RecoveryPassword320LargeText: Story = {
  ...Invite320LargeText,
  args: RecoveryPassword.args,
};
export const RecoveryPassword320LargeTextRussian: Story = {
  ...RecoveryPassword320LargeText,
  globals: { ...narrow, locale: 'ru' },
};
