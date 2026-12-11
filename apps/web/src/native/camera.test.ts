import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nativePhoto, PhotoAccessDenied } from './camera';

const camera = vi.hoisted(() => ({
  loaded: vi.fn(),
  takePhoto: vi.fn(),
  chooseFromGallery: vi.fn(),
}));
const getPlatform = vi.hoisted(() => vi.fn());
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform } }));
vi.mock('@capacitor/camera', () => {
  camera.loaded();
  return {
    Camera: camera,
    CameraErrorCode: {
      CameraPermissionDenied: 'denied-camera',
      GalleryPermissionDenied: 'denied-gallery',
      TakePhotoCancelled: 'cancel-camera',
      ChooseMediaCancelled: 'cancel-gallery',
    },
  };
});

beforeEach(() =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('jpeg')),
  ),
);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

const fail = (code: string) => Object.assign(new Error(code), { code });

it('outside the app build never loads the plugin', async () => {
  expect(await nativePhoto('camera')).toBeNull();
  expect(camera.loaded).not.toHaveBeenCalled();
});

it('reads the camera and library photo from its webPath', async () => {
  vi.stubEnv('MODE', 'native');
  camera.takePhoto.mockResolvedValue({ webPath: 'capacitor://shot.jpg' });
  camera.chooseFromGallery.mockResolvedValue({
    results: [{ webPath: 'capacitor://lib.jpg' }],
  });
  expect(await (await nativePhoto('camera'))?.text()).toBe('jpeg');
  expect(await nativePhoto('gallery')).toBeInstanceOf(Blob);
  expect(vi.mocked(fetch).mock.calls.map((c) => c[0])).toEqual([
    'capacitor://shot.jpg',
    'capacitor://lib.jpg',
  ]);
});

it('a closed picker is null, another error is thrown', async () => {
  vi.stubEnv('MODE', 'native');
  camera.takePhoto.mockRejectedValueOnce(fail('cancel-camera'));
  camera.chooseFromGallery.mockResolvedValueOnce({ results: [] });
  expect(await nativePhoto('camera')).toBeNull();
  expect(await nativePhoto('gallery')).toBeNull();
  camera.takePhoto.mockRejectedValueOnce(fail('other'));
  await expect(nativePhoto('camera')).rejects.toThrow('other');
});

it.each(['camera', 'gallery'] as const)(
  'a refused %s is PhotoAccessDenied in Android, null in iOS with its own alert',
  async (source) => {
    vi.stubEnv('MODE', 'native');
    camera.takePhoto.mockRejectedValue(fail('denied-camera'));
    camera.chooseFromGallery.mockRejectedValue(fail('denied-gallery'));
    getPlatform.mockReturnValue('android');
    await expect(nativePhoto(source)).rejects.toBeInstanceOf(PhotoAccessDenied);
    getPlatform.mockReturnValue('ios');
    expect(await nativePhoto(source)).toBeNull();
  },
);
