import fs from "node:fs";
import path from "node:path";
import satori from "satori";
import sharp from "sharp";
import {
  CountryEditionSchema,
  type CountryEdition,
  type CountrySourceConfig,
} from "../../src/lib/schema";

const SOURCES_PATH = path.join(process.cwd(), "content", "sources.json");
const COUNTRIES_DIR = path.join(process.cwd(), "content", "countries");
const OUT_DIR = path.join(process.cwd(), "public", "social-cards");

interface FontAsset {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 500 | 600 | 700;
  style: "normal" | "italic";
}

function stripEditorialMarkdown(text: string): string {
  return text
    .replace(/\\r\\n/g, " ")
    .replace(/\\n/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]\n]+)\]/g, "$1")
    .replace(/\[/g, "")
    .replace(/\s*\(\d{1,2}\)(?=[.,;:\s]|$)/g, "")
    .replace(/\s*\[\d{1,2}\](?=[.,;:\s]|$)/g, "")
    .replace(/\*\*/g, "")
    .replace(/\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function sameText(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();
  return norm(a) === norm(b);
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const cut = text.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${lastSpace > 30 ? cut.slice(0, lastSpace) : cut}…`;
}

function fitCompleteSentences(text: string, maxLen: number): string {
  const clean = stripEditorialMarkdown(text);
  const sentences = clean.match(/.*?(?:[.!?]+(?=\s|$)|$)/g)?.filter((s) => s.trim());
  if (sentences && sentences.length > 0) {
    let acc = "";
    for (const rawSentence of sentences) {
      const s = rawSentence.trim();
      const candidate = acc ? `${acc} ${s}` : s;
      if (candidate.length <= maxLen) acc = candidate;
      else break;
    }
    if (acc) return acc;
  }
  return truncateText(clean, maxLen);
}

async function fetchBuffer(url: string, timeoutMs = 10000): Promise<Buffer> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "JackpotCulturalBot/1.0 (+https://jackpot-cultural-app.vercel.app)",
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} al descargar ${url}`);
    return Buffer.from(await res.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

async function loadFonts(): Promise<FontAsset[]> {
  const specs: {
    name: string;
    weight: 400 | 500 | 600 | 700;
    style: "normal" | "italic";
    urls: string[];
  }[] = [
    {
      name: "Newsreader",
      weight: 500,
      style: "normal",
      urls: [
        "https://cdn.jsdelivr.net/npm/@fontsource/newsreader@5.1.0/files/newsreader-latin-500-normal.woff",
        "https://cdn.jsdelivr.net/npm/@fontsource/newsreader/files/newsreader-latin-500-normal.woff",
      ],
    },
    {
      name: "Newsreader",
      weight: 400,
      style: "italic",
      urls: [
        "https://cdn.jsdelivr.net/npm/@fontsource/newsreader@5.1.0/files/newsreader-latin-400-italic.woff",
        "https://cdn.jsdelivr.net/npm/@fontsource/newsreader/files/newsreader-latin-400-italic.woff",
      ],
    },
    {
      name: "Inter",
      weight: 400,
      style: "normal",
      urls: [
        "https://cdn.jsdelivr.net/npm/@fontsource/inter@5.1.0/files/inter-latin-400-normal.woff",
        "https://cdn.jsdelivr.net/npm/@fontsource/inter/files/inter-latin-400-normal.woff",
      ],
    },
    {
      name: "Inter",
      weight: 600,
      style: "normal",
      urls: [
        "https://cdn.jsdelivr.net/npm/@fontsource/inter@5.1.0/files/inter-latin-600-normal.woff",
        "https://cdn.jsdelivr.net/npm/@fontsource/inter/files/inter-latin-600-normal.woff",
      ],
    },
  ];
  const loaded: FontAsset[] = [];
  for (const spec of specs) {
    for (const url of spec.urls) {
      try {
        const buf = await fetchBuffer(url, 12000);
        loaded.push({
          name: spec.name,
          data: buf.buffer.slice(
            buf.byteOffset,
            buf.byteOffset + buf.byteLength
          ) as ArrayBuffer,
          weight: spec.weight,
          style: spec.style,
        });
        break;
      } catch {
        // Probar siguiente dirección
      }
    }
  }
  if (loaded.length === 0)
    throw new Error("No se pudieron descargar las fuentes.");
  return loaded;
}

async function prepareCoverDataUri(
  edition: CountryEdition
): Promise<string | null> {
  const candidates = [
    edition.cover_image?.url,
    edition.closing_media?.type === "image"
      ? edition.closing_media.url
      : undefined,
  ].filter((u): u is string => Boolean(u));

  for (const url of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const raw = await fetchBuffer(url, 9000);
        const resized = await sharp(raw)
          .resize(952, 400, { fit: "cover", position: "attention" })
          .jpeg({ quality: 86 })
          .toBuffer();
        return `data:image/jpeg;base64,${resized.toString("base64")}`;
      } catch {
        if (attempt === 0) await new Promise((r) => setTimeout(r, 900));
      }
    }
  }
  return null;
}

async function renderTreeToJpeg(
  tree: unknown,
  fonts: FontAsset[]
): Promise<Buffer> {
  const svg = await satori(tree as Parameters<typeof satori>[0], {
    width: 1080,
    height: 1350,
    fonts,
  });
  return sharp(Buffer.from(svg)).jpeg({ quality: 92, mozjpeg: true }).toBuffer();
}

function wrapCardFrame(
  edition: CountryEdition,
  slideLabel: string,
  bodyChildren: unknown[]
) {
  return {
    type: "div",
    props: {
      style: {
        width: "1080px",
        height: "1350px",
        boxSizing: "border-box",
        backgroundColor: "#F5F2EB",
        color: "#161615",
        display: "flex",
        flexDirection: "column",
        padding: "28px",
        fontFamily: "Inter",
      },
      children: [
        {
          type: "div",
          props: {
            style: {
              width: "1024px",
              height: "1294px",
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              border: "2px solid #161615",
              backgroundColor: "#FAF8F3",
              padding: "30px 36px",
            },
            children: [
              {
                type: "div",
                props: {
                  style: {
                    width: "952px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    borderBottom: "1px solid #D6D0C4",
                    paddingBottom: "14px",
                    fontSize: "23px",
                    letterSpacing: "4px",
                    color: "#5C5952",
                    fontWeight: 600,
                  },
                  children: [
                    { type: "span", props: { children: "JACKPOT CULTURAL" } },
                    {
                      type: "span",
                      props: {
                        style: { color: "#B83827" },
                        children: `${edition.edition_week} · ${slideLabel}`,
                      },
                    },
                  ],
                },
              },
              {
                type: "div",
                props: {
                  style: {
                    width: "952px",
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    overflow: "hidden",
                  },
                  children: bodyChildren,
                },
              },
              {
                type: "div",
                props: {
                  style: {
                    width: "952px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    borderTop: "1px solid #D6D0C4",
                    paddingTop: "14px",
                    fontSize: "21px",
                    color: "#5C5952",
                    fontWeight: 600,
                  },
                  children: [
                    {
                      type: "span",
                      props: {
                        children: `jackpot-cultural-app.vercel.app/pais/${edition.slug}`,
                      },
                    },
                    {
                      type: "span",
                      props: {
                        style: { color: "#B83827" },
                        children: edition.country.toUpperCase(),
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    },
  };
}

async function renderSlide1(
  edition: CountryEdition,
  coverUri: string | null,
  fonts: FontAsset[]
): Promise<Buffer> {
  const cleanIntro = fitCompleteSentences(edition.intro, 240);
  const body = [
    {
      type: "div",
      props: {
        style: {
          width: "952px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
        },
        children: [
          {
            type: "span",
            props: {
              style: {
                fontSize: "25px",
                letterSpacing: "5px",
                color: "#B83827",
                fontWeight: 600,
              },
              children: edition.continent.toUpperCase(),
            },
          },
          {
            type: "span",
            props: {
              style: {
                marginTop: "10px",
                fontFamily: "Newsreader",
                fontSize: edition.country.length > 12 ? "76px" : "96px",
                fontWeight: 500,
                lineHeight: 1.04,
                letterSpacing: "-1px",
                maxWidth: "930px",
              },
              children: edition.country.toUpperCase(),
            },
          },
          {
            type: "span",
            props: {
              style: {
                marginTop: "22px",
                fontFamily: "Newsreader",
                fontStyle: "italic",
                fontSize: coverUri ? "39px" : "45px",
                lineHeight: 1.34,
                color: "#161615",
                maxWidth: "920px",
              },
              children: cleanIntro,
            },
          },
        ],
      },
    },
    ...(coverUri
      ? [
          {
            type: "div",
            props: {
              style: {
                width: "952px",
                height: "400px",
                display: "flex",
                marginTop: "30px",
                border: "1px solid #161615",
                backgroundColor: "#EFEAE0",
                overflow: "hidden",
              },
              children: [
                {
                  type: "img",
                  props: {
                    src: coverUri,
                    style: {
                      width: "952px",
                      height: "400px",
                      objectFit: "cover",
                    },
                  },
                },
              ],
            },
          },
        ]
      : []),
    {
      type: "div",
      props: {
        style: {
          width: "952px",
          display: "flex",
          justifyContent: "center",
          marginTop: coverUri ? "26px" : "42px",
        },
        children: [
          {
            type: "span",
            props: {
              style: {
                fontSize: "24px",
                letterSpacing: "4px",
                color: "#5C5952",
                fontWeight: 600,
              },
              children: "DESLIZÁ PARA LEER EL PANORAMA →",
            },
          },
        ],
      },
    },
  ];
  return renderTreeToJpeg(wrapCardFrame(edition, "01/03", body), fonts);
}

async function renderSlide2(
  edition: CountryEdition,
  fonts: FontAsset[]
): Promise<Buffer> {
  const topics = edition.topics.slice(0, 3);
  const summaryLimit = topics.length <= 2 ? 460 : 285;
  const body = [
    {
      type: "div",
      props: {
        style: { width: "952px", display: "flex", flexDirection: "column" },
        children: [
          {
            type: "span",
            props: {
              style: {
                fontSize: "22px",
                letterSpacing: "4px",
                color: "#B83827",
                fontWeight: 600,
              },
              children: "TEMAS DESTACADOS",
            },
          },
          {
            type: "span",
            props: {
              style: {
                width: "952px",
                marginTop: "6px",
                fontFamily: "Newsreader",
                fontSize: "46px",
                fontWeight: 500,
                color: "#161615",
                borderBottom: "2px solid #161615",
                paddingBottom: "14px",
              },
              children: `Qué mueve a ${edition.country} esta semana`,
            },
          },
        ],
      },
    },
    {
      type: "div",
      props: {
        style: {
          width: "952px",
          display: "flex",
          flexDirection: "column",
          marginTop: "28px",
          gap: topics.length <= 2 ? "56px" : "30px",
        },
        children: topics.map((t) => ({
          type: "div",
          props: {
            style: {
              width: "952px",
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              borderLeft: "5px solid #B83827",
              paddingLeft: "22px",
            },
            children: [
              {
                type: "span",
                props: {
                  style: {
                    width: "925px",
                    fontSize: "22px",
                    letterSpacing: "3px",
                    color: "#B83827",
                    fontWeight: 600,
                  },
                  children: t.category.toUpperCase(),
                },
              },
              {
                type: "span",
                props: {
                  style: {
                    width: "925px",
                    marginTop: "4px",
                    fontFamily: "Newsreader",
                    fontSize: "39px",
                    fontWeight: 500,
                    lineHeight: 1.12,
                    color: "#161615",
                  },
                  children: truncateText(stripEditorialMarkdown(t.title), 120),
                },
              },
              {
                type: "span",
                props: {
                  style: {
                    width: "925px",
                    marginTop: "8px",
                    fontSize: topics.length <= 2 ? "33px" : "30px",
                    fontWeight: 400,
                    lineHeight: 1.28,
                    color: "#161615",
                  },
                  children: fitCompleteSentences(t.summary, summaryLimit),
                },
              },
            ],
          },
        })),
      },
    },
  ];
  return renderTreeToJpeg(wrapCardFrame(edition, "02/03", body), fonts);
}

async function renderSlide3(
  edition: CountryEdition,
  cfg: CountrySourceConfig,
  fonts: FontAsset[]
): Promise<Buffer> {
  const listeningNames = [
    cfg.listening?.radio?.name,
    cfg.listening?.radio_alt?.name,
    cfg.listening?.podcast?.name,
    cfg.listening?.playlist?.name,
  ].filter((x): x is string => Boolean(x));

  const recTitle = stripEditorialMarkdown(edition.recommendation.title);
  const recCreator = stripEditorialMarkdown(edition.recommendation.creator);
  const showCreator = recCreator && !sameText(recTitle, recCreator);

  const body = [
    {
      type: "div",
      props: {
        style: {
          width: "952px",
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          border: "2px solid #161615",
          backgroundColor: "#EFEAE0",
          padding: "36px 40px",
        },
        children: [
          {
            type: "div",
            props: {
              style: {
                width: "868px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderBottom: "1px solid #C8C2B6",
                paddingBottom: "14px",
              },
              children: [
                {
                  type: "span",
                  props: {
                    style: {
                      fontSize: "24px",
                      letterSpacing: "4px",
                      fontWeight: 600,
                      color: "#161615",
                    },
                    children: "PARA DESCUBRIR",
                  },
                },
                {
                  type: "span",
                  props: {
                    style: {
                      fontSize: "21px",
                      letterSpacing: "3px",
                      fontWeight: 600,
                      color: "#B83827",
                      border: "1px solid #B83827",
                      padding: "5px 14px",
                    },
                    children: edition.recommendation.type.toUpperCase(),
                  },
                },
              ],
            },
          },
          {
            type: "span",
            props: {
              style: {
                width: "868px",
                marginTop: "20px",
                fontFamily: "Newsreader",
                fontSize: "54px",
                fontWeight: 500,
                lineHeight: 1.1,
                color: "#161615",
              },
              children: truncateText(recTitle, 140),
            },
          },
          ...(showCreator
            ? [
                {
                  type: "span",
                  props: {
                    style: {
                      width: "868px",
                      marginTop: "8px",
                      fontFamily: "Newsreader",
                      fontStyle: "italic",
                      fontSize: "35px",
                      color: "#5C5952",
                    },
                    children: recCreator,
                  },
                },
              ]
            : []),
          {
            type: "span",
            props: {
              style: {
                width: "868px",
                marginTop: "18px",
                fontSize: "32px",
                fontWeight: 400,
                lineHeight: 1.36,
                color: "#161615",
              },
              children: fitCompleteSentences(
                edition.recommendation.context,
                240
              ),
            },
          },
        ],
      },
    },
    ...(listeningNames.length > 0
      ? [
          {
            type: "div",
            props: {
              style: {
                width: "952px",
                display: "flex",
                flexDirection: "column",
                marginTop: "32px",
                borderTop: "1px solid #D6D0C4",
                paddingTop: "22px",
              },
              children: [
                {
                  type: "span",
                  props: {
                    style: {
                      fontSize: "23px",
                      letterSpacing: "4px",
                      color: "#B83827",
                      fontWeight: 600,
                    },
                    children: "PARA ESCUCHAR EN LA WEB",
                  },
                },
                {
                  type: "span",
                  props: {
                    style: {
                      width: "952px",
                      marginTop: "10px",
                      fontFamily: "Newsreader",
                      fontSize: "34px",
                      lineHeight: 1.3,
                      color: "#161615",
                    },
                    children: listeningNames.join("  ·  "),
                  },
                },
              ],
            },
          },
        ]
      : []),
    {
      type: "div",
      props: {
        style: {
          width: "952px",
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          marginTop: "34px",
          padding: "26px 30px",
          backgroundColor: "#161615",
          color: "#FAF8F3",
        },
        children: [
          {
            type: "span",
            props: {
              style: {
                fontSize: "23px",
                letterSpacing: "3px",
                fontWeight: 600,
                color: "#E8DCD0",
              },
              children: "LEÉ LA CRÓNICA COMPLETA Y GIRÁ LA RULETA",
            },
          },
          {
            type: "span",
            props: {
              style: {
                marginTop: "10px",
                fontFamily: "Newsreader",
                fontStyle: "italic",
                fontSize: "36px",
                color: "#FAF8F3",
              },
              children: "Enlace directo en nuestra bio · @jackpotcultural",
            },
          },
        ],
      },
    },
  ];
  return renderTreeToJpeg(wrapCardFrame(edition, "03/03", body), fonts);
}

async function renderRadioPromoCard(fonts: FontAsset[]): Promise<Buffer> {
  const waveHeights = [
    22, 42, 68, 34, 82, 54, 28, 76, 48, 88, 38, 64, 30, 84, 46, 26, 70, 58, 32,
    62, 24, 48, 74, 38, 56, 30,
  ];

  const radioIcon = {
    type: "svg",
    props: {
      width: "34",
      height: "34",
      viewBox: "0 0 24 24",
      fill: "none",
      children: [
        {
          type: "circle",
          props: { cx: "12", cy: "12", r: "2.2", fill: "#FAF8F3" },
        },
        {
          type: "path",
          props: {
            d: "M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49",
            stroke: "#FAF8F3",
            strokeWidth: "2.2",
            strokeLinecap: "round",
          },
        },
        {
          type: "path",
          props: {
            d: "M19.07 4.93a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14",
            stroke: "#FAF8F3",
            strokeWidth: "2.2",
            strokeLinecap: "round",
          },
        },
      ],
    },
  };

  const segments = [
    {
      num: "01",
      tag: "EPISODIOS POR PAÍS",
      desc: "Ediciones sonoras semanales con música, cine, series, libros y escena local.",
    },
    {
      num: "02",
      tag: "CONEXIÓN DIRECTA",
      desc: "Al terminar cada episodio suena un tema ligado a las noticias de esa semana.",
    },
    {
      num: "03",
      tag: "CURADURÍA INTERNACIONAL",
      desc: "Rock alternativo, indie, hip hop, electrónica y sonidos locales de 27 países.",
    },
  ];

  const tree = {
    type: "div",
    props: {
      style: {
        width: "1080px",
        height: "1350px",
        boxSizing: "border-box",
        backgroundColor: "#161615",
        color: "#FAF8F3",
        display: "flex",
        flexDirection: "column",
        padding: "28px",
        fontFamily: "Inter",
      },
      children: [
        {
          type: "div",
          props: {
            style: {
              width: "1024px",
              height: "1294px",
              boxSizing: "border-box",
              border: "2px solid #4A4741",
              backgroundColor: "#FAF8F3",
              color: "#161615",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              padding: "34px 38px",
            },
            children: [
              {
                type: "div",
                props: {
                  style: {
                    width: "948px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    borderBottom: "1px solid #D6D0C4",
                    paddingBottom: "16px",
                  },
                  children: [
                    {
                      type: "div",
                      props: {
                        style: {
                          display: "flex",
                          alignItems: "center",
                          gap: "12px",
                          backgroundColor: "#B83827",
                          color: "#FAF8F3",
                          padding: "10px 20px",
                        },
                        children: [
                          radioIcon,
                          {
                            type: "span",
                            props: {
                              style: {
                                fontSize: "21px",
                                letterSpacing: "3px",
                                fontWeight: 600,
                              },
                              children: "EMISIÓN CONTINUA GRATUITA",
                            },
                          },
                        ],
                      },
                    },
                    {
                      type: "span",
                      props: {
                        style: {
                          fontSize: "21px",
                          letterSpacing: "3px",
                          color: "#5C5952",
                          fontWeight: 600,
                        },
                        children: "27 PAÍSES",
                      },
                    },
                  ],
                },
              },

              {
                type: "div",
                props: {
                  style: {
                    width: "948px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    textAlign: "center",
                  },
                  children: [
                    {
                      type: "span",
                      props: {
                        style: {
                          fontSize: "22px",
                          letterSpacing: "5px",
                          color: "#B83827",
                          fontWeight: 600,
                        },
                        children: "NUEVA SECCIÓN EN LA WEB",
                      },
                    },
                    {
                      type: "span",
                      props: {
                        style: {
                          marginTop: "12px",
                          fontFamily: "Newsreader",
                          fontSize: "84px",
                          fontWeight: 500,
                          lineHeight: 0.98,
                          letterSpacing: "-1px",
                          color: "#161615",
                        },
                        children: "JACKPOT CULTURAL RADIO",
                      },
                    },
                    {
                      type: "span",
                      props: {
                        style: {
                          marginTop: "18px",
                          fontFamily: "Newsreader",
                          fontStyle: "italic",
                          fontSize: "34px",
                          lineHeight: 1.32,
                          color: "#383530",
                          maxWidth: "860px",
                        },
                        children:
                          "La radio online de la revista: pódcast, novedades semanales y música alternativa sin algoritmos.",
                      },
                    },
                    {
                      type: "div",
                      props: {
                        style: {
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "10px",
                          marginTop: "28px",
                          height: "92px",
                        },
                        children: waveHeights.map((h, idx) => ({
                          type: "div",
                          props: {
                            style: {
                              width: "12px",
                              height: `${h}px`,
                              borderRadius: "6px",
                              backgroundColor:
                                idx % 3 === 0
                                  ? "#B83827"
                                  : idx % 2 === 0
                                    ? "#161615"
                                    : "#C8C2B6",
                            },
                          },
                        })),
                      },
                    },
                  ],
                },
              },

              {
                type: "div",
                props: {
                  style: {
                    width: "948px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "22px",
                    borderTop: "2px solid #161615",
                    paddingTop: "26px",
                  },
                  children: segments.map((seg) => ({
                    type: "div",
                    props: {
                      style: {
                        width: "948px",
                        boxSizing: "border-box",
                        display: "flex",
                        alignItems: "flex-start",
                        gap: "22px",
                        backgroundColor: "#EFEAE0",
                        borderLeft: "6px solid #B83827",
                        padding: "18px 24px",
                      },
                      children: [
                        {
                          type: "span",
                          props: {
                            style: {
                              fontFamily: "Newsreader",
                              fontSize: "38px",
                              fontWeight: 500,
                              color: "#B83827",
                              lineHeight: 1,
                            },
                            children: seg.num,
                          },
                        },
                        {
                          type: "div",
                          props: {
                            style: {
                              display: "flex",
                              flexDirection: "column",
                              flex: 1,
                            },
                            children: [
                              {
                                type: "span",
                                props: {
                                  style: {
                                    fontSize: "20px",
                                    letterSpacing: "3px",
                                    color: "#161615",
                                    fontWeight: 600,
                                  },
                                  children: seg.tag,
                                },
                              },
                              {
                                type: "span",
                                props: {
                                  style: {
                                    marginTop: "6px",
                                    fontSize: "25px",
                                    lineHeight: 1.28,
                                    color: "#383530",
                                  },
                                  children: seg.desc,
                                },
                              },
                            ],
                          },
                        },
                      ],
                    },
                  })),
                },
              },

              {
                type: "div",
                props: {
                  style: {
                    width: "948px",
                    boxSizing: "border-box",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "24px 28px",
                    backgroundColor: "#161615",
                    color: "#FAF8F3",
                  },
                  children: [
                    {
                      type: "div",
                      props: {
                        style: { display: "flex", flexDirection: "column" },
                        children: [
                          {
                            type: "span",
                            props: {
                              style: {
                                fontSize: "19px",
                                letterSpacing: "3px",
                                fontWeight: 600,
                                color: "#E8DCD0",
                              },
                              children: "SINTONIZÁ AHORA EN LA WEB",
                            },
                          },
                          {
                            type: "span",
                            props: {
                              style: {
                                marginTop: "6px",
                                fontFamily: "Newsreader",
                                fontStyle: "italic",
                                fontSize: "30px",
                                color: "#FAF8F3",
                              },
                              children: "jackpot-cultural-app.vercel.app/radio",
                            },
                          },
                        ],
                      },
                    },
                    {
                      type: "span",
                      props: {
                        style: {
                          fontSize: "19px",
                          letterSpacing: "2px",
                          fontWeight: 600,
                          color: "#FAF8F3",
                          backgroundColor: "#B83827",
                          padding: "14px 22px",
                        },
                        children: "ESCUCHAR GRATIS",
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    },
  };

  return renderTreeToJpeg(tree, fonts);
}

async function main() {
  const onlyRadio = process.argv.includes("--only-radio");
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const fonts = await loadFonts();

  const radioBuf = await renderRadioPromoCard(fonts);
  fs.writeFileSync(path.join(OUT_DIR, "radio-promo.jpg"), radioBuf);
  console.log("  ✓ Placa promocional de la radio generada: radio-promo.jpg");

  if (onlyRadio) return;

  const configs = JSON.parse(
    fs.readFileSync(SOURCES_PATH, "utf-8")
  ) as CountrySourceConfig[];
  let generated = 0;

  for (const cfg of configs) {
    const filePath = path.join(COUNTRIES_DIR, `${cfg.slug}.json`);
    if (!fs.existsSync(filePath)) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      const parsed = CountryEditionSchema.safeParse(raw);
      if (!parsed.success) continue;
      const edition = parsed.data;
      const coverUri = await prepareCoverDataUri(edition);
      const slide1 = await renderSlide1(edition, coverUri, fonts);
      const slide2 = await renderSlide2(edition, fonts);
      const slide3 = await renderSlide3(edition, cfg, fonts);

      fs.writeFileSync(path.join(OUT_DIR, `${cfg.slug}.jpg`), slide1);
      fs.writeFileSync(path.join(OUT_DIR, `${cfg.slug}-1.jpg`), slide1);
      fs.writeFileSync(path.join(OUT_DIR, `${cfg.slug}-2.jpg`), slide2);
      fs.writeFileSync(path.join(OUT_DIR, `${cfg.slug}-3.jpg`), slide3);
      generated++;
      console.log(
        `  ✓ Placas generadas: ${cfg.slug}.jpg + carrusel (-1, -2, -3)`
      );
      await new Promise((r) => setTimeout(r, 250));
    } catch (err) {
      console.error(
        `  ✗ Error en ${cfg.slug}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }
  console.log(
    `=== Países con placas generadas: ${generated}/${configs.length} ===`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});