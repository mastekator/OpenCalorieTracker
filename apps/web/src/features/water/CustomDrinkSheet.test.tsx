import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { Drink, DrinkInput } from '@oct/shared';
import { ApiError } from '../../api/client';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../../i18n';
import { ToastProvider } from '../../ui/Toast/Toast';
import { CustomDrinkSheet } from './CustomDrinkSheet';
import type { ComponentProps } from 'react';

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

function sheet(props: Partial<ComponentProps<typeof CustomDrinkSheet>> = {}) {
  const onSave = vi.fn<(input: DrinkInput) => Promise<void>>(async () => {});
  const ui = (own: readonly Drink[]) => (
    <I18nProvider>
      <ToastProvider>
        <CustomDrinkSheet
          online
          onSave={onSave}
          onDelete={() => {}}
          onClose={() => {}}
          {...props}
          own={own}
        />
      </ToastProvider>
    </I18nProvider>
  );
  const { rerender } = render(ui(props.own ?? []));
  return Object.assign(onSave, {
    setOwn: (own: readonly Drink[]) => rerender(ui(own)),
  });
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

const TAKEN = 'You already have a drink with this name';
const nameField = () => screen.getByLabelText('Name') as HTMLInputElement;
const type = (value: string) =>
  fireEvent.change(nameField(), { target: { value } });
const save = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

it('a taken name is an error at the field after «Save», until it is edited', async () => {
  const onSave = sheet({ own: [LATTE] });
  await screen.findByLabelText('Name');
  type(' LATTE ');
  expect(screen.queryByText(TAKEN)).toBeNull();
  save();
  expect(screen.getByText(TAKEN)).toBeTruthy();
  expect(document.activeElement).toBe(nameField());
  expect(nameField().value).toBe(' LATTE ');
  expect(onSave).not.toHaveBeenCalled();
  type('Latte 2');
  expect(screen.queryByText(TAKEN)).toBeNull();
  save();
  await waitFor(() => expect(onSave).toHaveBeenCalled());
});

it('the server refusing the name looks the same, with no banner', async () => {
  const onSave = sheet();
  onSave.mockRejectedValueOnce(new ApiError(409, 'drink_name_taken'));
  await screen.findByLabelText('Name');
  type('Latte');
  save();
  expect(await screen.findByText(TAKEN)).toBeTruthy();
  expect(document.activeElement).toBe(nameField());
  expect(nameField().value).toBe('Latte');
  expect(document.querySelector('.banner--danger')).toBeNull();
  type('Latte 2');
  expect(screen.queryByText(TAKEN)).toBeNull();
});

it('an old duplicate is edited while it keeps its name', async () => {
  const twin = { ...LATTE, id: 4, name: 'latte' };
  const onSave = sheet({ drink: LATTE, own: [LATTE, twin] });
  await screen.findByLabelText('Name');
  save();
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
});

it('a save repeated after no answer is the same save, even if sync has brought the drink', async () => {
  vi.stubGlobal('fetch', async (path: string) =>
    path === '/api/photos'
      ? Response.json({ photoId: `new${++uploads}.jpg` }, { status: 201 })
      : new Response('shot'),
  );
  const onSave = sheet({
    draft: { name: 'Latte', kcal: 55 },
    recognised: { kcal: 110, proteinG: 0, fatG: 0, carbsG: 0, ml: 200 },
    shot: '/api/photos/shot.jpg',
  });
  onSave.mockRejectedValueOnce(new ApiError(504, 'internal'));
  await screen.findByLabelText('Name');
  save();
  await waitFor(() =>
    expect(document.querySelector('.banner--danger')).toBeTruthy(),
  );
  onSave.setOwn([LATTE]);
  save();
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
  expect(onSave.mock.calls[0]![0].photoId).toBe('new1.jpg');
  expect(onSave.mock.calls[1]).toEqual(onSave.mock.calls[0]);
});
