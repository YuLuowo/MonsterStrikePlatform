import type { PipelineContext } from "./pipeline-context.js";
import 'dotenv/config';
import { prisma } from "@repo/db";
import type { GameWithScheduleEntry } from "./gamewith-schedule-parser.js";
import type { LinkupRawData } from "./wiki-parser.js";

export interface MonsterToInsert {
    number: number;
    name: string | null;
    element: string | null;
    type: string | null;
    image_url: string | null;
    source_url: string | null;

    evolution: string | null;
    obtain_method: string | null;
    star: number | null;
    category: string | null;

    info: string[];
    passive: string[];
    abilities: string[];
    ss: string | null;
}

export interface QuestToInsert {
  questId: number;
  startAt: Date;
  endAt: Date;
  difficulty: string;
}

export interface LinkupToInsert {
  name: string | null;
  url: string | null;
  timeText: string | null;
  startAt: Date | null;
  endAt: Date | null;
}

export interface ExToInsert {
  monsterNumber: number;
  category: string;
}

export interface QuestListToInsert {
  monsterNumber: number;
  tier: string; // '1-5' or '6-10'
}

type QuestDelegate = {
  deleteMany(): Promise<{ count: number }>;
  createMany(args: { data: QuestToInsert[] }): Promise<{ count: number }>;
};

type LinkupDelegate = {
	deleteMany(): Promise<{ count: number }>;
	createMany(args: { data: LinkupToInsert[] }): Promise<{ count: number }>;
};

const BATCH_SIZE = 500;

type NameConverter = (text: string) => Promise<string>;
let converterPromise: Promise<NameConverter> | null = null;

async function getTraditionalConverter(ctx: PipelineContext): Promise<NameConverter> {
    if (converterPromise) {
        return converterPromise;
    }

    converterPromise = (async () => {
        try {
            const openccModule = await import("opencc");
            const OpenCC = (openccModule.default || openccModule) as unknown as new (
                config?: string
            ) => {
                convertPromise?: (text: string) => Promise<string>;
                convertSync?: (text: string) => string;
            };

            const converter = new OpenCC("s2t.json");
            ctx.log("[DB] 已啟用 OpenCC，將名稱轉為繁體中文");

            if (typeof converter.convertPromise === "function") {
                return async (text: string) => (text ? converter.convertPromise!(text) : text);
            }

            if (typeof converter.convertSync === "function") {
                return async (text: string) => (text ? converter.convertSync!(text) : text);
            }

            ctx.log("[DB] OpenCC 不支援可用轉換方法，將保留原始名稱");
            return async (text: string) => text;
        } catch {
            ctx.log("[DB] 未載入 OpenCC，將保留原始名稱");
            return async (text: string) => text;
        }
    })();

    return converterPromise;
}

function toDateInChinaTime(year: number, month: number, day: number, hour: number, minute: number): Date {
  return new Date(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+08:00`);
}

function parseTimePart(part: string): { hour: number; minute: number } | null {
  const match = part.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) {
    return null;
  }

  return {
    hour: Number.parseInt(match[1], 10),
    minute: Number.parseInt(match[2], 10),
  };
}

function parseLinkupTimeRange(timeText: string | null): { startAt: Date | null; endAt: Date | null } {
  if (!timeText) {
    return { startAt: null, endAt: null };
  }

  const normalized = timeText.replace(/\s+/g, "").trim();
  const [startRaw, endRaw] = normalized.split("～");
  if (!startRaw || !endRaw) {
    return { startAt: null, endAt: null };
  }

  const startMatch = startRaw.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日(\d{1,2}:\d{2})$/);
  if (!startMatch) {
    return { startAt: null, endAt: null };
  }

  const startYear = Number.parseInt(startMatch[1], 10);
  const startMonth = Number.parseInt(startMatch[2], 10);
  const startDay = Number.parseInt(startMatch[3], 10);
  const startTime = parseTimePart(startMatch[4]);
  if (!startTime) {
    return { startAt: null, endAt: null };
  }

  let endYear = startYear;
  let endMonth = startMonth;
  let endDay = startDay;
  let endTimePart = "";

  const endFullMatch = endRaw.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日(\d{1,2}:\d{2})$/);
  if (endFullMatch) {
    endYear = Number.parseInt(endFullMatch[1], 10);
    endMonth = Number.parseInt(endFullMatch[2], 10);
    endDay = Number.parseInt(endFullMatch[3], 10);
    endTimePart = endFullMatch[4];
  } else {
    const endNoYearMatch = endRaw.match(/^(\d{1,2})月(\d{1,2})日(\d{1,2}:\d{2})$/);
    if (!endNoYearMatch) {
      return { startAt: null, endAt: null };
    }

    endMonth = Number.parseInt(endNoYearMatch[1], 10);
    endDay = Number.parseInt(endNoYearMatch[2], 10);
    endTimePart = endNoYearMatch[3];

    if (endMonth < startMonth || (endMonth === startMonth && endDay < startDay)) {
      endYear = startYear + 1;
    }
  }

  const endTime = parseTimePart(endTimePart);
  if (!endTime) {
    return { startAt: null, endAt: null };
  }

  return {
    startAt: toDateInChinaTime(startYear, startMonth, startDay, startTime.hour, startTime.minute),
    endAt: toDateInChinaTime(endYear, endMonth, endDay, endTime.hour, endTime.minute),
  };
}

export async function writeMonstersToDB(
    monsters: MonsterToInsert[],
    ctx: PipelineContext
): Promise<void> {
    try {
        const uniqueMonsters = Array.from(
            new Map(monsters.map((monster) => [monster.number, monster])).values()
        );

        if (uniqueMonsters.length !== monsters.length) {
            ctx.log(`[DB] 發現重複 number，去重: ${monsters.length} -> ${uniqueMonsters.length}`);
        }

        const convertName = await getTraditionalConverter(ctx);

        ctx.log("[DB] 清空舊數據...");
        const deleted = await prisma.monsters.deleteMany();
        ctx.log(`[DB] 已刪除 ${deleted.count} 條舊記錄`);

        ctx.log(`[DB] 開始寫入 ${uniqueMonsters.length} 條新記錄...`);

        for (let i = 0; i < uniqueMonsters.length; i += BATCH_SIZE) {
            const batch = uniqueMonsters.slice(i, i + BATCH_SIZE);
            const batchNum = Math.floor(i / BATCH_SIZE) + 1;
            const totalBatches = Math.ceil(uniqueMonsters.length / BATCH_SIZE);

            ctx.log(`[DB] 正在寫入第 ${batchNum}/${totalBatches} 批 (${batch.length} 條)`);

            const translatedBatch = await Promise.all(
                batch.map(async (m) => ({
                    number: m.number,

                    name: m.name
                        ? await convertName(m.name)
                        : null,

                    element: m.element
                        ? await convertName(m.element)
                        : null,

                    type: m.type
                        ? await convertName(m.type)
                        : null,

                    image_url: m.image_url,
                    source_url: m.source_url,

                    evolution: m.evolution
                        ? await convertName(m.evolution)
                        : null,

                    obtain_method: m.obtain_method
                        ? await convertName(m.obtain_method)
                        : null,

                    star: m.star,

                    category: m.category
                        ? await convertName(m.category)
                        : null,

                    info: await Promise.all(
                        (m.info ?? []).map((x) => convertName(x))
                    ),

                    passive: await Promise.all(
                        (m.passive ?? []).map((x) => convertName(x))
                    ),

                    abilities: m.abilities,

                    ss: m.ss
                        ? await convertName(m.ss)
                        : null,
                }))
            );
            await prisma.monsters.createMany({
                data: translatedBatch,
            });

            ctx.stats.totalProcessed += batch.length;
        }

        ctx.log(`[DB] 成功寫入 ${uniqueMonsters.length} 條記錄`);
    } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        ctx.error(`[DB] 寫入失敗: ${errorMsg}`);
        ctx.stats.totalErrors++;
        throw error;
    }
}

export async function writeQuestsToDB(
  entries: GameWithScheduleEntry[],
  ctx: PipelineContext
): Promise<void> {
  try {
    const questDb = prisma as typeof prisma & { quest: QuestDelegate };

    const uniqueEntries = Array.from(
      new Map(
        entries.map((entry) => [
          `${entry.questId}-${entry.startAt}-${entry.endAt}-${entry.difficulty}`,
          entry,
        ])
      ).values()
    );

    if (uniqueEntries.length !== entries.length) {
      ctx.log(`[DB] 發現重複 quest，去重: ${entries.length} -> ${uniqueEntries.length}`);
    }

    const questIds = [...new Set(uniqueEntries.map((entry) => entry.questId))];
    const monsterNumbers = await prisma.monsters.findMany({
      where: { number: { in: questIds } },
      select: { number: true },
    });
    const existingMonsterIds = new Set(monsterNumbers.map((monster) => monster.number));
    const validEntries = uniqueEntries.filter((entry) => existingMonsterIds.has(entry.questId));
    const skippedCount = uniqueEntries.length - validEntries.length;

    if (skippedCount > 0) {
      ctx.log(`[DB] 發現 ${skippedCount} 筆 questId 找不到對應 monster，已略過`);
    }

    ctx.log("[DB] 清空舊 quest 資料...");
    const deleted = await questDb.quest.deleteMany();
    ctx.log(`[DB] 已刪除 ${deleted.count} 條舊 quest`);

    if (validEntries.length === 0) {
      ctx.log("[DB] 沒有可寫入的 quest 資料");
      return;
    }

    const quests: QuestToInsert[] = validEntries.map((entry) => ({
      questId: entry.questId,
      startAt: new Date(entry.startAt),
      endAt: new Date(entry.endAt),
      difficulty: entry.difficulty ?? "",
    }));

    ctx.log(`[DB] 開始寫入 ${quests.length} 條 quest 記錄...`);
    await questDb.quest.createMany({
      data: quests,
    });

    ctx.stats.totalProcessed += quests.length;
    ctx.log(`[DB] 成功寫入 ${quests.length} 條 quest 記錄`);
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    ctx.error(`[DB] quest 寫入失敗: ${errorMsg}`);
    ctx.stats.totalErrors++;
    throw error;
  }
}

export async function writeLinkupsToDB(
  linkups: LinkupRawData[],
  ctx: PipelineContext
): Promise<void> {
  try {
    const linkupDb = prisma as typeof prisma & { linkup: LinkupDelegate };
    const convertName = await getTraditionalConverter(ctx);

    const uniqueLinkups = Array.from(
      new Map(linkups.map((item) => [`${item.name ?? ""}-${item.url ?? ""}-${item.time ?? ""}`, item])).values()
    );

    if (uniqueLinkups.length !== linkups.length) {
      ctx.log(`[DB] 發現重複 linkup，去重: ${linkups.length} -> ${uniqueLinkups.length}`);
    }

    const data: LinkupToInsert[] = await Promise.all(
      uniqueLinkups.map(async (item) => {
        const { startAt, endAt } = parseLinkupTimeRange(item.time);
        return {
          name: item.name ? await convertName(item.name) : null,
          url: item.url,
          timeText: item.time,
          startAt,
          endAt,
        };
      })
    );

    ctx.log("[DB] 清空舊 linkup 資料...");
    const deleted = await linkupDb.linkup.deleteMany();
    ctx.log(`[DB] 已刪除 ${deleted.count} 條舊 linkup`);

    if (data.length === 0) {
      ctx.log("[DB] 沒有可寫入的 linkup 資料");
      return;
    }

    ctx.log(`[DB] 開始寫入 ${data.length} 條 linkup 記錄...`);
    await linkupDb.linkup.createMany({ data });
    ctx.stats.totalProcessed += data.length;
    ctx.log(`[DB] 成功寫入 ${data.length} 條 linkup 記錄`);
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    ctx.error(`[DB] linkup 寫入失敗: ${errorMsg}`);
    ctx.stats.totalErrors++;
    throw error;
  }
}

export async function writeExToDB(
  entries: ExToInsert[],
  ctx: PipelineContext
): Promise<void> {
  try {
    const uniqueEntries = Array.from(
      new Map(
        entries.map((entry) => [`${entry.monsterNumber}-${entry.category}`, entry])
      ).values()
    );

    if (uniqueEntries.length !== entries.length) {
      ctx.log(
        `[DB] 發現重複 ex，去重: ${entries.length} -> ${uniqueEntries.length}`
      );
    }

    // 驗證怪物是否存在
    const monsterNumbers = [...new Set(uniqueEntries.map((entry) => entry.monsterNumber))];
    const existingMonsters = await prisma.monsters.findMany({
      where: { number: { in: monsterNumbers } },
      select: { number: true },
    });
    const existingMonsterIds = new Set(existingMonsters.map((monster) => monster.number));
    const validEntries = uniqueEntries.filter((entry) =>
      existingMonsterIds.has(entry.monsterNumber)
    );
    const skippedCount = uniqueEntries.length - validEntries.length;

    if (skippedCount > 0) {
      ctx.log(
        `[DB] 發現 ${skippedCount} 筆 monsterNumber 找不到對應 monster，已略過`
      );
    }

    ctx.log("[DB] 清空舊 ex 資料...");
    await (prisma as any).ex.deleteMany();
    ctx.log(`[DB] 已刪除舊 ex 記錄`);

    if (validEntries.length === 0) {
      ctx.log("[DB] 沒有可寫入的 ex 資料");
      return;
    }

    ctx.log(`[DB] 開始寫入 ${validEntries.length} 條 ex 記錄...`);
    await (prisma as any).ex.createMany({
      data: validEntries,
    });

    ctx.stats.totalProcessed += validEntries.length;
    ctx.log(`[DB] 成功寫入 ${validEntries.length} 條 ex 記錄`);
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    ctx.error(`[DB] ex 寫入失敗: ${errorMsg}`);
    ctx.stats.totalErrors++;
    throw error;
  }
}

export async function writeQuestListToDB(
  items: QuestListToInsert[],
  ctx: PipelineContext
): Promise<void> {
  try {
    const uniqueItems = Array.from(
      new Map(items.map((it) => [`${it.monsterNumber}-${it.tier}`, it])).values()
    );

    if (uniqueItems.length !== items.length) {
      ctx.log(`[DB] 發現重複 quest-list，去重: ${items.length} -> ${uniqueItems.length}`);
    }

    // validate monsters exist before deleting and writing
    const monsterNums = [...new Set(uniqueItems.map((it) => it.monsterNumber))];
    const existing = await prisma.monsters.findMany({ where: { number: { in: monsterNums } }, select: { number: true } });
    const existingSet = new Set(existing.map((m) => m.number));
    const validItems = uniqueItems.filter((it) => existingSet.has(it.monsterNumber));
    const skipped = uniqueItems.length - validItems.length;

    if (skipped > 0) {
      ctx.log(`[DB] 有 ${skipped} 筆 quest_list 的 monsterNumber 在 Monsters 表找不到，將略過`);
    }

    ctx.log("[DB] 清空舊 quest_list 資料...");
    await (prisma as any).questListItem.deleteMany();
    ctx.log(`[DB] 已刪除舊 quest_list 記錄`);

    if (validItems.length === 0) {
      ctx.log("[DB] 沒有可寫入的 quest_list 資料");
      return;
    }

    ctx.log(`[DB] 開始寫入 ${validItems.length} 條 quest_list 記錄...`);
    await (prisma as any).questListItem.createMany({ data: validItems });

    ctx.stats.totalProcessed += validItems.length;
    ctx.log(`[DB] 成功寫入 ${validItems.length} 條 quest_list 記錄`);
    return;

  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    ctx.error(`[DB] quest_list 寫入失敗: ${errorMsg}`);
    ctx.stats.totalErrors++;
    throw error;
  }
}
