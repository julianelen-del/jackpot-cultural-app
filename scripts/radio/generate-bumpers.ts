import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import "dotenv/config";
import type { CountrySourceConfig } from "../../src/lib/schema";

const SOURCES_PATH = path.join(process.cwd(), "content", "sources.json");
const AUDIO_ASSETS_DIR = path.join(process.cwd(), "public", "audio");
const BED_MANIFEST_PATH = path.join(AUDIO_ASSETS_DIR, ".radio-bed-applied.json");
const RADIO_BED_MP3_PATH = path.join(AUDIO_ASSETS_DIR, "cortina-radio.mp3");
const TTS_MODEL = "gemini-2.5-flash-preview-tts";
const FEMALE_VOICE_NAME = process.env.PODCAST_FEMALE_VOICE || "Aoede";
const DEFAULT_MAX_PER_RUN = 6;

const FEATURED_ORDER = [
  "reino-unido",
  "alemania",
  "francia",
  "estados-unidos",
  "brasil",
  "argentina",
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
      "Seguí a Jackpot Cultural Radio en Instagram, Threads y Facebook para descubrir discos, películas, series y libros cada día.",
  },
];

function buildMusicIdScript(countryName: string): string {
  return `Jackpot Cultural Radio. A continuación vas a escuchar música de ${countryName}.`;
}

function buildAllBumpers(): BumperSpec[] {
  const configs = fs.existsSync(SOURCES_PATH)
    ? (JSON.parse(fs.readFileSync(SOURCES_PATH, "utf-8")) as CountrySourceConfig[])
    : [];

  const bySlug = new Map(configs.map((c) => [c.slug, c]));
  const featuredBumpers: BumperSpec[] = [];

  for (const slug of FEATURED_ORDER) {
    const cfg = bySlug.get(slug);
    if (cfg) {
      featuredBumpers.push({
        fileName: `sep-musica-${cfg.slug}.mp3`,
        script: buildMusicIdScript(cfg.country),
      });
    }
  }

  featuredBumpers.push({
    fileName: "sep-musica-resto-del-mundo.mp3",
    script:
      "Jackpot Cultural Radio. A continuación vas a escuchar música internacional de los países de nuestra edición.",
  });

  const restBumpers: BumperSpec[] = [];
  for (const cfg of configs) {
    if (FEATURED_ORDER.includes(cfg.slug)) continue;
    restBumpers.push({
      fileName: `sep-musica-${cfg.slug}.mp3`,
      script: buildMusicIdScript(cfg.country),
    });
  }

  return [...GENERAL_BUMPERS, ...featuredBumpers, ...restBumpers];
}

function runFfmpeg(args: string[]) {
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], {
    stdio: "inherit",
  });
}

function getAudioDurationSec(filePath: string): number {
  const out = execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      filePath,
    ],
    { encoding: "utf-8" }
  ).trim();
  const val = Number.parseFloat(out);
  return Number.isFinite(val) ? val : 0;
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

function createRadioCortinaWav(outPath: string, tmpDir: string) {
  // Cortina identificatoria propia de Jackpot Cultural Radio (arpegio indie/lounge en Mi menor)
  const pattern = [
    { bass: 164.81, note: 329.63 },
    { bass: 164.81, note: 392.0 },
    { bass: 164.81, note: 493.88 },
    { bass: 164.81, note: 587.33 },
    { bass: 130.81, note: 261.63 },
    { bass: 130.81, note: 329.63 },
    { bass: 130.81, note: 392.0 },
    { bass: 130.81, note: 493.88 },
    { bass: 110.0, note: 220.0 },
    { bass: 110.0, note: 261.63 },
    { bass: 110.0, note: 329.63 },
    { bass: 110.0, note: 392.0 },
    { bass: 123.47, note: 246.94 },
    { bass: 123.47, note: 293.66 },
    { bass: 123.47, note: 369.99 },
    { bass: 123.47, note: 493.88 },
  ];
  const stepWavs: string[] = [];
  pattern.forEach((step, idx) => {
    const p = path.join(tmpDir, `rbed-step-${idx}.wav`);
    runFfmpeg([
      "-f",
      "lavfi",
      "-i",
      `sine=frequency=${step.bass}:duration=0.38`,
      "-f",
      "lavfi",
      "-i",
      `sine=frequency=${step.note}:duration=0.38`,
      "-filter_complex",
      "[0:a]afade=t=in:st=0:d=0.02,afade=t=out:st=0.18:d=0.2,volume=0.36[b];[1:a]afade=t=in:st=0:d=0.015,afade=t=out:st=0.1:d=0.28,volume=0.34[n];[b][n]amix=inputs=2:duration=longest:normalize=0,lowpass=f=1800",
      "-ar",
      "44100",
      "-ac",
      "2",
      "-c:a",
      "pcm_s16le",
      p,
    ]);
    stepWavs.push(p);
  });
  const listFile = path.join(tmpDir, "rbed-list.txt");
  fs.writeFileSync(
    listFile,
    stepWavs.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n")
  );
  const rawLoop = path.join(tmpDir, "rbed-raw.wav");
  runFfmpeg(["-f", "concat", "-safe", "0", "-i", listFile, "-c:a", "pcm_s16le", rawLoop]);
  runFfmpeg([
    "-i",
    rawLoop,
    "-af",
    "aecho=0.8:0.75:180|360:0.3|0.16",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-c:a",
    "pcm_s16le",
    outPath,
  ]);
}

function mixVoiceWithRadioBed(
  voiceWavPath: string,
  radioBedWavPath: string,
  outMp3Path: string,
  tmpDir: string,
  tag: string
) {
  const silLead = path.join(tmpDir, `lead-${tag}.wav`);
  const silTail = path.join(tmpDir, `tail-${tag}.wav`);
  createSilenceWav(silLead, 0.85);
  createSilenceWav(silTail, 1.0);

  const listFile = path.join(tmpDir, `pad-${tag}.txt`);
  fs.writeFileSync(
    listFile,
    `file '${silLead}'\nfile '${voiceWavPath}'\nfile '${silTail}'`
  );
  const paddedWav = path.join(tmpDir, `padded-${tag}.wav`);
  runFfmpeg([
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listFile,
    "-c:a",
    "pcm_s16le",
    paddedWav,
  ]);

  const totalDur = getAudioDurationSec(paddedWav).toFixed(2);
  const fadeOutStart = Math.max(0.4, Number(totalDur) - 1.15).toFixed(2);

  runFfmpeg([
    "-i",
    paddedWav,
    "-stream_loop",
    "-1",
    "-i",
    radioBedWavPath,
    "-filter_complex",
    `[0:a]asplit=2[v1][v2];[1:a]atrim=0:${totalDur},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.4,afade=t=out:st=${fadeOutStart}:d=1.1,volume=0.72[bg];[bg][v1]sidechaincompress=threshold=0.025:ratio=4.5:attack=80:release=450[ducked];[v2][ducked]amix=inputs=2:duration=first:normalize=0[out]`,
    "-map",
    "[out]",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "128k",
    outMp3Path,
  ]);
}

function applyBedToExistingBumper(
  mp3Path: string,
  radioBedWavPath: string,
  tmpDir: string,
  tag: string
) {
  const normWav = path.join(tmpDir, `exist-${tag}.wav`);
  runFfmpeg([
    "-i",
    mp3Path,
    "-af",
    "loudnorm=I=-16:TP=-1.5:LRA=11",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-c:a",
    "pcm_s16le",
    normWav,
  ]);
  const totalDur = getAudioDurationSec(normWav).toFixed(2);
  const fadeOutStart = Math.max(0.4, Number(totalDur) - 1.0).toFixed(2);

  runFfmpeg([
    "-i",
    normWav,
    "-stream_loop",
    "-1",
    "-i",
    radioBedWavPath,
    "-filter_complex",
    `[0:a]asplit=2[v1][v2];[1:a]atrim=0:${totalDur},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.35,afade=t=out:st=${fadeOutStart}:d=0.95,volume=0.58[bg];[bg][v1]sidechaincompress=threshold=0.025:ratio=4.5:attack=80:release=450[ducked];[v2][ducked]amix=inputs=2:duration=first:normalize=0[out]`,
    "-map",
    "[out]",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "128k",
    mp3Path,
  ]);
}

async function main() {
  const force = process.argv.includes("--force");
  const limitArg = process.argv.find((a) => a.startsWith("--limit="));
  const maxPerRun = limitArg
    ? Math.max(1, Number(limitArg.split("=")[1]) || DEFAULT_MAX_PER_RUN)
    : DEFAULT_MAX_PER_RUN;

  fs.mkdirSync(AUDIO_ASSETS_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "jackpot-bumpers-"));

  try {
    const radioBedWav = path.join(tmpDir, "cortina-radio.wav");
    createRadioCortinaWav(radioBedWav, tmpDir);
    if (!fs.existsSync(RADIO_BED_MP3_PATH)) {
      runFfmpeg([
        "-i",
        radioBedWav,
        "-c:a",
        "libmp3lame",
        "-b:a",
        "128k",
        RADIO_BED_MP3_PATH,
      ]);
      console.log("  ✓ Cortina de la radio guardada: public/audio/cortina-radio.mp3");
    }

    let bedApplied: string[] = [];
    if (fs.existsSync(BED_MANIFEST_PATH)) {
      try {
        bedApplied = JSON.parse(
          fs.readFileSync(BED_MANIFEST_PATH, "utf-8")
        ) as string[];
      } catch {
        bedApplied = [];
      }
    }
    const bedSet = new Set(bedApplied);

    // Sumar la cortina identificatoria a separadores ya existentes sin gastar cuota de voz
    const allBumpers = buildAllBumpers();
    for (let i = 0; i < allBumpers.length; i++) {
      const b = allBumpers[i];
      const mp3Path = path.join(AUDIO_ASSETS_DIR, b.fileName);
      if (fs.existsSync(mp3Path) && !bedSet.has(b.fileName)) {
        applyBedToExistingBumper(mp3Path, radioBedWav, tmpDir, `up-${i}`);
        bedSet.add(b.fileName);
        console.log(`  ✓ Cortina de radio agregada al separador existente: ${b.fileName}`);
      }
    }
    fs.writeFileSync(
      BED_MANIFEST_PATH,
      `${JSON.stringify(Array.from(bedSet), null, 2)}\n`,
      "utf-8"
    );

    const pending = allBumpers.filter(
      (b) => force || !fs.existsSync(path.join(AUDIO_ASSETS_DIR, b.fileName))
    );

    if (pending.length === 0) {
      console.log("✓ Todos los separadores ya existen con su cortina en public/audio/.");
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error("Falta GEMINI_API_KEY en el entorno.");

    const batch = pending.slice(0, maxPerRun);
    console.log(
      `=== Generando ${batch.length} separador(es) ahora (quedan ${Math.max(0, pending.length - batch.length)} para próximas tandas) ===`
    );

    const ai = new GoogleGenAI({ apiKey });

    for (let i = 0; i < batch.length; i++) {
      const item = batch[i];
      if (i > 0) {
        console.log("  Esperando 22s para cuidar el límite por minuto...");
        await new Promise((r) => setTimeout(r, 22000));
      }

      console.log(`  [Voz femenina] Generando ${item.fileName}...`);
      try {
        const prompt = `Lee el siguiente separador radial corto en español rioplatense neutro, con voz femenina cálida, ágil y elegante de radio cultural. Pronuncia Jackpot como 'yacpot':\n\n${item.script}`;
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
          "silenceremove=start_periods=1:start_duration=0:start_threshold=-68dB:detection=rms:stop_periods=-1:stop_duration=1.6:stop_threshold=-65dB:window=0.05",
          "areverse",
          "silenceremove=start_periods=1:start_duration=0:start_threshold=-68dB:detection=rms",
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

        const outMp3 = path.join(AUDIO_ASSETS_DIR, item.fileName);
        mixVoiceWithRadioBed(voiceWav, radioBedWav, outMp3, tmpDir, `new-${i}`);

        bedSet.add(item.fileName);
        fs.writeFileSync(
          BED_MANIFEST_PATH,
          `${JSON.stringify(Array.from(bedSet), null, 2)}\n`,
          "utf-8"
        );
        console.log(`  ✓ Separador con cortina guardado: public/audio/${item.fileName}`);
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