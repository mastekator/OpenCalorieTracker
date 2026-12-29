/** Bytes per write: a multiple of 3, so every base64 piece decodes on its own. */
const CHUNK = 3 << 20;
const DIR = 'share';

const base64 = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done((reader.result as string).split(',')[1] ?? '');
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });

const canceled = (err: unknown) => (err as Error).message === 'Share canceled';

/**
 * Hands files to the system share menu in the app (OCT-972): the WebView neither downloads
 * `blob:` links nor, on Android, has Web Share. False when the user closes the menu.
 */
export async function nativeShare(files: File[]) {
  // Inline, not NATIVE from ./flag: Rollup drops a dead dynamic import only when the test is in place.
  if (import.meta.env.MODE !== 'native') return false;
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ]);
  const directory = Directory.Cache;
  // The last shared copy goes on the next share: an Android app may still read it after the menu.
  const clean = () =>
    Filesystem.rmdir({ path: DIR, directory, recursive: true }).catch(() => {});
  await clean();
  try {
    const uris: string[] = [];
    for (const file of files) {
      const path = `${DIR}/${file.name}`;
      // In pieces: a big export as one base64 string over the bridge runs out of memory.
      let uri = '';
      for (let at = 0; at === 0 || at < file.size; at += CHUNK) {
        const data = await base64(file.slice(at, at + CHUNK));
        if (at) await Filesystem.appendFile({ path, data, directory });
        else
          ({ uri } = await Filesystem.writeFile({
            path,
            data,
            directory,
            recursive: true,
          }));
      }
      uris.push(uri);
    }
    await Share.share({ files: uris });
    return true;
  } catch (err) {
    await clean();
    if (canceled(err)) return false;
    throw err;
  }
}

/** The same menu for a link or a text (OCT-1501). True only when an app took it. */
export async function nativeShareText(
  message: { url: string } | { text: string },
) {
  if (import.meta.env.MODE !== 'native') return false;
  const { Share } = await import('@capacitor/share');
  try {
    // Android resolves with no app when the menu is closed after a trip to the background.
    return !!(await Share.share(message)).activityType;
  } catch (err) {
    if (canceled(err)) return false;
    throw err;
  }
}
