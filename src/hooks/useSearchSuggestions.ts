"use client";

import { useEffect, useRef, useState } from "react";
import { getActivePodcastsEnabled } from "@/lib/podcastSettings";

export type SuggestionType = "song" | "artist" | "playlist" | "podcaster";

export interface SearchSuggestion {
  type: SuggestionType;
  id: string;
  title: string;
  subtitle: string;
  cover: string;
}

interface UseSearchSuggestionsResult {
  items: SearchSuggestion[];
  loading: boolean;
}

interface SuggestionState {
  key: string;
  items: SearchSuggestion[];
  loading: boolean;
}

const MIN_QUERY_LENGTH = 2;
const DEBOUNCE_MS = 275;
const CACHE_MAX = 30;

function isSuggestion(value: unknown): value is SearchSuggestion {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    (item.type === "song" || item.type === "artist" || item.type === "playlist" || item.type === "podcaster") &&
    typeof item.id === "string" &&
    item.id.length > 0 &&
    typeof item.title === "string" &&
    item.title.length > 0 &&
    typeof item.subtitle === "string" &&
    typeof item.cover === "string"
  );
}

/**
 * Debounced, abortable search suggestions.
 *
 * - No request until the query is at least two characters.
 * - Every new query aborts the previous request, so a late response can never
 *   overwrite a newer one.
 * - A small per-hook Map caches successful queries (max 30, oldest evicted).
 *
 * The returned items are derived from `state.key === query`, so a query change
 * shows an empty list immediately without a synchronous setState in an effect.
 */
export function useSearchSuggestions(query: string): UseSearchSuggestionsResult {
  const [state, setState] = useState<SuggestionState>({
    key: "",
    items: [],
    loading: false,
  });

  const cacheRef = useRef<Map<string, SearchSuggestion[]>>(new Map());
  const controllerRef = useRef<AbortController | null>(null);

  const key = query.trim().toLowerCase();
  const tooShort = key.length < MIN_QUERY_LENGTH;

  useEffect(() => {
    // Cancel whatever the previous query started before anything else.
    controllerRef.current?.abort();
    controllerRef.current = null;

    if (tooShort) return;

    const cached = cacheRef.current.get(key);
    if (cached) {
      // Re-insert to keep the most recently used entries at the end.
      cacheRef.current.delete(key);
      cacheRef.current.set(key, cached);
      // Deferred only so the effect body never calls setState synchronously.
      const cacheTimeout = setTimeout(() => {
        setState({ key, items: cached, loading: false });
      }, 0);
      return () => clearTimeout(cacheTimeout);
    }

    const debounce = setTimeout(() => {
      const controller = new AbortController();
      controllerRef.current = controller;
      setState({ key, items: [], loading: true });

      fetch(`/api/suggest?q=${encodeURIComponent(query.trim())}`, {
        signal: controller.signal,
      })
        .then((res) => res.json())
        .then((data: unknown) => {
          if (controller.signal.aborted) return;
          const raw = typeof data === "object" && data !== null
            ? (data as { items?: unknown }).items
            : [];
          const items = Array.isArray(raw) ? raw.filter(isSuggestion) : [];
          // Podcasts are opt-in (Settings → Podcasts). When off, podcaster
          // suggestions must never surface even though /api/suggest returns
          // them — the server can't see this device-local setting, so the
          // gate lives here, at the consumer that owns the preference.
          const next = getActivePodcastsEnabled()
            ? items
            : items.filter((item) => item.type !== "podcaster");

          cacheRef.current.set(key, next);
          while (cacheRef.current.size > CACHE_MAX) {
            const oldest = cacheRef.current.keys().next().value;
            if (oldest === undefined) break;
            cacheRef.current.delete(oldest);
          }

          setState({ key, items: next, loading: false });
        })
        .catch((error: unknown) => {
          if (
            typeof error === "object" &&
            error !== null &&
            (error as { name?: string }).name === "AbortError"
          ) {
            return;
          }
          if (!controller.signal.aborted) {
            setState({ key, items: [], loading: false });
          }
        });
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(debounce);
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, [key, tooShort, query]);

  if (tooShort || state.key !== key) {
    return { items: [], loading: false };
  }
  return { items: state.items, loading: state.loading };
}
