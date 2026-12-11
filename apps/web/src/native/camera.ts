/** Android refused the camera or the photo library; the user turns it on in the system settings. */
export class PhotoAccessDenied extends Error {}

/**
 * A photo from the app's camera or library (ADR-0048 §1), or null when the user closes it or iOS
 * refuses the access: there the plugin shows its own alert with a link to the settings.
 * The OS asks for access on the first tap.
 */
export async function nativePhoto(source: 'camera' | 'gallery') {
  // Inline, not NATIVE from ./flag: Rollup drops a dead dynamic import only when the test is in place.
  if (import.meta.env.MODE !== 'native') return null;
  const { Camera, CameraErrorCode: E } = await import('@capacitor/camera');
  let path: string | undefined;
  try {
    // Full quality: prepareImage re-encodes it, as any photo of the web flow.
    const photo =
      source === 'camera'
        ? await Camera.takePhoto({})
        : (await Camera.chooseFromGallery({})).results[0];
    path = photo?.webPath;
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (
      code === E.CameraPermissionDenied ||
      code === E.GalleryPermissionDenied
    ) {
      const { Capacitor } = await import('@capacitor/core');
      if (Capacitor.getPlatform() === 'ios') return null;
      throw new PhotoAccessDenied();
    }
    if (code === E.TakePhotoCancelled || code === E.ChooseMediaCancelled)
      return null;
    throw err;
  }
  // A file URL the WebView serves: read as a Blob, never through base64.
  return path ? (await fetch(path)).blob() : null;
}
