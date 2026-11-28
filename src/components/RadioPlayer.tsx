"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Disc3,
  ExternalLink,
  FastForward,
  Headphones,
  Music,
  Pause,
  Play,
  Radio,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";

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
  episode: RadioEpisodeMeta;
  musicBumper?: RadioBumper | null;
  episodeTrack: RadioTrack | null;
  countryTracks: RadioTrack[];
}

export interface RadioProgram {
  generatedAt: string;
  bumpers: RadioBumper[];
  blocks: RadioCountryBlock[];
  allEpisodes: RadioEpisodeMeta[];
  catalogByCountry: Record<string, RadioTrack[]>;
  recentByCountry?: Record<string, RadioTrack[]>;
}

type QueueItemKind = "bumper" | "episode" | "episode-track" | "country-track";

interface QueueItem {
  uid: string;
  kind: QueueItemKind;
  blockKey: string;
  blockLabel: string;
  blockFlag: string;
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
  PlayerState?: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
  };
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

function pickTracksForBlock(
  pool: RadioTrack[],
  count: number
): RadioTrack[] {
  if (pool.length === 0) return [];
  const modern = shuffleCopy(pool.filter((t) => !t.isClassic));
  const classics = shuffleCopy(pool.filter((t) => t.isClassic));

  const picked: RadioTrack[] = modern.slice(0, count);
  if (classics.length > 0 && picked.length >= 3) {
    const replaceIdx = Math.min(2, picked.length - 1);
    picked.splice(replaceIdx, picked.length >= count ? 1 : 0, classics[0]);
  } else if (picked.length < count && classics.length > 0) {
    picked.push(classics[0]);
  }
  return picked.slice(0, count);
}

function ytThumbUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

function buildQueueFromBlocks(
  blocks: RadioCountryBlock[],
  bumpers: RadioBumper[],
  startBlockIndex: number
): QueueItem[] {
  if (blocks.length === 0) return [];

  const rotatedBlocks = [
    ...blocks.slice(startBlockIndex),
    ...blocks.slice(0, startBlockIndex),
  ];

  const queue: QueueItem[] = [];
  let bumperCursor = 0;

  rotatedBlocks.forEach((block, blockIdx) => {
    const primarySlug = block.countries[0] || block.key;
    const blockImage = block.coverImageUrl || "/podcast-cover.png";

    if (bumpers.length > 0) {
      const bumper = bumpers[bumperCursor % bumpers.length];
      bumperCursor++;
      queue.push({
        uid: `b-${block.key}-${blockIdx}-${bumper.id}`,
        kind: "bumper",
        blockKey: block.key,
        blockLabel: block.label,
        blockFlag: block.flag,
        countrySlug: primarySlug,
        title: "Jackpot Cultural Radio",
        subtitle: bumper.label,
        audioUrl: bumper.audioUrl,
        imageUrl: blockImage,
        imageCaption: block.coverCaption || block.episode.description,
      });
    }

    queue.push({
      uid: `ep-${block.key}-${blockIdx}-${block.episode.id}`,
      kind: "episode",
      blockKey: block.key,
      blockLabel: block.label,
      blockFlag: block.flag,
      countrySlug: primarySlug,
      title: block.episode.title,
      subtitle: block.episode.description,
      audioUrl: `/podcast/${block.episode.fileName}`,
      imageUrl: blockImage,
      imageCaption: block.coverCaption || block.episode.description,
      durationHintSec: block.episode.durationSec,
    });

    if (block.musicBumper) {
      queue.push({
        uid: `mb-${block.key}-${blockIdx}-${block.musicBumper.id}`,
        kind: "bumper",
        blockKey: block.key,
        blockLabel: block.label,
        blockFlag: block.flag,
        countrySlug: primarySlug,
        title: `Música de ${block.label}`,
        subtitle: block.musicBumper.label,
        audioUrl: block.musicBumper.audioUrl,
        imageUrl: blockImage,
        imageCaption: block.coverCaption || block.episode.description,
      });
    }

    if (block.episodeTrack) {
      const tr = block.episodeTrack;
      queue.push({
        uid: `eptr-${block.key}-${blockIdx}-${tr.videoId}`,
        kind: "episode-track",
        blockKey: block.key,
        blockLabel: block.label,
        blockFlag: block.flag,
        countrySlug: tr.countrySlug || primarySlug,
        title: tr.title,
        subtitle: tr.artist,
        videoId: tr.videoId,
        imageUrl: ytThumbUrl(tr.videoId),
        episodeContext: tr.episodeContext,
      });
    }

    const desiredTracks = blockIdx % 2 === 0 ? 6 : 5;
    const picked = pickTracksForBlock(block.countryTracks, desiredTracks);
    picked.forEach((tr, idx) => {
      queue.push({
        uid: `cat-${block.key}-${blockIdx}-${idx}-${tr.videoId}`,
        kind: "country-track",
        blockKey: block.key,
        blockLabel: block.label,
        blockFlag: block.flag,
        countrySlug: tr.countrySlug || primarySlug,
        title: tr.title,
        subtitle: `${tr.artist} · ${tr.countryFlag} ${tr.countryName}`,
        videoId: tr.videoId,
        imageUrl: ytThumbUrl(tr.videoId),
        isClassic: tr.isClassic,
      });
    });
  });

  return queue;
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-AR", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function kindBadgeLabel(kind: QueueItemKind): string {
  switch (kind) {
    case "bumper":
      return "Separador radial";
    case "episode":
      return "Episodio del pódcast";
    case "episode-track":
      return "Tema ligado al episodio";
    case "country-track":
      return "Selección musical del país";
  }
}

interface RadioPlayerProps {
  program: RadioProgram;
}

export function RadioPlayer({ program }: RadioPlayerProps) {
  const [selectedBlockKey, setSelectedBlockKey] = useState<string>(
    program.blocks[0]?.key || ""
  );
  const [queue, setQueue] = useState<QueueItem[]>(() =>
    buildQueueFromBlocks(program.blocks, program.bumpers, 0)
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [ytReady, setYtReady] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const currentIndexRef = useRef(currentIndex);
  const queueRef = useRef(queue);
  const isPlayingRef = useRef(isPlaying);
  const isMutedRef = useRef(isMuted);

  currentIndexRef.current = currentIndex;
  queueRef.current = queue;
  isPlayingRef.current = isPlaying;
  isMutedRef.current = isMuted;

  const currentItem = queue[currentIndex] || null;
  const isYouTubeItem =
    currentItem?.kind === "episode-track" ||
    currentItem?.kind === "country-track";

  const advanceNext = useCallback(() => {
    const q = queueRef.current;
    if (q.length === 0) return;
    const nextIdx = currentIndexRef.current + 1;
    setCurrentTime(0);
    setDuration(0);
    setStatusNotice(null);

    if (nextIdx >= q.length) {
      const rebuilt = buildQueueFromBlocks(program.blocks, program.bumpers, 0);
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
  }, [program.blocks, program.bumpers]);

  const advanceRef = useRef(advanceNext);
  advanceRef.current = advanceNext;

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
            if (isMutedRef.current) {
              ytPlayerRef.current?.mute();
            }
          },
          onStateChange: (event) => {
            if (event.data === 0 && isPlayingRef.current) {
              advanceRef.current();
            }
          },
          onError: () => {
            if (isPlayingRef.current) {
              setStatusNotice(
                "Video no disponible en tu región; pasando al siguiente tema..."
              );
              window.setTimeout(() => {
                advanceRef.current();
              }, 1200);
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
            setStatusNotice("Tocá Reproducir para iniciar el audio.");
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
          // Ignorar si aún está inicializando
        }
      }
    }
  }, [currentItem, isPlaying, isMuted, ytReady]);

  useEffect(() => {
    if (!isPlaying || !isYouTubeItem || !ytReady) return;
    const timer = window.setInterval(() => {
      const yt = ytPlayerRef.current;
      if (!yt) return;
      try {
        const t = yt.getCurrentTime();
        const d = yt.getDuration();
        if (Number.isFinite(t)) setCurrentTime(t);
        if (Number.isFinite(d) && d > 0) setDuration(d);
      } catch {
        // Ignorar
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [isPlaying, isYouTubeItem, ytReady]);

  const handleTogglePlay = () => {
    setStatusNotice(null);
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
  };

  const handlePrev = () => {
    if (queue.length === 0) return;
    setStatusNotice(null);
    const prevIdx = Math.max(0, currentIndex - 1);
    setCurrentTime(0);
    setDuration(0);
    setCurrentIndex(prevIdx);
    if (queue[prevIdx]) setSelectedBlockKey(queue[prevIdx].blockKey);
  };

  const handleNext = () => {
    advanceNext();
  };

  const handleNextCountry = () => {
    if (queue.length === 0) return;
    setStatusNotice(null);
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
      const rebuilt = buildQueueFromBlocks(program.blocks, program.bumpers, 0);
      setQueue(rebuilt);
      setCurrentIndex(0);
      setSelectedBlockKey(rebuilt[0]?.blockKey || "");
    }
  };

  const handleSelectBlock = (blockKey: string) => {
    const blockIdx = program.blocks.findIndex((b) => b.key === blockKey);
    if (blockIdx === -1) return;
    const rebuilt = buildQueueFromBlocks(
      program.blocks,
      program.bumpers,
      blockIdx
    );
    setQueue(rebuilt);
    setCurrentIndex(0);
    setSelectedBlockKey(blockKey);
    setCurrentTime(0);
    setDuration(0);
    setStatusNotice(null);
    setIsPlaying(true);
  };

  const handlePlayArchiveEpisode = (ep: RadioEpisodeMeta) => {
    const existingBlock = program.blocks.find((b) => b.key === ep.key);
    if (existingBlock && existingBlock.episode.id === ep.id) {
      handleSelectBlock(existingBlock.key);
      return;
    }

    const primarySlug = ep.countries[0] || ep.key;
    const pool = program.catalogByCountry[primarySlug] || [];
    const customTracks = pickTracksForBlock(pool, 6);
    const fallbackImage = existingBlock?.coverImageUrl || "/podcast-cover.png";

    const customItems: QueueItem[] = [
      {
        uid: `arch-ep-${ep.id}`,
        kind: "episode",
        blockKey: ep.key,
        blockLabel: ep.subtitle || ep.title,
        blockFlag: existingBlock?.flag || "🎙️",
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
        blockKey: ep.key,
        blockLabel: ep.subtitle || ep.title,
        blockFlag: tr.countryFlag,
        countrySlug: tr.countrySlug,
        title: tr.title,
        subtitle: `${tr.artist} · ${tr.countryFlag} ${tr.countryName}`,
        videoId: tr.videoId,
        imageUrl: ytThumbUrl(tr.videoId),
        isClassic: tr.isClassic,
      })),
      ...buildQueueFromBlocks(program.blocks, program.bumpers, 0),
    ];

    setQueue(customItems);
    setCurrentIndex(0);
    setSelectedBlockKey(ep.key);
    setCurrentTime(0);
    setDuration(0);
    setStatusNotice(null);
    setIsPlaying(true);
  };

  const handleSeek = (newTime: number) => {
    setCurrentTime(newTime);
    if (isYouTubeItem && ytPlayerRef.current && ytReady) {
      ytPlayerRef.current.seekTo(newTime, true);
    } else if (audioRef.current) {
      audioRef.current.currentTime = newTime;
    }
  };

  const toggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      if (audioRef.current) audioRef.current.muted = next;
      if (ytPlayerRef.current && ytReady) {
        if (next) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
      }
      return next;
    });
  };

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

  if (program.blocks.length === 0) {
    return (
      <section className="mx-auto max-w-3xl border border-ink/25 bg-paper-warm p-8 text-center">
        <Radio className="mx-auto h-10 w-10 text-accent" />
        <h2 className="mt-4 font-serif text-3xl font-medium text-ink">
          Programación en preparación
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-ink-muted">
          Todavía no se generó el listado radial de esta semana. Ejecutá el
          flujo de actualización en GitHub Actions para compilar los episodios y
          las canciones verificadas.
        </p>
      </section>
    );
  }

  const effectiveDuration =
    duration > 0 ? duration : currentItem?.durationHintSec || 0;

  return (
    <div className="space-y-12">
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
          if (isPlayingRef.current) advanceNext();
        }}
        onError={() => {
          if (isPlayingRef.current) {
            setStatusNotice("Audio no disponible; pasando al siguiente tramo...");
            window.setTimeout(() => advanceRef.current(), 1000);
          }
        }}
      />

      <section
        aria-label="Reproductor de Jackpot Cultural Radio"
        className="border-2 border-ink bg-paper-warm shadow-[0_14px_38px_-20px_rgba(22,22,21,0.28)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/20 bg-ink px-5 py-3 text-paper sm:px-7">
          <div className="flex items-center gap-2.5">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                isPlaying ? "animate-pulse bg-accent" : "bg-paper/40"
              }`}
            />
            <span className="text-[11px] font-semibold tracking-[0.22em] uppercase">
              {isPlaying ? "Al aire ahora" : "Emisión en espera"}
            </span>
          </div>

          {currentItem && (
            <span className="text-[11px] font-medium tracking-[0.14em] text-paper/85 uppercase">
              Sonando: {currentItem.blockFlag} {currentItem.blockLabel}
            </span>
          )}
        </div>

        <div className="grid gap-6 p-5 sm:p-8 lg:grid-cols-[1.25fr_0.95fr]">
          <div className="flex flex-col justify-between gap-6">
            <div>
              {currentItem && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 border border-accent/50 bg-accent/10 px-2.5 py-1 text-[10px] font-semibold tracking-[0.16em] text-accent uppercase">
                      {currentItem.kind === "episode" ? (
                        <Headphones className="h-3 w-3" />
                      ) : currentItem.kind === "episode-track" ? (
                        <Sparkles className="h-3 w-3" />
                      ) : currentItem.kind === "bumper" ? (
                        <Radio className="h-3 w-3" />
                      ) : (
                        <Music className="h-3 w-3" />
                      )}
                      <span>{kindBadgeLabel(currentItem.kind)}</span>
                    </span>

                    {currentItem.isClassic && (
                      <span className="border border-ink/25 px-2 py-0.5 text-[10px] font-medium tracking-[0.12em] text-ink-muted uppercase">
                        Clásico de referencia
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex items-start gap-4">
                    {currentItem.imageUrl && (
                      <img
                        src={currentItem.imageUrl}
                        alt={currentItem.title}
                        className="h-16 w-16 shrink-0 border border-ink/25 bg-ink object-cover sm:h-20 sm:w-20"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <h2 className="font-serif text-2xl leading-tight font-medium text-ink sm:text-4xl">
                        {currentItem.title}
                      </h2>
                      <p className="mt-1.5 font-serif text-base italic text-ink-muted sm:text-lg">
                        {currentItem.subtitle}
                      </p>
                    </div>
                  </div>

                  {currentItem.episodeContext && (
                    <p className="mt-3 text-xs font-medium tracking-wide text-accent">
                      {currentItem.episodeContext}
                    </p>
                  )}

                  {currentItem.countrySlug && (
                    <div className="mt-4">
                      <Link
                        href={`/pais/${currentItem.countrySlug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 border-b border-ink/40 pb-0.5 text-[11px] font-semibold tracking-[0.15em] text-ink uppercase transition-colors hover:border-accent hover:text-accent"
                      >
                        <span>Leer edición completa de este país</span>
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </div>
                  )}
                </>
              )}

              {statusNotice && (
                <p className="mt-3 text-xs font-medium text-accent">
                  {statusNotice}
                </p>
              )}
            </div>

            <div className="space-y-4 border-t border-hairline pt-5">
              <div className="space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={effectiveDuration > 0 ? effectiveDuration : 100}
                  value={Math.min(
                    currentTime,
                    effectiveDuration > 0 ? effectiveDuration : 100
                  )}
                  disabled={effectiveDuration <= 0}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  aria-label="Progreso de reproducción"
                  className="h-1.5 w-full cursor-pointer accent-[#b83b2b]"
                />
                <div className="flex justify-between text-[11px] font-medium text-ink-muted tabular-nums">
                  <span>{formatClock(currentTime)}</span>
                  <span>
                    {effectiveDuration > 0
                      ? formatClock(effectiveDuration)
                      : "--:--"}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    className="inline-flex cursor-pointer items-center gap-2 border border-ink bg-accent px-5 py-3 text-xs font-semibold tracking-[0.18em] text-paper uppercase transition-colors hover:bg-[#9E2E20]"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="h-4 w-4" />
                        <span>Pausar</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" />
                        <span>Encender radio</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handlePrev}
                    disabled={currentIndex === 0}
                    title="Anterior"
                    aria-label="Anterior"
                    className="inline-flex cursor-pointer items-center justify-center border border-ink/30 bg-paper p-3 text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <SkipBack className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleNext}
                    title="Siguiente tema"
                    aria-label="Siguiente tema"
                    className="inline-flex cursor-pointer items-center justify-center border border-ink/30 bg-paper p-3 text-ink transition-colors hover:border-ink"
                  >
                    <SkipForward className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleNextCountry}
                    className="inline-flex cursor-pointer items-center gap-1.5 border border-ink/30 bg-paper px-3.5 py-3 text-[11px] font-semibold tracking-[0.14em] text-ink uppercase transition-colors hover:border-ink"
                  >
                    <FastForward className="h-3.5 w-3.5" />
                    <span>Próximo país</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? "Activar sonido" : "Silenciar"}
                  title={isMuted ? "Activar sonido" : "Silenciar"}
                  className="inline-flex cursor-pointer items-center gap-1.5 border border-ink/25 bg-paper px-3 py-2.5 text-[11px] font-medium tracking-[0.12em] text-ink-muted uppercase transition-colors hover:border-ink hover:text-ink"
                >
                  {isMuted ? (
                    <VolumeX className="h-4 w-4" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                  <span className="hidden sm:inline">
                    {isMuted ? "Silencio" : "Audio"}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className="relative aspect-video w-full overflow-hidden border border-ink/25 bg-ink">
            <div
              className={`absolute inset-0 h-full w-full transition-opacity duration-300 ${
                isYouTubeItem
                  ? "opacity-100"
                  : "pointer-events-none opacity-0"
              }`}
            >
              <div id="jc-youtube-player" className="h-full w-full" />
            </div>

            {!isYouTubeItem && currentItem && (
              <div className="absolute inset-0 overflow-hidden bg-[#161615] text-paper">
                {currentItem.imageUrl && (
                  <img
                    src={currentItem.imageUrl}
                    alt={currentItem.imageCaption || currentItem.blockLabel}
                    className="absolute inset-0 h-full w-full object-cover opacity-65"
                  />
                )}
                <div className="relative z-10 flex h-full flex-col justify-between bg-gradient-to-t from-[#161615] via-[#161615]/50 to-[#161615]/25 p-5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 border border-paper/30 bg-[#161615]/75 px-2.5 py-1 text-[10px] font-semibold tracking-[0.18em] uppercase">
                      <Disc3
                        className={`h-3.5 w-3.5 text-accent ${
                          isPlaying ? "animate-spin" : ""
                        }`}
                        style={{ animationDuration: "5s" }}
                      />
                      <span>
                        {currentItem.kind === "bumper"
                          ? "Separador de emisora"
                          : "Emisión radial"}
                      </span>
                    </span>
                  </div>

                  <div>
                    <p className="font-serif text-2xl font-medium sm:text-3xl">
                      {currentItem.blockFlag} {currentItem.blockLabel}
                    </p>
                    {currentItem.imageCaption && (
                      <p className="mt-1 line-clamp-2 font-serif text-xs italic text-paper/85">
                        {currentItem.imageCaption}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="dial-heading">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline pb-2">
          <h2
            id="dial-heading"
            className="text-[11px] font-semibold tracking-[0.2em] text-accent uppercase"
          >
            Sintonizar un país
          </h2>
          <span className="font-serif text-xs italic text-ink-muted">
            Elegí con qué episodio empezar la rotación
          </span>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {program.blocks.map((block) => {
            const active = selectedBlockKey === block.key;
            return (
              <button
                key={block.key}
                type="button"
                onClick={() => handleSelectBlock(block.key)}
                className={`flex cursor-pointer items-center justify-between gap-2 border px-4 py-3 text-left transition-colors ${
                  active
                    ? "border-ink bg-ink text-paper"
                    : "border-ink/20 bg-paper-warm/70 text-ink hover:border-ink"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5 font-serif text-base font-medium">
                  <span className="shrink-0" aria-hidden="true">
                    {block.flag}
                  </span>
                  <span className="truncate">{block.label}</span>
                </span>
                <span
                  className={`shrink-0 whitespace-nowrap text-[10px] font-semibold tracking-[0.12em] uppercase ${
                    active ? "text-paper/80" : "text-ink-muted"
                  }`}
                >
                  {block.week}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {currentBlockQueue.length > 0 && (
        <section aria-labelledby="queue-heading">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline pb-2">
            <h2
              id="queue-heading"
              className="text-[11px] font-semibold tracking-[0.2em] text-ink uppercase"
            >
              En este bloque · {currentItem?.blockFlag} {currentItem?.blockLabel}
            </h2>
            <span className="font-serif text-xs italic text-ink-muted">
              Episodio + tema de la edición + escena musical del país
            </span>
          </div>

          <ol className="divide-y divide-hairline border border-ink/15 bg-paper-warm/40">
            {currentBlockQueue.map((item) => {
              const globalIdx = queue.findIndex((q) => q.uid === item.uid);
              const isCurrent = globalIdx === currentIndex;
              return (
                <li key={item.uid}>
                  <button
                    type="button"
                    onClick={() => {
                      if (globalIdx !== -1) {
                        setCurrentTime(0);
                        setDuration(0);
                        setStatusNotice(null);
                        setCurrentIndex(globalIdx);
                        setIsPlaying(true);
                      }
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-3 text-left transition-colors ${
                      isCurrent
                        ? "bg-ink text-paper"
                        : "hover:bg-paper-warm"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold tracking-[0.16em] text-accent uppercase">
                        {kindBadgeLabel(item.kind)}
                      </p>
                      <p className="truncate font-serif text-base font-medium">
                        {item.title}
                      </p>
                      <p
                        className={`truncate text-xs ${
                          isCurrent ? "text-paper/75" : "text-ink-muted"
                        }`}
                      >
                        {item.subtitle}
                      </p>
                    </div>

                    <span
                      className={`shrink-0 text-[10px] font-semibold tracking-[0.14em] uppercase ${
                        isCurrent ? "text-paper" : "text-ink-muted"
                      }`}
                    >
                      {isCurrent ? "Sonando" : "Escuchar"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {program.allEpisodes.length > 0 && (
        <section
          aria-labelledby="archive-heading"
          className="border-t-2 border-ink pt-8"
        >
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2
                id="archive-heading"
                className="text-[11px] font-semibold tracking-[0.2em] text-ink uppercase"
              >
                Archivo reciente del pódcast
              </h2>
              <p className="mt-1 font-serif text-sm italic text-ink-muted">
                Últimos {program.allEpisodes.length} episodios publicados
              </p>
            </div>

            <a
              href="https://open.spotify.com/show/3IZq9eN3261zhdNGyCRE79"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 border border-ink bg-paper px-4 py-2 text-[11px] font-semibold tracking-[0.14em] text-accent uppercase transition-colors hover:bg-ink hover:text-paper"
            >
              <Headphones className="h-3.5 w-3.5" />
              <span>Suscribirse en Spotify</span>
            </a>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {program.allEpisodes.map((ep) => (
              <article
                key={ep.id}
                className="flex flex-col justify-between border border-ink/15 bg-paper-warm/50 p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold tracking-[0.16em] text-ink-muted uppercase">
                    <span className="text-accent">{ep.week}</span>
                    <span>
                      {formatShortDate(ep.pubDate)} ·{" "}
                      {formatClock(ep.durationSec)}
                    </span>
                  </div>
                  <h3 className="mt-2 font-serif text-xl font-medium text-ink">
                    {ep.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                    {ep.description}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
                  <button
                    type="button"
                    onClick={() => handlePlayArchiveEpisode(ep)}
                    className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold tracking-[0.15em] text-accent uppercase transition-opacity hover:opacity-75"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Reproducir aquí</span>
                  </button>

                  {ep.countries[0] && (
                    <Link
                      href={`/pais/${ep.countries[0]}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-medium tracking-[0.12em] text-ink-muted uppercase transition-colors hover:text-ink"
                    >
                      Leer nota
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}