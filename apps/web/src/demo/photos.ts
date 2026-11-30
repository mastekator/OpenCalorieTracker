/** Photo id → object URL of the demo's own photos; filled when the server opens and on upload. */
const urls = new Map<string, string>();

/** A sample photo of the seed is `sample:<file>`, a file of the build (ADR-0043 §3). */
export function demoPhotoUrl(id: string) {
  if (id.startsWith('sample:'))
    return `${import.meta.env.BASE_URL}demo/${encodeURIComponent(id.slice('sample:'.length))}`;
  const url = urls.get(id);
  // Only an object URL ever goes into an <img src>.
  return url !== undefined && /^blob:/.test(url) ? url : 'data:,';
}

export const keepDemoPhoto = (id: string, blob: Blob) => {
  if (!urls.has(id)) urls.set(id, URL.createObjectURL(blob));
};
