import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { parseDeepLink } from '../../native/links';
import { renderLoaded } from '../../test-utils';
import { ConnectPhoneCard, connectLink } from './ConnectPhoneCard';

afterEach(cleanup);

const card = (publicUrl: string | null) =>
  renderLoaded(
    <I18nProvider>
      <ConnectPhoneCard publicUrl={publicUrl} />
    </I18nProvider>,
  );

describe('ConnectPhoneCard (OCT-739)', () => {
  it('links to the connect screen with the address the app parses back', () => {
    for (const url of [
      'https://food.example.com',
      'https://example.com/oct?a=1&b=2#x',
      'http://192.168.1.10:3000',
    ])
      expect(parseDeepLink(connectLink(url))).toEqual({
        kind: 'connect',
        url: new URL(url).origin,
      });
  });

  it('draws the QR, the steps and the address', async () => {
    await card('https://food.example.com');
    const qr = await screen.findByRole('img', {
      name: 'QR code with the server address',
    });
    expect(qr.querySelector('path')?.getAttribute('d')).toMatch(/^M\d/);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('https://food.example.com')).toBeTruthy();
  });

  it('without PUBLIC_URL shows the admin hint instead', async () => {
    await card(null);
    await screen.findByText('PUBLIC_URL');
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('listitem')).toBeNull();
  });
});
