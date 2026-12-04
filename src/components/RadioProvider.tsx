"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FastForward,
  Pause,
  Play,
  Radio,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";

export type TrackRole = "modern" | "classic" | "traditional" | "episode";

export interface RadioEpisodeMeta {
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
  embedV2Verified?: boolean;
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
  episode: RadioEpisodeMeta;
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
  allEpisodes: EpisodeMetaCompat[];
  catalogByCountry: Record<string, RadioTrack[]>;
  recentByCountry?: Record<string, RadioTrack[]>;
}

type EpisodeMetaCompat = RadioEpisodeMeta;

export type QueueItemKind =
  | "bumper"
  | "episode"
  | "episode-track"
  | "country-track";

export interface QueueItem {
  uid: string;
  kind: QueueItemKind;
  trackRole?: TrackRole;
  blockKey: string;
  blockLabel: string;
  countrySlug: string;
  title: string;
  subtitle: string;
  audioUrl?: string;
  videoId?: string;
  imageUrl?: string;
  imageCaption?: string;
  episodeContext?: string;
  isClassic?: boolean;
  durationHintSec?: number;
}

interface YTPlayerInstance {
  loadVideoById: (videoId: string) => void;
  cueVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState?: () => number;
  mute: () => void;
  unMute: () => void;
  destroy: () => void;
}

interface YTGlobal {
  Player: new (
    elementId: string,
    options: {
      height?: string | number;
      width?: string | number;
      videoId?: string;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

function shuffleCopy<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function isValidYtId(id?: string): id is string {
  return Boolean(id && /^[a-zA-Z0-9_-]{11}$/.test(id));
}

function ytThumbUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

// Orden musical fijo: [Clásico] -> [3 o 4 Canciones nuevas] -> [Cierre Tradicional]
function pickOrderedCountrySongs(
  pool: RadioTrack[],
  modernCount: number,
  weeklyModernFirst?: RadioTrack | null
): RadioTrack[] {
  const validPool = pool.filter((t) => isValidYtId(t.videoId));
  const modernPool = shuffleCopy(
    validPool.filter(
      (t) => (t.role || (t.isClassic ? "classic" : "modern")) === "modern"
    )
  );
  const classicPool = shuffleCopy(
    validPool.filter((t) => t.role === "classic" || (!t.role && t.isClassic))
  );
  const tradPool = shuffleCopy(
    validPool.filter((t) => t.role === "traditional")
  );

  const usedIds = new Set<string>();
  const ordered: RadioTrack[] = [];

  // 1) Un clásico del país
  if (classicPool[0]) {
    usedIds.add(classicPool[0].videoId);
    ordered.push({ ...classicPool[0], role: "classic" });
  }

  // 2) 3 o 4 canciones nuevas (incluyendo novedad semanal si corresponde)
  const modernsPicked: RadioTrack[] = [];
  if (weeklyModernFirst && isValidYtId(weeklyModernFirst.videoId)) {
    if (!usedIds.has(weeklyModernFirst.videoId)) {
      usedIds.add(weeklyModernFirst.videoId);
      modernsPicked.push({ ...weeklyModernFirst, role: "modern" });
    }
  }
  for (const tr of modernPool) {
    if (modernsPicked.length >= modernCount) break;
    if (usedIds.has(tr.videoId)) continue;
    usedIds.add(tr.videoId);
    modernsPicked.push({ ...tr, role: "modern" });
  }
  for (const m of modernsPicked) ordered.push(m);

  // 3) Cierre con estilo tradicional del país
  const trad = tradPool.find((t) => !usedIds.has(t.videoId));
  if (trad) {
    usedIds.add(trad.videoId);
    ordered.push({ ...trad, role: "traditional" });
  }

  return ordered;
}

function getNextGeneralBumper(
  bumpers: RadioBumper[],
  bumperState: { cursor: number },
  excludeId?: string
): RadioBumper | null {
  if (bumpers.length === 0) return null;
  const pool =
    excludeId && bumpers.length > 1
      ? bumpers.filter((b) => b.id !== excludeId)
      : bumpers;
  const chosen = pool[bumperState.cursor % pool.length];
  bumperState.cursor++;
  return chosen;
}

function appendPodcastBlock(
  queue: QueueItem[],
  block: RadioCountryBlock,
  turnIdx: number,
  bumpers: RadioBumper[],
  bumperState: { cursor: number },
  includeOpeningBumper: boolean
) {
  const primarySlug = block.countries[0] || block.key;
  const blockImage = block.coverImageUrl || "/podcast-cover.png";

  // 1. Separador inicial (si corresponde al abrir turno)
  if (includeOpeningBumper) {
    const openBumper = getNextGeneralBumper(bumpers, bumperState, "sep-ruleta");
    if (openBumper) {
      queue.push({
        uid: `b-open-${block.key}-${turnIdx}-${openBumper.id}`,
        kind: "bumper",
        blockKey: block.key,
        blockLabel: block.label,
        countrySlug: primarySlug,
        title: "Jackpot Cultural Radio",
        subtitle: openBumper.label,
        audioUrl: openBumper.audioUrl,
        imageUrl: blockImage,
        imageCaption: block.coverCaption || block.episode.description,
      });
    }
  }

  // 2. Pódcast del país
  queue.push({
    uid: `ep-${block.key}-${turnIdx}-${block.episode.id}`,
    kind: "episode",
    blockKey: block.key,
    blockLabel: block.label,
    countrySlug: primarySlug,
    title: block.episode.title,
    subtitle: block.episode.description,
    audioUrl: `/podcast/${block.episode.fileName}`,
    imageUrl: blockImage,
    imageCaption: block.coverCaption || block.episode.description,
    durationHintSec: block.episode.durationSec,
  });

  // 3. Presentación de música del pódcast
  const introMusicBumper = getNextGeneralBumper(
    bumpers,
    bumperState,
    "sep-ruleta"
  );
  if (introMusicBumper) {
    queue.push({
      uid: `b-pres-${block.key}-${turnIdx}-${introMusicBumper.id}`,
      kind: "bumper",
      blockKey: block.key,
      blockLabel: block.label,
      countrySlug: primarySlug,
      title: `Música de ${block.label}`,
      subtitle: introMusicBumper.label,
      audioUrl: introMusicBumper.audioUrl,
      imageUrl: blockImage,
      imageCaption: block.coverCaption || block.episode.description,
    });
  }

  // 4. Armar canciones: Canción del pódcast + Clásico + 3 o 4 nuevas + Cierre tradicional
  const songs: QueueItem[] = [];
  if (block.episodeTrack && isValidYtId(block.episodeTrack.videoId)) {
    const tr = block.episodeTrack;
    songs.push({
      uid: `eptr-${block.key}-${turnIdx}-${tr.videoId}`,
      kind: "episode-track",
      trackRole: "episode",
      blockKey: block.key,
      blockLabel: block.label,
      countrySlug: tr.countrySlug || primarySlug,
      title: tr.title,
      subtitle: `${tr.artist} · ${tr.countryName}`,
      videoId: tr.videoId,
      imageUrl: ytThumbUrl(tr.videoId),
      episodeContext: tr.episodeContext,
    });
  }

  const modernGoal = turnIdx % 2 === 0 ? 4 : 3;
  const structured = pickOrderedCountrySongs(block.countryTracks, modernGoal);
  structured.forEach((tr, idx) => {
    const role: TrackRole = tr.role || "modern";
    songs.push({
      uid: `cat-${block.key}-${turnIdx}-${idx}-${tr.videoId}`,
      kind: "country-track",
      trackRole: role,
      blockKey: block.key,
      blockLabel: block.label,
      countrySlug: tr.countrySlug || primarySlug,
      title: tr.title,
      subtitle: `${tr.artist} · ${tr.countryName}`,
      videoId: tr.videoId,
      imageUrl: ytThumbUrl(tr.videoId),
      isClassic: role === "classic",
    });
  });

  // 5-7. Música del pódcast + país con separador que indica de qué país es a las 3 canciones
  songs.forEach((song, idx) => {
    queue.push(song);
    const songNum = idx + 1;
    if (songNum === 3 && songNum < songs.length) {
      if (block.musicBumper) {
        queue.push({
          uid: `mb-mid-${block.key}-${turnIdx}`,
          kind: "bumper",
          blockKey: block.key,
          blockLabel: block.label,
          countrySlug: primarySlug,
          title: `Jackpot Cultural · ${block.label}`,
          subtitle: block.musicBumper.label,
          audioUrl: block.musicBumper.audioUrl,
          imageUrl: blockImage,
          imageCaption: block.coverCaption || block.episode.description,
        });
      } else {
        const midGen = getNextGeneralBumper(bumpers, bumperState, "sep-ruleta");
        if (midGen) {
          queue.push({
            uid: `mb-mid-gen-${block.key}-${turnIdx}`,
            kind: "bumper",
            blockKey: block.key,
            blockLabel: block.label,
            countrySlug: primarySlug,
            title: `Jackpot Cultural · ${block.label}`,
            subtitle: midGen.label,
            audioUrl: midGen.audioUrl,
            imageUrl: blockImage,
            imageCaption: block.coverCaption || block.episode.description,
          });
        }
      }
    }
  });
}

function appendMusicOnlyBlock(
  queue: QueueItem[],
  block: RadioMusicBlock,
  turnIdx: number,
  bumpers: RadioBumper[],
  bumperState: { cursor: number },
  includeRouletteOutro: boolean
) {
  const blockImage = block.coverImageUrl || "/podcast-cover.png";

  // 8. Presentación de otro país (sin pódcast)
  if (block.musicBumper) {
    queue.push({
      uid: `m-start-${block.key}-${turnIdx}`,
      kind: "bumper",
      blockKey: block.key,
      blockLabel: block.label,
      countrySlug: block.countrySlug,
      title: `Música de ${block.label}`,
      subtitle: block.musicBumper.label,
      audioUrl: block.musicBumper.audioUrl,
      imageUrl: blockImage,
      imageCaption: block.coverCaption,
    });
  } else {
    const startGen = getNextGeneralBumper(bumpers, bumperState, "sep-ruleta");
    if (startGen) {
      queue.push({
        uid: `m-start-gen-${block.key}-${turnIdx}`,
        kind: "bumper",
        blockKey: block.key,
        blockLabel: block.label,
        countrySlug: block.countrySlug,
        title: `Música de ${block.label}`,
        subtitle: startGen.label,
        audioUrl: startGen.audioUrl,
        imageUrl: blockImage,
        imageCaption: block.coverCaption,
      });
    }
  }

  // 9. Música de ese país: Clásico + 3 o 4 nuevas (incl. semanal si hay) + Cierre tradicional
  const modernGoal = turnIdx % 2 === 0 ? 3 : 4;
  const structured = pickOrderedCountrySongs(
    block.countryTracks,
    modernGoal,
    block.episodeTrack
  );

  const songs: QueueItem[] = structured.map((tr, idx) => {
    const role: TrackRole = tr.role || "modern";
    return {
      uid: `m-cat-${block.key}-${turnIdx}-${idx}-${tr.videoId}`,
      kind: "country-track",
      trackRole: role,
      blockKey: block.key,
      blockLabel: block.label,
      countrySlug: block.countrySlug,
      title: tr.title,
      subtitle: `${tr.artist} · ${block.label}`,
      videoId: tr.videoId,
      imageUrl: ytThumbUrl(tr.videoId),
      episodeContext: tr.episodeContext,
      isClassic: role === "classic",
    };
  });

  songs.forEach((song, idx) => {
    queue.push(song);
    const songNum = idx + 1;
    if (songNum === 3 && songNum < songs.length) {
      const midBumper = getNextGeneralBumper(bumpers, bumperState, "sep-ruleta");
      if (midBumper) {
        queue.push({
          uid: `m-mid-${block.key}-${turnIdx}`,
          kind: "bumper",
          blockKey: block.key,
          blockLabel: block.label,
          countrySlug: block.countrySlug,
          title: "Jackpot Cultural Radio",
          subtitle: midBumper.label,
          audioUrl: midBumper.audioUrl,
          imageUrl: blockImage,
          imageCaption: block.coverCaption,
        });
      }
    }
  });

  // 10. Separador que invita a hacer girar la ruleta antes del próximo pódcast
  if (includeRouletteOutro) {
    const rouletteBumper =
      bumpers.find((b) => b.id === "sep-ruleta") ||
      getNextGeneralBumper(bumpers, bumperState);
    if (rouletteBumper) {
      queue.push({
        uid: `m-ruleta-${block.key}-${turnIdx}`,
        kind: "bumper",
        blockKey: block.key,
        blockLabel: block.label,
        countrySlug: block.countrySlug,
        title: "Jackpot Cultural Radio",
        subtitle: rouletteBumper.label,
        audioUrl: rouletteBumper.audioUrl,
        imageUrl: blockImage,
        imageCaption: block.coverCaption,
      });
    }
  }
}

function buildQueueFromProgram(
  program: RadioProgram,
  startKey?: string
): QueueItem[] {
  const { blocks, musicOnlyBlocks = [], bumpers } = program;
  if (blocks.length === 0 && musicOnlyBlocks.length === 0) return [];

  const queue: QueueItem[] = [];
  const bumperState = { cursor: 0 };

  const startMusicIdx = startKey
    ? musicOnlyBlocks.findIndex((m) => m.key === startKey)
    : -1;
  const startPodIdx = startKey
    ? blocks.findIndex((b) => b.key === startKey)
    : 0;

  let orderedPodcasts: RadioCountryBlock[];
  let orderedMusic: RadioMusicBlock[];

  if (startMusicIdx !== -1) {
    orderedMusic = [
      musicOnlyBlocks[startMusicIdx],
      ...shuffleCopy(musicOnlyBlocks.filter((_, i) => i !== startMusicIdx)),
    ];
    orderedPodcasts = shuffleCopy(blocks);
    appendMusicOnlyBlock(
      queue,
      orderedMusic[0],
      0,
      bumpers,
      bumperState,
      orderedPodcasts.length > 0
    );
    const remainingMusic = orderedMusic.slice(1);
    const totalTurns = Math.max(orderedPodcasts.length, remainingMusic.length);
    for (let i = 0; i < totalTurns; i++) {
      if (orderedPodcasts.length > 0) {
        appendPodcastBlock(
          queue,
          orderedPodcasts[i % orderedPodcasts.length],
          i + 1,
          bumpers,
          bumperState,
          false
        );
      }
      if (i < remainingMusic.length) {
        appendMusicOnlyBlock(
          queue,
          remainingMusic[i],
          i + 1,
          bumpers,
          bumperState,
          orderedPodcasts.length > 0
        );
      }
    }
    return queue;
  }

  const safePodIdx = startPodIdx >= 0 ? startPodIdx : 0;
  orderedPodcasts = [
    ...blocks.slice(safePodIdx),
    ...blocks.slice(0, safePodIdx),
  ];
  orderedMusic = shuffleCopy(musicOnlyBlocks);

  const totalTurns = Math.max(orderedPodcasts.length, orderedMusic.length);
  for (let i = 0; i < totalTurns; i++) {
    if (orderedPodcasts.length > 0) {
      appendPodcastBlock(
        queue,
        orderedPodcasts[i % orderedPodcasts.length],
        i,
        bumpers,
        bumperState,
        i === 0
      );
    }
    if (i < orderedMusic.length) {
      appendMusicOnlyBlock(
        queue,
        orderedMusic[i],
        i,
        bumpers,
        bumperState,
        orderedPodcasts.length > 0
      );
    }
  }

  return queue;
}

interface RadioContextValue {
  program: RadioProgram;
  queue: QueueItem[];
  currentIndex: number;
  currentItem: QueueItem | null;
  currentBlockQueue: QueueItem[];
  selectedBlockKey: string;
  isPlaying: boolean;
  isMuted: boolean;
  hasStarted: boolean;
  isYouTubeItem: boolean;
  currentTime: number;
  duration: number;
  ytReady: boolean;
  statusNotice: string | null;
  togglePlay: () => void;
  prevTrack: () => void;
  advanceNext: () => void;
  nextCountry: () => void;
  selectBlock: (blockKey: string) => void;
  playArchiveEpisode: (ep: RadioEpisodeMeta) => void;
  playQueueIndex: (idx: number) => void;
  seek: (newTime: number) => void;
  toggleMute: () => void;
  registerVideoSlot: (el: HTMLDivElement | null) => void;
}

const RadioContext = createContext<RadioContextValue | null>(null);

export function useRadio(): RadioContextValue {
  const ctx = useContext(RadioContext);
  if (!ctx) {
    throw new Error("useRadio debe usarse dentro de RadioProvider.");
  }
  return ctx;
}

export function RadioProvider({
  program,
  children,
}: {
  program: RadioProgram;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const isOnRadioPage = pathname === "/radio" || pathname === "/radio/";

  const [queue, setQueue] = useState<QueueItem[]>(() =>
    buildQueueFromProgram(program)
  );
  const [selectedBlockKey, setSelectedBlockKey] = useState<string>(
    () => program.blocks[0]?.key || program.musicOnlyBlocks?.[0]?.key || ""
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [ytReady, setYtReady] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [slotRect, setSlotRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const videoSlotRef = useRef<HTMLDivElement | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  const currentIndexRef = useRef(currentIndex);
  const queueRef = useRef(queue);
  const isPlayingRef = useRef(isPlaying);
  const isMutedRef = useRef(isMuted);
  const isYouTubeItemRef = useRef(false);
  const ytReadyRef = useRef(ytReady);
  const ytWatchdogRef = useRef({
    index: -1,
    lastTime: 0,
    lastProgressAt: Date.now(),
    nudgeDone: false,
  });
  const advancingRef = useRef(false);

  currentIndexRef.current = currentIndex;
  queueRef.current = queue;
  isPlayingRef.current = isPlaying;
  isMutedRef.current = isMuted;
  ytReadyRef.current = ytReady;

  const currentItem = queue[currentIndex] || null;
  const isYouTubeItem =
    currentItem?.kind === "episode-track" ||
    currentItem?.kind === "country-track";
  isYouTubeItemRef.current = isYouTubeItem;

  const advanceNext = useCallback(() => {
    if (advancingRef.current) return;
    advancingRef.current = true;
    window.setTimeout(() => {
      advancingRef.current = false;
    }, 350);

    const q = queueRef.current;
    if (q.length === 0) return;
    const nextIdx = currentIndexRef.current + 1;
    setCurrentTime(0);
    setDuration(0);
    setStatusNotice(null);

    if (nextIdx >= q.length) {
      const rebuilt = buildQueueFromProgram(program);
      setQueue(rebuilt);
      setCurrentIndex(0);
      setSelectedBlockKey(rebuilt[0]?.blockKey || "");
      return;
    }

    setCurrentIndex(nextIdx);
    const nextItem = q[nextIdx];
    if (nextItem) {
      setSelectedBlockKey(nextItem.blockKey);
    }
  }, [program]);

  const advanceRef = useRef(advanceNext);
  advanceRef.current = advanceNext;

  const prevTrack = useCallback(() => {
    if (queueRef.current.length === 0) return;
    const prevIdx = Math.max(0, currentIndexRef.current - 1);
    setCurrentTime(0);
    setDuration(0);
    setStatusNotice(null);
    setCurrentIndex(prevIdx);
    const item = queueRef.current[prevIdx];
    if (item) setSelectedBlockKey(item.blockKey);
  }, []);

  const registerVideoSlot = useCallback((el: HTMLDivElement | null) => {
    videoSlotRef.current = el;
    if (!el) {
      setSlotRect(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width > 10 && rect.height > 10) {
      setSlotRect({
        top: rect.top + window.scrollY,
        left: rect.left + window.scrollX,
        width: rect.width,
        height: rect.height,
      });
    }
  }, []);

  useEffect(() => {
    if (!isOnRadioPage || !videoSlotRef.current) {
      if (!isOnRadioPage) setSlotRect(null);
      return;
    }
    const el = videoSlotRef.current;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        setSlotRect({
          top: rect.top + window.scrollY,
          left: rect.left + window.scrollX,
          width: rect.width,
          height: rect.height,
        });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    const t = window.setTimeout(measure, 120);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
      window.clearTimeout(t);
    };
  }, [isOnRadioPage, currentIndex, statusNotice]);

  useEffect(() => {
    const onVisChange = () => {
      if (
        document.visibilityState === "visible" &&
        isPlayingRef.current &&
        isYouTubeItemRef.current &&
        ytReadyRef.current &&
        ytPlayerRef.current
      ) {
        ytWatchdogRef.current.lastProgressAt = Date.now();
        ytWatchdogRef.current.nudgeDone = false;
        try {
          const st = ytPlayerRef.current.getPlayerState?.();
          if (st !== 1) {
            ytPlayerRef.current.playVideo();
          }
        } catch {
          // Ignorar
        }
      }
    };
    document.addEventListener("visibilitychange", onVisChange);
    return () => document.removeEventListener("visibilitychange", onVisChange);
  }, []);

  useEffect(() => {
    if (typeof navigator === "undefined") return;
    const navWithWake = navigator as Navigator & {
      wakeLock?: {
        request: (type: "screen") => Promise<{ release: () => Promise<void> }>;
      };
    };

    const requestLock = async () => {
      if (!isPlaying || !navWithWake.wakeLock) return;
      try {
        wakeLockRef.current = await navWithWake.wakeLock.request("screen");
      } catch {
        // Ignorar
      }
    };

    const releaseLock = async () => {
      if (wakeLockRef.current) {
        try {
          await wakeLockRef.current.release();
        } catch {
          // Ignorar
        }
        wakeLockRef.current = null;
      }
    };

    if (isPlaying) void requestLock();
    else void releaseLock();

    const onVis = () => {
      if (document.visibilityState === "visible" && isPlayingRef.current) {
        void requestLock();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      void releaseLock();
    };
  }, [isPlaying]);

  useEffect(() => {
    if (
      typeof navigator === "undefined" ||
      !("mediaSession" in navigator) ||
      !currentItem
    ) {
      return;
    }
    try {
      if (typeof MediaMetadata !== "undefined") {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: currentItem.title,
          artist: currentItem.subtitle,
          album: `Jackpot Cultural Radio · ${currentItem.blockLabel}`,
          ...(currentItem.imageUrl
            ? { artwork: [{ src: currentItem.imageUrl }] }
            : {}),
        });
      }
      navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
      navigator.mediaSession.setActionHandler("play", () => {
        setHasStarted(true);
        setIsPlaying(true);
      });
      navigator.mediaSession.setActionHandler("pause", () =>
        setIsPlaying(false)
      );
      navigator.mediaSession.setActionHandler("nexttrack", () =>
        advanceRef.current()
      );
      navigator.mediaSession.setActionHandler("previoustrack", () =>
        prevTrack()
      );
    } catch {
      // Ignorar
    }
  }, [currentItem, isPlaying, prevTrack]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const initPlayer = () => {
      if (ytPlayerRef.current || !window.YT?.Player) return;
      const el = document.getElementById("jc-youtube-player");
      if (!el) return;

      ytPlayerRef.current = new window.YT.Player("jc-youtube-player", {
        width: "100%",
        height: "100%",
        playerVars: {
          autoplay: 0,
          controls: 1,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
        },
        events: {
          onReady: () => {
            setYtReady(true);
            if (isMutedRef.current) ytPlayerRef.current?.mute();
          },
          onStateChange: (event) => {
            if (event.data === 0 && isPlayingRef.current) {
              advanceRef.current();
            }
          },
          onError: () => {
            if (isPlayingRef.current) {
              setStatusNotice(
                "Video no disponible; pasando al siguiente tema..."
              );
              window.setTimeout(() => advanceRef.current(), 900);
            }
          },
        },
      });
    };

    if (window.YT?.Player) {
      initPlayer();
    } else {
      const prevCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (prevCallback) prevCallback();
        initPlayer();
      };
      if (!document.getElementById("jc-yt-iframe-api")) {
        const tag = document.createElement("script");
        tag.id = "jc-yt-iframe-api";
        tag.src = "https://www.youtube.com/iframe_api";
        document.body.appendChild(tag);
      }
    }

    return () => {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignorar
        }
        ytPlayerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    const yt = ytPlayerRef.current;
    if (!currentItem) return;

    ytWatchdogRef.current = {
      index: currentIndex,
      lastTime: 0,
      lastProgressAt: Date.now(),
      nudgeDone: false,
    };

    if (currentItem.kind === "bumper" || currentItem.kind === "episode") {
      if (yt && ytReady) {
        try {
          yt.pauseVideo();
        } catch {
          // Ignorar
        }
      }
      if (audio && currentItem.audioUrl) {
        const targetSrc = new URL(
          currentItem.audioUrl,
          window.location.origin
        ).href;
        if (audio.src !== targetSrc) {
          audio.src = currentItem.audioUrl;
          audio.load();
        }
        audio.muted = isMuted;
        if (isPlaying) {
          void audio.play().catch(() => {
            setStatusNotice("Tocá Encender radio para reanudar el audio.");
            setIsPlaying(false);
          });
        } else {
          audio.pause();
        }
      }
    } else if (currentItem.videoId) {
      if (audio) {
        audio.pause();
      }
      if (yt && ytReady) {
        try {
          if (isMuted) yt.mute();
          else yt.unMute();
          if (isPlaying) {
            yt.loadVideoById(currentItem.videoId);
          } else {
            yt.cueVideoById(currentItem.videoId);
          }
        } catch {
          // Ignorar
        }
      }
    }
  }, [currentItem, currentIndex, isPlaying, isMuted, ytReady]);

  useEffect(() => {
    if (!isPlaying) return;

    const timer = window.setInterval(() => {
      if (!isPlayingRef.current) return;

      if (isYouTubeItem) {
        if (!ytReady || !ytPlayerRef.current) return;
        const yt = ytPlayerRef.current;

        if (document.visibilityState === "hidden") {
          try {
            const st = yt.getPlayerState?.();
            if (st !== 1) {
              ytWatchdogRef.current.lastProgressAt = Date.now();
              setStatusNotice(
                "El navegador pausó la música en segundo plano; volvé a la pestaña para continuar."
              );
              return;
            }
          } catch {
            ytWatchdogRef.current.lastProgressAt = Date.now();
            return;
          }
        }

        try {
          const t = yt.getCurrentTime();
          const d = yt.getDuration();
          const state = yt.getPlayerState?.();

          if (Number.isFinite(t)) setCurrentTime(t);
          if (Number.isFinite(d) && d > 0) setDuration(d);

          const wd = ytWatchdogRef.current;
          if (t > wd.lastTime + 0.15) {
            wd.lastTime = t;
            wd.lastProgressAt = Date.now();
            if (statusNotice) setStatusNotice(null);
          } else {
            const elapsed = Date.now() - wd.lastProgressAt;
            if (
              !wd.nudgeDone &&
              elapsed > 2500 &&
              (state === -1 || state === 5 || state === 2)
            ) {
              wd.nudgeDone = true;
              yt.playVideo();
            } else if (elapsed > 9000) {
              setStatusNotice(
                "El video tardó demasiado; pasando al siguiente tema..."
              );
              advanceRef.current();
            }
          }
        } catch {
          // Ignorar
        }
      } else if (audioRef.current) {
        const audio = audioRef.current;
        if (
          audio.ended ||
          (Number.isFinite(audio.duration) &&
            audio.duration > 1 &&
            audio.currentTime >= audio.duration - 0.15)
        ) {
          advanceRef.current();
        }
      }
    }, 600);

    return () => window.clearInterval(timer);
  }, [isPlaying, isYouTubeItem, ytReady, statusNotice]);

  const togglePlay = useCallback(() => {
    setStatusNotice(null);
    setHasStarted(true);
    setIsPlaying((prev) => {
      const next = !prev;
      if (!next && isYouTubeItem && ytPlayerRef.current && ytReady) {
        try {
          ytPlayerRef.current.pauseVideo();
        } catch {
          // Ignorar
        }
      } else if (next && isYouTubeItem && ytPlayerRef.current && ytReady) {
        try {
          ytPlayerRef.current.playVideo();
        } catch {
          // Ignorar
        }
      }
      return next;
    });
  }, [isYouTubeItem, ytReady]);

  const nextCountry = useCallback(() => {
    if (queue.length === 0) return;
    setStatusNotice(null);
    setHasStarted(true);
    const currentKey = currentItem?.blockKey;
    const nextCountryIdx = queue.findIndex(
      (item, idx) => idx > currentIndex && item.blockKey !== currentKey
    );
    setCurrentTime(0);
    setDuration(0);

    if (nextCountryIdx !== -1) {
      setCurrentIndex(nextCountryIdx);
      setSelectedBlockKey(queue[nextCountryIdx].blockKey);
    } else {
      const rebuilt = buildQueueFromProgram(program);
      setQueue(rebuilt);
      setCurrentIndex(0);
      setSelectedBlockKey(rebuilt[0]?.blockKey || "");
    }
  }, [currentIndex, currentItem, program, queue]);

  const selectBlock = useCallback(
    (blockKey: string) => {
      const rebuilt = buildQueueFromProgram(program, blockKey);
      if (rebuilt.length === 0) return;
      setQueue(rebuilt);
      setCurrentIndex(0);
      setSelectedBlockKey(blockKey);
      setCurrentTime(0);
      setDuration(0);
      setStatusNotice(null);
      setHasStarted(true);
      setIsPlaying(true);
    },
    [program]
  );

  const playArchiveEpisode = useCallback(
    (ep: RadioEpisodeMeta) => {
      const existingBlock = program.blocks.find((b) => b.key === ep.key);
      if (existingBlock && existingBlock.episode.id === ep.id) {
        selectBlock(existingBlock.key);
        return;
      }

      const primarySlug = ep.countries[0] || ep.key;
      const pool = program.catalogByCountry[primarySlug] || [];
      const customTracks = pickOrderedCountrySongs(pool, 3);
      const fallbackImage =
        existingBlock?.coverImageUrl || "/podcast-cover.png";

      const customItems: QueueItem[] = [
        {
          uid: `arch-ep-${ep.id}`,
          kind: "episode",
          blockKey: ep.key,
          blockLabel: ep.subtitle || ep.title,
          countrySlug: primarySlug,
          title: ep.title,
          subtitle: ep.description,
          audioUrl: `/podcast/${ep.fileName}`,
          imageUrl: fallbackImage,
          imageCaption: ep.description,
          durationHintSec: ep.durationSec,
        },
        ...customTracks.map((tr, idx) => ({
          uid: `arch-tr-${ep.id}-${idx}`,
          kind: "country-track" as const,
          trackRole: tr.role || "modern",
          blockKey: ep.key,
          blockLabel: ep.subtitle || ep.title,
          countrySlug: tr.countrySlug,
          title: tr.title,
          subtitle: `${tr.artist} · ${tr.countryName}`,
          videoId: tr.videoId,
          imageUrl: ytThumbUrl(tr.videoId),
          isClassic: tr.role === "classic" || tr.isClassic,
        })),
        ...buildQueueFromProgram(program),
      ];

      setQueue(customItems);
      setCurrentIndex(0);
      setSelectedBlockKey(ep.key);
      setCurrentTime(0);
      setDuration(0);
      setStatusNotice(null);
      setHasStarted(true);
      setIsPlaying(true);
    },
    [program, selectBlock]
  );

  const playQueueIndex = useCallback((idx: number) => {
    if (idx < 0 || idx >= queueRef.current.length) return;
    setCurrentTime(0);
    setDuration(0);
    setStatusNotice(null);
    setCurrentIndex(idx);
    setHasStarted(true);
    setIsPlaying(true);
  }, []);

  const seek = useCallback(
    (newTime: number) => {
      setCurrentTime(newTime);
      if (isYouTubeItem && ytPlayerRef.current && ytReady) {
        ytPlayerRef.current.seekTo(newTime, true);
      } else if (audioRef.current) {
        audioRef.current.currentTime = newTime;
      }
    },
    [isYouTubeItem, ytReady]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (audioRef.current) audioRef.current.muted = next;
      if (ytPlayerRef.current && ytReady) {
        if (next) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
      }
      return next;
    });
  }, [ytReady]);

  const currentBlockQueue = useMemo(() => {
    if (!currentItem) return [];
    const start = queue.findIndex(
      (q, idx) =>
        idx <= currentIndex &&
        q.blockKey === currentItem.blockKey &&
        (idx === 0 || queue[idx - 1].blockKey !== currentItem.blockKey)
    );
    const from = start >= 0 ? start : currentIndex;
    const endIdx = queue.findIndex(
      (q, idx) => idx > from && q.blockKey !== currentItem.blockKey
    );
    return queue.slice(from, endIdx === -1 ? queue.length : endIdx);
  }, [currentIndex, currentItem, queue]);

  let videoContainerStyle: CSSProperties;
  if (isOnRadioPage && slotRect) {
    videoContainerStyle = {
      position: "absolute",
      top: `${slotRect.top}px`,
      left: `${slotRect.left}px`,
      width: `${slotRect.width}px`,
      height: `${slotRect.height}px`,
      zIndex: 20,
      opacity: isYouTubeItem ? 1 : 0,
      pointerEvents: isYouTubeItem ? "auto" : "none",
    };
  } else if (!isOnRadioPage && hasStarted && isYouTubeItem) {
    videoContainerStyle = {
      position: "fixed",
      right: "16px",
      bottom: "76px",
      width: "160px",
      height: "90px",
      zIndex: 45,
      opacity: 1,
      pointerEvents: "auto",
      border: "1px solid #161615",
      backgroundColor: "#161615",
    };
  } else {
    videoContainerStyle = {
      position: "fixed",
      left: "-9999px",
      top: "0px",
      width: "1px",
      height: "1px",
      opacity: 0,
      pointerEvents: "none",
    };
  }

  const value: RadioContextValue = {
    program,
    queue,
    currentIndex,
    currentItem,
    currentBlockQueue,
    selectedBlockKey,
    isPlaying,
    isMuted,
    hasStarted,
    isYouTubeItem,
    currentTime,
    duration,
    ytReady,
    statusNotice,
    togglePlay,
    prevTrack,
    advanceNext,
    nextCountry,
    selectBlock,
    playArchiveEpisode,
    playQueueIndex,
    seek,
    toggleMute,
    registerVideoSlot,
  };

  return (
    <RadioContext.Provider value={value}>
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={() => {
          if (audioRef.current && !isYouTubeItem) {
            setCurrentTime(audioRef.current.currentTime);
          }
        }}
        onLoadedMetadata={() => {
          if (audioRef.current && !isYouTubeItem) {
            setDuration(audioRef.current.duration || 0);
          }
        }}
        onEnded={() => {
          if (isPlayingRef.current) advanceRef.current();
        }}
        onError={() => {
          if (isPlayingRef.current) {
            setStatusNotice("Audio no disponible; pasando al siguiente tramo...");
            window.setTimeout(() => advanceRef.current(), 900);
          }
        }}
      />

      {children}

      <div
        style={videoContainerStyle}
        className="overflow-hidden transition-opacity duration-200"
      >
        <div id="jc-youtube-player" className="h-full w-full" />
      </div>

      {!isOnRadioPage && hasStarted && currentItem && (
        <aside
          aria-label="Reproductor flotante de Jackpot Cultural Radio"
          className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-ink bg-paper-warm/95 px-3 py-2.5 shadow-lg backdrop-blur-sm sm:px-6"
        >
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? "Pausar radio" : "Reanudar radio"}
                className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center border border-ink bg-accent text-paper transition-colors hover:bg-[#9E2E20]"
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
              </button>

              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.15em] text-accent uppercase">
                  <Radio className="h-3 w-3 shrink-0" />
                  <span className="truncate">{currentItem.blockLabel}</span>
                </p>
                <p className="truncate font-serif text-sm font-medium text-ink sm:text-base">
                  {currentItem.title}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={advanceNext}
                title="Siguiente tema"
                aria-label="Siguiente tema"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center border border-ink/30 bg-paper text-ink hover:border-ink"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={nextCountry}
                title="Próximo país"
                aria-label="Próximo país"
                className="hidden h-8 cursor-pointer items-center gap-1 border border-ink/30 bg-paper px-2.5 text-[10px] font-semibold tracking-[0.12em] text-ink uppercase hover:border-ink sm:inline-flex"
              >
                <FastForward className="h-3 w-3" />
                <span>País</span>
              </button>

              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? "Activar sonido" : "Silenciar"}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center border border-ink/30 bg-paper text-ink hover:border-ink"
              >
                {isMuted ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
              </button>

              <Link
                href="/radio"
                className="inline-flex h-8 items-center border border-ink bg-ink px-3 text-[10px] font-semibold tracking-[0.14em] text-paper uppercase transition-colors hover:bg-accent"
              >
                Abrir radio
              </Link>
            </div>
          </div>
        </aside>
      )}
    </RadioContext.Provider>
  );
}