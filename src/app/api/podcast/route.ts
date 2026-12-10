import { NextRequest, NextResponse } from "next/server";
import { getYouTubeThumbnailUrl } from "@/lib/artwork";
import {
  rankPodcastShows,
  orderPodcastShelves,
  buildMadeForYouShelf,
  isIndianPodcastShow,
  type PodcastRankSignals,
} from "@/lib/podcastRecommend";

type JsonObject = Record<string, unknown>;

const BROWSE_URL = "https://music.youtube.com/youtubei/v1/browse";
const SEARCH_URL = "https://music.youtube.com/youtubei/v1/search";

const REQUEST_HEADERS: Record<string, string> = {
  "Content-Type": "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Referer: "https://music.youtube.com/",
  Origin: "https://music.youtube.com",
};

const REQUEST_CONTEXT = {
  client: {
    clientName: "WEB_REMIX",
    clientVersion: "1.20240101.01.00",
    hl: "en",
    gl: "US",
  },
};

// Metrolist SearchFilter params (innertube). Podcasts are browsable like
// albums/playlists on YouTube Music; episodes are regular videos.
const PODCAST_FILTER_PARAMS = "EgcKAQIIAw%3D%3D";

interface PodcastShow {
  browseId: string;
  title: string;
  author: string;
  thumbnail: string;
}

interface PodcastEpisode {
  videoId: string;
  title: string;
  show: string;
  thumbnail: string;
  duration: number;
  meta?: string;
  description?: string;
}

function asObject(value: unknown): JsonObject | undefined {
  return typeof value === "object" && value !== null ? (value as JsonObject) : undefined;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function runsText(value: unknown): string {
  return asArray(asObject(value)?.runs)
    .map((run) => asString(asObject(run)?.text))
    .join("")
    .trim();
}

function parseDuration(text: string): number {
  if (!text) return 0;
  const parts = text.split(":").map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function isDurationText(text: string): boolean {
  return /^\d{1,2}(:\d{2}){1,2}$/.test(text);
}

function isMetadataSeparator(text: string): boolean {
  return /^[•&,;:|/]+$/.test(text);
}

function lastThumbnailUrl(value: unknown, videoId?: string): string {
  const renderer = asObject(value);
  const thumbnailRenderer = asObject(renderer?.musicThumbnailRenderer);
  const thumbnails = asArray(
    asObject(thumbnailRenderer?.thumbnail)?.thumbnails,
  ) as { url?: string }[];
  return getYouTubeThumbnailUrl(thumbnails, videoId);
}

/**
 * Podcast/show artwork mostly lives on yt3.googleusercontent.com (429-prone)
 * and i.ytimg.com/pl_c signed covers. The pl_c ones only load from
 * music.youtube.com itself — browsers hit CORS (ACAO is that origin only)
 * and bare server fetches 404 — so every show cover goes through the
 * same-origin /api/image proxy (which now sends the YouTube headers).
 * Episode videos keep their i.ytimg.com mqdefault cover instead.
 */
function podcastCoverUrl(rawUrl: string | undefined, size = 320): string {
  const value = (rawUrl || "").trim();
  if (!value) return "";
  if (value.includes("i.ytimg.com/vi/")) {
    return value.replace(/\/(maxres|sd|hq|default)\.jpg(?=[?#]|$)/, "/mqdefault.jpg");
  }
  if (/^https?:\/\//i.test(value)) {
    return `/api/image?url=${encodeURIComponent(value)}&size=${size}&q=80`;
  }
  return value;
}

/** Subtitle fields after dropping the "Podcast"/"Episode" type label. */
function subtitleFields(runs: unknown): string[] {
  const texts = asArray(asObject(runs)?.runs)
    .map((r) => asString(asObject(r)?.text))
    .join("")
    .split("•")
    .map((t) => t.trim())
    .filter(Boolean)
    .filter((t) => !isMetadataSeparator(t))
    .filter((t) => {
      const lower = t.toLowerCase();
      return lower !== "podcast" && lower !== "episode";
    });
  return texts;
}

const NON_PODCAST_TYPES = new Set([
  "song",
  "video",
  "single",
  "ep",
  "album",
  "playlist",
  "artist",
  "profile",
]);

function subtitleTypeOf(runs: unknown): string {
  const first = asArray(asObject(runs)?.runs)
    .map((r) => asString(asObject(r)?.text))
    .join("")
    .split("•")[0]
    ?.trim()
    .toLowerCase();
  return first || "";
}

/** Podcast shows are browse rows whose subtitle type is literally "Podcast".
 *  Anything else (song/artist/album/playlist browse, community playlist
 *  cards, radio stations) is rejected — that mix is what put Shreya Ghoshal
 *  (Artist) and MC Stan albums into the hub as fake "podcasts". */
function isPodcastShowRow(renderer: JsonObject): boolean {
  const flexColumns = asArray(renderer.flexColumns);
  const subtitleRuns = asObject(asObject(flexColumns[1])?.musicResponsiveListItemFlexColumnRenderer)?.text;
  const type = subtitleTypeOf({ runs: asArray(asObject(subtitleRuns)?.runs) });
  if (type === "podcast") return true;
  if (NON_PODCAST_TYPES.has(type)) return false;
  // Unlabelled rows: only accept a browse target (never a plain video row).
  const browseEndpoint = asObject(asObject(renderer.navigationEndpoint)?.browseEndpoint);
  return Boolean(asString(browseEndpoint?.browseId));
}

/** A single episode row from a podcast show browse response. */
function parseEpisodeItem(value: unknown, showTitle: string): PodcastEpisode | null {
  const renderer = asObject(asObject(value)?.musicResponsiveListItemRenderer);
  if (!renderer) return null;

  const flexColumns = asArray(renderer.flexColumns);
  const title = runsText(asObject(asObject(flexColumns[0])?.musicResponsiveListItemFlexColumnRenderer)?.text);
  if (!title) return null;

  const navEndpoint = asObject(renderer.navigationEndpoint);
  const watchEndpoint = asObject(navEndpoint?.watchEndpoint);
  const overlayContent = asObject(
    asObject(asObject(renderer.overlay)?.musicItemThumbnailOverlayRenderer)?.content,
  );
  const overlayPlayButton = asObject(
    asObject(overlayContent)?.musicPlayButtonRenderer,
  );
  const videoId =
    asString(watchEndpoint?.videoId) ||
    asString(asObject(asObject(overlayPlayButton?.playNavigationEndpoint)?.watchEndpoint)?.videoId) ||
    asString(asObject(renderer.playlistItemData)?.videoId);
  if (!videoId) return null;

  const subtitleRuns = asObject(asObject(flexColumns[1])?.musicResponsiveListItemFlexColumnRenderer)?.text;
  const fields = subtitleFields(subtitleRuns);
  const durationField = fields.find(isDurationText) || "";
  const metaFields = fields.filter((f) => !isDurationText(f));

  const fixedTexts = asArray(renderer.fixedColumns).map((col) =>
    runsText(asObject(asObject(col)?.musicResponsiveListItemFixedColumnRenderer)?.text),
  );
  const fixedDuration = fixedTexts.find(isDurationText) || "";

  return {
    videoId,
    title,
    show: metaFields[0] || showTitle,
    thumbnail: lastThumbnailUrl(renderer.thumbnail, videoId),
    duration: parseDuration(fixedDuration || durationField),
    meta: metaFields.slice(1).join(" • ") || undefined,
  };
}

function parseHumanDuration(text: string): number {
  const value = text.toLowerCase();
  const hours = /(\d[\d,]*)\s*(?:hr|h)\b/.exec(value)?.[1];
  const minutes = /(\d[\d,]*)\s*(?:min|m)\b/.exec(value)?.[1];
  const seconds = /(\d[\d,]*)\s*(?:sec|s)\b/.exec(value)?.[1];
  const total =
    (hours ? parseInt(hours.replace(/,/g, ""), 10) * 3600 : 0) +
    (minutes ? parseInt(minutes.replace(/,/g, ""), 10) * 60 : 0) +
    (seconds ? parseInt(seconds.replace(/,/g, ""), 10) : 0);
  return total > 0 ? total : 0;
}

/**
 * Real podcast episodes come back as musicMultiRowListItemRenderer (the
 * big episode cards). The old responsive-row parser matched nothing here,
 * which is why show pages opened with 0 episodes. Duration lives in
 * playbackProgress (" • 2 hr 19 min"), meta in subtitle ("176K views • 4h ago").
 */
function parseMultiRowEpisode(value: unknown, showTitle: string): PodcastEpisode | null {
  const renderer = asObject(asObject(value)?.musicMultiRowListItemRenderer);
  if (!renderer) return null;

  const title = runsText(renderer.title);
  const onTapWatch = asObject(asObject(renderer.onTap)?.watchEndpoint);
  const overlayPlay = asObject(
    asObject(
      asObject(asObject(renderer.overlay)?.musicItemThumbnailOverlayRenderer)?.content,
    )?.musicPlayButtonRenderer,
  );
  const overlayWatch = asObject(asObject(overlayPlay?.playNavigationEndpoint)?.watchEndpoint);
  const videoId = asString(onTapWatch?.videoId) || asString(overlayWatch?.videoId);
  if (!title || !videoId) return null;

  const subtitle = runsText(renderer.subtitle);
  const progressText = runsText(
    asObject(asObject(renderer.playbackProgress)?.musicPlaybackProgressRenderer)?.playbackProgressText,
  );
  const duration = parseHumanDuration(progressText) || parseDuration(progressText.replace(/^•\s*/, ""));
  const description = runsText(renderer.description) || undefined;

  return {
    videoId,
    title,
    show: showTitle,
    thumbnail: lastThumbnailUrl(renderer.thumbnail, videoId),
    duration,
    meta: subtitle || undefined,
    description: description?.slice(0, 600),
  };
}

/** A podcast show card from a search/browse shelf. */
function parseShowItem(value: unknown): PodcastShow | null {
  const renderer = asObject(asObject(value)?.musicResponsiveListItemRenderer);
  if (renderer) {
    if (!isPodcastShowRow(renderer)) return null;
    const flexColumns = asArray(renderer.flexColumns);
    const title = runsText(asObject(asObject(flexColumns[0])?.musicResponsiveListItemFlexColumnRenderer)?.text);
    const browseEndpoint = asObject(asObject(renderer.navigationEndpoint)?.browseEndpoint);
    const browseId = asString(browseEndpoint?.browseId);
    if (!browseId || !title) return null;
    const subtitle = runsText(asObject(asObject(flexColumns[1])?.musicResponsiveListItemFlexColumnRenderer)?.text);
    const author = subtitleFields({ runs: [{ text: subtitle }] })[0] || "";
    return {
      browseId,
      title,
      author: author || "Podcast",
      thumbnail: podcastCoverUrl(lastThumbnailUrl(renderer.thumbnail)),
    };
  }

  const card = asObject(asObject(value)?.musicCardShelfRenderer);
  if (card) {
    // Card shelves in podcast search are mostly Radio stations and mixes.
    // Only accept them when the subtitle actually says Podcast.
    const subtitleText = runsText(card.subtitle).toLowerCase();
    if (!subtitleText.includes("podcast")) return null;
    const title = runsText(card.title);
    const onTapBrowse = asObject(asObject(card.onTap)?.browseEndpoint);
    const navBrowse = asObject(asObject(card.navigationEndpoint)?.browseEndpoint);
    const browseId = asString(onTapBrowse?.browseId) || asString(navBrowse?.browseId);
    if (!browseId || !title) return null;
    const subtitle = runsText(card.subtitle);
    const author = subtitleFields({ runs: [{ text: subtitle }] })[0] || "";
    return {
      browseId,
      title,
      author: author || "Podcast",
      thumbnail: podcastCoverUrl(lastThumbnailUrl(card.thumbnail)),
    };
  }

  return null;
}

async function browseYT(payload: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(BROWSE_URL, {
    method: "POST",
    headers: REQUEST_HEADERS,
    cache: "no-store",
    body: JSON.stringify({ context: REQUEST_CONTEXT, ...payload }),
  });
  if (!res.ok) return null;
  return res.json();
}

async function searchYT(payload: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(SEARCH_URL, {
    method: "POST",
    headers: REQUEST_HEADERS,
    cache: "no-store",
    body: JSON.stringify({ context: REQUEST_CONTEXT, ...payload }),
  });
  if (!res.ok) return null;
  return res.json();
}

function sectionContents(data: unknown): unknown[] {
  const root = asObject(data);
  const contents = asObject(root?.contents);
  const tabs = asArray(asObject(contents?.tabbedSearchResultsRenderer)?.tabs);
  const tabContent = asObject(asObject(asObject(tabs[0])?.tabRenderer)?.content);
  const sections = asArray(asObject(tabContent?.sectionListRenderer)?.contents);
  if (sections.length > 0) return sections;
  return asArray(asObject(contents?.sectionListRenderer)?.contents);
}

function shelfItems(sections: unknown[]): unknown[] {
  const items: unknown[] = [];
  for (const section of sections) {
    const entry = asObject(section);
    if (!entry) continue;
    const shelf = asObject(entry.musicShelfRenderer);
    if (shelf) items.push(...asArray(shelf.contents));
    const card = asObject(entry.musicCardShelfRenderer);
    if (card) items.push(...asArray(card.contents));
    const itemSection = asObject(entry.itemSectionRenderer);
    if (itemSection) items.push(...asArray(itemSection.contents));
  }
  return items;
}

/** Podcast shows matching a query (podcast filter, then unfiltered fallback). */
async function loadShows(q: string): Promise<PodcastShow[]> {
  const trimmed = q.trim();
  const seen = new Set<string>();
  const shows: PodcastShow[] = [];

  const addFrom = (data: unknown) => {
    for (const item of shelfItems(sectionContents(data))) {
      const show = parseShowItem(item);
      if (!show || seen.has(show.browseId)) continue;
      seen.add(show.browseId);
      shows.push(show);
      if (shows.length >= 20) break;
    }
  };

  addFrom(await searchYT({ query: trimmed, params: PODCAST_FILTER_PARAMS }));
  // No unfiltered fallback: it mixes songs/artists/albums into podcast shelves
  // (the Shreya Ghoshal/MC Stan bug). Empty is better than wrong-type.
  return shows;
}

interface PodcastHubShelf {
  key: string;
  title: string;
  shows: PodcastShow[];
}

/** Curated shelves for the Podcasts hub page. Each shelf is one live search.
 *  Indian shelves come first — the audience is Indian, so Indian podcasters
 *  get promoted ahead of global ones by default. */
const HUB_QUERIES: { key: string; title: string; query: string }[] = [
  { key: "indian", title: "Indian podcasters", query: "indian podcasters hindi" },
  { key: "famous-india", title: "Famous in India", query: "best indian podcast shows" },
  { key: "hindi", title: "Hindi podcasts", query: "hindi podcast" },
  { key: "community", title: "Community podcast picks", query: "popular podcast episodes india" },
  { key: "famous", title: "Famous podcasts", query: "best podcast shows" },
  { key: "comedy", title: "Comedy podcasts", query: "comedy podcast" },
  { key: "business", title: "Business & motivation", query: "business motivation podcast" },
  { key: "truecrime", title: "True crime & stories", query: "true crime podcast" },
];

async function loadHubShelves(signals: PodcastRankSignals = {}): Promise<PodcastHubShelf[]> {
  const results = await Promise.all(
    HUB_QUERIES.map(async (shelf) => ({
      key: shelf.key,
      title: shelf.title,
      shows: await loadShows(shelf.query),
    })),
  );
  const filled = results.filter((shelf) => shelf.shows.length > 0);
  // Personalise: Indian shows first inside every shelf, shelves with more
  // Indian shows float up, and a "Made for you" shelf from device signals
  // leads the page. No signals = Indian-first defaults, still correct.
  const ordered = orderPodcastShelves(
    filled.map((shelf) => ({ ...shelf, shows: rankPodcastShows(shelf.shows, signals) })),
    signals,
  );
  const allShows = ordered.flatMap((shelf) => shelf.shows);
  const madeForYou = buildMadeForYouShelf(allShows, signals);
  const seen = new Set<string>();
  const dedupedMadeForYou = madeForYou.filter((show) => {
    if (seen.has(show.browseId)) return false;
    seen.add(show.browseId);
    return true;
  });
  if (dedupedMadeForYou.length > 0) {
    return [{ key: "made-for-you", title: "Made for you", shows: dedupedMadeForYou }, ...ordered];
  }
  return ordered;
}

function uniquePodcasters(shelves: PodcastHubShelf[]): PodcastShow[] {
  const seen = new Set<string>();
  const podcasters: PodcastShow[] = [];
  // Indian podcasters first, then everyone else in shelf order. This is
  // the "ek line mein podcaster" rail on the hub page.
  const pools = [
    shelves.flatMap((shelf) => shelf.shows.filter((show) => isIndianPodcastShow(show))),
    shelves.flatMap((shelf) => shelf.shows),
  ];
  for (const pool of pools) {
    for (const show of pool) {
      const key = show.author.toLowerCase().trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      podcasters.push(show);
      if (podcasters.length >= 16) return podcasters;
    }
  }
  return podcasters;
}

/** Full episode list for one podcast show. */
async function loadEpisodes(id: string): Promise<{
  title: string;
  author: string;
  thumbnail: string;
  description?: string;
  episodes: PodcastEpisode[];
} | null> {
  const data = await browseYT({ browseId: id });
  if (!data) return null;

  const root = asObject(data);
  const contents = asObject(root?.contents);
  const twoCol = asObject(contents?.twoColumnBrowseResultsRenderer);
  const tabs = asArray(twoCol?.tabs);
  const tabContent = asObject(asObject(asObject(tabs[0])?.tabRenderer)?.content);
  const primarySections = asArray(asObject(tabContent?.sectionListRenderer)?.contents);
  const headerSection = asObject(primarySections[0]);
  const responsiveHeader = asObject(headerSection?.musicResponsiveHeaderRenderer);

  const title = runsText(responsiveHeader?.title) || "Podcast";
  const author = runsText(responsiveHeader?.straplineTextOne) || "Podcast";
  const thumbnail = podcastCoverUrl(lastThumbnailUrl(responsiveHeader?.thumbnail), 512) || "";
  const description = runsText(responsiveHeader?.description) || undefined;

  const secondary = asObject(twoCol?.secondaryContents);
  const secondarySections = asArray(asObject(secondary?.sectionListRenderer)?.contents);
  const episodes: PodcastEpisode[] = [];
  const seen = new Set<string>();

  for (const section of secondarySections) {
    const entry = asObject(section);
    const shelf = asObject(entry?.musicShelfRenderer);
    const items = shelf ? asArray(shelf.contents) : [];
    for (const item of items) {
      const ep = parseMultiRowEpisode(item, title) || parseEpisodeItem(item, title);
      if (ep && !seen.has(ep.videoId)) {
        seen.add(ep.videoId);
        episodes.push(ep);
      }
    }
  }

  return { title, author, thumbnail, description, episodes };
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id") || "";
  const q = searchParams.get("q") || "";
  const isHub = searchParams.get("hub") === "1";

  try {
    if (id) {
      if (!/^[A-Za-z0-9_-]{10,120}$/.test(id)) {
        return NextResponse.json({ error: "Invalid podcast id" }, { status: 400 });
      }
      const show = await loadEpisodes(id);
      if (!show) {
        return NextResponse.json({ error: "Failed to fetch podcast" }, { status: 502 });
      }
      return NextResponse.json({
        id,
        title: show.title,
        author: show.author,
        thumbnail: show.thumbnail,
        description: show.description,
        episodeCount: show.episodes.length,
        episodes: show.episodes,
      });
    }

    if (isHub) {
        const signals: PodcastRankSignals = {
          queries: (searchParams.get("q") || "").split("|").map((v) => v.trim()).filter(Boolean).slice(0, 6),
          savedShows: (searchParams.get("saved") || "")
            .split("|")
            .map((entry) => {
              const [author, title] = entry.split("::").map((v) => (v || "").trim());
              return { author: author || "", title: title || "" };
            })
            .filter((entry) => entry.author || entry.title)
            .slice(0, 8),
          followedArtists: (searchParams.get("follow") || "").split("|").map((v) => v.trim()).filter(Boolean).slice(0, 8),
          tasteHints: (searchParams.get("hints") || "").split("|").map((v) => v.trim()).filter(Boolean).slice(0, 6),
          language: searchParams.get("lang") || undefined,
        };
        const shelves = await loadHubShelves(signals);
        return NextResponse.json({ podcasters: uniquePodcasters(shelves), shelves });
      }
    if (!q.trim()) {
      return NextResponse.json({ shows: [] });
    }
    const shows = await loadShows(q);
    return NextResponse.json({ shows });
  } catch (error) {
    console.error("[api/podcast] error:", error);
    return NextResponse.json({ error: "Failed to load podcasts" }, { status: 500 });
  }
}
