import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { getCountriesGroupedByContinent } from "@/lib/countries";
import { EditorialNav } from "@/components/EditorialNav";
import {
  RadioPlayer,
  type RadioEpisodeMeta,
  type RadioProgram,
} from "@/components/RadioPlayer";

export const metadata: Metadata = {
  title: "Radio — JACKPOT CULTURAL",
  description:
    "Jackpot Cultural Radio: episodios semanales por país combinados con rock alternativo, indie, hip hop, electrónica y música contemporánea del mundo.",
};

function loadRadioProgram(): RadioProgram {
  const programPath = path.join(process.cwd(), "public", "radio", "program.json");
  if (fs.existsSync(programPath)) {
    try {
      return JSON.parse(fs.readFileSync(programPath, "utf-8")) as RadioProgram;
    } catch {
      // Seguir con respaldo
    }
  }

  const episodesPath = path.join(
    process.cwd(),
    "public",
    "podcast",
    "episodes.json"
  );
  const allEpisodes: RadioEpisodeMeta[] = fs.existsSync(episodesPath)
    ? (JSON.parse(fs.readFileSync(episodesPath, "utf-8")) as RadioEpisodeMeta[])
    : [];

  return {
    generatedAt: new Date().toISOString(),
    bumpers: [],
    blocks: [],
    allEpisodes,
    catalogByCountry: {},
  };
}

export default function RadioPage() {
  const groupedCountries = getCountriesGroupedByContinent();
  const program = loadRadioProgram();

  return (
    <div className="min-h-dvh bg-paper pb-24">
      <EditorialNav groupedCountries={groupedCountries} isRadioPage />

      <main className="mx-auto max-w-5xl px-4 pt-10 sm:px-8 sm:pt-14">
        <header className="mb-10 border-b-2 border-ink pb-8 text-center">
          <p className="text-[11px] font-medium tracking-[0.22em] text-accent uppercase">
            Emisión continua internacional
          </p>
          <h1 className="mt-2 font-serif text-4xl font-medium tracking-tight text-ink uppercase sm:text-6xl">
            Jackpot Cultural Radio
          </h1>
          <p className="mx-auto mt-3 max-w-2xl font-serif text-lg italic text-ink-muted sm:text-xl">
            Cada país abre con su episodio semanal, suma un tema ligado a la
            edición y sigue con música alternativa, indie, hip hop, electrónica
            y escena local contemporánea.
          </p>
        </header>

        <RadioPlayer program={program} />

        <footer className="mt-16 space-y-3 border-t border-hairline pt-6 text-center text-xs text-ink-muted">
          <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] font-medium tracking-[0.12em] uppercase">
            <a
              href="https://open.spotify.com/show/3IZq9eN3261zhdNGyCRE79"
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent transition-opacity hover:opacity-75"
            >
              Pódcast en Spotify
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="https://www.instagram.com/jackpotcultural/"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-ink"
            >
              Instagram
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="https://www.threads.net/@jackpotcultural"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-ink"
            >
              Threads
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="https://www.facebook.com/1398558576677562"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-ink"
            >
              Facebook
            </a>
          </p>
          <p>
            Prensa, envíos de libros, discos e invitaciones:{" "}
            <a
              href="mailto:jackpotcultural@gmail.com"
              className="font-medium text-ink underline decoration-ink/30 underline-offset-4 transition-colors hover:text-accent hover:decoration-accent"
            >
              jackpotcultural@gmail.com
            </a>
          </p>
        </footer>
      </main>
    </div>
  );
}