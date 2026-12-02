import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { Drink, DrinkInput } from '@oct/shared';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { CustomDrinkSheet } from './CustomDrinkSheet';

vi.mock('../meals/prepareImage', async (original) => ({
  ...(await original<typeof import('../meals/prepareImage')>()),
  prepareImage: async (file: File) => file,
}));

const LATTE: Drink = {
  id: 3,
  name: 'Latte',
  illustration: 'coffee',
  kcal: 55,
  proteinG: 2.7,
  fatG: 3,
  carbsG: 4.1,
  countsWater: true,
  photoId: 'old.jpg',
  defaultMl: 300,
  deleted: false,
};

function sheet(props: { drink?: Drink; online?: boolean } = {}) {
  const onSave = vi.fn<(input: DrinkInput) => Promise<void>>(async () => {});
  render(
    <I18nProvider>
      <ToastProvider>
        <CustomDrinkSheet
          drink={props.drink}
          online={props.online ?? true}
          onSave={onSave}
          onDelete={() => {}}
          onClose={() => {}}
        />
      </ToastProvider>
    </I18nProvider>,
  );
  return onSave;
}

const pick = (name: string) =>
  fireEvent.change(document.querySelector('input[type="file"]')!, {
    target: { files: [new File(['x'], name, { type: 'image/jpeg' })] },
  });

let uploads = 0;
beforeEach(() => {
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  uploads = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) =>
      path === '/api/photos'
        ? Response.json({ photoId: `new${++uploads}.jpg` }, { status: 201 })
        : new Response(null, { status: 404 }),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('adds a photo and a default amount to a new drink', async () => {
  const onSave = sheet();
  fireEvent.change(await screen.findByLabelText('Name'), {
    target: { value: 'Shake' },
  });
  expect(screen.getByText('Without a photo we show a picture.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Add photo' }));
  pick('shake.jpg');
  await screen.findByRole('button', { name: 'Remove photo' });
  fireEvent.change(screen.getByLabelText('Default amount'), {
    target: { value: '350' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ photoId: 'new1.jpg', defaultMl: 350 }),
    ),
  );
});

it('replaces the photo; an empty amount saves null', async () => {
  const onSave = sheet({ drink: LATTE });
  expect(
    ((await screen.findByLabelText('Default amount')) as HTMLInputElement)
      .value,
  ).toBe('300');
  expect(document.querySelector('img')!.getAttribute('src')).toBe(
    '/api/photos/old.jpg',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Change photo' }));
  pick('new.jpg');
  await waitFor(() =>
    expect(document.querySelector('img')!.getAttribute('src')).toBe(
      '/api/photos/new1.jpg',
    ),
  );
  fireEvent.change(screen.getByLabelText('Default amount'), {
    target: { value: '' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ photoId: 'new1.jpg', defaultMl: null }),
    ),
  );
});

it('removes the photo with «Undo»; saving sends photoId null', async () => {
  const onSave = sheet({ drink: LATTE });
  fireEvent.click(await screen.findByRole('button', { name: 'Remove photo' }));
  expect(document.querySelector('img')).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  expect(document.querySelector('img')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Remove photo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ photoId: null }),
    ),
  );
});

it('a failed upload toasts and keeps the photo it had', async () => {
  vi.stubGlobal('fetch', async () => new Response(null, { status: 500 }));
  sheet({ drink: LATTE });
  fireEvent.click(await screen.findByRole('button', { name: 'Change photo' }));
  pick('new.jpg');
  expect(
    await screen.findByText('Couldn’t upload the photo. Try again.'),
  ).toBeTruthy();
  expect(document.querySelector('img')!.getAttribute('src')).toBe(
    '/api/photos/old.jpg',
  );
});

it('a default amount out of 10–2000 ml is an error, not a save', async () => {
  const onSave = sheet({ drink: LATTE });
  fireEvent.change(await screen.findByLabelText('Default amount'), {
    target: { value: '5' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('From 10 to 2,000')).toBeTruthy();
  expect(onSave).not.toHaveBeenCalled();
});

it('offline: a banner, the photo is shown but cannot change', async () => {
  sheet({ drink: LATTE, online: false });
  expect(
    await screen.findByText(
      'Without a connection you can log drinks, but not create or change them.',
    ),
  ).toBeTruthy();
  expect(document.querySelector('img')).toBeTruthy();
  for (const name of ['Change photo', 'Remove photo', 'Save'])
    expect(
      (screen.getByRole('button', { name }) as HTMLButtonElement).disabled,
    ).toBe(true);
  expect((screen.getByLabelText('Name') as HTMLInputElement).disabled).toBe(
    true,
  );
  expect(
    (
      screen.getByRole('switch', {
        name: 'Don’t count as water',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
});
