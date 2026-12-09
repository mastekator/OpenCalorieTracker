import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nativePhoto, PhotoAccessDenied } from './camera';

const camera = vi.hoisted(() => ({
  loaded: vi.fn(),
  takePhoto: vi.fn(),
  chooseFromGallery: vi.fn(),
}));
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

it('a closed picker is null, a refused access is PhotoAccessDenied', async () => {
  vi.stubEnv('MODE', 'native');
  camera.takePhoto.mockRejectedValueOnce(fail('cancel-camera'));
  camera.chooseFromGallery.mockResolvedValueOnce({ results: [] });
  expect(await nativePhoto('camera')).toBeNull();
  expect(await nativePhoto('gallery')).toBeNull();
  camera.takePhoto.mockRejectedValueOnce(fail('denied-camera'));
  camera.chooseFromGallery.mockRejectedValueOnce(fail('denied-gallery'));
  await expect(nativePhoto('camera')).rejects.toBeInstanceOf(PhotoAccessDenied);
  await expect(nativePhoto('gallery')).rejects.toBeInstanceOf(
    PhotoAccessDenied,
  );
  camera.takePhoto.mockRejectedValueOnce(fail('other'));
  await expect(nativePhoto('camera')).rejects.toThrow('other');
});
