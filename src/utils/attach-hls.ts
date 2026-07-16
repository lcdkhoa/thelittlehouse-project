/**
 * Shared HLS attachment for the two places that play a Bunny upload: the course
 * player (`VideoLessonPlayer`) and the teacher's `VideoPreview` in `LessonEditor`.
 * One helper so the token-signing rule below can never drift between them (D-194).
 */

/** A URL that must be played through hls.js rather than bound to `<video src>`. */
export function isHlsUrl(url: string): boolean {
  return /\.m3u8(\?.*)?$/i.test(url);
}

/**
 * hls.js loader that re-attaches the playlist URL's query string to every
 * request it makes.
 *
 * Bunny protects uploaded video with a **directory-scoped** CDN token carried in
 * the query string. hls.js resolves the relative URIs inside playlist.m3u8
 * (`1080p/video.m3u8`, `video1.m4s`) against the playlist URL, and URL resolution
 * DROPS the query — while Bunny does not rewrite those URIs. Without this hook
 * the master playlist loads and every rendition/segment then 403s, so playback
 * never starts. The token is directory-scoped, so the same query is valid for all.
 *
 * Returns undefined for an unsigned URL, leaving hls.js on its default loader.
 */
function authLoader(Hls: typeof import("hls.js").default, src: string) {
  const qIndex = src.indexOf("?");
  if (qIndex === -1) return undefined;
  const auth = src.slice(qIndex + 1);
  const Base = Hls.DefaultConfig.loader;
  return class AuthLoader extends Base {
    load(
      context: import("hls.js").LoaderContext,
      config: import("hls.js").LoaderConfiguration,
      callbacks: import("hls.js").LoaderCallbacks<import("hls.js").LoaderContext>,
    ) {
      if (!context.url.includes("token=")) {
        context.url += (context.url.includes("?") ? "&" : "?") + auth;
      }
      super.load(context, config, callbacks);
    }
  };
}

/**
 * Play `url` through `video`, dynamically importing hls.js (kept out of the
 * initial bundle). Resolves with the instance to destroy on teardown, or null
 * when playback was bound natively.
 *
 * hls.js is preferred over Safari's *native* HLS wherever MSE exists: a signed
 * URL only works through the authLoader hook, and native playback offers no way
 * to re-sign the relative sub-requests. Native is the no-MSE fallback only
 * (iOS Safari < 17.1), where a signed URL plays just its master playlist.
 *
 * @param opts.preferredHeight Default 720. Sets the initial playback level to the
 * highest rendition ≤ preferred height; ABR still allowed to move up once Auto is picked.
 */
export async function attachHls(
  video: HTMLMediaElement,
  url: string,
  opts?: { preferredHeight?: number },
): Promise<import("hls.js").default | null> {
  const { default: Hls } = await import("hls.js");
  if (!Hls.isSupported()) {
    video.src = url;
    return null;
  }
  const hls = new Hls({ loader: authLoader(Hls, url) });
  const preferred = opts?.preferredHeight ?? 720;
  hls.on(Hls.Events.MANIFEST_PARSED, () => {
    // Start at the highest rendition ≤ preferred (e.g. 720p), so the default
    // isn't the top rendition on first play. The quality menu can switch to Auto.
    const levels = hls.levels;
    if (!levels.length) return;
    let idx = -1;
    let best = -1;
    levels.forEach((lvl, i) => {
      if (lvl.height <= preferred && lvl.height > best) {
        best = lvl.height;
        idx = i;
      }
    });
    if (idx >= 0) hls.currentLevel = idx;
  });
  hls.loadSource(url);
  hls.attachMedia(video);
  return hls;
}
