import fs from "node:fs";
import path from "node:path";
import type { CountrySourceConfig, ListeningItem } from "../../src/lib/schema";

const SOURCES_PATH = path.join(process.cwd(), "content", "sources.json");

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

async function checkUrl(
  url: string,
  isAudioStream = false
): Promise<{ ok: boolean; detail: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        ...(isAudioStream ? { Range: "bytes=0-1024" } : {}),
      },
    });
    const ct = res.headers.get("content-type") || "";
    if (!res.ok && res.status !== 206) {
      return { ok: false, detail: `HTTP ${res.status}` };
    }
    if (isAudioStream && ct.includes("text/html")) {
      return { ok: false, detail: `Devuelve página HTML en vez de audio (${ct})` };
    }
    return { ok: true, detail: `HTTP ${res.status}${ct ? ` (${ct.split(";")[0]})` : ""}` };
  } catch (err) {
    return {
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const configs = JSON.parse(
    fs.readFileSync(SOURCES_PATH, "utf-8")
  ) as CountrySourceConfig[];

  const broken: string[] = [];
  let checked = 0;

  console.log("=== Verificando radios y enlaces de escucha de los 27 países ===");

  for (const cfg of configs) {
    const items: ListeningItem[] = [
      cfg.listening?.radio,
      cfg.listening?.radio_alt,
      cfg.listening?.podcast,
      cfg.listening?.playlist,
      ...(cfg.listening?.rotating || []),
    ].filter((x): x is ListeningItem => Boolean(x));

    for (const item of items) {
      checked++;
      const webCheck = await checkUrl(item.url, false);
      const statusWeb = webCheck.ok ? "✓" : "✗";
      console.log(
        `  ${statusWeb} [${cfg.country}] ${item.name} → sitio: ${webCheck.detail} (${item.url})`
      );
      if (!webCheck.ok) {
        broken.push(`${cfg.country} · ${item.name} (sitio): ${webCheck.detail} -> ${item.url}`);
      }

      if (item.audio_url) {
        checked++;
        const audioCheck = await checkUrl(item.audio_url, true);
        const statusAudio = audioCheck.ok ? "✓" : "✗";
        console.log(
          `    ${statusAudio} audio_url: ${audioCheck.detail} (${item.audio_url})`
        );
        if (!audioCheck.ok) {
          broken.push(`${cfg.country} · ${item.name} (audio_url): ${audioCheck.detail} -> ${item.audio_url}`);
        }
      }

      if (item.embed_url) {
        checked++;
        const embedCheck = await checkUrl(item.embed_url, false);
        const statusEmbed = embedCheck.ok ? "✓" : "✗";
        console.log(
          `    ${statusEmbed} embed_url: ${embedCheck.detail} (${item.embed_url})`
        );
        if (!embedCheck.ok) {
          broken.push(`${cfg.country} · ${item.name} (embed_url): ${embedCheck.detail} -> ${item.embed_url}`);
        }
      }
    }
  }

  console.log(`\n=== Total comprobados: ${checked} | Con problemas: ${broken.length} ===`);
  if (broken.length > 0) {
    console.log("\nEnlaces con error o bloqueo:\n- " + broken.join("\n- "));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});