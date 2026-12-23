import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { PackageMicrosForm } from '../../ui/PackageMicrosForm/PackageMicrosForm';
import { usePackRead } from './usePackRead';

// jsdom has no canvas: the photo goes as is.
vi.mock('../meals/prepareImage', async (original) => ({
  ...(await original<typeof import('../meals/prepareImage')>()),
  prepareImage: async (file: Blob) => file,
}));

beforeEach(() => localStorage.setItem(LOCALE_STORAGE_KEY, 'en'));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const onSave = vi.fn();
function Form() {
  return (
    <PackageMicrosForm
      product="Yogurt"
      unit="g"
      grams={100}
      read={usePackRead()}
      onSave={onSave}
      onBack={() => {}}
    />
  );
}

it.each([
  ['server', 'The AI provider’s limit is reached. Try later'],
  ['own_key', 'Your key’s limit is used up'],
] as const)(
  'the AI limit (%s): says so, typed values stay and are saved',
  async (aiSource, text) => {
    let code = 'ai_quota_exceeded';
    vi.stubGlobal('fetch', async (path: string) =>
      path === '/api/photos'
        ? Response.json({ photoId: 'p1' })
        : Response.json(
            { error: { code, details: { aiSource } } },
            { status: 429 },
          ),
    );
    render(
      <I18nProvider>
        <Form />
      </I18nProvider>,
    );
    fireEvent.change(
      await screen.findByRole('textbox', { name: /^Vitamin C/ }),
      {
        target: { value: '12' },
      },
    );
    const shoot = () =>
      fireEvent.change(screen.getByTestId('pack-photo'), {
        target: { files: [new File(['x'], 'table.jpg')] },
      });
    shoot();
    await screen.findByText(text);
    screen.getByText(/enter the values by hand/);
    expect(document.activeElement).toBe(screen.getAllByRole('textbox')[0]);
    // Another reason next time: the limit is not blamed again.
    code = 'ai_unavailable';
    shoot();
    await waitFor(() => expect(screen.queryByText(text)).toBeNull());
    await screen.findByText(/enter the values by hand/);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenLastCalledWith({ vitCMg: 12 });
  },
);
