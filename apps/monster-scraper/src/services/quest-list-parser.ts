import { load } from "cheerio";

export interface QuestListSection {
  label: string; // e.g., '6〜10階層' or '1〜5階層'
  monsterNumbers: number[]; // flat list in order
  upper?: number[]; // first 5
  lower?: number[]; // next 5
}

export interface QuestListSnapshot {
  sourceUrl: string;
  capturedAt: string;
  sections: QuestListSection[];
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function resolveUrl(url: string | null | undefined, baseUrl: string): string | null {
  if (!url) return null;
  const t = String(url).trim();
  if (!t || t.startsWith("javascript:")) return null;
  try {
    return new URL(t, baseUrl).href;
  } catch {
    return t;
  }
}

function extractMonsterNumber(imageUrl: string | null): number | null {
  if (!imageUrl) return null;
  const match = imageUrl.match(/\/(\d+)(?:[_.].*)?\.jpg(?:\?|$)/i);
  return match?.[1] ? Number.parseInt(match[1], 10) : null;
}

export function parseQuestList(html: string, sourceUrl: string): QuestListSnapshot {
  const $ = load(html);

  const HEADING = "各クエストの攻略一覧";
  const heading = $("h3, h2, h4, h5, h6").filter((_, el) => normalizeText($(el).text()) === HEADING).first();
  if (!heading.length) {
    throw new Error(`找不到標題：${HEADING}`);
  }

  const container = heading.nextAll("div.monst-tekisei-table2").first();
  if (!container.length) {
    throw new Error(`找不到 div.monst-tekisei-table2`);
  }

  // Find the first table inside the container
  const table = container.find("table").first();
  if (!table.length) {
    throw new Error(`找不到 table`);
  }

  const sections: QuestListSection[] = [];
  let currentLabel: string | null = null;
  const wantedLabels = ["6〜10階層", "6〜10階", "6～10階層", "6～10階", "1〜5階層", "1〜5階", "1～5階層", "1～5階"]; // variations

  // helper to check label
  function matchLabel(text: string): string | null {
    const t = normalizeText(text).replace(/\s+/g, "");
    if (/6.?[〜~].?10/.test(t)) return "6〜10階層";
    if (/1.?[〜~].?5/.test(t)) return "1〜5階層";
    return null;
  }

  table.find("tr").toArray().forEach((row) => {
    const $row = $(row);
    const firstCell = $row.children("th,td").first();
    if (!firstCell.length) return;

    const firstText = normalizeText(firstCell.text());
    const matched = matchLabel(firstText);
    if (matched) {
      // start new section
      currentLabel = matched;
      sections.push({ label: currentLabel, monsterNumbers: [] });
      return;
    }

    if (!currentLabel) return; // skip until a wanted label appears

    // extract ALL monster numbers from the row (left-to-right)
    const imgs = $row.find("img").toArray();
    if (imgs.length === 0) return;

    const last = sections[sections.length - 1];
    imgs.forEach((img) => {
      const $img = $(img);
      const src = $img.attr("data-original") || $img.attr("src") || null;
      const url = resolveUrl(src, sourceUrl);
      const number = extractMonsterNumber(url);
      if (number !== null) {
        last.monsterNumbers.push(number);
      }
    });
  });

  // post-process sections: split into upper/lower (first 5 / next 5) when possible
  sections.forEach((sec) => {
    sec.upper = sec.monsterNumbers.slice(0, 5);
    sec.lower = sec.monsterNumbers.slice(5, 10);
  });

  return {
    sourceUrl,
    capturedAt: new Date().toISOString(),
    sections,
  };
}
