"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { SETTINGS_TOAST_EVENT } from "@/lib/settingsFeedback";

interface ToastState {
  id: number;
  message: string;
}

const VISIBLE_MS = 1500;
const EXIT_MS = 200;

/**
 * Single-slot global toast for Settings. Mounted once in the root layout, so a
 * setting change anywhere shows the same confirmation. A new message replaces
 * the current one instead of stacking.
 */
export function SettingsToast() {
  const [toast, setToast] = useState<ToastState | null>(null);
  const [leaving, setLeaving] = useState(false);
  const hideTimer = useRef<number | null>(null);
  const removeTimer = useRef<number | null>(null);

  useEffect(() => {
    const clearTimers = () => {
      if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
      if (removeTimer.current !== null) window.clearTimeout(removeTimer.current);
    };

    const onShow = (event: Event) => {
      const message = (event as CustomEvent<string>).detail;
      if (!message) return;
      clearTimers();
      setLeaving(false);
      setToast({ id: Date.now(), message });

      hideTimer.current = window.setTimeout(() => setLeaving(true), VISIBLE_MS);
      removeTimer.current = window.setTimeout(() => {
        setToast(null);
        setLeaving(false);
      }, VISIBLE_MS + EXIT_MS);
    };

    window.addEventListener(SETTINGS_TOAST_EVENT, onShow);
    return () => {
      window.removeEventListener(SETTINGS_TOAST_EVENT, onShow);
      clearTimers();
    };
  }, []);

  if (!toast) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-0 z-[210] flex justify-center px-4 bottom-[calc(env(safe-area-inset-bottom)_+_5.5rem)] sm:bottom-8"
    >
      <div
        key={toast.id}
        role="status"
        className={`shubhu-settings-toast flex max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-full border border-emerald-400/30 bg-[rgba(20,16,30,0.96)] px-4 py-2.5 text-[13px] font-medium text-white shadow-[0_18px_45px_-18px_rgba(0,0,0,0.9)] backdrop-blur-xl ${
          leaving ? "shubhu-settings-toast-out" : "shubhu-settings-toast-in"
        }`}
      >
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-500 text-[var(--theme-accent-contrast)]">
          <Check className="shubhu-settings-toast-check h-3.5 w-3.5" strokeWidth={3} />
        </span>
        <span className="truncate">{toast.message}</span>
      </div>
    </div>
  );
}
