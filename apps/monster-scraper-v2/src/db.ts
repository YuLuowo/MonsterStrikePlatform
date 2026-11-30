import "dotenv/config";
import { prisma } from "@repo/db";
import type { ExEntry, MonsterRow, QuestEntry, QuestListItem } from "./types.js";

type NameConverter = (text: string) => Promise<string>;
let converterPromise: Promise<NameConverter> | null = null;

async function getConverter(): Promise<NameConverter> {
  if (!converterPromise) {
    converterPromise = (async () => {
      try {
        const openccModule = await import("opencc");
        const OpenCC = (openccModule.default || openccModule) as unknown as new (config: string) => {
          convertPromise?: (text: string) => Promise<string>;
          convertSync?: (text: string) => string;
        };
        const converter = new OpenCC("s2t.json");
        if (converter.convertPromise) return async (text) => text ? converter.convertPromise!(text) : text;
        if (converter.convertSync) return async (text) => text ? converter.convertSync!(text) : text;
      } catch {
        // Keep source names when OpenCC is unavailable.
      }
      return async (text) => text;
    })();
  }
  return converterPromise;
}

export async function replaceMonsters(rows: MonsterRow[]): Promise<number> {
  const unique = [...new Map(rows.filter((row) => Number.isFinite(Number.parseInt(row.number, 10)))
    .map((row) => [Number.parseInt(row.number, 10), row])).values()];
  const convert = await getConverter();
  const data = await Promise.all(unique.map(async (row) => ({
    number: Number.parseInt(row.number, 10),
    name: row.name ? await convert(row.name) : null,
    image_url: row.image_url,
    source_url: row.source_url,
    element: row.element ? await convert(row.element) : null,
    type: row.type ? await convert(row.type) : null,
    evolution: row.evolution ? await convert(row.evolution) : null,
    obtain_method: row.obtain_method ? await convert(row.obtain_method) : null,
    star: row.star,
    category: row.category ? await convert(row.category) : null,
    info: await Promise.all(row.info.map(convert)),
    passive: await Promise.all(row.passive.map(convert)),
    abilities: row.abilities,
    ss: row.ss ? await convert(row.ss) : null,
  })));

  await prisma.$transaction([
    prisma.monsters.deleteMany(),
    prisma.monsters.createMany({ data, skipDuplicates: true }),
  ]);
  return data.length;
}

export async function replaceQuests(entries: QuestEntry[]): Promise<number> {
  const unique = [...new Map(entries.map((entry) => [
    `${entry.questId}-${entry.startAt}-${entry.endAt}-${entry.difficulty ?? ""}`,
    entry,
  ])).values()];
  const questIds = [...new Set(unique.map((entry) => entry.questId))];
  const monsters = await prisma.monsters.findMany({ where: { number: { in: questIds } }, select: { number: true } });
  const ids = new Set(monsters.map((monster: { number: number }) => monster.number));
  const data = unique.filter((entry) => ids.has(entry.questId)).map((entry) => ({
    questId: entry.questId,
    startAt: new Date(entry.startAt),
    endAt: new Date(entry.endAt),
    difficulty: entry.difficulty ?? "",
  }));
  await prisma.$transaction([
    prisma.quest.deleteMany(),
    ...(data.length ? [prisma.quest.createMany({ data })] : []),
  ]);
  return data.length;
}

export async function replaceEx(entries: ExEntry[]): Promise<number> {
  const unique = [...new Map(entries.map((entry) => [`${entry.monsterNumber}-${entry.category}`, entry])).values()];
  const ids = [...new Set(unique.map((entry) => entry.monsterNumber))];
  const monsters = await prisma.monsters.findMany({ where: { number: { in: ids } }, select: { number: true } });
  const existing = new Set(monsters.map((monster: { number: number }) => monster.number));
  const data = unique.filter((entry) => existing.has(entry.monsterNumber));
  await prisma.$transaction([
    prisma.ex.deleteMany(),
    ...(data.length ? [prisma.ex.createMany({ data })] : []),
  ]);
  return data.length;
}

export async function replaceQuestList(items: QuestListItem[]): Promise<number> {
  const unique = [...new Map(items.map((item) => [`${item.monsterNumber}-${item.tier}`, item])).values()];
  const ids = [...new Set(unique.map((item) => item.monsterNumber))];
  const monsters = await prisma.monsters.findMany({ where: { number: { in: ids } }, select: { number: true } });
  const existing = new Set(monsters.map((monster: { number: number }) => monster.number));
  const data = unique.filter((item) => existing.has(item.monsterNumber));
  await prisma.$transaction([
    prisma.questListItem.deleteMany(),
    ...(data.length ? [prisma.questListItem.createMany({ data })] : []),
  ]);
  return data.length;
}
