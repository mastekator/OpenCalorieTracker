import type { Meta, StoryObj } from '@storybook/react-vite';
import { fireEvent, within } from 'storybook/test';
import type { ConfigResponse } from '@oct/shared';
import { AuthLayout } from './AuthLayout';
import { LoginScreen } from './LoginScreen';

const ORIGIN = 'https://food.example.com';
const config: ConfigResponse = {
  version: '0.1.0',
  apiVersion: 1,
  minClientVersion: '0.8.0',
  publicUrl: ORIGIN,
  authMethods: ['passkey', 'password'],
  registration: 'invite',
  setupError: null,
  setupRequired: false,
};

/** Sign-in, OCT-13 §5 (mockups 1.1–1.9). Theme and language: toolbar; Dark and Desktop stories below. */
const meta = {
  title: 'App/LoginScreen',
  component: LoginScreen,
  render: (args) => (
    <AuthLayout offlineBar>
      <LoginScreen {...args} />
    </AuthLayout>
  ),
  args: { config, origin: ORIGIN, onSignedIn: async () => {} },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof LoginScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

const desktop = { viewport: { value: 'desktop' } };
const withConfig = (patch: Partial<ConfigResponse>) => ({
  config: { ...config, ...patch },
});

/** 1.1 Passkey and password (the default). */
export const Default: Story = {};
export const Dark: Story = { globals: { theme: 'dark' } };
export const Desktop: Story = { globals: desktop };
export const DesktopDark: Story = { globals: { ...desktop, theme: 'dark' } };
/** 1.6 Password only. */
export const PasswordOnly: Story = {
  args: withConfig({ authMethods: ['password'] }),
};
/** 1.5 Passkey only: the button at the bottom, «Lost access?». */
export const PasskeyOnly: Story = {
  args: withConfig({ authMethods: ['passkey'] }),
};
export const OpenRegistration: Story = {
  args: withConfig({ registration: 'open' }),
};
/** /native-login without a valid challenge: the app's sign-in link is broken (ADR-0048 §3). */
export const NativeInvalidLink: Story = { args: { nativeChallenge: '' } };
export const NativeInvalidLinkDark: Story = {
  args: { nativeChallenge: '' },
  globals: { theme: 'dark' },
};
/** /native-login for the app: sign-in only, no «Create account». */
export const NativeSignIn: Story = {
  args: {
    ...withConfig({ registration: 'open' }),
    nativeChallenge: 'c'.repeat(43),
    openApp: () => {},
  },
};
/** After a native sign-in: the link back for browsers that block the automatic jump. */
export const NativeDone: Story = {
  args: {
    ...withConfig({ authMethods: ['password'] }),
    nativeChallenge: 'c'.repeat(43),
    openApp: () => {},
  },
  beforeEach: () => {
    const original = window.fetch;
    window.fetch = async () => Response.json({ code: 'c'.repeat(43) });
    return () => {
      window.fetch = original;
    };
  },
  play: async ({ canvasElement }) => {
    // Any locale: wait for the form by role, fill it by position.
    await within(canvasElement).findAllByRole('button');
    const [email, password] = canvasElement.querySelectorAll('input');
    fireEvent.change(email!, { target: { value: 'anna@example.com' } });
    fireEvent.change(password!, { target: { value: 'Correct-horse-9' } });
    fireEvent.submit(canvasElement.querySelector('form')!);
    await within(canvasElement).findByRole('link');
  },
};
export const NativeDoneDark: Story = {
  ...NativeDone,
  globals: { theme: 'dark' },
};
/** 1.6 Back after the session expired. */
export const SessionExpired: Story = { args: { notice: { kind: 'expired' } } };
/** OCT-1019 §2: on the way to an assistant's consent page. */
export const OauthNotice: Story = { args: { notice: { kind: 'oauth' } } };
export const OauthNoticeDark: Story = {
  args: { notice: { kind: 'oauth' } },
  globals: { theme: 'dark' },
};
/** 3.7 Session expired with offline entries still queued on this device. */
export const SessionExpiredQueued: Story = {
  args: { notice: { kind: 'expired' }, queued: 3 },
};
export const SessionExpiredQueuedDark: Story = {
  args: { notice: { kind: 'expired' }, queued: 3 },
  globals: { theme: 'dark' },
};
/** 1.2 Wrong email or password. */
export const WrongPassword: Story = {
  args: {
    notice: { kind: 'error', code: 'invalid_credentials', password: true },
  },
};
/** 1.3 Too many attempts: fields locked, passkey still works. */
export const Timeout: Story = {
  args: { notice: { kind: 'timeout', until: Date.now() + 14 * 60_000 } },
};
/** 1.4 Device or network blocked: password form hidden. */
export const Blocked: Story = { args: { notice: { kind: 'blocked' } } };
/** 1.3 and 1.4 with passkey off: no «Passkey still works». */
export const TimeoutPasswordOnly: Story = {
  args: {
    ...withConfig({ authMethods: ['password'] }),
    notice: { kind: 'timeout', until: Date.now() + 14 * 60_000 },
  },
};
export const BlockedPasswordOnly: Story = {
  args: {
    ...withConfig({ authMethods: ['password'] }),
    notice: { kind: 'blocked' },
  },
};
/** 1.5 The browser has no WebAuthn. */
export const NoPasskey: Story = { args: { notice: { kind: 'no_passkey' } } };
export const NoPasskeyPasskeyOnly: Story = {
  args: {
    ...withConfig({ authMethods: ['passkey'] }),
    notice: { kind: 'no_passkey' },
  },
};
/** 1.5 The server doesn't know this passkey any more. */
export const PasskeyRevoked: Story = { args: { notice: { kind: 'revoked' } } };
/** 1.8 Opened at another address than PUBLIC_URL. */
export const WrongOrigin: Story = {
  args: { origin: 'http://192.168.1.5:3000' },
};
export const WrongOriginDark: Story = {
  args: { origin: 'http://192.168.1.5:3000' },
  globals: { theme: 'dark' },
};
/** 1.8 Installation isn't set up: one story per reason (OCT-231). */
export const SetupError: Story = {
  args: withConfig({ setupError: 'admin_missing' }),
};
export const SetupErrorDataDir: Story = {
  args: withConfig({ setupError: 'data_dir_not_writable' }),
};
export const SetupErrorDataDirDark: Story = {
  args: withConfig({ setupError: 'data_dir_not_writable' }),
  globals: { theme: 'dark' },
};
export const SetupErrorPublicUrl: Story = {
  args: withConfig({ setupError: 'public_url_invalid' }),
};
export const SetupErrorEmailInvalid: Story = {
  args: withConfig({ setupError: 'admin_email_invalid' }),
};
export const SetupErrorPasswordMissing: Story = {
  args: withConfig({ setupError: 'admin_password_missing' }),
};
export const SetupErrorPasswordInvalid: Story = {
  args: withConfig({ setupError: 'admin_password_invalid' }),
};
export const SetupErrorPasswordInvalidDark: Story = {
  args: withConfig({ setupError: 'admin_password_invalid' }),
  globals: { theme: 'dark' },
};
/** 1.9 Offline: bar on top, buttons disabled, fields usable, a footnote under «Sign in». */
export const Offline: Story = {
  beforeEach: () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });
    return () => {
      delete (navigator as { onLine?: boolean }).onLine;
    };
  },
};
export const OfflineDark: Story = { ...Offline, globals: { theme: 'dark' } };
export const OfflineDesktop: Story = { ...Offline, globals: desktop };
