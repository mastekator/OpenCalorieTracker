import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react';
import { useLocation } from 'wouter';
import type {
  MeResponse,
  ProfileRequest,
  Recipe,
  RecipeInput,
} from '@oct/shared';
import { MEALS, PILAF } from '../features/kitchen/fixtures';
import { RecipeEditor } from '../features/kitchen/RecipeEditor';
import { CaptureProvider, useCapture } from '../features/meals/CaptureContext';
import { MealEditScreen } from '../features/meals/MealEditScreen';
import { prepareImage } from '../features/meals/prepareImage';
import { ProfileForm } from '../features/profile/ProfileForm';
import { RemindersSync } from '../features/settings/RemindersScreen';
import { I18nProvider, LOCALE_STORAGE_KEY } from '../i18n';
import { nativePhoto } from '../native/camera';
import type { DeepLink } from '../native/links';
import { renderLoaded } from '../test-utils';
import { ToastProvider } from '../ui/Toast/Toast';
import { DeepLinks } from './DeepLinks';
import { isDirty, useDirty } from './dirty';
import { LeaveGuard } from './LeaveGuard';
import { SessionContext } from './SessionContext';

const app = vi.hoisted(() => ({
  native: false,
  link: (() => {}) as (link: DeepLink) => void,
  reminder: () => {},
}));
vi.mock('../native/flag', () => ({
  get NATIVE() {
    return app.native;
  },
}));
vi.mock('../native/camera', async (original) => ({
  ...(await original<typeof import('../native/camera')>()),
  nativePhoto: vi.fn(),
}));
vi.mock('../native/links', () => ({
  listenDeepLinks: (on: (link: DeepLink) => void) => {
    app.link = on;
    return () => {};
  },
}));
vi.mock('../native/reminders', async (original) => ({
  ...(await original<typeof import('../native/reminders')>()),
  startReminderSync: () => () => {},
  listenReminderTaps: (on: () => void) => {
    app.reminder = on;
    return () => {};
  },
}));
vi.mock('../data/DataContext', async (original) => ({
  ...(await original<typeof import('../data/DataContext')>()),
  useDb: () => ({}),
}));
vi.mock('../features/meals/prepareImage', async (original) => ({
  ...(await original<typeof import('../features/meals/prepareImage')>()),
  prepareImage: vi.fn(async (file: Blob) => file),
}));

const photo = new File(['raw'], 'food.jpg', { type: 'image/jpeg' });
const url = () => location.pathname + location.search;
const button = (name: string) => screen.getByRole('button', { name });
const dialog = () => screen.queryByRole('alertdialog');
const answer = (name: string) =>
  act(async () => void fireEvent.click(button(name)));
const posts = () =>
  vi
    .mocked(fetch)
    .mock.calls.filter(([path]) => String(path).includes('/api/photos'));

function Shell({ at, children }: { at: string; children: ReactNode }) {
  const [path] = useLocation();
  const capture = useCapture();
  return (
    <>
      <button onClick={capture.camera}>Camera</button>
      <button onClick={capture.pick}>Library</button>
      <button onClick={capture.menu}>Menu</button>
      {path === at ? children : <p>Left</p>}
    </>
  );
}

async function setup(at: string, screenUnder: ReactNode) {
  history.replaceState(null, '', '/');
  history.pushState(null, '', at);
  await renderLoaded(
    <I18nProvider>
      <ToastProvider>
        <LeaveGuard>
          <SessionContext.Provider
            value={{
              user: { id: 7 } as MeResponse,
              refresh: async () => {},
              signedIn: async () => {},
              logout: async () => {},
            }}
          >
            <CaptureProvider>
              <Shell at={at.split('?')[0]!}>{screenUnder}</Shell>
              <RemindersSync />
            </CaptureProvider>
            <DeepLinks />
          </SessionContext.Provider>
        </LeaveGuard>
      </ToastProvider>
    </I18nProvider>,
  );
}

const nameField = () => screen.getByLabelText('Name') as HTMLInputElement;
const rename = (value: string) =>
  fireEvent.change(nameField(), { target: { value } });

async function recipe(props: Partial<Parameters<typeof RecipeEditor>[0]> = {}) {
  const onSave = vi.fn<
    (input: RecipeInput, base?: Pick<Recipe, 'id'>) => Promise<Recipe>
  >(async (input) => ({ ...PILAF, ...input }) as Recipe);
  await setup(
    '/kitchen/new',
    <RecipeEditor
      online
      search={async () => []}
      onSave={onSave}
      onSaved={() => {}}
      {...(!props.draft && { recipe: PILAF })}
      {...props}
    />,
  );
  if (!props.draft) rename('Mine');
  await waitFor(() => expect(isDirty()).toBe(true));
  return onSave;
}

/** A meal's edit screen: «Save and leave» leaves by itself, to the day. */
function Leaver({ save }: { save: () => void }) {
  const [, navigate] = useLocation();
  const [dirty] = useState(true);
  useDirty(dirty, async () => {
    save();
    navigate('/diary/2026-11-10', { replace: true });
    return true;
  });
  return <p>Meal</p>;
}

const drop = (file = photo) =>
  act(async () => {
    const event = createEvent.drop(window);
    Object.defineProperty(event, 'dataTransfer', {
      value: { types: ['Files'], files: [file] },
    });
    fireEvent(window, event);
  });
const paste = () =>
  act(async () => {
    const event = createEvent.paste(window);
    Object.defineProperty(event, 'clipboardData', {
      value: { files: [photo] },
    });
    fireEvent(window, event);
  });
const choose = (id: string) =>
  act(
    async () =>
      void fireEvent.change(screen.getByTestId(id), {
        target: { files: [photo] },
      }),
  );

beforeEach(() => {
  app.native = false;
  localStorage.clear();
  localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
  vi.mocked(prepareImage).mockClear();
  // A camera is never instant: the screen under it has settled by the time of the shot.
  vi.mocked(nativePhoto)
    .mockReset()
    .mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(photo), 20)),
    );
  // The upload answers at once: faster than any answer to the question.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ photoId: 'p1' }, { status: 201 })),
  );
  URL.createObjectURL = () => 'blob:photo';
  URL.revokeObjectURL = () => {};
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a photo over an unsaved recipe (OCT-1575)', () => {
  it.each([
    ['dropped', drop],
    ['pasted', paste],
  ])(
    'a %s photo waits for the answer; Stay sends nothing',
    async (_, bring) => {
      await recipe();
      await bring();
      expect(dialog()).toBeTruthy();
      await bring(); // a second one while the question is open starts nothing
      expect(prepareImage).not.toHaveBeenCalled();
      await answer('Stay');
      expect(dialog()).toBeNull();
      expect(nameField().value).toBe('Mine');
      expect(url()).toBe('/kitchen/new');
      expect(prepareImage).not.toHaveBeenCalled();
      expect(posts()).toHaveLength(0);
    },
  );

  it('dropped, Don’t save: one upload, no second question', async () => {
    const onSave = await recipe();
    const entries = history.length;
    await drop();
    await answer('Don’t save');
    await waitFor(() => expect(url()).toBe('/meal/new?photo=p1'));
    expect(history.length).toBe(entries + 1); // «Back» returns to the recipe's page
    expect(dialog()).toBeNull();
    expect(posts()).toHaveLength(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('dropped, Save and leave: saved, then uploaded without the menu', async () => {
    const onSave = await recipe();
    await drop();
    await answer('Save and leave');
    await waitFor(() => expect(url()).toBe('/meal/new?photo=p1'));
    expect(onSave.mock.calls[0]![0].name).toBe('Mine');
    expect(dialog()).toBeNull();
    expect(screen.queryByText('Take photo')).toBeNull();
  });

  it.each([
    ['Camera', 'capture-camera'],
    ['Library', 'capture-pick'],
  ])(
    '%s asks before it opens; Don’t save opens it in the same tap',
    async (name, id) => {
      await recipe();
      const click = vi.spyOn(screen.getByTestId(id), 'click');
      fireEvent.click(button(name));
      expect(dialog()).toBeTruthy();
      expect(click).not.toHaveBeenCalled();
      // No awaiting: the browser opens a picker only inside the tap.
      fireEvent.click(button('Don’t save'));
      expect(click).toHaveBeenCalledOnce();
      await choose(id);
      await waitFor(() => expect(url()).toBe('/meal/new?photo=p1'));
      expect(dialog()).toBeNull();
    },
  );

  it('Don’t save, then a closed camera: the recipe stays and the next try asks again', async () => {
    await recipe();
    const click = vi.spyOn(screen.getByTestId('capture-camera'), 'click');
    fireEvent.click(button('Camera'));
    await answer('Don’t save');
    expect(nameField().value).toBe('Mine');
    fireEvent.click(button('Camera'));
    expect(dialog()).toBeTruthy();
    expect(click).toHaveBeenCalledOnce();
  });

  it('the menu opens freely, its choice asks', async () => {
    await recipe();
    const click = vi.spyOn(screen.getByTestId('capture-camera'), 'click');
    fireEvent.click(button('Menu'));
    expect(dialog()).toBeNull();
    fireEvent.click(await screen.findByText('Take photo'));
    expect(dialog()).toBeTruthy();
    expect(click).not.toHaveBeenCalled();
  });

  it('web, Save and leave: the menu opens, its camera does not ask again', async () => {
    const onSave = await recipe();
    const click = vi.spyOn(screen.getByTestId('capture-camera'), 'click');
    fireEvent.click(button('Camera'));
    await answer('Save and leave');
    expect(onSave).toHaveBeenCalledOnce();
    expect(click).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByText('Take photo'));
    expect(dialog()).toBeNull();
    expect(click).toHaveBeenCalledOnce();
    await choose('capture-camera');
    await waitFor(() => expect(url()).toBe('/meal/new?photo=p1'));
  });

  it('a draft: saved once, a second Save updates the same recipe', async () => {
    const { id: _id, updatedAt: _at, ...draft } = PILAF;
    const onSave = await recipe({ draft });
    fireEvent.click(button('Camera'));
    await answer('Save and leave');
    await screen.findByText('Take photo');
    expect(isDirty()).toBe(false);
    await act(async () => void fireEvent.click(screen.getByText('Save')));
    expect(onSave.mock.calls.map(([, base]) => base?.id)).toEqual([
      undefined,
      PILAF.id,
    ]);
  });

  it('an edit made while saving is asked about, not lost', async () => {
    let finish!: () => void;
    await recipe({
      onSave: (input) =>
        new Promise((resolve) => {
          finish = () => resolve({ ...PILAF, ...input } as Recipe);
        }),
    });
    await drop();
    await answer('Save and leave');
    rename('Mine, later');
    await act(async () => finish());
    expect(dialog()).toBeTruthy();
    expect(prepareImage).not.toHaveBeenCalled();
    await answer('Stay');
    expect(nameField().value).toBe('Mine, later');
  });

  it.each([
    ['no name', {}, 'Enter a name'],
    [
      'no network',
      { online: false },
      'You can save the recipe once you’re online.',
    ],
    [
      'a failed request',
      { onSave: () => Promise.reject(new Error('500')) },
      'Couldn’t save the recipe. Try again.',
    ],
  ])('cannot save (%s): stays and says why', async (why, props, text) => {
    await recipe(props);
    if (why === 'no name') rename('');
    await drop();
    await answer('Save and leave');
    expect(await screen.findByText(text)).toBeTruthy();
    expect(url()).toBe('/kitchen/new');
    expect(prepareImage).not.toHaveBeenCalled();
    await drop(); // the failed save released the guard
    expect(dialog()).toBeTruthy();
  });

  it('cannot save while its own photo uploads: stays and says why', async () => {
    await recipe();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    );
    const own = document.querySelector<HTMLInputElement>(
      'input[type=file]:not([data-testid])',
    )!;
    await act(
      async () => void fireEvent.change(own, { target: { files: [photo] } }),
    );
    await drop();
    await answer('Save and leave');
    expect(
      await screen.findByText(
        'The photo is still uploading. Try again in a few seconds.',
      ),
    ).toBeTruthy();
    expect(posts()).toHaveLength(1); // the recipe's own photo only
  });
});

describe('the app', () => {
  beforeEach(() => {
    app.native = true;
    localStorage.setItem('oct-native-server', 'https://a.example.com');
  });

  it.each(['Don’t save', 'Save and leave'])(
    '%s opens the camera at once',
    async (name) => {
      await recipe();
      fireEvent.click(button('Camera'));
      expect(nativePhoto).not.toHaveBeenCalled();
      await answer(name);
      expect(nativePhoto).toHaveBeenCalledExactlyOnceWith('camera');
      await waitFor(() => expect(url()).toBe('/meal/new?photo=p1'));
      expect(dialog()).toBeNull();
    },
  );

  it.each([
    ['the capture link', () => app.link({ kind: 'capture' })],
    ['a reminder', () => app.reminder()],
  ])(
    '%s asks first; any answer but Stay opens the camera',
    async (_, arrive) => {
      const saved = vi.fn();
      await setup('/meal/m5', <Leaver save={saved} />);
      act(arrive);
      expect(dialog()).toBeTruthy();
      await answer('Stay');
      expect(url()).toBe('/meal/m5');
      expect(nativePhoto).not.toHaveBeenCalled();
      act(arrive);
      // The saved screen leaves by itself; the camera still opens.
      await answer('Save and leave');
      expect(saved).toHaveBeenCalledOnce();
      await waitFor(() => expect(url()).toBe('/meal/new?photo=p1'));
      expect(nativePhoto).toHaveBeenCalledOnce();
      cleanup();

      vi.mocked(nativePhoto).mockClear();
      await recipe();
      act(arrive);
      await answer('Don’t save');
      await waitFor(() => expect(url()).toBe('/meal/new?photo=p1'));
      expect(dialog()).toBeNull();
      expect(nativePhoto).toHaveBeenCalledOnce();
    },
  );

  it('the connect link asks first', async () => {
    await recipe();
    act(() => app.link({ kind: 'connect', url: 'https://b.example.com' }));
    expect(url()).toBe('/kitchen/new');
    await answer('Don’t save');
    expect(url()).toBe('/?connect=https%3A%2F%2Fb.example.com');
  });
});

it('a new meal of a past day, saved and left: the photo keeps that day', async () => {
  const saved = vi.fn();
  await setup('/meal/new/edit?date=2026-11-10', <Leaver save={saved} />);
  await drop();
  await answer('Save and leave');
  await waitFor(() => expect(url()).toBe('/meal/new?photo=p1&date=2026-11-10'));
  expect(saved).toHaveBeenCalledOnce();
  cleanup();

  await setup('/meal/new/edit?date=2026-11-10', <Leaver save={saved} />);
  fireEvent.click(button('Camera'));
  await answer('Save and leave');
  expect(url()).toBe('/diary/2026-11-10');
  fireEvent.click(await screen.findByText('Take photo'));
  await choose('capture-camera');
  await waitFor(() => expect(url()).toBe('/meal/new?photo=p1&date=2026-11-10'));
});

/** The real screen of a saved meal, leaving by itself after a save as MealEditExisting does. */
function SavedMeal({ onPatch }: { onPatch: () => void }) {
  const [, navigate] = useLocation();
  return (
    <MealEditScreen
      meal={MEALS[0]!}
      dishes={[]}
      units="metric"
      onSave={async () => {}}
      onPatch={async () => {
        onPatch();
        navigate('/', { replace: true });
      }}
      onClose={() => {}}
    />
  );
}

it.each([
  ['dropped', drop],
  ['pasted', paste],
])(
  'an edited meal, a %s photo: Stay, then Save and leave',
  async (_, bring) => {
    const onPatch = vi.fn();
    await setup('/meal/m1', <SavedMeal onPatch={onPatch} />);
    const weight = screen.getAllByRole('textbox', { name: /^Weight of/ })[0]!;
    fireEvent.change(weight, { target: { value: '123' } });
    await waitFor(() => expect(isDirty()).toBe(true));
    await bring();
    await answer('Stay');
    expect(url()).toBe('/meal/m1');
    expect(posts()).toHaveLength(0);
    await bring();
    await answer('Save and leave');
    await waitFor(() => expect(url()).toBe('/meal/new?photo=p1'));
    expect(onPatch).toHaveBeenCalledOnce();
    expect(posts()).toHaveLength(1);
  },
);

it.each([
  ['dropped', drop],
  ['pasted', paste],
])(
  'an edited profile, a %s photo: Stay, then Save and leave',
  async (_, bring) => {
    const onSave = vi.fn(async (req: ProfileRequest) => ({ ...req, rev: 2 }));
    await setup(
      '/profile',
      <ProfileForm
        initial={{
          profile: {
            sex: 'male',
            birthDate: '1996-01-01',
            heightCm: 180,
            weightKg: 80,
            activity: 'moderate',
            goal: 'maintain',
            targetWeightKg: null,
            deadline: null,
          },
          manual: null,
          rev: 1,
        }}
        units="metric"
        today="2026-01-01"
        onSave={onSave}
      />,
    );
    const height = screen.getByRole('textbox', { name: 'Height' });
    fireEvent.focus(height);
    fireEvent.change(height, { target: { value: '190' } });
    fireEvent.blur(height);
    await waitFor(() => expect(isDirty()).toBe(true));
    await bring();
    await answer('Stay');
    expect(url()).toBe('/profile');
    expect(posts()).toHaveLength(0);
    await bring();
    await answer('Save and leave');
    await waitFor(() => expect(url()).toBe('/meal/new?photo=p1'));
    expect(onSave.mock.calls[0]![0].profile.heightCm).toBe(190);
    expect(dialog()).toBeNull();
  },
);
