import { getActiveDataMode, markDataModeHydrated, setActiveDataMode } from "./dataMode";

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
export type ArtworkSize = "mq" | "hq" | "sd" | "max";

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
 * Chooses the YouTube thumbnail size for a role. Balanced returns the caller's
 * requested size unchanged, which is what keeps existing URLs identical.
 */
export function resolveArtworkSize(
  requested: ArtworkSize,
  role: ArtworkRole = "list",
): ArtworkSize {
  const quality = getActiveImageQuality();
  if (quality === "data-saver") return "mq";
  if (quality === "high" && role === "large") return "max";
  return requested;
}

/**
 * Rewrites an existing i.ytimg.com URL to the active size. Other hosts
 * (googleusercontent, Unsplash, local files) are left untouched.
 */
export function fitArtworkUrlToQuality(
  url: string | null | undefined,
  role: ArtworkRole = "list",
): string {
  const value = url || "";
  if (!value || !value.includes("i.ytimg.com")) return value;

  const quality = getActiveImageQuality();
  let target: ArtworkSize | null = null;
  if (quality === "data-saver") target = "mq";
  else if (quality === "high" && role === "large") target = "max";
  if (!target) return value;

  return value.replace(
    /\/(maxres|sd|hq|mq)default\.jpg(?=[?#]|$)/,
    `/${target}default.jpg`,
  );
}

/** Convenience for headers that receive an already-built artwork URL. */
export function getArtworkUrlForRole(
  url: string | null | undefined,
  role: ArtworkRole,
): string {
  return fitArtworkUrlToQuality(url, role);
}
