import { load } from "cheerio";
import type { MonsterRow } from "./types.js";

export interface WikiConfig {
  tableHeader: string;
  printColumn: string;
  parameters: string;
  tableFooter: string;
  limit: number;
}

function findScriptVariable(pattern: RegExp, scriptText: string): string {
  const match = scriptText.match(pattern);
  if (!match?.[1]) return "";
  return match[1]
    .replace(/\\"/g, '"')
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t");
}

export function parseWikiConfig(html: string): WikiConfig {
  const $ = load(html);
  const scriptText = $("script").map((_, el) => $(el).html() ?? "").get().join("\n");

  let tableHeader = findScriptVariable(/var tableHeader\s*=\s*\(\s*\(\s*"(.*?)"\s*\)\.replace\("\{ \|",\s*"\{\|"\)\s*;/, scriptText);
  if (!tableHeader) tableHeader = findScriptVariable(/var tableHeader\s*=\s*\(\s*\(\s*'(.*?)'\s*\)\.replace\("\{ \|",\s*"\{\|"\)\s*;/, scriptText);
  let printColumn = findScriptVariable(/var printColumn\s*=\s*paramsFormmatter\(\s*"(.*?)",\s*"\|\?"\s*\)\s*;/, scriptText);
  let parameters = findScriptVariable(/var parameters\s*=\s*paramsFormmatter\(\(\s*"(.*?)"\s*\)\.replace\(.*?\),\s*"\|"\s*\)\s*;/, scriptText);

  const limitMatch = scriptText.match(/var limit\s*=\s*(\d+)\s*;/);
  const limit = limitMatch?.[1] ? Number.parseInt(limitMatch[1], 10) : 100;

  printColumn = printColumn
    ? `|?${printColumn.replace(/,/g, "|?")}`
    : "|?统一编号|?最新形态|?角色名称|?属性|?评分|?入手方式|?统一ID|?另外编号|?最新形态2|?统一星数|?弹珠类型|?统一属性";
  parameters = parameters
    ? `|${parameters.replace(/:/g, "=").replace(/,/g, "|")}`
    : "|sort=统一ID|template=角色筛选图鉴新/行|headers=hide|format=template|link=none|order=desc";
  if (tableHeader.startsWith("{ |")) tableHeader = tableHeader.replace("{ |", "{|");

  return { tableHeader, printColumn, parameters, tableFooter: "&ensp;", limit };
}

export function buildConditions(html: string): string {
  const $ = load(html);
  const conditions: Record<string, string[]> = {};
  let suffix = "";
  $(".btn.queryParams.selected").each((_, el) => {
    const cond = String($(el).data("conditions") || "").trim();
    if (!cond) return;
    const $parent = $(el).closest("tr");
    const keyRaw = $parent.data("ask-key");
    const key = keyRaw ? String(keyRaw) : "";
    if (!key) {
      suffix += cond;
    } else {
      conditions[key] ??= [];
      conditions[key].push(cond);
    }
  });
  let result = "";
  for (const [key, vals] of Object.entries(conditions)) result += `[[${key}${vals.join("||")}]]`;
  if (!result && !suffix) result = "[[分类:角色名称]]";
  return result + suffix;
}

export function parseCount(html: string): number {
  const text = load(html).root().text();
  const match = text.match(/(\d[\d,]*)/);
  if (!match?.[1]) throw new Error("無法解析 Wiki 計數結果");
  return Number.parseInt(match[1].replace(/,/g, ""), 10);
}

const abilityMap: Record<string, string> = {
  "反重力护罩": "反重力護罩",
  "反伤害壁": "反傷害壁",
  "反传送": "反傳送",
  "扫雷者": "掃雷者",
  "飞行": "飛行",
  "反板块": "反板塊",
  "反风": "反風",
  "魔法阵": "反魔法陣/增幅",
  "反减速壁": "反減速壁",
  "反转移壁": "反移轉壁",
  "反减速板": "反減速板",
};

function extractAbilities(passive: string[]): string[] {
  const abilities = new Set<string>();
  for (const skill of passive) {
    for (const [keyword, gimmick] of Object.entries(abilityMap)) {
      if (skill.includes(keyword)) abilities.add(gimmick);
    }
  }
  return [...abilities];
}

export function parseMonsters(html: string, baseUrl = "https://wiki.biligame.com/gwdz"): MonsterRow[] {
  const $ = load(html);
  const rows = $("tr[data-param1]").toArray();
  const candidates = rows.length > 0 ? rows : $("div.mw-parser-output > p").toArray();
  const monsters: MonsterRow[] = [];

  for (const row of candidates) {
    const $row = $(row);
    const text = $row.text();
    if ($row.is("p") && !text.startsWith('|-class="divsort"')) continue;

    const readParam = (index: number): string | null => {
      const match = text.match(new RegExp(`data-param${index}="([^"]*)"`) );
      return match?.[1] || null;
    };

    const element = readParam(1);
    const evolution = readParam(2);
    const obtain_method = readParam(3);
    const starText = readParam(4);
    const star = starText ? Number(starText) : null;
    const category = readParam(5);

    let number: string | null = text.match(/NO\.(\d+)/)?.[1] ?? null;
    let image_url: string | null = null;
    const img = $row.find("img").first();
    if (img.length) {
      const src = img.attr("src");
      if (src) {
        const resolved = new URL(src, baseUrl);
        if (resolved.pathname.includes("/thumb/")) {
          const [prefix, after] = resolved.pathname.split("/thumb/");
          const lastSlash = after.lastIndexOf("/");
          const filePath = lastSlash > -1 ? after.slice(0, lastSlash) : after;
          image_url = `${resolved.protocol}//${resolved.host}${prefix}/${filePath}`;
        } else {
          image_url = resolved.href;
        }
        const imgMatch = src.match(/70px-(\d+)\.jpg/) ?? src.match(/(\d+)(?=\.jpg|$)/);
        if (imgMatch?.[1]) number = imgMatch[1];
      }
    }

    const links = $row.find("a[href]").filter((_, a) => {
      const href = $(a).attr("href") || "";
      return href.startsWith("/gwdz/") && !href.includes("index.php?title=");
    }).toArray();
    let name: string | null = null;
    let source_url: string | null = null;
    if (links.length) {
      const lastLink = $(links[links.length - 1]);
      const href = lastLink.attr("href");
      if (href) source_url = new URL(href, baseUrl).href;
      name = lastLink.text().trim();
    }

    let info: string[] = [];
    let passive: string[] = [];
    let abilities: string[] = [];
    let ss: string | null = null;
    let next = $row.next();
    while (next.length && !next.is("p")) {
      const infoText = next.find("th.juse-xx").text().trim();
      if (infoText) info = infoText.split("/").map((x) => x.trim()).filter(Boolean);
      const passiveText = next.find("th.juse-bd").text().trim();
      if (passiveText) {
        passive = passiveText.replace(/\+/g, "/").split("/").map((x) => x.trim()).filter(Boolean);
        abilities = extractAbilities(passive);
      }
      const ssText = next.find("th.juse-ss").text().trim();
      if (ssText) ss = ssText;
      next = next.next();
    }
    if (!number) continue;
    monsters.push({
      number, name, element, type: info[0]?.slice(0, 2) ?? "", image_url, source_url,
      evolution, obtain_method, star, category, info, passive, abilities, ss,
    });
  }
  return monsters;
}

