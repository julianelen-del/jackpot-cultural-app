import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import "dotenv/config";
import type { CountrySourceConfig } from "../../src/lib/schema";

const SOURCES_PATH = path.join(process.cwd(), "content", "sources.json");
const AUDIO_ASSETS_DIR = path.join(process.cwd(), "public", "audio");
const TTS_MODEL = "gemini-2.5-flash-preview-tts";
const FEMALE_VOICE_NAME = process.env.PODCAST_FEMALE_VOICE || "Aoede";
const DEFAULT_MAX_PER_RUN = 6;

const FEATURED_ORDER = [
  "argentina",
  "brasil",
  "estados-unidos",
  "francia",
  "reino-unido",
  "alemania",
];

interface BumperSpec {
  fileName: string;
  script: string;
}

const GENERAL_BUMPERS: BumperSpec[] = [
  {
    fileName: "sep-revista.mp3",
    script:
      "Estás en Jackpot Cultural Radio. Leé las crónicas completas de veintisiete países en nuestra revista digital.",
  },
  {
    fileName: "sep-ruleta.mp3",
    script:
      "Esto es Jackpot Cultural Radio. Volvé a la portada, accioná la palanca y viajá a otro rincón cultural del mundo.",
  },
  {
    fileName: "sep-spotify.mp3",
    script:
      "Escuchás Jackpot Cultural Radio. Suscribite gratis a nuestro pódcast diario en Spotify y no te pierdas ninguna emisión.",
  },
  {
    fileName: "sep-redes.mp3",
    script:
      "Seguí a Jackpot Cultural en Instagram, Threads y Facebook para descubrir discos, películas, series y libros cada día.",
  },
];

function buildMusicIntroScript(countryName: string, idx: number): string {
  const templates = [
    `Hasta aquí las crónicas de ${countryName}. Ahora seguimos con una selección musical actual de su escena.`,
    `Escuchaste el panorama cultural de ${countryName}. Pasamos a la música contemporánea y un tema ligado al episodio.`,
    `De las noticias de ${countryName} vamos directo a su sonido. Seguís escuchando Jackpot Cultural Radio.`,
  ];
  return templates[idx % templates.length];
}

function buildAllBumpers(): BumperSpec[] {
  const configs = fs.existsSync(SOURCES_PATH)
    ? (JSON.parse(fs.readFileSync(SOURCES_PATH, "utf-8")) as CountrySourceConfig[])
    : [];

  const bySlug = new Map(configs.map((c) => [c.slug, c]));
  const featuredBumpers: BumperSpec[] = [];

  FEATURED_ORDER.forEach((slug, idx) => {
    const cfg = bySlug.get(slug);
    if (cfg) {
      featuredBumpers.push({
        fileName: `sep-musica-${cfg.slug}.mp3`,
        script: buildMusicIntroScript(cfg.country, idx),
      });
    }
  });

  featuredBumpers.push({
    fileName: "sep-musica-resto-del-mundo.mp3",
    script:
      "Hasta aquí el recorrido internacional de hoy. Ahora seguimos con música actual de los países protagonistas del episodio.",
  });

  const restBumpers: BumperSpec[] = [];
  let restIdx = 0;
  for (const cfg of configs) {
    if (FEATURED_ORDER.includes(cfg.slug)) continue;
    restBumpers.push({
      fileName: `sep-musica-${cfg.slug}.mp3`,
      script: buildMusicIntroScript(cfg.country, restIdx++),
    });
  }

  return [...GENERAL_BUMPERS, ...featuredBumpers, ...restBumpers];
}

function runFfmpeg(args: string[]) {
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], {
    stdio: "inherit",
  });
}

function createSilenceWav(outPath: string, sec: number) {
  runFfmpeg([
    "-f",
    "lavfi",
    "-i",
    `anullsrc=r=44100:cl=stereo:d=${sec}`,
    "-c:a",
    "pcm_s16le",
    outPath,
  ]);
}

function createBumperChimeWav(outPath: string, tmpDir: string) {
  const n1 = path.join(tmpDir, "chime-1.wav");
  const n2 = path.join(tmpDir, "chime-2.wav");
  runFfmpeg([
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=0.16",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=880:duration=0.16",
    "-filter_complex",
    "[0:a][1:a]amix=inputs=2:weights=1 0.65:duration=longest:normalize=0,afade=t=in:st=0:d=0.015,afade=t=out:st=0.05:d=0.11,aecho=0.8:0.65:60:0.25,volume=0.72",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-c:a",
    "pcm_s16le",
    n1,
  ]);
  runFfmpeg([
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=587.33:duration=0.55",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=1174.66:duration=0.55",
    "-filter_complex",
    "[0:a][1:a]amix=inputs=2:weights=1 0.55:duration=longest:normalize=0,afade=t=in:st=0:d=0.02,afade=t=out:st=0.18:d=0.37,lowpass=f=3200,aecho=0.8:0.68:80:0.28,volume=0.68",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-c:a",
    "pcm_s16le",
    n2,
  ]);
  const listFile = path.join(tmpDir, "chime-list.txt");
  fs.writeFileSync(listFile, `file '${n1}'\nfile '${n2}'`);
  runFfmpeg([
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listFile,
    "-c:a",
    "pcm_s16le",
    outPath,
  ]);
}

async function main() {
  const force = process.argv.includes("--force");
  const limitArg = process.argv.find((a) => a.startsWith("--limit="));
  const maxPerRun = limitArg
    ? Math.max(1, Number(limitArg.split("=")[1]) || DEFAULT_MAX_PER_RUN)
    : DEFAULT_MAX_PER_RUN;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Falta GEMINI_API_KEY en el entorno.");

  fs.mkdirSync(AUDIO_ASSETS_DIR, { recursive: true });
  const allBumpers = buildAllBumpers();
  const pending = allBumpers.filter(
    (b) => force || !fs.existsSync(path.join(AUDIO_ASSETS_DIR, b.fileName))
  );

  if (pending.length === 0) {
    console.log("✓ Todos los separadores ya existen en public/audio/.");
    return;
  }

  const batch = pending.slice(0, maxPerRun);
  console.log(
    `=== Generando ${batch.length} separador(es) ahora (quedan ${Math.max(0, pending.length - batch.length)} para próximas tandas) ===`
  );

  const ai = new GoogleGenAI({ apiKey });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "jackpot-bumpers-"));

  try {
    const chimeWav = path.join(tmpDir, "chime.wav");
    createBumperChimeWav(chimeWav, tmpDir);
    const silWav = path.join(tmpDir, "sil.wav");
    createSilenceWav(silWav, 0.28);

    for (let i = 0; i < batch.length; i++) {
      const item = batch[i];
      if (i > 0) {
        console.log("  Esperando 22s para cuidar el límite por minuto...");
        await new Promise((r) => setTimeout(r, 22000));
      }

      console.log(`  [Voz femenina] Generando ${item.fileName}...`);
      try {
        const prompt = `Lee el siguiente separador radial corto en español rioplatense neutro, con voz femenina cálida, ágil y elegante de radio cultural:\n\n${item.script}`;
        const response = await ai.models.generateContent({
          model: TTS_MODEL,
          contents: [{ parts: [{ text: prompt }] }],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: FEMALE_VOICE_NAME },
              },
            },
          },
        });

        const b64 =
          response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (!b64) {
          throw new Error(`No se recibió audio para ${item.fileName}`);
        }

        const pcmPath = path.join(tmpDir, `bumper-${i}.pcm`);
        fs.writeFileSync(pcmPath, Buffer.from(b64, "base64"));

        const voiceWav = path.join(tmpDir, `voice-${i}.wav`);
        const filterChain = [
          "silenceremove=start_periods=1:start_duration=0.05:start_threshold=-48dB:stop_periods=-1:stop_duration=0.75:stop_threshold=-48dB",
          "areverse",
          "silenceremove=start_periods=1:start_duration=0.05:start_threshold=-48dB",
          "areverse",
          "loudnorm=I=-16:TP=-1.5:LRA=11",
        ].join(",");

        runFfmpeg([
          "-f",
          "s16le",
          "-ar",
          "24000",
          "-ac",
          "1",
          "-i",
          pcmPath,
          "-af",
          filterChain,
          "-ar",
          "44100",
          "-ac",
          "2",
          "-c:a",
          "pcm_s16le",
          voiceWav,
        ]);

        const listFile = path.join(tmpDir, `concat-${i}.txt`);
        fs.writeFileSync(
          listFile,
          `file '${chimeWav}'\nfile '${silWav}'\nfile '${voiceWav}'\nfile '${silWav}'`
        );

        const outMp3 = path.join(AUDIO_ASSETS_DIR, item.fileName);
        runFfmpeg([
          "-f",
          "concat",
          "-safe",
          "0",
          "-i",
          listFile,
          "-c:a",
          "libmp3lame",
          "-b:a",
          "128k",
          outMp3,
        ]);

        console.log(`  ✓ Separador guardado: public/audio/${item.fileName}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes("429") ||
          msg.includes("RESOURCE_EXHAUSTED") ||
          msg.includes("quota")
        ) {
          console.warn(
            `  ⚠ Tope de cuota alcanzado al llegar a ${item.fileName}. Se conservan los separadores ya generados y se continuará en la próxima ejecución.`
          );
          break;
        }
        throw err;
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});