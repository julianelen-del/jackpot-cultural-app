import fs from "node:fs";
import path from "node:path";
import "dotenv/config";
import {
  CountryEditionSchema,
  type CountryEdition,
  type CountrySourceConfig,
} from "../../src/lib/schema";

const SOURCES_PATH = path.join(process.cwd(), "content", "sources.json");
const COUNTRIES_DIR = path.join(process.cwd(), "content", "countries");
const CATALOG_PATH = path.join(process.cwd(), "content", "radio-catalog.json");
const EPISODES_PATH = path.join(process.cwd(), "public", "podcast", "episodes.json");
const AUDIO_DIR = path.join(process.cwd(), "public", "audio");
const RADIO_DIR = path.join(process.cwd(), "public", "radio");
const PROGRAM_PATH = path.join(RADIO_DIR, "program.json");

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const MAX_RECENT_PER_COUNTRY = 12;

export type TrackRole = "modern" | "classic" | "traditional" | "episode";

interface CatalogEntry {
  artist: string;
  title: string;
  role?: "modern" | "classic" | "traditional";
}

interface EpisodeMeta {
  id: string;
  key: string;
  week: string;
  title: string;
  subtitle: string;
  description: string;
  pubDate: string;
  fileName: string;
  cardFileName?: string;
  bytes: number;
  durationSec: number;
  countries: string[];
  headlines?: string[];
}

export interface RadioTrack {
  id: string;
  videoId: string;
  artist: string;
  title: string;
  youtubeTitle: string;
  channelName: string;
  countrySlug: string;
  countryName: string;
  countryFlag: string;
  role?: TrackRole;
  isClassic?: boolean;
  embedV3Verified?: boolean;
  episodeContext?: string;
}

export interface RadioBumper {
  id: string;
  label: string;
  audioUrl: string;
}

export interface RadioCountryBlock {
  key: string;
  label: string;
  flag: string;
  week: string;
  isWorldRoundup: boolean;
  countries: string[];
  coverImageUrl?: string;
  coverCaption?: string;
  episode: EpisodeMeta;
  musicBumper?: RadioBumper | null;
  episodeTrack: RadioTrack | null;
  countryTracks: RadioTrack[];
}

export interface RadioMusicBlock {
  key: string;
  label: string;
  flag: string;
  week: string;
  countrySlug: string;
  coverImageUrl?: string;
  coverCaption?: string;
  musicBumper?: RadioBumper | null;
  episodeTrack: RadioTrack | null;
  countryTracks: RadioTrack[];
}

export interface RadioProgram {
  generatedAt: string;
  bumpers: RadioBumper[];
  blocks: RadioCountryBlock[];
  musicOnlyBlocks?: RadioMusicBlock[];
  allEpisodes: EpisodeMeta[];
  catalogByCountry: Record<string, RadioTrack[]>;
  recentByCountry?: Record<string, RadioTrack[]>;
}

const BUMPER_DEFS: RadioBumper[] = [
  {
    id: "sep-revista",
    label: "Separador · Edición escrita",
    audioUrl: "/audio/sep-revista.mp3",
  },
  {
    id: "sep-ruleta",
    label: "Separador · Girar la ruleta",
    audioUrl: "/audio/sep-ruleta.mp3",
  },
  {
    id: "sep-spotify",
    label: "Separador · Pódcast en Spotify",
    audioUrl: "/audio/sep-spotify.mp3",
  },
  {
    id: "sep-redes",
    label: "Separador · Redes sociales",
    audioUrl: "/audio/sep-redes.mp3",
  },
];

const BAD_VIDEO_TERMS = [
  "reaction",
  "react to",
  "reacting",
  "reacts",
  "karaoke",
  "guitar lesson",
  "piano tutorial",
  "drum cover",
  "bass cover",
  "full album",
  "compilation",
  "playlist",
  "unboxing",
  "podcast",
  "interview",
  "entrevista",
  "noticias",
  "resumen",
  "teaser",
  "trailer",
  "tráiler",
  "avance",
  "netflix",
  "prime video",
  "disney+",
  "apple tv",
  "hbo",
  "temporada",
  "película",
  "pelicula",
  "official clip",
  "documentary",
  "documental",
  "documentário",
  "unheard",
  "legacy",
  "biography",
  "biografia",
  "story of",
  "making of",
  "history of",
  "behind the",
  "explained",
  "video essay",
  "album review",
  "track review",
  "mini doc",
  "plainly difficult",
  "intercity train",
  "accident",
  "crash",
  "disaster",
  "fancam",
  "forced my wife",
  "#shorts",
];

const NON_MUSIC_CAPTION_REGEX =
  /(tr[aá]iler|serie|pel[ií]cula|filme|cine|streaming|netflix|hbo|prime video|disney|temporada|avance|documental)/i;

const KNOWN_ARTIST_ORIGIN: Record<string, string> = {
  "jack white": "estados-unidos",
  "lana del rey": "estados-unidos",
  "chris isaak": "estados-unidos",
  "bob dylan": "estados-unidos",
  "taylor swift": "estados-unidos",
  "billie eilish": "estados-unidos",
  beyonce: "estados-unidos",
  "bruce springsteen": "estados-unidos",
  "lou reed": "estados-unidos",
  interpol: "estados-unidos",
  "hayley williams": "estados-unidos",
  "armand hammer": "estados-unidos",
  "new order": "reino-unido",
  "joy division": "reino-unido",
  "gary numan": "reino-unido",
  radiohead: "reino-unido",
  oasis: "reino-unido",
  blur: "reino-unido",
  pulp: "reino-unido",
  gorillaz: "reino-unido",
  underworld: "reino-unido",
  spiritualized: "reino-unido",
  "the cure": "reino-unido",
  "depeche mode": "reino-unido",
  "david bowie": "reino-unido",
  coldplay: "reino-unido",
  "arctic monkeys": "reino-unido",
  "daft punk": "francia",
  "nick cave": "australia",
  "bad bunny": "estados-unidos",
  rosalia: "espana",
  bjork: "islandia",
};

const NON_MUSIC_ENTITIES = new Set([
  "berlin",
  "londres",
  "london",
  "paris",
  "nueva york",
  "new york",
  "los angeles",
  "chicago",
  "buenos aires",
  "cordoba",
  "rosario",
  "la plata",
  "sao paulo",
  "rio de janeiro",
  "porto alegre",
  "madrid",
  "barcelona",
  "sevilla",
  "bilbao",
  "roma",
  "rome",
  "milan",
  "milano",
  "napoles",
  "tokio",
  "tokyo",
  "kioto",
  "kyoto",
  "seul",
  "seoul",
  "mumbai",
  "bombay",
  "delhi",
  "nueva delhi",
  "lagos",
  "johannesburgo",
  "johannesburg",
  "ciudad del cabo",
  "cape town",
  "sidney",
  "sydney",
  "melbourne",
  "auckland",
  "wellington",
  "dublin",
  "lisboa",
  "lisbon",
  "bruselas",
  "brussels",
  "amberes",
  "antwerp",
  "amsterdam",
  "rotterdam",
  "varsovia",
  "warsaw",
  "cracovia",
  "reikiavik",
  "reykjavik",
  "santiago",
  "valparaiso",
  "bogota",
  "medellin",
  "montevideo",
  "estocolmo",
  "stockholm",
  "gotemburgo",
  "toronto",
  "montreal",
  "vancouver",
  "guadalajara",
  "monterrey",
  "tijuana",
  "munich",
  "hamburgo",
  "hamburg",
  "colonia",
  "stuttgart",
  "manchester",
  "liverpool",
  "bristol",
  "glasgow",
  "edimburgo",
  "edinburgh",
  "blackpool",
  "mayfair",
  "escocia",
  "scotland",
  "inglaterra",
  "england",
  "europa",
  "america",
  "asia",
  "africa",
  "oceania",
  "inter city",
  "intercity",
  "national gallery",
  "royal academy",
  "berlinale",
  "defa",
  "bbc",
  "bbc radio",
  "nme",
  "mubi",
  "front row",
  "pitchfork",
  "rolling stone",
  "the guardian",
  "new yorker",
  "le monde",
  "pagina 12",
  "clarin",
  "folha",
  "spotify",
  "youtube",
  "netflix",
  "musica",
  "cine",
  "series",
  "libros",
  "teatro",
  "exhibiciones",
  "festivales",
  "beomgyu",
  "txt",
  "bts",
  "blackpink",
  "stray kids",
  "el",
  "la",
  "los",
  "las",
  "en",
  "ademas",
]);

const COUNTRY_DEMONYMS: Array<{ pattern: RegExp; slug: string }> = [
  { pattern: /\bsouth african\b/i, slug: "sudafrica" },
  { pattern: /\b(?:new zealand|new zealander)\b/i, slug: "nueva-zelanda" },
  { pattern: /\b(?:south korean|korean)\b/i, slug: "corea-del-sur" },
  { pattern: /\b(?:argentine|argentinian)\b/i, slug: "argentina" },
  { pattern: /\bbrazilian\b/i, slug: "brasil" },
  { pattern: /\bmexican\b/i, slug: "mexico" },
  { pattern: /\bamerican\b/i, slug: "estados-unidos" },
  { pattern: /\bcanadian\b/i, slug: "canada" },
  { pattern: /\bchilean\b/i, slug: "chile" },
  { pattern: /\bcolombian\b/i, slug: "colombia" },
  { pattern: /\buruguayan\b/i, slug: "uruguay" },
  { pattern: /\b(?:british|english|scottish|welsh)\b/i, slug: "reino-unido" },
  { pattern: /\birish\b/i, slug: "irlanda" },
  { pattern: /\bspanish\b/i, slug: "espana" },
  { pattern: /\bfrench\b/i, slug: "francia" },
  { pattern: /\bgerman\b/i, slug: "alemania" },
  { pattern: /\bitalian\b/i, slug: "italia" },
  { pattern: /\bswedish\b/i, slug: "suecia" },
  { pattern: /\bdutch\b/i, slug: "paises-bajos" },
  { pattern: /\bportuguese\b/i, slug: "portugal" },
  { pattern: /\bbelgian\b/i, slug: "belgica" },
  { pattern: /\bpolish\b/i, slug: "polonia" },
  { pattern: /\bicelandic\b/i, slug: "islandia" },
  { pattern: /\bjapanese\b/i, slug: "japon" },
  { pattern: /\bindian\b/i, slug: "india" },
  { pattern: /\bnigerian\b/i, slug: "nigeria" },
  { pattern: /\baustralian\b/i, slug: "australia" },
];

const wikiExtractCache = new Map<string, string | null>();

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeKey(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function hasBadVideoTerm(title: string): boolean {
  const lower = title.toLowerCase();
  const norm = normalizeKey(title);
  return BAD_VIDEO_TERMS.some(
    (term) => lower.includes(term) || norm.includes(normalizeKey(term))
  );
}

function isMusicChannelOrTitle(
  youtubeTitle: string,
  channelName: string,
  expectedArtist: string
): boolean {
  const chNorm = normalizeKey(channelName);
  const titleNorm = normalizeKey(youtubeTitle);
  const artistNorm = normalizeKey(expectedArtist);

  if (/- topic$/i.test(channelName.trim())) return true;
  if (
    /\b(vevo|records|music|bandcamp|kexp|npr|colors|sessions|official)\b/i.test(
      channelName
    )
  ) {
    return true;
  }
  if (
    /\b(official audio|official music video|official video|lyric video|audio)\b/i.test(
      youtubeTitle
    )
  ) {
    return true;
  }
  if (artistNorm.length >= 3 && chNorm.includes(artistNorm)) return true;
  if (
    artistNorm.length >= 3 &&
    titleNorm.startsWith(artistNorm) &&
    youtubeTitle.includes(" - ")
  ) {
    return true;
  }
  return false;
}

function isBlockedMusicEntity(name: string): boolean {
  const norm = normalizeKey(name);
  if (!norm || norm.length < 2) return true;
  if (NON_MUSIC_ENTITIES.has(norm)) return true;
  if (/^(el|la|los|las|de|del|the|a|an)\s+/i.test(norm) && norm.length < 7) {
    return true;
  }
  return false;
}

function belongsToAnotherCountry(
  artistOrQuery: string,
  targetSlug: string,
  catalogArtistOrigin: Map<string, string>
): boolean {
  const norm = normalizeKey(artistOrQuery);
  if (!norm) return false;

  const knownOrigin = KNOWN_ARTIST_ORIGIN[norm];
  if (knownOrigin && knownOrigin !== targetSlug) return true;

  for (const [foreignArtist, originSlug] of Object.entries(KNOWN_ARTIST_ORIGIN)) {
    if (originSlug !== targetSlug && norm.includes(foreignArtist)) {
      return true;
    }
  }

  const catalogOrigin = catalogArtistOrigin.get(norm);
  if (catalogOrigin && catalogOrigin !== targetSlug) return true;

  return false;
}

async function fetchWikipediaSummaryExtract(
  query: string
): Promise<string | null> {
  const key = normalizeKey(query);
  if (!key) return null;
  if (wikiExtractCache.has(key)) {
    return wikiExtractCache.get(key) ?? null;
  }

  try {
    const searchUrl =
      "https://en.wikipedia.org/w/api.php?" +
      new URLSearchParams({
        action: "query",
        list: "search",
        srsearch: `${query} musician OR band`,
        srlimit: "1",
        format: "json",
        origin: "*",
      }).toString();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const searchRes = await fetch(searchUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "JackpotCulturalBot/1.0" },
    });
    clearTimeout(timer);
    if (!searchRes.ok) {
      wikiExtractCache.set(key, null);
      return null;
    }

    const searchData = (await searchRes.json()) as {
      query?: { search?: Array<{ title?: string }> };
    };
    const title = searchData.query?.search?.[0]?.title;
    if (!title) {
      wikiExtractCache.set(key, null);
      return null;
    }

    const sumController = new AbortController();
    const sumTimer = setTimeout(() => sumController.abort(), 3500);
    const sumRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        title.replace(/ /g, "_")
      )}`,
      {
        signal: sumController.signal,
        headers: { "User-Agent": "JackpotCulturalBot/1.0" },
      }
    );
    clearTimeout(sumTimer);
    if (!sumRes.ok) {
      wikiExtractCache.set(key, null);
      return null;
    }

    const sumData = (await sumRes.json()) as { extract?: string };
    const extract = sumData.extract?.slice(0, 320) || null;
    wikiExtractCache.set(key, extract);
    return extract;
  } catch {
    wikiExtractCache.set(key, null);
    return null;
  }
}

async function isWrongOriginOrNonMusicViaWiki(
  artistName: string,
  targetSlug: string
): Promise<boolean> {
  const extract = await fetchWikipediaSummaryExtract(artistName);
  if (!extract) return false;

  const head = extract.slice(0, 260).replace(/\bLatin American\b/gi, "");
  const isMusicEntity =
    /\b(band|musician|singer|songwriter|rapper|dj|producer|duo|trio|quartet|composer|rock|pop|hip hop|electronic|jazz|punk|indie|record)\b/i.test(
      head
    );
  const isOtherProfession =
    /\b(author|historian|novelist|writer|painter|sculptor|film director|filmmaker|actor|actress|politician|railway|train)\b/i.test(
      head
    );

  if (!isMusicEntity && isOtherProfession) {
    return true;
  }
  if (!isMusicEntity) return false;

  if (/\bk-pop\b/i.test(head) && /\b(boy band|girl group|idol)\b/i.test(head)) {
    return true;
  }

  const matchedSlugs = new Set<string>();
  for (const d of COUNTRY_DEMONYMS) {
    if (d.pattern.test(head)) {
      matchedSlugs.add(d.slug);
    }
  }

  if (matchedSlugs.size === 0) return false;
  if (matchedSlugs.has(targetSlug)) return false;
  return true;
}

function matchesExpectedMetadata(
  youtubeTitle: string,
  channelName: string,
  expectedArtist: string,
  expectedTitle?: string
): boolean {
  if (hasBadVideoTerm(youtubeTitle) || hasBadVideoTerm(channelName)) {
    return false;
  }

  const hay = normalizeKey(`${youtubeTitle} ${channelName}`);
  const artistTokens = normalizeKey(expectedArtist)
    .split(" ")
    .filter((t) => t.length >= 3);
  const titleTokens = expectedTitle
    ? normalizeKey(expectedTitle)
        .split(" ")
        .filter((t) => t.length >= 3)
    : [];

  const artistHit =
    artistTokens.length === 0 ||
    artistTokens.some((tok) => hay.includes(tok));
  const titleHit =
    titleTokens.length === 0 || titleTokens.some((tok) => hay.includes(tok));

  if (expectedTitle) {
    return artistHit && titleHit;
  }
  return artistHit;
}

function extractVideoIdFromUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname.includes("youtu.be")) {
      const id = parsed.pathname.slice(1).split("/")[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (parsed.hostname.includes("youtube")) {
      if (parsed.pathname === "/watch") {
        const id = parsed.searchParams.get("v") || "";
        return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
      }
      if (parsed.pathname.startsWith("/embed/")) {
        const id = parsed.pathname.split("/")[2] || "";
        return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function isEmbedPlayable(videoId: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`https://www.youtube.com/embed/${videoId}`, {
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        "Accept-Language": "en-US,en;q=0.9",
        Referer: "https://jackpot-cultural-app.vercel.app/",
      },
    });
    if (!res.ok) return false;
    const html = await res.text();
    const lower = html.toLowerCase();
    if (
      html.includes('"playableInEmbed":false') ||
      html.includes('"status":"ERROR"') ||
      html.includes('"status":"UNPLAYABLE"') ||
      html.includes('"status":"LOGIN_REQUIRED"') ||
      lower.includes("playback on other websites has been disabled") ||
      lower.includes("age-restricted") ||
      lower.includes("age_restricted") ||
      lower.includes("confirm your age") ||
      lower.includes("only available on youtube") ||
      lower.includes("video unavailable") ||
      lower.includes("sign in to confirm")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function verifyYouTubeEmbeddable(
  videoId: string
): Promise<{ title: string; authorName: string } | null> {
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl)}`,
      { signal: controller.signal }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      title?: string;
      author_name?: string;
    };
    if (!data.title) return null;
    if (hasBadVideoTerm(data.title) || hasBadVideoTerm(data.author_name || "")) {
      return null;
    }

    const playable = await isEmbedPlayable(videoId);
    if (!playable) return null;

    return {
      title: data.title.trim(),
      authorName: (data.author_name || "YouTube").trim(),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function parseDurationToSeconds(label: string): number {
  const parts = label
    .trim()
    .split(":")
    .map((n) => Number.parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

async function searchYouTubeHtml(
  query: string,
  maxSeconds: number
): Promise<Array<{ videoId: string; title: string; channel: string; seconds: number }>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const res = await fetch(searchUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        "Accept-Language": "es-419,es;q=0.9,en;q=0.8",
        Cookie: "CONSENT=YES+cb.20210328-17-p0.en+FX+999",
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const candidates: Array<{
      videoId: string;
      title: string;
      channel: string;
      seconds: number;
    }> = [];
    const seen = new Set<string>();
    const matches = html.matchAll(/"videoRenderer":\{"videoId":"([a-zA-Z0-9_-]{11})"/g);

    for (const m of matches) {
      const videoId = m[1];
      if (seen.has(videoId)) continue;
      seen.add(videoId);

      const start = m.index ?? 0;
      const chunk = html.slice(start, start + 2200);
      const titleMatch = chunk.match(/"title":\{"runs":\[\{"text":"([^"]+)"/);
      const channelMatch = chunk.match(
        /"ownerText":\{"runs":\[\{"text":"([^"]+)"/
      );
      const lengthMatch = chunk.match(
        /"lengthText":\{[^}]*"simpleText":"([^"]+)"/
      );
      const title = titleMatch ? titleMatch[1] : "";
      const channel = channelMatch ? channelMatch[1] : "";
      const seconds = lengthMatch ? parseDurationToSeconds(lengthMatch[1]) : 0;

      if (seconds < 55 || seconds > maxSeconds) continue;
      if (hasBadVideoTerm(title) || hasBadVideoTerm(channel)) continue;

      candidates.push({ videoId, title, channel, seconds });
      if (candidates.length >= 8) break;
    }

    return candidates;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchPipedFallback(
  query: string,
  maxSeconds: number
): Promise<Array<{ videoId: string; title: string; channel: string; seconds: number }>> {
  const instances = [
    "https://pipedapi.kavin.rocks",
    "https://api.piped.private.coffee",
  ];
  for (const base of instances) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(
        `${base}/search?q=${encodeURIComponent(query)}&filter=videos`,
        { signal: controller.signal }
      );
      if (!res.ok) continue;
      const data = (await res.json()) as {
        items?: Array<{
          url?: string;
          title?: string;
          uploaderName?: string;
          duration?: number;
        }>;
      };
      const out: Array<{
        videoId: string;
        title: string;
        channel: string;
        seconds: number;
      }> = [];
      for (const item of data.items || []) {
        const idMatch = (item.url || "").match(/v=([a-zA-Z0-9_-]{11})/);
        if (!idMatch) continue;
        const sec = item.duration || 0;
        if (sec < 55 || sec > maxSeconds) continue;
        const title = item.title || "";
        const ch = item.uploaderName || "";
        if (hasBadVideoTerm(title) || hasBadVideoTerm(ch)) continue;
        out.push({
          videoId: idMatch[1],
          title,
          channel: ch,
          seconds: sec,
        });
        if (out.length >= 5) break;
      }
      if (out.length > 0) return out;
    } catch {
      // Probar siguiente instancia
    } finally {
      clearTimeout(timer);
    }
  }
  return [];
}

async function resolveVerifiedYouTubeTrack(
  query: string,
  expectedArtist: string,
  expectedTitle?: string,
  strictMusicChannel = false,
  maxSeconds = 600
): Promise<{ videoId: string; youtubeTitle: string; channelName: string } | null> {
  let candidates = await searchYouTubeHtml(query, maxSeconds);
  if (candidates.length === 0) {
    candidates = await searchPipedFallback(query, maxSeconds);
  }
  if (candidates.length === 0) return null;

  const artistTokens = normalizeKey(expectedArtist)
    .split(" ")
    .filter((t) => t.length >= 3);

  const sorted = [...candidates].sort((a, b) => {
    const aTopic = /- topic$/i.test(a.channel) ? 2 : 0;
    const bTopic = /- topic$/i.test(b.channel) ? 2 : 0;
    if (bTopic !== aTopic) return bTopic - aTopic;

    const aNorm = normalizeKey(`${a.title} ${a.channel}`);
    const bNorm = normalizeKey(`${b.title} ${b.channel}`);
    const aMatch = artistTokens.some((tok) => aNorm.includes(tok)) ? 1 : 0;
    const bMatch = artistTokens.some((tok) => bNorm.includes(tok)) ? 1 : 0;
    if (bMatch !== aMatch) return bMatch - aMatch;

    const aAudio = aNorm.includes("audio") ? 1 : 0;
    const bAudio = bNorm.includes("audio") ? 1 : 0;
    return bAudio - aAudio;
  });

  for (const cand of sorted.slice(0, 6)) {
    const oembed = await verifyYouTubeEmbeddable(cand.videoId);
    if (!oembed) continue;
    if (
      !matchesExpectedMetadata(
        oembed.title,
        oembed.authorName,
        expectedArtist,
        expectedTitle
      )
    ) {
      continue;
    }
    if (
      strictMusicChannel &&
      !isMusicChannelOrTitle(oembed.title, oembed.authorName, expectedArtist)
    ) {
      continue;
    }
    return {
      videoId: cand.videoId,
      youtubeTitle: oembed.title,
      channelName: oembed.authorName,
    };
  }

  return null;
}

function loadCountriesConfig(): CountrySourceConfig[] {
  return JSON.parse(fs.readFileSync(SOURCES_PATH, "utf-8")) as CountrySourceConfig[];
}

function loadCountryEdition(slug: string): CountryEdition | null {
  const filePath = path.join(COUNTRIES_DIR, `${slug}.json`);
  if (!fs.existsSync(filePath)) return null;
  try {
    const parsed = CountryEditionSchema.safeParse(
      JSON.parse(fs.readFileSync(filePath, "utf-8"))
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function extractMusicCandidatesFromEdition(
  edition: CountryEdition,
  catalogArtistOrigin: Map<string, string>
): string[] {
  const candidates: string[] = [];
  const sourceNames = new Set(edition.sources.map((s) => normalizeKey(s.name)));
  const countryNorm = normalizeKey(edition.country);

  if (
    edition.recommendation.type === "Álbum" ||
    edition.recommendation.type === "Artista"
  ) {
    const creator = edition.recommendation.creator;
    if (
      !isBlockedMusicEntity(creator) &&
      !belongsToAnotherCountry(creator, edition.slug, catalogArtistOrigin)
    ) {
      candidates.push(`${creator} ${edition.recommendation.title}`);
    }
  }

  const musicTopics = edition.topics.filter((t) =>
    /(music|músic|rock|indie|electrón|hip hop|jazz)/i.test(t.category)
  );
  const musicTopicText = musicTopics
    .map((t) => `${t.title} ${t.summary}`)
    .join(" ");

  const boldMatches = Array.from(
    edition.cultural_pulse.matchAll(/\*\*([^*\n]{2,55})\*\*/g)
  ).map((m) => m[1].trim());

  for (const bold of boldMatches) {
    const norm = normalizeKey(bold);
    if (
      !norm ||
      norm === countryNorm ||
      sourceNames.has(norm) ||
      isBlockedMusicEntity(bold) ||
      belongsToAnotherCountry(bold, edition.slug, catalogArtistOrigin)
    ) {
      continue;
    }
    if (/(gallery|academy|museo|teatro|editorial|festival|prensa|train)/i.test(norm)) {
      continue;
    }
    if (musicTopicText && normalizeKey(musicTopicText).includes(norm)) {
      candidates.push(bold);
    }
  }

  for (const topic of musicTopics) {
    const plain = topic.summary.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
    const capMatches =
      plain.match(
        /\b[A-ZÁÉÍÓÚÑÜ][A-Za-zÁÉÍÓÚÑÜáéíóúñü0-9'’.-]{2,}(?:\s+[A-ZÁÉÍÓÚÑÜ][A-Za-zÁÉÍÓÚÑÜáéíóúñü0-9'’.-]{1,}){0,2}/g
      ) || [];
    for (const cap of capMatches) {
      const norm = normalizeKey(cap);
      if (
        norm.length < 3 ||
        norm === countryNorm ||
        sourceNames.has(norm) ||
        isBlockedMusicEntity(cap) ||
        belongsToAnotherCountry(cap, edition.slug, catalogArtistOrigin)
      ) {
        continue;
      }
      candidates.push(cap);
    }
  }

  return Array.from(new Set(candidates)).slice(0, 6);
}

async function resolveWeeklyEditionMusic(
  edition: CountryEdition,
  existingRecent: RadioTrack[],
  catalogArtistOrigin: Map<string, string>,
  hasPodcastBlock: boolean
): Promise<{ episodeTrack: RadioTrack | null; updatedRecent: RadioTrack[] }> {
  const sanitizedRecent: RadioTrack[] = [];
  for (const t of existingRecent) {
    if (!t.embedV3Verified) continue;
    if (
      isBlockedMusicEntity(t.artist) ||
      hasBadVideoTerm(t.youtubeTitle) ||
      hasBadVideoTerm(t.channelName) ||
      NON_MUSIC_CAPTION_REGEX.test(t.episodeContext || "") ||
      belongsToAnotherCountry(t.artist, edition.slug, catalogArtistOrigin) ||
      belongsToAnotherCountry(t.youtubeTitle, edition.slug, catalogArtistOrigin) ||
      !isMusicChannelOrTitle(t.youtubeTitle, t.channelName, t.artist)
    ) {
      continue;
    }
    if (await isWrongOriginOrNonMusicViaWiki(t.artist, edition.slug)) {
      continue;
    }
    sanitizedRecent.push({ ...t, role: "modern", embedV3Verified: true });
  }

  const alreadyThisWeek = sanitizedRecent.filter((t) =>
    t.episodeContext?.startsWith(edition.edition_week)
  );
  if (alreadyThisWeek.length > 0) {
    return {
      episodeTrack: { ...alreadyThisWeek[0], role: "episode" },
      updatedRecent: sanitizedRecent,
    };
  }

  const discovered: RadioTrack[] = [];

  if (
    edition.closing_media?.type === "video" &&
    !NON_MUSIC_CAPTION_REGEX.test(edition.closing_media.caption || "")
  ) {
    const vid = extractVideoIdFromUrl(edition.closing_media.url);
    if (vid) {
      const oembed = await verifyYouTubeEmbeddable(vid);
      if (
        oembed &&
        !belongsToAnotherCountry(oembed.title, edition.slug, catalogArtistOrigin) &&
        !belongsToAnotherCountry(oembed.authorName, edition.slug, catalogArtistOrigin) &&
        !(await isWrongOriginOrNonMusicViaWiki(oembed.authorName, edition.slug))
      ) {
        discovered.push({
          id: `ep-${edition.slug}-${edition.edition_week}-0`,
          videoId: vid,
          artist: oembed.authorName,
          title: oembed.title,
          youtubeTitle: oembed.title,
          channelName: oembed.authorName,
          countrySlug: edition.slug,
          countryName: edition.country,
          countryFlag: edition.flag,
          role: "modern",
          embedV3Verified: true,
          episodeContext: `${edition.edition_week} · ${edition.closing_media.caption}`,
        });
      }
    }
  }

  if (hasPodcastBlock) {
    const rawQueries = extractMusicCandidatesFromEdition(
      edition,
      catalogArtistOrigin
    );
    const localQueries: string[] = [];
    for (const q of rawQueries) {
      const wrong = await isWrongOriginOrNonMusicViaWiki(q, edition.slug);
      if (!wrong) localQueries.push(q);
      if (localQueries.length >= 4) break;
    }

    const resolvedChunk = await Promise.all(
      localQueries.map(async (q, idx) => {
        const searchTerms = `${q} ${edition.country} topic audio`;
        const found = await resolveVerifiedYouTubeTrack(
          searchTerms,
          q,
          undefined,
          true,
          360
        );
        if (!found) return null;
        if (
          belongsToAnotherCountry(found.youtubeTitle, edition.slug, catalogArtistOrigin) ||
          belongsToAnotherCountry(found.channelName, edition.slug, catalogArtistOrigin)
        ) {
          return null;
        }
        return {
          id: `rec-${edition.slug}-${edition.edition_week}-${idx}`,
          videoId: found.videoId,
          artist: q,
          title: found.youtubeTitle,
          youtubeTitle: found.youtubeTitle,
          channelName: found.channelName,
          countrySlug: edition.slug,
          countryName: edition.country,
          countryFlag: edition.flag,
          role: "modern",
          embedV3Verified: true,
          episodeContext: `${edition.edition_week} · En la edición: ${q}`,
        } satisfies RadioTrack;
      })
    );

    for (const item of resolvedChunk) {
      if (!item) continue;
      if (!discovered.some((d) => d.videoId === item.videoId)) {
        discovered.push(item);
      }
      if (discovered.length >= 3) break;
    }
  }

  const seenVideo = new Set<string>();
  const mergedRecent: RadioTrack[] = [];
  for (const tr of [...discovered, ...sanitizedRecent]) {
    if (seenVideo.has(tr.videoId)) continue;
    seenVideo.add(tr.videoId);
    mergedRecent.push(tr);
    if (mergedRecent.length >= MAX_RECENT_PER_COUNTRY) break;
  }

  return {
    episodeTrack: discovered[0]
      ? { ...discovered[0], role: "episode" }
      : null,
    updatedRecent: mergedRecent,
  };
}

async function main() {
  const refreshAll = process.argv.includes("--refresh-catalog");

  const configs = loadCountriesConfig();
  const configMap = new Map(configs.map((c) => [c.slug, c]));
  const catalogRaw = JSON.parse(
    fs.readFileSync(CATALOG_PATH, "utf-8")
  ) as Record<string, CatalogEntry[]>;

  const catalogArtistOrigin = new Map<string, string>();
  for (const [slug, entries] of Object.entries(catalogRaw)) {
    for (const entry of entries) {
      catalogArtistOrigin.set(normalizeKey(entry.artist), slug);
    }
  }

  let previousProgram: RadioProgram | null = null;
  if (fs.existsSync(PROGRAM_PATH)) {
    try {
      previousProgram = JSON.parse(
        fs.readFileSync(PROGRAM_PATH, "utf-8")
      ) as RadioProgram;
    } catch {
      previousProgram = null;
    }
  }

  const prevTracksIndex = new Map<string, RadioTrack>();
  if (!refreshAll && previousProgram?.catalogByCountry) {
    for (const [slug, list] of Object.entries(previousProgram.catalogByCountry)) {
      for (const tr of list) {
        if (
          matchesExpectedMetadata(
            tr.youtubeTitle,
            tr.channelName,
            tr.artist,
            tr.title
          )
        ) {
          prevTracksIndex.set(
            `${slug}::${normalizeKey(tr.artist)}::${normalizeKey(tr.title)}`,
            tr
          );
        }
      }
    }
  }

  const catalogByCountry: Record<string, RadioTrack[]> = {};
  console.log("=== Verificando catálogo curado, canales musicales y restricción de edad ===");

  const BATCH_SIZE = 4;

  for (const cfg of configs) {
    const entries = catalogRaw[cfg.slug] || [];
    const verifiedList: RadioTrack[] = [];

    for (let start = 0; start < entries.length; start += BATCH_SIZE) {
      const chunk = entries.slice(start, start + BATCH_SIZE);
      const chunkResults = await Promise.all(
        chunk.map(async (entry, offset) => {
          const idx = start + offset;
          const role: "modern" | "classic" | "traditional" =
            entry.role || (idx === 0 ? "classic" : "modern");
          const isClassic = role === "classic";
          const cacheKey = `${cfg.slug}::${normalizeKey(entry.artist)}::${normalizeKey(entry.title)}`;
          const cached = prevTracksIndex.get(cacheKey);

          if (cached) {
            if (cached.embedV3Verified) {
              return { ...cached, role, isClassic };
            }
            const ok = await isEmbedPlayable(cached.videoId);
            if (
              ok &&
              !hasBadVideoTerm(cached.youtubeTitle) &&
              !hasBadVideoTerm(cached.channelName)
            ) {
              return { ...cached, role, isClassic, embedV3Verified: true };
            }
            console.warn(
              `    ↻ [${cfg.country}] Reemplazando video inválido o bloqueado: ${entry.artist} — ${entry.title}`
            );
          }

          let found = await resolveVerifiedYouTubeTrack(
            `${entry.artist} ${entry.title} topic audio`,
            entry.artist,
            entry.title,
            false,
            600
          );
          if (!found) {
            found = await resolveVerifiedYouTubeTrack(
              `${entry.artist} ${entry.title} official`,
              entry.artist,
              entry.title,
              false,
              600
            );
          }
          if (!found) {
            console.warn(
              `    ✗ [${cfg.country}] Sin video reproducible fuera de YouTube: ${entry.artist} — ${entry.title}`
            );
            return null;
          }
          return {
            id: `cat-${cfg.slug}-${idx}`,
            videoId: found.videoId,
            artist: entry.artist,
            title: entry.title,
            youtubeTitle: found.youtubeTitle,
            channelName: found.channelName,
            countrySlug: cfg.slug,
            countryName: cfg.country,
            countryFlag: cfg.flag,
            role,
            isClassic,
            embedV3Verified: true,
          } satisfies RadioTrack;
        })
      );

      for (const item of chunkResults) {
        if (item) verifiedList.push(item);
      }
      await sleep(200);
    }

    catalogByCountry[cfg.slug] = verifiedList;
    console.log(
      `  ✓ ${cfg.flag} ${cfg.country}: ${verifiedList.length}/${entries.length} temas listos`
    );
  }

  const allEpisodes: EpisodeMeta[] = fs.existsSync(EPISODES_PATH)
    ? (JSON.parse(fs.readFileSync(EPISODES_PATH, "utf-8")) as EpisodeMeta[])
    : [];

  const latestByKey = new Map<string, EpisodeMeta>();
  for (const ep of allEpisodes) {
    const key = ep.key || ep.countries[0] || ep.id;
    if (!latestByKey.has(key)) {
      latestByKey.set(key, ep);
    }
  }

  const podcastPrimarySlugs = new Set<string>();
  for (const ep of latestByKey.values()) {
    if (ep.countries[0]) podcastPrimarySlugs.add(ep.countries[0]);
  }

  const recentByCountry: Record<string, RadioTrack[]> = {
    ...(previousProgram?.recentByCountry || {}),
  };
  const episodeTrackBySlug = new Map<string, RadioTrack | null>();
  const editionBySlug = new Map<string, CountryEdition>();

  console.log("\n=== Extrayendo novedades musicales verificadas por país ===");
  for (const cfg of configs) {
    const edition = loadCountryEdition(cfg.slug);
    if (!edition) continue;
    editionBySlug.set(cfg.slug, edition);
    const { episodeTrack, updatedRecent } = await resolveWeeklyEditionMusic(
      edition,
      recentByCountry[cfg.slug] || [],
      catalogArtistOrigin,
      podcastPrimarySlugs.has(cfg.slug)
    );
    recentByCountry[cfg.slug] = updatedRecent;
    episodeTrackBySlug.set(cfg.slug, episodeTrack);
    if (episodeTrack) {
      console.log(
        `  ♪ ${cfg.flag} ${cfg.country}: tema semanal → ${episodeTrack.artist} (${episodeTrack.title})`
      );
    }
  }

  const blocks: RadioCountryBlock[] = [];
  const countriesCoveredByPodcast = new Set<string>();
  console.log("\n=== Armado de bloques con pódcast vigente ===");

  for (const [key, ep] of latestByKey.entries()) {
    const primarySlug = ep.countries[0] || key;
    const primaryCfg = configMap.get(primarySlug);
    const primaryEdition = editionBySlug.get(primarySlug);
    const isWorldRoundup = ep.countries.length > 1 || key === "resto-del-mundo";

    for (const cSlug of ep.countries) {
      countriesCoveredByPodcast.add(cSlug);
    }

    let episodeTrack = episodeTrackBySlug.get(primarySlug) || null;
    if (!episodeTrack) {
      const pool = catalogByCountry[primarySlug] || [];
      const modernFallback =
        pool.find((t) => t.role === "modern") || pool[0];
      if (modernFallback) {
        episodeTrack = {
          ...modernFallback,
          role: "episode",
          id: `ep-fallback-${ep.id}`,
          episodeContext: `${ep.week} · Selección de escena para ${ep.subtitle}`,
        };
      }
    }

    const countryTracks: RadioTrack[] = [];
    const seenVid = new Set<string>(
      episodeTrack ? [episodeTrack.videoId] : []
    );

    for (const slug of ep.countries) {
      const recentPool = recentByCountry[slug] || [];
      const catPool = catalogByCountry[slug] || [];
      for (const tr of [...recentPool.slice(0, 6), ...catPool]) {
        if (seenVid.has(tr.videoId)) continue;
        seenVid.add(tr.videoId);
        countryTracks.push(tr);
      }
    }

    const coverImageUrl =
      primaryEdition?.cover_image?.url ||
      (primaryEdition?.closing_media?.type === "image"
        ? primaryEdition.closing_media.url
        : undefined) ||
      "/podcast-cover.png";

    const coverCaption =
      primaryEdition?.cover_image?.caption || ep.description;

    const musicBumperFile = `sep-musica-${key}.mp3`;
    const musicBumper: RadioBumper | null = fs.existsSync(
      path.join(AUDIO_DIR, musicBumperFile)
    )
      ? {
          id: `sep-musica-${key}`,
          label: `Presentación · Música de ${ep.subtitle || primaryCfg?.country || key}`,
          audioUrl: `/audio/${musicBumperFile}`,
        }
      : null;

    blocks.push({
      key,
      label: ep.subtitle || primaryCfg?.country || key,
      flag: isWorldRoundup ? "🌍" : primaryCfg?.flag || "🎙️",
      week: ep.week,
      isWorldRoundup,
      countries: ep.countries,
      coverImageUrl,
      coverCaption,
      episode: ep,
      musicBumper,
      episodeTrack,
      countryTracks,
    });

    console.log(
      `  ✓ Bloque [${key}] (${ep.week}): episodio + tema (${episodeTrack?.artist || "sin tema"}) + ${countryTracks.length} canciones${musicBumper ? " + separador propio" : ""}`
    );
  }

  const musicOnlyBlocks: RadioMusicBlock[] = [];
  console.log("\n=== Armado de tandas musicales para países sin pódcast ===");

  for (const cfg of configs) {
    if (countriesCoveredByPodcast.has(cfg.slug)) continue;
    const edition = editionBySlug.get(cfg.slug);
    const episodeTrack = episodeTrackBySlug.get(cfg.slug) || null;
    const seenVid = new Set<string>();
    const countryTracks: RadioTrack[] = [];

    if (episodeTrack) {
      seenVid.add(episodeTrack.videoId);
    }

    for (const tr of catalogByCountry[cfg.slug] || []) {
      if (seenVid.has(tr.videoId)) continue;
      seenVid.add(tr.videoId);
      countryTracks.push(tr);
    }

    if (!episodeTrack && countryTracks.length === 0) continue;

    const coverImageUrl =
      edition?.cover_image?.url ||
      (edition?.closing_media?.type === "image"
        ? edition.closing_media.url
        : undefined) ||
      "/podcast-cover.png";

    const coverCaption =
      edition?.cover_image?.caption ||
      edition?.intro ||
      `Selección musical actual de ${cfg.country}.`;

    const musicBumperFile = `sep-musica-${cfg.slug}.mp3`;
    const musicBumper: RadioBumper | null = fs.existsSync(
      path.join(AUDIO_DIR, musicBumperFile)
    )
      ? {
          id: `sep-musica-${cfg.slug}`,
          label: `Presentación · Música de ${cfg.country}`,
          audioUrl: `/audio/${musicBumperFile}`,
        }
      : null;

    musicOnlyBlocks.push({
      key: cfg.slug,
      label: cfg.country,
      flag: cfg.flag,
      week: edition?.edition_week || blocks[0]?.week || "",
      countrySlug: cfg.slug,
      coverImageUrl,
      coverCaption,
      musicBumper,
      episodeTrack,
      countryTracks,
    });

    console.log(
      `  ♪ Tanda musical [${cfg.slug}]: ${countryTracks.length + (episodeTrack ? 1 : 0)} temas${musicBumper ? " + separador propio" : ""}`
    );
  }

  const availableBumpers = BUMPER_DEFS.filter((b) =>
    fs.existsSync(path.join(AUDIO_DIR, path.basename(b.audioUrl)))
  );

  fs.mkdirSync(RADIO_DIR, { recursive: true });
  const program: RadioProgram = {
    generatedAt: new Date().toISOString(),
    bumpers: availableBumpers,
    blocks,
    musicOnlyBlocks,
    allEpisodes,
    catalogByCountry,
    recentByCountry,
  };

  fs.writeFileSync(PROGRAM_PATH, `${JSON.stringify(program, null, 2)}\n`, "utf-8");
  console.log(
    `\n✓ Programación radial guardada en public/radio/program.json (${blocks.length} bloques con pódcast + ${musicOnlyBlocks.length} países musicales, ${availableBumpers.length} separadores generales).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});