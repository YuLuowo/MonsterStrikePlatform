import { fetchJson, fetchText } from "./http.js";
import { buildConditions, parseCount, parseMonsters, parseWikiConfig } from "./wiki.js";
import { replaceEx, replaceMonsters, replaceQuestList, replaceQuests } from "./db.js";
import { parseEx, parseQuestList, parseSchedule, questListItems } from "./gamewith.js";
import type { MonsterRow, ScraperResult } from "./types.js";

export interface Pipeline {
  name: string;
  run(): Promise<ScraperResult>;
}

const WIKI_PAGE = "https://wiki.biligame.com/gwdz/%E5%BC%B9%E7%8F%A0%E5%85%A8%E5%9B%BE%E9%89%B4";
const WIKI_API = "https://wiki.biligame.com/gwdz/api.php";
const WIKI_BASE = "https://wiki.biligame.com/gwdz";

async function wikiAsk(apiUrl: string, referer: string, text: string): Promise<string> {
  const params = new URLSearchParams({
    format: "json",
    action: "parse",
    text,
    contentmodel: "wikitext",
  });
  const data = await fetchJson<{ parse?: { text?: { "*": string } } }>(`${apiUrl}?${params}`, referer);
  return data.parse?.text?.["*"] ?? "";
}

async function wikiRows<T>(
  pageUrl: string,
  apiUrl: string,
  parseRows: (html: string) => T[],
  getKey: (row: T) => string | number,
): Promise<T[]> {
  const pageHtml = await fetchText(pageUrl, pageUrl);
  const config = parseWikiConfig(pageHtml);
  const conditions = buildConditions(pageHtml);
  const countHtml = await wikiAsk(apiUrl, pageUrl, `{{#ask:${conditions}|format=count}}`);
  const total = parseCount(countHtml);
  const pages = Math.max(1, Math.ceil(total / config.limit));

  const all: T[] = [];
  for (let page = 1; page <= pages; page++) {
    const offset = (page - 1) * config.limit;
    const parameters = `${config.parameters}|limit=${config.limit}|offset=${offset}`;
    const query = `${config.tableHeader}{{#ask:${conditions}${config.printColumn}${parameters}}}${config.tableFooter}`;
    all.push(...parseRows(await wikiAsk(apiUrl, pageUrl, query)));
  }
  return [...new Map(all.map((row) => [getKey(row), row])).values()];
}

export const pipelines: Record<string, Pipeline> = {
  monster: {
    name: "monster",
    async run() {
      const rows = await wikiRows(
        WIKI_PAGE,
        WIKI_API,
        (html) => parseMonsters(html, WIKI_BASE),
        (row: MonsterRow) => Number.parseInt(row.number, 10),
      );
      const processed = await replaceMonsters(rows);
      return { pipeline: "monster", count: rows.length, processed };
    },
  },
  "gamewith-schedule": {
    name: "gamewith-schedule",
    async run() {
      const url = "https://xn--eckwa2aa3a9c8j8bve9d.gamewith.jp/";
      const snapshot = parseSchedule(await fetchText(url, url), url);
      const processed = await replaceQuests(snapshot.entries);
      return { pipeline: "gamewith-schedule", count: snapshot.entries.length, processed };
    },
  },
  "ex-quest": {
    name: "ex-quest",
    async run() {
      const url = "https://xn--eckwa2aa3a9c8j8bve9d.gamewith.jp/article/show/525865";
      const entries = parseEx(await fetchText(url, url), url);
      const processed = await replaceEx(entries);
      return { pipeline: "ex-quest", count: entries.length, processed };
    },
  },
  "quest-list": {
    name: "quest-list",
    async run() {
      const url = "https://xn--eckwa2aa3a9c8j8bve9d.gamewith.jp/article/show/507315";
      const sections = parseQuestList(await fetchText(url, url), url);
      const items = questListItems(sections);
      const processed = await replaceQuestList(items);
      return { pipeline: "quest-list", count: items.length, processed };
    },
  },
};
