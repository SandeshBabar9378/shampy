"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";

const SPARKLE_CSS = `
.reload-sparkle__line {
  position: fixed;
  inset-inline: 0;
  top: 0;
  height: 2px;
  z-index: 3000;
  pointer-events: none;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(var(--theme-accent-rgb), 0) 30%,
    var(--theme-accent) 50%,
    rgba(var(--theme-accent-rgb), 0) 70%,
    transparent 100%
  );
  background-size: 220% 100%;
  animation: reload-sparkle-sweep 1.1s ease-in-out 1;
  opacity: 0.9;
}
.reload-sparkle__pill {
  position: fixed;
  top: calc(env(safe-area-inset-top) + 10px);
  left: 50%;
  z-index: 3000;
  pointer-events: none;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 9999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(25, 25, 34, 0.92);
  box-shadow: 0 6px 22px rgba(0, 0, 0, 0.45);
  color: var(--theme-accent-strong);
  animation: reload-sparkle-pop 1.15s ease-in-out 1 both;
}
.reload-sparkle__icon {
  animation: reload-sparkle-twinkle 0.9s ease-in-out infinite;
}
.reload-sparkle__text {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: #fff;
}
.reload-sparkle--out {
  animation: reload-sparkle-fade 320ms ease forwards;
}
@keyframes reload-sparkle-sweep {
  0% { background-position: 130% 0; opacity: 0; }
  20% { opacity: 0.9; }
  100% { background-position: -30% 0; opacity: 0; }
}
@keyframes reload-sparkle-pop {
  0% { opacity: 0; transform: translateX(-50%) translateY(-10px) scale(0.9); }
  22% { opacity: 1; transform: translateX(-50%) translateY(0) scale(1); }
  80% { opacity: 1; transform: translateX(-50%) translateY(0) scale(1); }
  100% { opacity: 0; transform: translateX(-50%) translateY(-6px) scale(0.98); }
}
@keyframes reload-sparkle-twinkle {
  0%, 100% { transform: scale(1) rotate(0deg); opacity: 0.9; }
  50% { transform: scale(1.18) rotate(12deg); opacity: 1; }
}
@keyframes reload-sparkle-fade {
  to { opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .reload-sparkle__line,
  .reload-sparkle__pill,
  .reload-sparkle__icon { animation: none; }
}
`;

/**
 * Small sparkle at the top of the page. It shows only when the page is
 * reloaded (not on the first visit and not on in-app navigation), then fades
 * away on its own. Nothing covers the screen and nothing blocks input.
 */
export function ReloadSparkle() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const nav = performance.getEntriesByType("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;
    const legacy = (performance as Performance & { navigation?: { type?: number } }).navigation;
    const isReload = nav ? nav.type === "reload" : legacy?.type === 1;
    if (!isReload) return;

    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), 1500);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible) return null;

  return (
    <>
      <style>{SPARKLE_CSS}</style>
      <div className="reload-sparkle__line" aria-hidden="true" />
      <div className="reload-sparkle__pill" role="status" aria-live="polite">
        <Sparkles className="reload-sparkle__icon h-3.5 w-3.5" />
        <span className="reload-sparkle__text">Refreshed</span>
      </div>
    </>
  );
}
