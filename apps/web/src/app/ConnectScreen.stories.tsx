import type { Meta, StoryObj } from '@storybook/react-vite';
import { fireEvent, within } from 'storybook/test';
import { API_VERSION, type ConfigResponse } from '@oct/shared';
import { AuthLayout } from './AuthLayout';
import { ConnectScreen } from './ConnectScreen';

const config: ConfigResponse = {
  version: '0.8.0',
  apiVersion: API_VERSION,
  minClientVersion: '0.1.0',
  publicUrl: null,
  authMethods: ['passkey', 'password'],
  registration: 'invite',
  setupError: null,
  setupRequired: false,
};
// 80 characters, with a 40-character label without breaks.
const LONG_WORD = 'supercalifragilisticexpialidociousnutrit';
const LONG = `https://${LONG_WORD}.homes.example.com:3000/calories`;

type Answer = Awaited<
  ReturnType<Parameters<typeof ConnectScreen>[0]['plugin']['probe']>
>;
const json = (body: unknown): Answer => ({
  status: 200,
  body: JSON.stringify(body),
});

/** A plugin whose probe gives `answer`; `null` never answers (the check in progress). */
const plugin = (answer: Answer | null) => ({
  probe: () =>
    answer ? Promise.resolve(answer) : new Promise<never>(() => {}),
  start: async () => ({ cancelled: true as const }),
  setToken: async () => {},
});

/** Types the address and taps the main button. */
const connect =
  (address: string) =>
  async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    fireEvent.change(await canvas.findByRole('textbox'), {
      target: { value: address },
    });
    fireEvent.submit(canvasElement.querySelector('form')!);
  };

/** A saved address: the screen opens on the sign-in card. */
const saved = (url: string) => () => {
  localStorage.setItem('oct-native-server', url);
  return () => localStorage.removeItem('oct-native-server');
};

/** The app's address and sign-in screens, OCT-164 §1–2. Theme and language: toolbar; Dark stories below. */
const meta = {
  title: 'App/ConnectScreen',
  component: ConnectScreen,
  render: (args) => (
    <AuthLayout>
      <ConnectScreen {...args} />
    </AuthLayout>
  ),
  args: { plugin: plugin(json(config)), onSignedIn: async () => {} },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ConnectScreen>;
export default meta;
type Story = StoryObj<typeof meta>;

const dark = (story: Story): Story => ({
  ...story,
  globals: { theme: 'dark' },
});

export const Empty: Story = {};
export const EmptyDark = dark(Empty);

export const Checking: Story = {
  args: { plugin: plugin(null) },
  play: connect('food.example.com'),
};
export const CheckingDark = dark(Checking);

export const Down: Story = {
  args: { plugin: plugin({ error: 'down' }) },
  play: connect('food.example.com'),
};
export const DownDark = dark(Down);

export const NotOct: Story = {
  args: { plugin: plugin({ status: 200, body: '<html>' }) },
  play: connect('food.example.com'),
};
export const NotOctDark = dark(NotOct);

export const OldServer: Story = {
  args: {
    plugin: plugin(json({ version: '0.6.1', apiVersion: API_VERSION - 1 })),
  },
  play: connect('food.example.com'),
};
export const OldServerDark = dark(OldServer);

export const OldApp: Story = {
  args: { plugin: plugin(json({ ...config, minClientVersion: '99.0.0' })) },
  play: connect('food.example.com'),
};
export const OldAppDark = dark(OldApp);

export const Certificate: Story = {
  args: { plugin: plugin({ error: 'cert' }) },
  play: connect('food.example.com'),
};
export const CertificateDark = dark(Certificate);

export const Offline: Story = {
  args: { plugin: plugin({ error: 'offline' }) },
  play: connect('food.example.com'),
};
export const OfflineDark = dark(Offline);

/** Plain http on the home network: a warning and an explicit «Connect anyway». */
export const LanHttp: Story = { play: connect('http://192.168.1.20:3000') };
export const LanHttpDark = dark(LanHttp);

/** Plain http to a public address is refused before any request. */
export const PublicHttp: Story = { play: connect('http://food.example.com') };
export const PublicHttpDark = dark(PublicHttp);

/** An 80-character address with a 40-character label, with an error under it. */
export const LongAddress: Story = {
  args: { plugin: plugin({ error: 'down' }) },
  play: connect(LONG),
};
export const LongAddressDark = dark(LongAddress);

export const SignIn: Story = { beforeEach: saved('https://food.example.com') };
export const SignInDark = dark(SignIn);

/** The saved session was rejected: the same card, «Sign in again». */
export const SignInExpired: Story = {
  args: { expired: true },
  beforeEach: saved('https://food.example.com'),
};
export const SignInExpiredDark = dark(SignInExpired);

/** The card with the long address: the host wraps, the page never scrolls sideways at 320 px. */
export const SignInLongAddress: Story = { beforeEach: saved(LONG) };
export const SignInLongAddressDark = dark(SignInLongAddress);
