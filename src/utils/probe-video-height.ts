/**
 * Read a video file's pixel height in the browser, by loading its metadata into
 * a detached `<video>`. Resolves 0 when the file can't be read — the caller
 * treats "unknown" as "not 4K" (the resolution gate is enforced server-side).
 *
 * Its own module (like `attach-hls.ts`) because it is the one piece of the
 * upload flow that needs real media decoding: jsdom fires neither
 * `loadedmetadata` nor `error` for a `<video>`, so every test of the upload flow
 * has to stub this seam or hang forever.
 */
export function probeVideoHeight(file: File): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement("video");
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      resolve(el.videoHeight || 0);
      URL.revokeObjectURL(el.src);
    };
    el.onerror = () => resolve(0);
    el.src = URL.createObjectURL(file);
  });
}
