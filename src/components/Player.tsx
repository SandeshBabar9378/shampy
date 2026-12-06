"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Pause, Play, SkipBack, SkipForward, Volume2, VolumeX,
  Loader2, Mic2, Moon, ListMusic, Maximize2
} from "lucide-react";
import { CHALEYA_TRACK } from "@/lib/musicProvider";
import { usePlayer } from "@/context/PlayerContext";
import { usePlaybackTime } from "@/context/playbackClock";
import { useAppShell } from "@/context/AppShellContext";
import { useDominantColor } from "@/hooks/useDominantColor";
import { useDataMode } from "@/hooks/useDataMode";
import { useImageQuality } from "@/hooks/useImageQuality";
import {
  applyStableArtworkFallback,
  getTrackArtworkFallbackUrl,
  getTrackArtworkUrl,
  getStableTrackArtworkUrl,
} from "@/lib/artwork";
import {
  AnimatedHeart,
  AnimatedListPlus,
  AnimatedPlayPause,
  AnimatedRepeat,
  AnimatedShuffle,
} from "@/components/animations/MotionIcons";
import "@/components/ui/MotionIcons.css";
import { LyricsPanel } from "@/components/LyricsPanel";
import { MobilePlayer } from "@/components/MobilePlayer";

// Heavy overlays are client-only and stay out of the initial Player bundle.
// They mount on demand, so a null placeholder is only ever visible for a frame.
const NowPlayingFullscreen = dynamic(
  () => import("@/components/NowPlayingFullscreen").then((m) => m.NowPlayingFullscreen),
  { ssr: false, loading: () => null },
);
const SleepTimer = dynamic(
  () => import("@/components/SleepTimer").then((m) => m.SleepTimer),
  { ssr: false, loading: () => null },
);
const QueueReorder = dynamic(
  () => import("@/components/QueueReorder").then((m) => m.QueueReorder),
  { ssr: false, loading: () => null },
);

function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

/** The phone mini player that floats above the bottom dock. */
function MobileMiniBar({
  cover,
  title,
  artist,
  isPlaying,
  onOpen,
  onToggle,
  onNext,
}: {
  cover: string;
  title: string;
  artist: string;
  isPlaying: boolean;
  onOpen: () => void;
  onToggle: () => void;
  onNext: () => void;
}) {
  return (
    <div className="shubhu-mobile-mini-bar flex items-center gap-3 rounded-[18px] px-2.5 py-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={cover}
        alt=""
        crossOrigin="anonymous"
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={(event) => applyStableArtworkFallback(event.currentTarget)}
        onClick={onOpen}
        className="h-[46px] w-[46px] shrink-0 cursor-pointer rounded-[11px] object-cover"
        suppressHydrationWarning
      />
      <button
        type="button"
        onClick={onOpen}
        className="min-w-0 flex-1 cursor-pointer text-left"
      >
        <p className="truncate text-[13.5px] font-semibold leading-tight text-white">{title}</p>
        <p className="mt-0.5 truncate text-[11px] leading-tight text-[var(--color-neutral-400)]">{artist}</p>
      </button>
      <button
        type="button"
        onClick={onToggle}
        aria-label={isPlaying ? "Pause" : "Play"}
        className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center text-white shubhu-press"
      >
        {isPlaying ? (
          <Pause className="h-[18px] w-[18px] fill-current" strokeWidth={1.5} />
        ) : (
          <Play className="ml-0.5 h-[18px] w-[18px] fill-current" strokeWidth={1.5} />
        )}
      </button>
      <button
        type="button"
        onClick={onNext}
        aria-label="Next"
        className="mr-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center text-white shubhu-press"
      >
        <SkipForward className="h-[18px] w-[18px] fill-current" />
      </button>
    </div>
  );
}

interface PlayerProps {
  /** Home renders the bar inside the center region with equal side gutters. */
  embedded?: boolean;
  /** /settings drops the desktop footer; the phone chrome is controlled by hideMobile. */
  hideDesktop?: boolean;
  /** /settings drops the phone mini-player and expanded player as well. */
  hideMobile?: boolean;
}

export function Player({ embedded = false, hideDesktop = false, hideMobile = false }: PlayerProps) {
  const {
    currentTrack, isPlaying,
    volume, isMuted, isShuffle, isRepeat, isResolving,
    likedSongIds, togglePlay, playTrack, nextTrack, prevTrack,
    seek, setVolume, toggleMute, toggleShuffle, toggleRepeat, toggleLike,
    mobileExpanded, setMobileExpanded, playlists, addToPlaylist,
    sleepEndsAt, sleepRemainingSeconds, sleepAtEndOfSong, sleepTimerNotice,
    crossfade, setCrossfade,
  } = usePlayer();
  // Live position comes from the isolated clock so time ticks do not rebuild
  // the whole player context.
  const { currentTime, duration } = usePlaybackTime();

  const [isSeeking, setIsSeeking] = useState(false);
  const [seekVal, setSeekVal] = useState(0);
  const [showPlaylistDropdown, setShowPlaylistDropdown] = useState(false);
  const [addedSuccess, setAddedSuccess] = useState(false);
  const [isVolumeOpen, setIsVolumeOpen] = useState(false);
  const volumeControlRef = useRef<HTMLDivElement | null>(null);

  // Metrolist Feature Modals
  const [showLyrics, setShowLyrics] = useState(false);
  const [showNowPlaying, setShowNowPlaying] = useState(false);
  const [showSleepTimer, setShowSleepTimer] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const { mode } = useDataMode();
  // Re-render the bar when the saved image quality changes.
  useImageQuality();
  const { showRightPanel, sidebarCollapsed } = useAppShell();
  const panelsOpen = !sidebarCollapsed || showRightPanel;
  // Left sidebar is open when not collapsed; right panel is open when shown.
  const bothSidebarsOpen = !sidebarCollapsed && showRightPanel;

  // The bar lives inside the center column: toggling either sidebar changes
  // its width without a window resize. Watch the bar itself, not the viewport.
  const footerRef = useRef<HTMLElement | null>(null);
  const [compactPlayer, setCompactPlayer] = useState(false);
  const hasTrack = Boolean(currentTrack);
  useEffect(() => {
    const element = footerRef.current;
    if (!element) return;
    const measure = () => setCompactPlayer(element.clientWidth < 760);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasTrack]);

  useEffect(() => {
    if (!isVolumeOpen) return;
    const handleOutsideClick = (event: PointerEvent) => {
      if (volumeControlRef.current && !volumeControlRef.current.contains(event.target as Node)) {
        setIsVolumeOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsVolumeOpen(false);
    };
    document.addEventListener("pointerdown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isVolumeOpen]);

  // If either panel closes, drop the popup state so it can't reappear later
  // without a fresh icon click when both panels are open again.
  useEffect(() => {
    if (!bothSidebarsOpen) queueMicrotask(() => setIsVolumeOpen(false));
  }, [bothSidebarsOpen]);

  const cover = getTrackArtworkUrl(currentTrack, "hq", mode);
  const dominantColor = useDominantColor(getTrackArtworkUrl(currentTrack, "hq", mode));
  // The mobile bar keeps the track's stored artwork URL; the desktop footer
  // above continues to use the original resolver and is intentionally unchanged.
  const mobileCover = getStableTrackArtworkUrl(currentTrack, "hq", mode);

  // In embedded mode the bar is positioned inside the center flex region with
  // matching left/right gutters, so it stays centered as either sidebar changes.
  // Detail pages keep the original fixed, viewport-wide bar.
  const positionClasses = embedded
    ? "absolute bottom-3 left-3 right-3"
    : "fixed bottom-3 left-4 right-4";

  // Before the first play the phone still shows a real, resumable song in the
  // mini bar. Desktop keeps its empty footer exactly as before.
  if (!currentTrack) {
    if (hideMobile) return null;
    return (
      <div className="shubhu-mobile-mini-dock sm:hidden fixed left-3 right-3 z-40">
        <MobileMiniBar
          cover={getStableTrackArtworkUrl(CHALEYA_TRACK, "hq", mode)}
          title={CHALEYA_TRACK.title}
          artist={CHALEYA_TRACK.artist}
          isPlaying={false}
          onOpen={() => void playTrack(CHALEYA_TRACK)}
          onToggle={() => void playTrack(CHALEYA_TRACK)}
          onNext={nextTrack}
        />
      </div>
    );
  }

  const isLiked = likedSongIds.has(currentTrack.id);
  const sleepTimerRunning = sleepEndsAt !== null || sleepAtEndOfSong;
  const sleepLabel = sleepAtEndOfSong ? "END" : formatTime(sleepRemainingSeconds);
  const effectiveTime = isSeeking ? seekVal : currentTime;
  const seekPercent = duration > 0 ? Math.min(100, Math.max(0, (effectiveTime / duration) * 100)) : 0;
  const volumeVal = isMuted ? 0 : volume;
  const volumePercent = Math.min(100, Math.max(0, volumeVal * 100));

  const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setIsSeeking(true);
    setSeekVal(Number(e.target.value));
  };
  const handleSeekCommit = () => { setIsSeeking(false); seek(seekVal); };

  const toggleSleepTimerMenu = () => {
    setShowSleepTimer((open) => !open);
    setShowLyrics(false);
    setShowQueue(false);
  };

  return (
    <>
      {/* ══════════════════════════════════════════════════════════════════════
          DESKTOP PLAYER BAR — Floating rounded pill with thin border
      ══════════════════════════════════════════════════════════════════════ */}
      <footer
        ref={footerRef}
        style={{
          background: `linear-gradient(
            to right,
            rgba(${dominantColor}, 0.25) 0%,
            rgba(var(--player-surface-rgb), 0.94) 40%
          )`,
          backdropFilter: "blur(24px)",
        }}
        className={`${hideDesktop ? "hidden" : "hidden sm:flex"} ${positionClasses} shubhu-ui-controls flex-nowrap min-w-0 h-22 rounded-2xl border border-white/10 items-center justify-between select-none z-40 shadow-2xl transition-all duration-500 ${compactPlayer ? "gap-2 px-3" : "gap-4 px-5"}`}
      >

        {/* LEFT — track info */}
        <div className={`flex items-center min-w-0 overflow-hidden ${compactPlayer ? "gap-2" : "gap-3"} ${panelsOpen ? "w-[28%] shrink-0" : "flex-1"}`}>
          <div
            onClick={() => setMobileExpanded(true)}
            className="flex items-center gap-3 cursor-pointer min-w-0 flex-1 group"
            title="Open full player"
          >
            <div className="relative w-14 h-14 rounded-md overflow-hidden bg-neutral-900 shrink-0 border border-neutral-800">
              <img
                src={cover}
                alt={currentTrack.title}
                crossOrigin="anonymous"
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  e.currentTarget.src = getTrackArtworkFallbackUrl(currentTrack, "hq", mode);
                }}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                suppressHydrationWarning
              />
              {isResolving && (
                <div className="theme-dark-surface absolute inset-0 bg-[rgba(var(--mp-shadow-rgb),0.6)] flex items-center justify-center">
                  <Loader2 className="w-5 h-5 text-emerald-400 animate-spin" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white truncate group-hover:text-emerald-400 transition-colors">{currentTrack.title}</p>
              <p className="text-xs text-neutral-400 truncate">{currentTrack.artist}</p>
              {isResolving && (
                <p className="text-[10px] text-emerald-400 flex items-center gap-1 font-mono">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Streaming via YT
                </p>
              )}
            </div>
          </div>
          <button
            onClick={() => toggleLike(currentTrack)}
            className={`player-like-btn shubhu-like-btn p-1.5 transition-transform active:scale-90 cursor-pointer shrink-0 ${
              isLiked ? "text-emerald-500" : "text-neutral-400 hover:text-white"
            }`}
            title={isLiked ? "Remove from Liked Songs" : "Save to Liked Songs"}
            aria-pressed={isLiked}
            aria-label={isLiked ? "Remove from Liked Songs" : "Save to Liked Songs"}
          >
            <AnimatedHeart
              filled={isLiked}
              className="w-5 h-5"
              burstColor={isLiked ? "var(--theme-accent)" : undefined}
            />
          </button>
        </div>

        {/* CENTER — controls + progress */}
        <div className={`flex min-w-0 flex-col items-center gap-1.5 overflow-hidden ${panelsOpen ? "flex-1" : "flex-[2]"} ${compactPlayer || panelsOpen ? "" : "w-2/4 max-w-lg"}`}>
          <div className="flex shrink-0 items-center gap-3 lg:gap-6">
            {/* Shuffle */}
            <button
              onClick={toggleShuffle}
              title={isShuffle ? "Shuffle on" : "Shuffle off"}
              aria-pressed={isShuffle}
              className={`shubhu-icon-toggle relative cursor-pointer transition-colors active:scale-90 ${
                isShuffle ? "text-emerald-400" : "text-white hover:text-white/80"
              }`}
            >
              <AnimatedShuffle active={isShuffle} className="w-4 h-4" />
              {isShuffle && (
                <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 bg-emerald-400 rounded-full" />
              )}
            </button>

            <button onClick={prevTrack} title="Previous"
              className="text-white hover:text-white/80 cursor-pointer active:scale-90 transition-transform">
              <SkipBack className="w-5 h-5 fill-current" />
            </button>

            <button
              onClick={togglePlay}
              disabled={isResolving}
              title={isPlaying ? "Pause" : "Play"}
              aria-label={isPlaying ? "Pause" : "Play"}
              className="w-9 h-9 rounded-full bg-[var(--theme-accent)] text-[var(--theme-accent-contrast)] flex items-center justify-center hover:scale-105 active:scale-95 transition-all shadow-md cursor-pointer disabled:opacity-60"
            >
              <AnimatedPlayPause playing={isPlaying} className="w-4 h-4 text-[var(--theme-accent-contrast)]" />
            </button>

            <button onClick={nextTrack} title="Next"
              className="text-white hover:text-white/80 cursor-pointer active:scale-90 transition-transform">
              <SkipForward className="w-5 h-5 fill-current" />
            </button>

            {/* Repeat */}
            <button
              onClick={toggleRepeat}
              title={isRepeat ? "Repeat on" : "Repeat off"}
              aria-pressed={isRepeat}
              className={`shubhu-icon-toggle relative cursor-pointer transition-colors active:scale-90 ${
                isRepeat ? "text-emerald-400" : "text-white hover:text-white/80"
              }`}
            >
              <AnimatedRepeat active={isRepeat} className="w-4 h-4" />
              {isRepeat && (
                <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 bg-emerald-400 rounded-full" />
              )}
            </button>
          </div>

          {/* Progress bar */}
          <div className="group flex flex-1 w-full min-w-0 items-center gap-2 overflow-hidden font-mono text-[10px] text-neutral-400 sm:text-xs">
            <span className="w-9 shrink-0 text-right sm:w-10">{formatTime(isSeeking ? seekVal : currentTime)}</span>
            <input
              type="range"
              min={0}
              max={duration || 100}
              value={isSeeking ? seekVal : currentTime}
              onChange={handleSeekChange}
              onMouseUp={handleSeekCommit}
              onTouchEnd={handleSeekCommit}
              style={{
                background: `linear-gradient(to right, var(--theme-accent) ${seekPercent}%, var(--theme-slider-track) ${seekPercent}%)`,
              }}
              className="min-w-0 flex-1 h-1 rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:transition-transform [&::-webkit-slider-thumb]:hover:scale-125"
            />
            <span className="w-9 shrink-0 text-left sm:w-10">{formatTime(duration)}</span>
          </div>
        </div>

        {/* RIGHT — volume + crossfade + controls */}
        <div className={`flex items-center justify-end gap-1.5 lg:gap-2 min-w-0 ${panelsOpen ? "shrink-0" : "flex-1"} ${compactPlayer || panelsOpen ? "" : "w-[28%]"}`}>
          {/* Crossfade toggle */}
          <div className="relative flex shrink-0 items-center gap-2">
            <button
              onClick={() => setCrossfade(crossfade === null ? 5 : null)}
              title={crossfade === null ? "Enable crossfade" : "Disable crossfade"}
              className="p-1 rounded-md cursor-pointer hover:bg-neutral-800 transition-colors"
              style={{ color: crossfade === null ? "white" : "emerald-400" }}
            >
              {crossfade === null ? (
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 18l6-6-6-6" />
                </svg>
              ) : (
                <svg className="w-4 h-4 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 18l6-6-6-6" />
                  <circle cx="3" cy="3" r="2" />
                  <circle cx="21" cy="3" r="2" />
                </svg>
              )}
            </button>
            <span className="text-[10px] text-neutral-400">{crossfade === null ? "OFF" : crossfade + "s"}</span>
          </div>

          {/* Crossfade slider - visible only when crossfade is enabled */}
          {crossfade !== null && (
            <div className="mt-1 w-full">
              <label className="text-[10px] text-neutral-400 mb-1 block">
                Crossfade duration
              </label>
              <input
                type="range"
                min={0}
                max={10}
                step={0.5}
                value={crossfade}
                onChange={(e) => setCrossfade(Number(e.target.value))}
                style={{
                  background: `linear-gradient(to right, var(--theme-accent) ${crossfade != null ? (crossfade / 10) * 100 : 0}%, var(--theme-slider-track) ${crossfade != null ? (crossfade / 10) * 100 : 0}%)`,
                }}
                className="w-full h-2 rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:transition-transform [&::-webkit-slider-thumb]:hover:scale-125"
              />
            </div>
          )}

          <div ref={volumeControlRef} className="relative flex shrink-0">
            <button
              onClick={() => setIsVolumeOpen((open) => !open)}
              className="text-white hover:text-white/80 cursor-pointer transition-colors"
              title="Volume"
              aria-label="Volume controls"
              aria-expanded={bothSidebarsOpen && isVolumeOpen}
            >
              {isMuted || volume === 0
                ? <VolumeX className="w-5 h-5 text-red-400" />
                : <Volume2 className="w-5 h-5" />}
            </button>
            {bothSidebarsOpen && isVolumeOpen && (
              <div className="absolute bottom-full left-1/2 z-50 mb-3 flex h-36 w-10 -translate-x-1/2 flex-col items-center justify-center gap-2 rounded-xl border border-white/10 bg-neutral-900/95 p-2 shadow-2xl backdrop-blur-xl">
                <button
                  onClick={toggleMute}
                  className="text-neutral-300 hover:text-white cursor-pointer transition-colors"
                  title={isMuted ? "Unmute" : "Mute"}
                  aria-label={isMuted ? "Unmute" : "Mute"}
                >
                  {isMuted || volume === 0
                    ? <VolumeX className="w-4 h-4 text-red-400" />
                    : <Volume2 className="w-4 h-4" />}
                </button>
                <div className="relative h-24 w-6">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    style={{
                      background: `linear-gradient(to right, var(--theme-accent) ${volumePercent}%, var(--theme-slider-track) ${volumePercent}%)`,
                      transform: "translate(-50%, -50%) rotate(-90deg)",
                    }}
                    aria-label="Volume level"
                    className="absolute left-1/2 top-1/2 h-1 w-24 rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>
          {!bothSidebarsOpen && (
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={isMuted ? 0 : volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              style={{
                background: `linear-gradient(to right, var(--theme-accent) ${volumePercent}%, var(--theme-slider-track) ${volumePercent}%)`,
              }}
              aria-label="Volume"
              className="w-[clamp(60px,10vw,100px)] min-w-0 h-1 rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:cursor-pointer"
            />
          )}

          {/* Add to Playlist button right of volume */}
          <div className="relative flex shrink-0 items-center gap-1">
            {/* Lyrics side panel */}
            <button
              onClick={() => {
                setShowLyrics(!showLyrics);
                setShowQueue(false);
                setShowSleepTimer(false);
                setShowNowPlaying(false);
              }}
              className={`${compactPlayer ? "hidden" : "hidden md:block"} p-1.5 cursor-pointer transition-colors ${
                showLyrics ? "text-emerald-400" : "text-white hover:text-white/80"
              }`}
              title="Lyrics"
            >
              <Mic2 className="w-4 h-4" />
            </button>

            <button
              onClick={() => {
                setShowQueue(!showQueue);
                setShowLyrics(false);
                setShowSleepTimer(false);
              }}
              className={`${compactPlayer ? "hidden" : "hidden md:block"} p-1.5 cursor-pointer transition-colors ${
                showQueue ? "text-emerald-400" : "text-white hover:text-white/80"
              }`}
              title="Queue"
            >
              <ListMusic className="w-4 h-4" />
            </button>

            <div className={`${compactPlayer ? "hidden" : "hidden lg:flex"} items-center gap-1`}>
              <div className="relative">
                <button
                  onClick={toggleSleepTimerMenu}
                  className={`p-1.5 cursor-pointer transition-colors ${
                    showSleepTimer ? "text-emerald-400" : "text-white hover:text-white/80"
                  }`}
                  title="Sleep Timer"
                >
                  <Moon className="w-4 h-4" />
                </button>
              </div>
              {sleepTimerRunning && (
                <span className="min-w-[30px] text-[10px] font-mono text-emerald-400">{sleepLabel}</span>
              )}
            </div>

            <button
              onClick={() => setShowPlaylistDropdown(!showPlaylistDropdown)}
              className={`${compactPlayer ? "hidden" : "hidden xl:block"} p-1.5 cursor-pointer transition-colors ${
                addedSuccess ? "text-emerald-400" : "text-white hover:text-white/80"
              }`}
              title="Add to Playlist"
              aria-label="Add to Playlist"
            >
              <AnimatedListPlus added={addedSuccess} className="w-4 h-4" />
            </button>

            <button
              onClick={() => {
                setShowNowPlaying(true);
                setShowLyrics(false);
                setShowSleepTimer(false);
                setShowQueue(false);
              }}
              className="p-1.5 cursor-pointer text-white hover:text-white/80 transition-colors"
              title="Now Playing"
            >
              <Maximize2 className="w-4 h-4" />
            </button>

            {/* Overlays */}
            {showLyrics && (
              <div className="absolute right-0 bottom-12 z-50">
                <LyricsPanel onClose={() => setShowLyrics(false)} />
              </div>
            )}

            {showQueue && (
              <div className="absolute right-0 bottom-12 z-50">
                <QueueReorder onClose={() => setShowQueue(false)} />
              </div>
            )}

            {showSleepTimer && (
              <div className="absolute right-0 bottom-12 z-50">
                <SleepTimer onClose={() => setShowSleepTimer(false)} />
              </div>
            )}

            {showPlaylistDropdown && (
              <div className="absolute right-0 bottom-12 w-48 bg-neutral-900 border border-neutral-800 rounded-lg shadow-2xl p-1 z-50">
                <p className="text-[10px] uppercase font-semibold text-neutral-500 px-2 py-1">
                  Add to Playlist
                </p>
                {playlists.length === 0 ? (
                  <p className="text-xs text-neutral-500 px-2 py-1.5 italic">No playlists</p>
                ) : (
                  playlists.map((pl) => (
                    <button
                      key={pl.id}
                      onClick={async () => {
                        await addToPlaylist(pl.id, currentTrack);
                        setShowPlaylistDropdown(false);
                        setAddedSuccess(true);
                        setTimeout(() => setAddedSuccess(false), 2000);
                      }}
                      className="w-full text-left px-2 py-1.5 rounded hover:bg-neutral-800 text-xs text-neutral-200 truncate cursor-pointer"
                    >
                      {pl.name}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </footer>

      {/* Transient sleep timer notice — visible on both desktop and mobile */}
      {!hideMobile && sleepTimerNotice && (
        <div className="fixed bottom-28 left-1/2 z-50 -translate-x-1/2 rounded-full border border-neutral-700 bg-neutral-900 px-4 py-2 text-xs text-white shadow-2xl pointer-events-none">
          {sleepTimerNotice}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          MOBILE MINI-PLAYER — visible only on mobile (sm:hidden).
          The full-screen player is a separate isolated component so the
          desktop footer and NowPlayingFullscreen remain untouched.
      ══════════════════════════════════════════════════════════════════════ */}
      {!hideMobile && (
        <div
          className={`shubhu-mobile-mini-dock sm:hidden fixed left-3 right-3 z-40 ${
            mobileExpanded ? "pointer-events-none" : ""
          }`}
        >
          {!mobileExpanded && (
            <MobileMiniBar
              cover={mobileCover}
              title={currentTrack.title}
              artist={currentTrack.artist}
              isPlaying={isPlaying}
              onOpen={() => setMobileExpanded(true)}
              onToggle={togglePlay}
              onNext={nextTrack}
            />
          )}
        </div>
      )}

      {!hideMobile && mobileExpanded && (
        <div className="sm:hidden">
          <MobilePlayer onClose={() => setMobileExpanded(false)} />
        </div>
      )}

      {/* Full-Screen Now Playing Overlay */}
      {!hideMobile && (
        <NowPlayingFullscreen
          isOpen={showNowPlaying}
          onClose={() => setShowNowPlaying(false)}
        />
      )}
    </>
  );
}
