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

interface CatalogEntry {
  artist: string;
  title: string;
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
  isClassic?: boolean;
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

export interface RadioProgram {
  generatedAt: string;
  bumpers: RadioBumper[];
  blocks: RadioCountryBlock[];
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
  "karaoke",
  "guitar lesson",
  "piano tutorial",
  "drum cover",
  "bass cover",
  "full album",
  "unboxing",
  "podcast",
  "interview",
  "entrevista",
  "noticias",
  "resumen",
  "teaser",
  "trailer",
  "tráiler",
  "netflix",
  "prime video",
  "hbo",
  "disney+",
  "fifa",
  "world cup",
  "plainly difficult",
  "intercity train",
  "stress relief",
  "healing frequency",
  "wealth & luck",
  "manifestation",
  "news.com.au",
  "nobel prize",
  "banquet speech",
  "viral pop hits",
  "best english songs",
  "tiktok",
  "forced my wife",
  "#shorts",
];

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
  "gauteng",
  "calgary",
  "paipa",
  "pustervik",
  "escocia",
  "scotland",
  "inglaterra",
  "england",
  "europa",
  "america",
  "asia",
  "africa",
  "oceania",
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
  "hace ruido",
  "hot press",
  "spotify",
  "youtube",
  "netflix",
  "tiktok",
  "musica",
  "cine",
  "series",
  "libros",
  "teatro",
  "exhibiciones",
  "festivales",
  "festival",
  "jazz",
  "blues",
  "best",
  "grammy",
  "countdown",
  "internacional",
  "rumbo",
  "per",
  "marie",
  "ante",
  "dos",
  "est",
  "vox",
  "steve",
  "coche",
  "el coche",
  "mientras",
  "gravedad",
  "solido",
  "inter city",
  "catedral",
  "hayao miyazaki",
  "satoshi kon",
  "olga tokarczuk",
  "werner fett",
  "arturo cuellar",
  "molly meldrum",
  "listen festival",
  "cartaxo sessions",
  "el",
  "la",
  "los",
  "las",
  "en",
  "ademas",
]);

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeKey(text: string): string {
  return text
    .replace(/ı/g, "i")
    .replace(/İ/g, "i")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "l")
    .replace(/ø/g, "o")
    .replace(/Ø/g, "o")
    .replace(/ß/g, "ss")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function isBlockedMusicEntity(name: string): boolean {
  const norm = normalizeKey(name);
  if (!norm || norm.length < 3) return true;
  if (NON_MUSIC_ENTITIES.has(norm)) return true;
  if (/^(el|la|los|las|de|del|the|a|an)\s+/i.test(norm) && norm.length < 8) {
    return true;
  }
  const tokens = norm.split(" ").filter((t) => t.length >= 2);
  if (tokens.length === 1 && tokens[0].length < 4) return true;
  if (
    /(festival|sessions|cinema|pelicula|triler|trailer|netflix|lounge|parade|guitar|necklace|manual|breather|buildings|die before)/i.test(
      norm
    )
  ) {
    return true;
  }
  return false;
}

function hasBadVideoText(text: string): boolean {
  const lower = text.toLowerCase();
  return BAD_VIDEO_TERMS.some((term) => lower.includes(term));
}

function matchesExpectedMetadata(
  youtubeTitle: string,
  channelName: string,
  expectedArtist: string,
  expectedTitle?: string,
  requireAllArtistTokens = false
): boolean {
  if (hasBadVideoText(`${youtubeTitle} ${channelName}`)) return false;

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
    (requireAllArtistTokens
      ? artistTokens.every((tok) => hay.includes(tok))
      : artistTokens.some((tok) => hay.includes(tok)));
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

async function verifyYouTubeOEmbed(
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
  query: string
): Promise<Array<{ videoId: string; title: string; seconds: number }>> {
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
    const candidates: Array<{ videoId: string; title: string; seconds: number }> = [];
    const seen = new Set<string>();
    const matches = html.matchAll(/"videoRenderer":\{"videoId":"([a-zA-Z0-9_-]{11})"/g);

    for (const m of matches) {
      const videoId = m[1];
      if (seen.has(videoId)) continue;
      seen.add(videoId);

      const start = m.index ?? 0;
      const chunk = html.slice(start, start + 1800);
      const titleMatch = chunk.match(/"title":\{"runs":\[\{"text":"([^"]+)"/);
      const lengthMatch = chunk.match(/"lengthText":\{[^}]*"simpleText":"([^"]+)"/);
      const title = titleMatch ? titleMatch[1] : "";
      const seconds = lengthMatch ? parseDurationToSeconds(lengthMatch[1]) : 0;

      if (seconds < 55 || seconds > 780) continue;
      if (hasBadVideoText(title)) continue;

      candidates.push({ videoId, title, seconds });
      if (candidates.length >= 6) break;
    }

    return candidates;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchPipedFallback(
  query: string
): Promise<Array<{ videoId: string; title: string; seconds: number }>> {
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
        items?: Array<{ url?: string; title?: string; duration?: number }>;
      };
      const out: Array<{ videoId: string; title: string; seconds: number }> = [];
      for (const item of data.items || []) {
        const idMatch = (item.url || "").match(/v=([a-zA-Z0-9_-]{11})/);
        if (!idMatch) continue;
        const sec = item.duration || 0;
        if (sec < 55 || sec > 780) continue;
        if (hasBadVideoText(item.title || "")) continue;
        out.push({
          videoId: idMatch[1],
          title: item.title || "",
          seconds: sec,
        });
        if (out.length >= 4) break;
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
  requireAllArtistTokens = false
): Promise<{ videoId: string; youtubeTitle: string; channelName: string } | null> {
  let candidates = await searchYouTubeHtml(query);
  if (candidates.length === 0) {
    candidates = await searchPipedFallback(query);
  }
  if (candidates.length === 0) return null;

  const artistTokens = normalizeKey(expectedArtist)
    .split(" ")
    .filter((t) => t.length >= 3);

  const sorted = [...candidates].sort((a, b) => {
    const aNorm = normalizeKey(a.title);
    const bNorm = normalizeKey(b.title);
    const aMatch = artistTokens.filter((tok) => aNorm.includes(tok)).length;
    const bMatch = artistTokens.filter((tok) => bNorm.includes(tok)).length;
    return bMatch - aMatch;
  });

  for (const cand of sorted.slice(0, 4)) {
    const oembed = await verifyYouTubeOEmbed(cand.videoId);
    if (!oembed) continue;
    if (
      !matchesExpectedMetadata(
        oembed.title,
        oembed.authorName,
        expectedArtist,
        expectedTitle,
        requireAllArtistTokens
      )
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

interface MusicSearchCandidate {
  artist: string;
  title?: string;
}

function extractMusicCandidatesFromEdition(
  edition: CountryEdition
): MusicSearchCandidate[] {
  const candidates: MusicSearchCandidate[] = [];
  const sourceNames = new Set(edition.sources.map((s) => normalizeKey(s.name)));
  const countryNorm = normalizeKey(edition.country);

  // 1. Recomendación explícitamente musical (Álbum o Artista)
  if (
    edition.recommendation.type === "Álbum" ||
    edition.recommendation.type === "Artista"
  ) {
    const creator = edition.recommendation.creator.trim();
    if (!isBlockedMusicEntity(creator)) {
      candidates.push({
        artist: creator,
        title:
          edition.recommendation.type === "Álbum"
            ? edition.recommendation.title.trim()
            : undefined,
      });
    }
  }

  // 2. Solo negritas concretas mencionadas dentro de temas estrictamente musicales
  const musicTopics = edition.topics.filter(
    (t) =>
      /(músic|music|rock|indie|electrón|hip hop|jazz|punk|pop|rap)/i.test(
        t.category
      ) && !/(cine|series|libros|teatro|exhibici)/i.test(t.category)
  );
  const musicTopicText = normalizeKey(
    musicTopics.map((t) => `${t.title} ${t.summary}`).join(" ")
  );

  if (musicTopics.length > 0) {
    const boldMatches = Array.from(
      edition.cultural_pulse.matchAll(/\*\*([^*\n]{3,50})\*\*/g)
    ).map((m) => m[1].trim());

    for (const bold of boldMatches) {
      const norm = normalizeKey(bold);
      if (
        !norm ||
        norm === countryNorm ||
        sourceNames.has(norm) ||
        isBlockedMusicEntity(bold)
      ) {
        continue;
      }
      if (
        /(gallery|academy|museo|teatro|editorial|festival|prensa|premio|libro|novela|pelicula|serie)/i.test(
          norm
        )
      ) {
        continue;
      }
      if (musicTopicText.includes(norm)) {
        candidates.push({ artist: bold });
      }
    }
  }

  const seen = new Set<string>();
  return candidates.filter((c) => {
    const k = normalizeKey(c.artist);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 4);
}

function isValidRecentTrack(track: RadioTrack): boolean {
  if (isBlockedMusicEntity(track.artist)) return false;
  if (hasBadVideoText(`${track.youtubeTitle} ${track.channelName} ${track.artist}`)) {
    return false;
  }
  if (normalizeKey(track.youtubeTitle).includes("take my breath away")) {
    return false;
  }
  return matchesExpectedMetadata(
    track.youtubeTitle,
    track.channelName,
    track.artist,
    undefined,
    true
  );
}

async function resolveWeeklyEditionMusic(
  edition: CountryEdition,
  existingRecent: RadioTrack[],
  catalogArtistsSet: Set<string>
): Promise<{ episodeTrack: RadioTrack | null; updatedRecent: RadioTrack[] }> {
  const sanitizedRecent = existingRecent.filter((t) => {
    if (!isValidRecentTrack(t)) return false;
    // Si fue generado sin título ni artista de catálogo, exigir que tenga al menos 2 palabras o coincida con canal/artista claro
    const tokens = normalizeKey(t.artist).split(" ").filter(Boolean);
    if (tokens.length === 1 && !catalogArtistsSet.has(tokens[0])) {
      const chNorm = normalizeKey(t.channelName);
      if (!chNorm.includes(tokens[0])) return false;
    }
    return true;
  });

  const alreadyThisWeek = sanitizedRecent.filter((t) =>
    t.episodeContext?.startsWith(edition.edition_week)
  );
  if (alreadyThisWeek.length > 0) {
    return {
      episodeTrack: alreadyThisWeek[0],
      updatedRecent: sanitizedRecent,
    };
  }

  const discovered: RadioTrack[] = [];

  if (
    edition.closing_media?.type === "video" &&
    !hasBadVideoText(edition.closing_media.caption || "")
  ) {
    const vid = extractVideoIdFromUrl(edition.closing_media.url);
    if (vid) {
      const oembed = await verifyYouTubeOEmbed(vid);
      if (oembed && !hasBadVideoText(`${oembed.title} ${oembed.authorName}`)) {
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
          episodeContext: `${edition.edition_week} · ${edition.closing_media.caption}`,
        });
      }
    }
  }

  const queries = extractMusicCandidatesFromEdition(edition);
  const resolvedChunk = await Promise.all(
    queries.map(async (cand, idx) => {
      const searchTerms = cand.title
        ? `${cand.artist} ${cand.title} official`
        : `${cand.artist} ${edition.country} official music`;
      const found = await resolveVerifiedYouTubeTrack(
        searchTerms,
        cand.artist,
        cand.title,
        true
      );
      if (!found) return null;
      return {
        id: `rec-${edition.slug}-${edition.edition_week}-${idx}`,
        videoId: found.videoId,
        artist: cand.artist,
        title: found.youtubeTitle,
        youtubeTitle: found.youtubeTitle,
        channelName: found.channelName,
        countrySlug: edition.slug,
        countryName: edition.country,
        countryFlag: edition.flag,
        episodeContext: `${edition.edition_week} · En la edición: ${cand.artist}`,
      } satisfies RadioTrack;
    })
  );

  for (const item of resolvedChunk) {
    if (!item) continue;
    if (!discovered.some((d) => d.videoId === item.videoId)) {
      discovered.push(item);
    }
    if (discovered.length >= 2) break;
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
    episodeTrack: discovered[0] || null,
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
            tr.title,
            true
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
  console.log("=== Verificando catálogo curado para Jackpot Cultural Radio (lotes en paralelo) ===");

  const BATCH_SIZE = 4;

  for (const cfg of configs) {
    const entries = catalogRaw[cfg.slug] || [];
    const verifiedList: RadioTrack[] = [];

    for (let start = 0; start < entries.length; start += BATCH_SIZE) {
      const chunk = entries.slice(start, start + BATCH_SIZE);
      const chunkResults = await Promise.all(
        chunk.map(async (entry, offset) => {
          const idx = start + offset;
          const isClassic = idx === 0;
          const cacheKey = `${cfg.slug}::${normalizeKey(entry.artist)}::${normalizeKey(entry.title)}`;
          const cached = prevTracksIndex.get(cacheKey);
          if (cached) {
            return { ...cached, isClassic };
          }

          const found = await resolveVerifiedYouTubeTrack(
            `${entry.artist} ${entry.title} official`,
            entry.artist,
            entry.title,
            true
          );
          if (!found) {
            console.warn(
              `    ✗ [${cfg.country}] Sin video válido: ${entry.artist} — ${entry.title}`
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
            isClassic,
          } satisfies RadioTrack;
        })
      );

      for (const item of chunkResults) {
        if (item) verifiedList.push(item);
      }
      await sleep(250);
    }

    catalogByCountry[cfg.slug] = verifiedList;
    console.log(
      `  ✓ ${cfg.flag} ${cfg.country}: ${verifiedList.length}/${entries.length} temas listos`
    );
  }

  const recentByCountry: Record<string, RadioTrack[]> = {
    ...(previousProgram?.recentByCountry || {}),
  };
  const episodeTrackBySlug = new Map<string, RadioTrack | null>();
  const editionBySlug = new Map<string, CountryEdition>();

  console.log("\n=== Extrayendo novedades musicales de las notas semanales ===");
  for (const cfg of configs) {
    const edition = loadCountryEdition(cfg.slug);
    if (!edition) continue;
    editionBySlug.set(cfg.slug, edition);
    const catalogArtistsSet = new Set(
      (catalogRaw[cfg.slug] || []).map((c) => normalizeKey(c.artist))
    );
    const { episodeTrack, updatedRecent } = await resolveWeeklyEditionMusic(
      edition,
      recentByCountry[cfg.slug] || [],
      catalogArtistsSet
    );
    recentByCountry[cfg.slug] = updatedRecent;
    episodeTrackBySlug.set(cfg.slug, episodeTrack);
    if (episodeTrack) {
      console.log(
        `  ♪ ${cfg.flag} ${cfg.country}: tema semanal → ${episodeTrack.artist} (${episodeTrack.title})`
      );
    }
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

  const blocks: RadioCountryBlock[] = [];
  console.log("\n=== Armado de bloques por episodio vigente ===");

  for (const [key, ep] of latestByKey.entries()) {
    const primarySlug = ep.countries[0] || key;
    const primaryCfg = configMap.get(primarySlug);
    const primaryEdition = editionBySlug.get(primarySlug);
    const isWorldRoundup = ep.countries.length > 1 || key === "resto-del-mundo";

    let episodeTrack = episodeTrackBySlug.get(primarySlug) || null;
    if (!episodeTrack) {
      const pool = catalogByCountry[primarySlug] || [];
      const nonClassic = pool.find((t) => !t.isClassic) || pool[0];
      if (nonClassic) {
        episodeTrack = {
          ...nonClassic,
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
          label: `Jackpot Cultural · Música de ${ep.subtitle || primaryCfg?.country || key}`,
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
      `  ✓ Bloque [${key}] (${ep.week}): episodio + tema (${episodeTrack?.artist || "sin tema"}) + ${countryTracks.length} canciones en reserva${musicBumper ? " + separador de país" : ""}`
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
    allEpisodes,
    catalogByCountry,
    recentByCountry,
  };

  fs.writeFileSync(PROGRAM_PATH, `${JSON.stringify(program, null, 2)}\n`, "utf-8");
  console.log(
    `\n✓ Programación radial guardada en public/radio/program.json (${blocks.length} bloques, ${availableBumpers.length} separadores generales).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});