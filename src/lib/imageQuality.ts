// Use the same alias as every other consumer so the bundler shares one module
// instance (a relative specifier can resolve to a second copy of the store).
import { getActiveDataMode, markDataModeHydrated, setActiveDataMode } from "@/lib/dataMode";

/**
 * Shared image-quality preference.
 *
 * Three settings:
 *   data-saver — smallest YouTube thumbnails (mqdefault) everywhere.
 *   balanced   — today's artwork (default), so existing URLs do not change.
 *   high       — the largest thumbnail on the fullscreen player and on large
 *                artist/album headers; lists keep their balanced size.
 *
 * Like `dataMode.ts`, this module has no React import so the artwork helpers
 * can read the active value. React components subscribe through
 * `useImageQuality`, which also listens for the custom event below.
 */

export type ImageQuality = "data-saver" | "balanced" | "high";
export type ArtworkRole = "list" | "large";
/** The thumbnail sizes i.ytimg.com actually serves, smallest first. */
export type ArtworkSize = "default" | "mq" | "hq" | "sd" | "max";
/** Rendered width of each size, used by the resize helper and the Settings copy. */
export const ARTWORK_SIZE_WIDTH: Record<ArtworkSize, number> = {
  default: 120,
  mq: 320,
  hq: 480,
  sd: 640,
  max: 1280,
};

export const IMAGE_QUALITY_STORAGE_KEY = "shubhu_image_quality";
export const IMAGE_QUALITY_EVENT = "shubhu:image-quality";
export const DEFAULT_IMAGE_QUALITY: ImageQuality = "balanced";

type Listener = (quality: ImageQuality) => void;

const listeners = new Set<Listener>();
let activeQuality: ImageQuality | null = null;
let eventsBound = false;
let hydrated = false;

export function normaliseImageQuality(value: string | null | undefined): ImageQuality {
  return value === "data-saver" || value === "high" ? value : DEFAULT_IMAGE_QUALITY;
}

export function markImageQualityHydrated(): void {
  if (hydrated) return;
  hydrated = true;
  markDataModeHydrated();
  syncFromStorage();
}

/**
 * Reads the saved quality. When the new key has never been written, an older
 * "low" data-mode preference is treated as data-saver so users who already
 * chose it keep the same artwork instead of silently jumping to balanced.
 */
function readStoredQuality(): ImageQuality {
  if (typeof window === "undefined" || !hydrated) return DEFAULT_IMAGE_QUALITY;
  try {
    const stored = window.localStorage.getItem(IMAGE_QUALITY_STORAGE_KEY);
    if (stored === "data-saver" || stored === "balanced" || stored === "high") return stored;
    return getActiveDataMode() === "low" ? "data-saver" : DEFAULT_IMAGE_QUALITY;
  } catch {
    return DEFAULT_IMAGE_QUALITY;
  }
}

function applyQuality(next: ImageQuality) {
  activeQuality = next;
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-image-quality", next);
  }
  listeners.forEach((listener) => listener(next));
}

function syncFromStorage() {
  applyQuality(readStoredQuality());
}

function onStorage(event: StorageEvent) {
  if (event.key !== IMAGE_QUALITY_STORAGE_KEY) return;
  syncFromStorage();
}

function onCustomEvent() {
  syncFromStorage();
}

function bindWindowEvents() {
  if (eventsBound || typeof window === "undefined") return;
  window.addEventListener("storage", onStorage);
  window.addEventListener(IMAGE_QUALITY_EVENT, onCustomEvent);
  eventsBound = true;
}

/** Current quality for non-React callers, available before the first render. */
export function getActiveImageQuality(): ImageQuality {
  // The <html> attribute is written by every applyQuality() call, so it is the
  // one value every bundle instance agrees on. Prefer it over per-instance
  // state, which can lag behind after a hot reload or a late mount.
  if (typeof window !== "undefined") {
    const attr = document.documentElement.getAttribute("data-image-quality");
    if (attr === "data-saver" || attr === "balanced" || attr === "high") {
      activeQuality = attr;
      hydrated = true;
      return attr;
    }
  }
  if (!hydrated) return DEFAULT_IMAGE_QUALITY;
  if (activeQuality === null) activeQuality = readStoredQuality();
  return activeQuality;
}

export function subscribeImageQuality(listener: Listener): () => void {
  listeners.add(listener);
  bindWindowEvents();
  // React re-reads the snapshot after subscribing, so the current value is
  // picked up without calling the listener during the subscription itself.
  return () => {
    listeners.delete(listener);
  };
}

export function setActiveImageQuality(next: ImageQuality): void {
  hydrated = true;
  const normalised = normaliseImageQuality(next);
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(IMAGE_QUALITY_STORAGE_KEY, normalised);
    }
  } catch {
    // Storage can be unavailable; the in-memory value still updates below.
  }

  // Keep the older data-mode store in step: data-saver is also the mode that
  // trims API payloads, while balanced/high need the full result set.
  setActiveDataMode(normalised === "data-saver" ? "low" : "high");

  if (typeof window !== "undefined") {
    // The subscription handler applies the change synchronously, so every
    // mounted list/player re-renders without a page reload.
    window.dispatchEvent(new CustomEvent(IMAGE_QUALITY_EVENT, { detail: normalised }));
  } else {
    applyQuality(normalised);
  }
}

/**
 * The <html> attribute is the one value every bundle instance and every
 * pre-hydration render agrees on (the layout writes it before React starts),
 * so URL helpers read it first instead of per-module state.
 */
function currentQuality(): ImageQuality {
  if (typeof document !== "undefined") {
    const attr = document.documentElement.getAttribute("data-image-quality");
    if (attr === "data-saver" || attr === "balanced" || attr === "high") return attr;
  }
  return getActiveImageQuality();
}

/**
 * Target size per role and quality:
 *   lists  → 320px (mqdefault) for every quality; it is the largest reliable
 *            16:9 thumbnail, so square cards fill without letterbox bars.
 *   covers → 320px (data saver), 1280px (balanced/high). maxres is also 16:9.
 * The 4:3 sizes (`default`/`hq`/`sd`) bake black bars into 16:9 videos, which
 * is why they are never used for artwork.
 */
const QUALITY_SIZE: Record<ImageQuality, Record<ArtworkRole, ArtworkSize>> = {
  "data-saver": { list: "mq", large: "mq" },
  balanced: { list: "mq", large: "max" },
  high: { list: "mq", large: "max" },
};

const YOUTUBE_SIZE_SUFFIX: Record<ArtworkSize, string> = {
  default: "default",
  mq: "mqdefault",
  hq: "hqdefault",
  sd: "sddefault",
  max: "maxresdefault",
};

export function resolveArtworkSize(
  _requested: ArtworkSize,
  role: ArtworkRole = "list",
): ArtworkSize {
  return QUALITY_SIZE[currentQuality()][role];
}

/**
 * YouTube's `/vi_webp/` thumbnails do NOT send `Access-Control-Allow-Origin`,
 * and the app samples artwork colours from a canvas. A WebP request would fail
 * CORS for every `<img crossOrigin="anonymous">`, so artwork stays JPEG — the
 * data saving comes from the 120px size instead of the format.
 */
export function shouldUseWebpArtwork(): boolean {
  return false;
}

/** Builds the i.ytimg.com URL for one thumbnail size (optionally WebP). */
export function buildYouTubeArtworkUrl(
  videoId: string,
  size: ArtworkSize,
  webp: boolean = false,
): string {
  const suffix = YOUTUBE_SIZE_SUFFIX[size];
  return webp
    ? `https://i.ytimg.com/vi_webp/${videoId}/${suffix}.webp`
    : `https://i.ytimg.com/vi/${videoId}/${suffix}.jpg`;
}

const YOUTUBE_THUMB_PATH = /\/(vi|vi_webp)\/([A-Za-z0-9_-]{6,})\/(?:default|mqdefault|hqdefault|sddefault|maxresdefault)\.(?:jpg|webp)(?=[?#]|$)/;

/**
 * Resizes hosts that take width/quality parameters in the URL. Anything else
 * is returned untouched, so an unknown CDN still works at its own size.
 */
export function fitRemoteArtworkUrl(
  url: string,
  width: number,
  quality: number,
  webp: boolean,
): string {
  if (!/^https?:\/\//i.test(url)) return url;

  // Unsplash: ?w=…&q=…&fm=webp
  if (url.includes("images.unsplash.com")) {
    try {
      const parsed = new URL(url);
      parsed.searchParams.set("w", String(width));
      parsed.searchParams.set("q", String(quality));
      if (webp) parsed.searchParams.set("fm", "webp");
      return parsed.toString();
    } catch {
      return url;
    }
  }

  // Google user content: =s512 / =w512-h512 suffix.
  if (url.includes("googleusercontent.com")) {
    if (/=s\d+(-c)?(?=$|[&#])/.test(url)) return url.replace(/=s\d+(-c)?(?=$|[&#])/, `=s${width}`);
    if (/=w\d+-h\d+/.test(url)) return url.replace(/=w\d+-h\d+/, `=w${width}-h${width}`);
    if (!url.includes("=")) {
      return `${url}${url.includes("?") ? "&" : "="}w${width}-h${width}`;
    }
  }

  return url;
}

/**
 * Rewrites an artwork URL to the active size and format. YouTube, Unsplash and
 * googleusercontent get real resize parameters; other hosts stay as-is.
 */
export function fitArtworkUrlToQuality(
  url: string | null | undefined,
  role: ArtworkRole = "list",
): string {
  const value = url || "";
  if (!value) return value;

  const size = resolveArtworkSize("hq", role);
  const webp = shouldUseWebpArtwork();

  if (value.includes("i.ytimg.com")) {
    const replaced = value.replace(YOUTUBE_THUMB_PATH, (_match, _kind, videoId) => {
      const suffix = YOUTUBE_SIZE_SUFFIX[size];
      return webp
        ? `/vi_webp/${videoId}/${suffix}.webp`
        : `/vi/${videoId}/${suffix}.jpg`;
    });
    if (replaced !== value) return replaced;
    // A ytimg URL with an unexpected path: fall back to parameter sizing.
    return fitRemoteArtworkUrl(value, ARTWORK_SIZE_WIDTH[size], 80, webp);
  }

  return fitRemoteArtworkUrl(value, ARTWORK_SIZE_WIDTH[size], 80, webp);
}

/** Convenience for headers that receive an already-built artwork URL. */
export function getArtworkUrlForRole(
  url: string | null | undefined,
  role: ArtworkRole,
): string {
  return fitArtworkUrlToQuality(url, role);
}
