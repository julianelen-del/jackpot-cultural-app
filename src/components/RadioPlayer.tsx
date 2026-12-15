"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AppWindow,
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
import { useRadio, type QueueItem, type QueueItemKind } from "./RadioProvider";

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

function kindBadgeLabel(item: QueueItem): string {
  if (item.kind === "bumper") return "Separador radial";
  if (item.kind === "episode") return "Episodio del pódcast";
  if (item.kind === "episode-track" || item.trackRole === "episode") {
    return "Tema ligado al episodio";
  }
  if (item.trackRole === "classic" || item.isClassic) {
    return "Clásico del país";
  }
  if (item.trackRole === "traditional") {
    return "Estilo tradicional";
  }
  return "Escena actual del país";
}

function kindBadgeIcon(kind: QueueItemKind) {
  if (kind === "episode") return <Headphones className="h-3 w-3" />;
  if (kind === "episode-track") return <Sparkles className="h-3 w-3" />;
  if (kind === "bumper") return <Radio className="h-3 w-3" />;
  return <Music className="h-3 w-3" />;
}

export function RadioPlayer() {
  const {
    program,
    queue,
    currentIndex,
    currentItem,
    currentBlockQueue,
    selectedBlockKey,
    isPlaying,
    isMuted,
    isYouTubeItem,
    currentTime,
    duration,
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
  } = useRadio();

  const slotRef = useRef<HTMLDivElement | null>(null);
  const [isPopup, setIsPopup] = useState(false);

  useEffect(() => {
    registerVideoSlot(slotRef.current);
    return () => registerVideoSlot(null);
  }, [registerVideoSlot]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsPopup(
        window.location.search.includes("popup=1") || Boolean(window.opener)
      );
    }
  }, []);

  const handleOpenPopupWindow = () => {
    if (isPlaying) {
      togglePlay();
    }
    window.open(
      "/radio?popup=1",
      "jackpot_cultural_radio",
      "popup=yes,width=520,height=800,menubar=no,toolbar=no,status=no"
    );
  };

  const musicOnlyBlocks = program.musicOnlyBlocks || [];

  if (program.blocks.length === 0 && musicOnlyBlocks.length === 0) {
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
            <span className="text-[11px] font-medium tracking-[0.14em] text-paper/90 uppercase">
              País en emisión: {currentItem.blockLabel}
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
                      {kindBadgeIcon(currentItem.kind)}
                      <span>{kindBadgeLabel(currentItem)}</span>
                    </span>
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
                        <span>Leer edición en otra pestaña sin cortar la radio</span>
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
                  onChange={(e) => seek(Number(e.target.value))}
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
                    onClick={togglePlay}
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
                    onClick={prevTrack}
                    disabled={currentIndex === 0}
                    title="Anterior"
                    aria-label="Anterior"
                    className="inline-flex cursor-pointer items-center justify-center border border-ink/30 bg-paper p-3 text-ink transition-colors hover:border-ink disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <SkipBack className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={advanceNext}
                    title="Siguiente tema"
                    aria-label="Siguiente tema"
                    className="inline-flex cursor-pointer items-center justify-center border border-ink/30 bg-paper p-3 text-ink transition-colors hover:border-ink"
                  >
                    <SkipForward className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={nextCountry}
                    className="inline-flex cursor-pointer items-center gap-1.5 border border-ink/30 bg-paper px-3.5 py-3 text-[11px] font-semibold tracking-[0.14em] text-ink uppercase transition-colors hover:border-ink"
                  >
                    <FastForward className="h-3.5 w-3.5" />
                    <span>Próximo país</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {!isPopup && (
                    <button
                      type="button"
                      onClick={handleOpenPopupWindow}
                      title="Abrir en ventana aparte para que no se corte al cambiar de pestaña"
                      className="hidden cursor-pointer items-center gap-1.5 border border-ink/25 bg-paper px-3 py-2.5 text-[11px] font-medium tracking-[0.12em] text-ink-muted uppercase transition-colors hover:border-ink hover:text-ink md:inline-flex"
                    >
                      <AppWindow className="h-4 w-4" />
                      <span>Ventana aparte</span>
                    </button>
                  )}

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
          </div>

          <div
            ref={slotRef}
            className="relative aspect-video w-full overflow-hidden border border-ink/25 bg-ink"
          >
            {!isYouTubeItem && currentItem && (
              <div className="absolute inset-0 overflow-hidden bg-[#161615] text-paper">
                {currentItem.imageUrl && (
                  <img
                    src={currentItem.imageUrl}
                    alt={currentItem.imageCaption || currentItem.blockLabel}
                    className="absolute inset-0 h-full w-full object-cover opacity-70"
                  />
                )}
                <div className="relative z-10 flex h-full flex-col justify-between bg-gradient-to-t from-[#161615] via-[#161615]/45 to-[#161615]/20 p-5">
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
                      {currentItem.blockLabel}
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

      <section aria-labelledby="dial-heading" className="space-y-6">
        <div>
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline pb-2">
            <h2
              id="dial-heading"
              className="text-[11px] font-semibold tracking-[0.2em] text-accent uppercase"
            >
              Sintonizar país con episodio
            </h2>
            <span className="font-serif text-xs italic text-ink-muted">
              Se intercalan automáticamente con los países musicales
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {program.blocks.map((block) => {
              const active = selectedBlockKey === block.key;
              return (
                <button
                  key={block.key}
                  type="button"
                  onClick={() => selectBlock(block.key)}
                  className={`flex cursor-pointer items-center justify-between gap-2 border px-4 py-3 text-left transition-colors ${
                    active
                      ? "border-ink bg-ink text-paper"
                      : "border-ink/20 bg-paper-warm/70 text-ink hover:border-ink"
                  }`}
                >
                  <span className="truncate font-serif text-base font-medium">
                    {block.label}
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
        </div>

        {musicOnlyBlocks.length > 0 && (
          <div>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline pb-2">
              <h3 className="text-[11px] font-semibold tracking-[0.2em] text-ink-muted uppercase">
                Tandas musicales del resto del mundo
              </h3>
              <span className="font-serif text-xs italic text-ink-muted">
                Actualidad, clásico y estilo tradicional de cada país
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {musicOnlyBlocks.map((mb) => {
                const active = selectedBlockKey === mb.key;
                return (
                  <button
                    key={mb.key}
                    type="button"
                    onClick={() => selectBlock(mb.key)}
                    className={`cursor-pointer border px-3 py-1.5 font-serif text-sm transition-colors ${
                      active
                        ? "border-ink bg-ink text-paper"
                        : "border-ink/20 bg-paper-warm/50 text-ink hover:border-ink"
                    }`}
                  >
                    {mb.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {currentBlockQueue.length > 0 && (
        <section aria-labelledby="queue-heading">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline pb-2">
            <h2
              id="queue-heading"
              className="text-[11px] font-semibold tracking-[0.2em] text-ink uppercase"
            >
              En este bloque · {currentItem?.blockLabel}
            </h2>
            <span className="font-serif text-xs italic text-ink-muted">
              Programa en curso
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
                      if (globalIdx !== -1) playQueueIndex(globalIdx);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-3 text-left transition-colors ${
                      isCurrent ? "bg-ink text-paper" : "hover:bg-paper-warm"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold tracking-[0.16em] text-accent uppercase">
                        {kindBadgeLabel(item)}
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
                    onClick={() => playArchiveEpisode(ep)}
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