/**
 * Global Settings feedback.
 *
 * `showSettingSaved` broadcasts a one-off message that the root-mounted
 * <SettingsToast /> listens for. Keeping this as a window CustomEvent means any
 * settings surface (not only the Settings page) can confirm a save without
 * sharing React state with the toast.
 */

export const SETTINGS_TOAST_EVENT = "shubhu:settings-toast";

export const FEEDBACK_SOUND_STORAGE_KEY = "shubhu_feedback_sound";
export const DEFAULT_FEEDBACK_SOUND = false;

export function showSettingSaved(message: string): void {
  if (typeof window === "undefined" || !message) return;
  window.dispatchEvent(new CustomEvent<string>(SETTINGS_TOAST_EVENT, { detail: message }));
}

// ── Feedback sound preference ────────────────────────────────────────────────
// Default off, persisted in localStorage, and exposed through the same tiny
// external-store pattern as the other device preferences.

type SoundListener = (enabled: boolean) => void;

const soundListeners = new Set<SoundListener>();
let soundEnabled: boolean | null = null;
let soundHydrated = false;
let soundEventsBound = false;

function readStoredSound(): boolean {
  if (typeof window === "undefined") return DEFAULT_FEEDBACK_SOUND;
  try {
    return window.localStorage.getItem(FEEDBACK_SOUND_STORAGE_KEY) === "true";
  } catch {
    return DEFAULT_FEEDBACK_SOUND;
  }
}

function emitSound(next: boolean): void {
  soundEnabled = next;
  soundListeners.forEach((listener) => listener(next));
}

function onSoundStorage(event: StorageEvent): void {
  if (event.key !== FEEDBACK_SOUND_STORAGE_KEY) return;
  emitSound(event.newValue === "true");
}

function bindSoundEvents(): void {
  if (soundEventsBound || typeof window === "undefined") return;
  window.addEventListener("storage", onSoundStorage);
  soundEventsBound = true;
}

export function markFeedbackSoundHydrated(): void {
  if (soundHydrated) return;
  soundHydrated = true;
  emitSound(readStoredSound());
}

export function getFeedbackSoundEnabled(): boolean {
  if (!soundHydrated) return DEFAULT_FEEDBACK_SOUND;
  if (soundEnabled === null) soundEnabled = readStoredSound();
  return soundEnabled;
}

export function subscribeFeedbackSound(listener: SoundListener): () => void {
  soundListeners.add(listener);
  bindSoundEvents();
  return () => {
    soundListeners.delete(listener);
  };
}

export function setFeedbackSoundEnabled(next: boolean): void {
  soundHydrated = true;
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(FEEDBACK_SOUND_STORAGE_KEY, next ? "true" : "false");
    }
  } catch {
    // Storage can be unavailable; keep the in-memory value for this session.
  }
  emitSound(next);
}

// ── Tick playback ────────────────────────────────────────────────────────────
// One reusable Audio instance, volume ~0.3, replayed from the start. Must only
// be called from inside a user gesture (a setting click) so autoplay policies
// allow it.

let tickAudio: HTMLAudioElement | null = null;

export function playFeedbackTick(): void {
  if (typeof window === "undefined" || !getFeedbackSoundEnabled()) return;
  try {
    if (!tickAudio) {
      tickAudio = new Audio("/sounds/tick.mp3");
      tickAudio.preload = "auto";
    }
    tickAudio.volume = 0.3;
    tickAudio.currentTime = 0;
    const playback = tickAudio.play();
    if (playback && typeof playback.catch === "function") {
      playback.catch(() => {
        // Autoplay can still be blocked; the setting change itself is unaffected.
      });
    }
  } catch {
    // A missing/blocked audio asset must never break the setting handler.
  }
}
