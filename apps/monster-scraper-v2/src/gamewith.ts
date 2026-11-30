import { load } from "cheerio";
import type { ExEntry, QuestEntry, QuestListItem } from "./types.js";

export interface ScheduleSnapshot {
  sourceUrl: string;
  heading: string;
  capturedAt: string;
  entries: QuestEntry[];
}

const HEADING = "絶級クエストの降臨スケジュール";
const PERIOD_RE = /^(\d{1,2})\/(\d{1,2})\([^)]*\)(\d{1,2}):(\d{2})〜(\d{1,2})\/(\d{1,2})\([^)]*\)(\d{1,2}):(\d{2})$/;

function text(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function resolveUrl(value: string | null | undefined, baseUrl: string): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith("javascript:")) return null;
  try { return new URL(trimmed, baseUrl).href; } catch { return trimmed; }
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function iso(year: number, month: number, day: number, hour: number, minute: number): string {
  return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:00+09:00`;
}

function inferYear(month: number, referenceMonth: number, referenceYear: number): number {
  const diff = month - referenceMonth;
  if (diff > 6) return referenceYear - 1;
  if (diff < -6) return referenceYear + 1;
  return referenceYear;
}

function parsePeriod(label: string, now = new Date()) {
  const normalized = text(label);
  const match = normalized.match(PERIOD_RE);
  if (!match) throw new Error(`無法解析時間區間：${label}`);
  const referenceYear = now.getFullYear();
  const referenceMonth = now.getMonth() + 1;
  const sm = Number(match[1]), sd = Number(match[2]), sh = Number(match[3]), smin = Number(match[4]);
  const em = Number(match[5]), ed = Number(match[6]), eh = Number(match[7]), emin = Number(match[8]);
  const sy = inferYear(sm, referenceMonth, referenceYear);
  const ey = inferYear(em, referenceMonth, referenceYear);
  return {
    startAt: iso(sy, sm, sd, sh, smin),
    endAt: iso(ey, em, ed, eh, emin),
  };
}

function questIdFromUrl(url: string | null): number | null {
  if (!url) return null;
  const match = url.match(/\/(\d+)\.jpg(?:\?|$)/i);
  return match?.[1] ? Number.parseInt(match[1], 10) : null;
}

export function parseSchedule(html: string, sourceUrl: string): ScheduleSnapshot {
  const $ = load(html);
  const heading = $("h3").filter((_, el) => text($(el).text()) === HEADING).first();
  if (!heading.length) throw new Error(`找不到標題：${HEADING}`);

  const tables: Array<{ scope: "before" | "accordion"; index: number; table: ReturnType<typeof $> }> = [];
  const first = heading.nextAll("div.monst-tekisei-table").first().find("table").first();
  if (!first.length) throw new Error(`找不到「${HEADING}」底下第一個表格`);
  tables.push({ scope: "before", index: 0, table: first });
  heading.nextAll("div.js-accordion-area.accordion-area").first()
    .find("div.monst-tekisei-table table")
    .each((index, table) => {
      tables.push({ scope: "accordion", index, table: $(table) });
    });
  if (tables.length === 1) throw new Error(`找到了「${HEADING}」第一段表格，但沒有展開區塊`);

  const entries: QuestEntry[] = [];
  for (const { table } of tables) {
    let period: { startAt: string; endAt: string } | null = null;
    table.find("tr").each((_, row) => {
      const $row = $(row);
      const cells = $row.children("th,td").toArray();
      if (cells.length === 1 && $(cells[0]).is("th")) {
        period = parsePeriod(text($(cells[0]).text()));
        return;
      }
      if (!period) return;
      for (const cell of cells) {
        const $cell = $(cell);
        if (!$cell.is("td")) continue;
        const image = $cell.find("img").first();
        const imageUrl = resolveUrl(image.attr("data-original") || image.attr("src"), sourceUrl);
        const questId = questIdFromUrl(imageUrl);
        if (!questId) continue;
        const links = $cell.find("a[href]").toArray();
        const questLink = links.length ? $(links[0]) : null;
        const difficultyLink = links.map((link) => $(link)).find((link) => /の?攻略$/.test(link.text().trim()));
        entries.push({
          questId,
          startAt: period.startAt,
          endAt: period.endAt,
          difficulty: difficultyLink ? text(difficultyLink.text()).replace(/の?攻略$/, "") || null : null,
          questName: questLink ? text(questLink.text()) || null : null,
          questUrl: questLink ? resolveUrl(questLink.attr("href"), sourceUrl) : null,
          imageAlt: image.attr("alt") ?? null,
          imageUrl,
        });
      }
    });
  }
  return { sourceUrl, heading: HEADING, capturedAt: new Date().toISOString(), entries };
}

function extractMonsterNumber(imageUrl: string | null): number | null {
  if (!imageUrl) return null;
  const match = imageUrl.match(/\/(\d+)(?:[_.].*)?\.jpg(?:\?|$)/i);
  return match?.[1] ? Number.parseInt(match[1], 10) : null;
}

export function parseEx(html: string, sourceUrl: string): ExEntry[] {
  const $ = load(html);
  const headings = [
    { jp: "破界の星墓のEXクエスト", zh: "破界星墓" },
    { jp: "天魔の孤城のEXクエスト", zh: "天魔的孤城" },
    { jp: "禁忌の獄のEXクエスト", zh: "禁忌之獄" },
    { jp: "超絶/爆絶のEXクエスト", zh: "超絕/爆絕" },
  ];
  const entries: ExEntry[] = [];
  for (const heading of headings) {
    const headingEl = $("h3,h2,h4,h5,h6").filter((_, el) => text($(el).text()) === heading.jp).first();
    if (!headingEl.length) continue;
    let table = headingEl.nextAll("table").first();
    if (!table.length) table = headingEl.nextAll("div").first().find("table").first();
    if (!table.length) continue;
    const seen = new Set<number>();
    table.find("tr").each((_, row) => {
      const firstCell = $(row).find("th,td").first();
      firstCell.find("img").each((_, img) => {
        const src = resolveUrl($(img).attr("data-original") || $(img).attr("src"), sourceUrl);
        const number = extractMonsterNumber(src);
        if (number && !seen.has(number)) {
          seen.add(number);
          entries.push({ monsterNumber: number, category: heading.zh });
        }
      });
    });
  }
  return entries;
}

export interface QuestListSection {
  label: string;
  monsterNumbers: number[];
}

export function parseQuestList(html: string, sourceUrl: string): QuestListSection[] {
  const $ = load(html);
  const HEADING = "各クエストの攻略一覧";
  const heading = $("h3,h2,h4,h5,h6").filter((_, el) => text($(el).text()) === HEADING).first();
  if (!heading.length) throw new Error(`找不到標題：${HEADING}`);
  const container = heading.nextAll("div.monst-tekisei-table2").first();
  if (!container.length) throw new Error("找不到 div.monst-tekisei-table2");
  const table = container.find("table").first();
  if (!table.length) throw new Error("找不到 table");

  const sections: QuestListSection[] = [];
  let current: QuestListSection | null = null;
  table.find("tr").toArray().forEach((row) => {
    const $row = $(row);
    const first = $row.children("th,td").first();
    const firstText = text(first.text()).replace(/\s+/g, "");
    if (/6.?[〜~].?10/.test(firstText)) {
      current = { label: "6〜10階層", monsterNumbers: [] };
      sections.push(current);
      return;
    }
    if (/1.?[〜~].?5/.test(firstText)) {
      current = { label: "1〜5階層", monsterNumbers: [] };
      sections.push(current);
      return;
    }
    if (!current) return;
    $row.find("img").each((_, img) => {
      const src = resolveUrl($(img).attr("data-original") || $(img).attr("src"), sourceUrl);
      const number = extractMonsterNumber(src);
      if (number !== null) current!.monsterNumbers.push(number);
    });
  });
  return sections;
}

export function questListItems(sections: QuestListSection[]): QuestListItem[] {
  const tier1 = sections.find((section) => section.label === "1〜5階層")?.monsterNumbers.slice(0, 5) ?? [];
  let tier6 = sections.find((section) => section.label === "6〜10階層")?.monsterNumbers.slice(0, 5) ?? [];
  while (tier6.length < 5) tier6.push(9101);
  return [
    ...tier1.map((monsterNumber) => ({ monsterNumber, tier: "1-5" as const })),
    ...tier6.map((monsterNumber) => ({ monsterNumber, tier: "6-10" as const })),
  ];
}
