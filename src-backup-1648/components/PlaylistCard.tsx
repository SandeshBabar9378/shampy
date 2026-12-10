"use client";

import React from "react";
import { MoreVertical, Play } from "lucide-react";
import { Playlist } from "@/lib/types";
import { PlaylistCollage } from "./PlaylistCollage";

interface PlaylistCardProps {
  playlist: Playlist;
  onClick: () => void;
  onPlay?: () => void;
<<<<<<< Updated upstream
}

export function PlaylistCard({ playlist, onClick, onPlay }: PlaylistCardProps) {
=======
  /** Small visual variant so repeated shelves do not read as identical cards. */
  variant?: number;
  className?: string;
  /** Compact grid card used in the phone Library, where full-size cards are too big. */
  compact?: boolean;
  /** Small tag on the artwork (e.g. "Album") so mixed Library cards stay distinct. */
  badge?: string;
  /** Stable id used by the Library drag-reorder / context menu. */
  libraryId?: string;
  /** Shows the pin marker when the card is pinned to the top of the Library. */
  pinned?: boolean;
  /** Adds the grab/dashed affordance while Library reorder mode is active. */
  reorderMode?: boolean;
  /** Library cards: the ⋯ control (desktop) opens the card menu here. */
  onMenu?: (x: number, y: number) => void;
}

export function PlaylistCard({ playlist, onClick, onPlay, variant = 0, className = "", compact = false, badge, libraryId, pinned = false, reorderMode = false, onMenu }: PlaylistCardProps) {
>>>>>>> Stashed changes
  const getPlaylistTrackCount = (playlistId: string): number => {
    if (typeof window === "undefined") return playlist.tracks?.length ?? playlist.trackCount ?? 0;
    try {
      const stored = localStorage.getItem("shubhu_playlists") || localStorage.getItem("playlists") || "[]";
      const playlists: Playlist[] = JSON.parse(stored);
      const found = playlists.find((p) => p.id === playlistId);
      return found?.tracks?.length ?? playlist.tracks?.length ?? playlist.trackCount ?? 0;
    } catch {
      return playlist.tracks?.length ?? playlist.trackCount ?? 0;
    }
  };

  const trackCount = getPlaylistTrackCount(playlist.id);

  return (
    <div
      onClick={onClick}
      className="group relative bg-neutral-900/60 hover:bg-neutral-800/80 p-4 rounded-xl transition-all duration-200 cursor-pointer flex flex-col border border-neutral-800/40 hover:border-neutral-700/60 shadow-sm hover:shadow-xl hover:scale-105"
    >
      <div className="relative aspect-square w-full rounded-lg overflow-hidden mb-4 bg-neutral-800 shadow-md">
        <PlaylistCollage
          tracks={playlist.tracks}
          fallbackCoverUrl={playlist.coverUrl}
          className="w-full h-full"
        />

<<<<<<< Updated upstream
=======
        {badge && (
          <span className="absolute left-1.5 top-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white backdrop-blur-sm">
            {badge}
          </span>
        )}

        {pinned && (
          <span
            className={`absolute top-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] leading-none backdrop-blur-sm ${onMenu ? "right-12" : "right-1.5"}`}
            title="Pinned to top"
            aria-label="Pinned to top"
          >
            📌
          </span>
        )}

        {onMenu && (
          <button
            type="button"
            aria-label="More actions"
            title="More actions"
            onClick={(event) => {
              event.stopPropagation();
              const rect = event.currentTarget.getBoundingClientRect();
              onMenu(rect.left, rect.bottom + 6);
            }}
            className="absolute right-0.5 top-0.5 z-10 hidden h-11 w-11 items-center justify-center rounded-full text-white transition-colors hover:bg-black/60 focus-visible:bg-black/60 sm:flex"
          >
            <MoreVertical className="h-4 w-4" />
          </button>
        )}

>>>>>>> Stashed changes
        {onPlay && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onPlay();
            }}
            className="absolute bottom-2 right-2 w-11 h-11 bg-emerald-500 rounded-full flex items-center justify-center text-black shadow-xl shadow-black/40 opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer"
            title="Play Playlist"
          >
            <Play className="w-5 h-5 fill-black ml-0.5" />
          </button>
        )}
      </div>

      <h3 className="font-semibold text-white text-base truncate mb-1">
        {playlist.name}
      </h3>
      <p className="text-xs text-neutral-400 line-clamp-2 leading-relaxed">
        {playlist.description || `${trackCount} tracks`}
      </p>
    </div>
  );
}
