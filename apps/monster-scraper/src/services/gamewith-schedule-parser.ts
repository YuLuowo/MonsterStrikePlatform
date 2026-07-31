import { load } from "cheerio";

export interface GameWithScheduleLink {
    text: string;
    href: string | null;
}

export interface GameWithScheduleImage {
    alt: string | null;
    src: string | null;
}

export interface GameWithScheduleCell {
    tagName: "th" | "td";
    colspan: number;
    rowspan: number;
    text: string;
    html: string;
    links: GameWithScheduleLink[];
    images: GameWithScheduleImage[];
}

export interface GameWithScheduleRow {
    cells: GameWithScheduleCell[];
}

export interface GameWithScheduleTable {
    scope: "before-accordion" | "accordion";
    index: number;
    rows: GameWithScheduleRow[];
}

export interface GameWithSchedulePeriod {
    label: string;
    startAt: string;
    endAt: string;
    startDate: string;
    startTime: string;
    endDate: string;
    endTime: string;
}

export interface GameWithScheduleEntry extends GameWithSchedulePeriod {
    questId: number;
    questName: string | null;
    questUrl: string | null;
    difficulty: string | null;
    imageAlt: string | null;
    imageUrl: string | null;
    tableScope: GameWithScheduleTable["scope"];
    tableIndex: number;
}

export interface GameWithScheduleSnapshot {
    sourceUrl: string;
    heading: string;
    capturedAt: string;
    entries: GameWithScheduleEntry[];
    tables: GameWithScheduleTable[];
}

const HEADING_TEXT = "絶級クエストの降臨スケジュール";
const JST_OFFSET = "+09:00";
const PERIOD_RE = /^(\d{1,2})\/(\d{1,2})\([^)]*\)(\d{1,2}):(\d{2})〜(\d{1,2})\/(\d{1,2})\([^)]*\)(\d{1,2}):(\d{2})$/;

function normalizeText(value: string): string {
    return value.replace(/\s+/g, " ").trim();
}

function resolveUrl(url: string | null | undefined, baseUrl: string): string | null {
    if (!url) {
        return null;
    }

    const trimmed = url.trim();
    if (!trimmed || trimmed.startsWith("javascript:")) {
        return null;
    }

    try {
        return new URL(trimmed, baseUrl).href;
    } catch {
        return trimmed;
    }
}

function parseIntegerAttribute(value: string | undefined | null): number {
    const parsed = Number.parseInt(value || "", 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function pad2(value: number): string {
    return String(value).padStart(2, "0");
}

function buildDateTimeParts(year: number, month: number, day: number, hour: number, minute: number) {
    const date = `${year}-${pad2(month)}-${pad2(day)}`;
    const time = `${pad2(hour)}:${pad2(minute)}`;

    return {
        date,
        time,
        iso: `${date}T${time}:00${JST_OFFSET}`,
    };
}

function inferYearForMonth(targetMonth: number, referenceMonth: number, referenceYear: number): number {
    const diff = targetMonth - referenceMonth;

    if (diff > 6) {
        return referenceYear - 1;
    }

    if (diff < -6) {
        return referenceYear + 1;
    }

    return referenceYear;
}

function parsePeriodLabel(label: string, referenceDate: Date = new Date()): GameWithSchedulePeriod {
    const normalized = normalizeText(label);
    const match = normalized.match(PERIOD_RE);

    if (!match) {
        throw new Error(`無法解析時間區間：${label}`);
    }

    const referenceYear = referenceDate.getFullYear();
    const referenceMonth = referenceDate.getMonth() + 1;

    const startMonth = Number.parseInt(match[1], 10);
    const startDay = Number.parseInt(match[2], 10);
    const startHour = Number.parseInt(match[3], 10);
    const startMinute = Number.parseInt(match[4], 10);
    const endMonth = Number.parseInt(match[5], 10);
    const endDay = Number.parseInt(match[6], 10);
    const endHour = Number.parseInt(match[7], 10);
    const endMinute = Number.parseInt(match[8], 10);

    const startYear = inferYearForMonth(startMonth, referenceMonth, referenceYear);
    const endYear = inferYearForMonth(endMonth, referenceMonth, referenceYear);

    const start = buildDateTimeParts(startYear, startMonth, startDay, startHour, startMinute);
    const end = buildDateTimeParts(endYear, endMonth, endDay, endHour, endMinute);

    return {
        label: normalized,
        startAt: start.iso,
        endAt: end.iso,
        startDate: start.date,
        startTime: start.time,
        endDate: end.date,
        endTime: end.time,
    };
}

function extractQuestId(imageUrl: string | null): number | null {
    if (!imageUrl) {
        return null;
    }

    const match = imageUrl.match(/\/(\d+)\.jpg(?:\?|$)/i);
    return match?.[1] ? Number.parseInt(match[1], 10) : null;
}

function normalizeDifficulty(text: string | null): string | null {
    if (!text) {
        return null;
    }

    const cleaned = normalizeText(text).replace(/の?攻略$/, "");
    return cleaned || null;
}

function getQuestCellData(cell: GameWithScheduleCell): {
    questName: string | null;
    questUrl: string | null;
    questId: number | null;
    difficulty: string | null;
    imageAlt: string | null;
    imageUrl: string | null;
} {
    const questLink = cell.links[0] ?? null;
    const difficultyLink = cell.links.find((link) => /の?攻略$/.test(link.text)) ?? null;
    const image = cell.images.find((img) => img.src !== null) ?? null;

    const imageUrl = image?.src ?? null;
    const imageAlt = image?.alt ?? null;

    return {
        questName: questLink?.text ?? null,
        questUrl: questLink?.href ?? null,
        questId: extractQuestId(imageUrl),
        difficulty: normalizeDifficulty(difficultyLink?.text ?? null),
        imageAlt,
        imageUrl,
    };
}

function buildEntriesFromTables(tables: GameWithScheduleTable[]): GameWithScheduleEntry[] {
    const entries: GameWithScheduleEntry[] = [];

    for (const table of tables) {
        let currentPeriod: GameWithSchedulePeriod | null = null;

        for (const row of table.rows) {
            const firstCell = row.cells[0];

            if (row.cells.length === 1 && firstCell?.tagName === "th") {
                currentPeriod = parsePeriodLabel(firstCell.text);
                continue;
            }

            if (!currentPeriod) {
                continue;
            }

            for (const cell of row.cells) {
                if (cell.tagName !== "td") {
                    continue;
                }

                const quest = getQuestCellData(cell);
                if (!quest.questId) {
                    continue;
                }

                entries.push({
                    ...currentPeriod,
                    questId: quest.questId,
                    questName: quest.questName,
                    questUrl: quest.questUrl,
                    difficulty: quest.difficulty,
                    imageAlt: quest.imageAlt,
                    imageUrl: quest.imageUrl,
                    tableScope: table.scope,
                    tableIndex: table.index,
                });
            }
        }
    }

    return entries;
}

type CheerioRoot = ReturnType<typeof load>;

function parseCell($: CheerioRoot, cell: any, baseUrl: string): GameWithScheduleCell {
    const $cell = $(cell);
    const tagName = $cell.is("th") ? "th" : "td";
    const colspan = parseIntegerAttribute($cell.attr("colspan"));
    const rowspan = parseIntegerAttribute($cell.attr("rowspan"));

    const clone = $cell.clone();
    clone.find("script,noscript").remove();

    const text = normalizeText(clone.text());
    const html = $cell.html()?.trim() || "";

    const links = $cell
        .find("a[href]")
        .toArray()
        .map((link: any) => {
            const $link = $(link);
            const linkClone = $link.clone();
            linkClone.find("script,noscript,img").remove();

            return {
                text: normalizeText(linkClone.text()),
                href: resolveUrl($link.attr("href"), baseUrl),
            } satisfies GameWithScheduleLink;
        })
        .filter((link: GameWithScheduleLink) => link.text.length > 0 || link.href !== null);

    const images = $cell
        .find("img")
        .toArray()
        .map((img: any) => {
            const $img = $(img);
            return {
                alt: $img.attr("alt") ?? null,
                src: resolveUrl($img.attr("data-original") || $img.attr("src"), baseUrl),
            } satisfies GameWithScheduleImage;
        })
        .filter((image: GameWithScheduleImage) => image.alt !== null || image.src !== null);

    return {
        tagName,
        colspan,
        rowspan,
        text,
        html,
        links,
        images,
    };
}

function parseTable($: CheerioRoot, table: any, scope: GameWithScheduleTable["scope"], index: number, baseUrl: string): GameWithScheduleTable {
    const rows = $(table)
        .find("tr")
        .toArray()
        .map((row: any) => {
            const cells = $(row)
                .children("th,td")
                .toArray()
                .map((cell: any) => parseCell($, cell, baseUrl));

            return { cells } satisfies GameWithScheduleRow;
        })
        .filter((row: GameWithScheduleRow) => row.cells.length > 0);

    return {
        scope,
        index,
        rows,
    };
}

export function parseGameWithSchedule(html: string, sourceUrl: string): GameWithScheduleSnapshot {
    const $ = load(html);

    const heading = $("h3")
        .filter((_, el) => normalizeText($(el).text()) === HEADING_TEXT)
        .first();

    if (!heading.length) {
        throw new Error(`找不到標題：${HEADING_TEXT}`);
    }

    const tables: GameWithScheduleTable[] = [];
    const beforeAccordionTable = heading.nextAll("div.monst-tekisei-table").first().find("table").first();

    if (!beforeAccordionTable.length) {
        throw new Error(`找不到「${HEADING_TEXT}」底下第一個 monst-tekisei-table`);
    }

    tables.push(parseTable($, beforeAccordionTable, "before-accordion", 0, sourceUrl));

    const accordionArea = heading.nextAll("div.js-accordion-area.accordion-area").first();
    if (accordionArea.length) {
        accordionArea.find("div.monst-tekisei-table table").each((index, table) => {
            tables.push(parseTable($, table, "accordion", index, sourceUrl));
        });
    }

    if (tables.length === 1) {
        throw new Error(`找到了「${HEADING_TEXT}」第一段表格，但沒有抓到展開後的 accordion 區塊`);
    }

    const entries = buildEntriesFromTables(tables);

    return {
        sourceUrl,
        heading: HEADING_TEXT,
        capturedAt: new Date().toISOString(),
        entries,
        tables,
    };
}







