import { load } from "cheerio";

export interface ExEntry {
  monsterNumber: number;
  category: string; // 破界星墓, 天魔的孤城, 禁忌之獄, 超絕/爆絕
}

export interface ExQuestSnapshot {
  sourceUrl: string;
  capturedAt: string;
  entries: ExEntry[];
}

// 目标标题与中文分类的映射
const TARGET_HEADINGS = [
  { jp: "破界の星墓のEXクエスト", zh: "破界星墓" },
  { jp: "天魔の孤城のEXクエスト", zh: "天魔的孤城" },
  { jp: "禁忌の獄のEXクエスト", zh: "禁忌之獄" },
  { jp: "超絶/爆絶のEXクエスト", zh: "超絕/爆絕" },
];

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

/**
 * 从图片 URL 中提取怪物编号
 * 支持的格式: xxxx.jpg, xxxx_qb.jpg, xxxx_ub.jpg 等
 * 例如: https://img.gamewith.jp/article_tools/monst/gacha/9102.jpg -> 9102
 */
function extractMonsterNumber(imageUrl: string | null): number | null {
  if (!imageUrl) {
    return null;
  }

  // 匹配 /(\d+)[_.].*\.jpg 或 /(\d+)\.jpg
  const match = imageUrl.match(/\/(\d+)(?:[_.].*)?\.jpg(?:\?|$)/i);
  return match?.[1] ? Number.parseInt(match[1], 10) : null;
}

type CheerioRoot = ReturnType<typeof load>;

function extractImagesFromCell($: CheerioRoot, cell: any, baseUrl: string): string[] {
  const $cell = $(cell);

  const images = $cell
    .find("img")
    .toArray()
    .map((img: any) => {
      const $img = $(img);
      return resolveUrl($img.attr("data-original") || $img.attr("src"), baseUrl);
    })
    .filter((src) => src !== null) as string[];

  return images;
}

export function parseExData(html: string, sourceUrl: string): ExQuestSnapshot {
  const $ = load(html);
  const entries: ExEntry[] = [];
  const seenMonsters = new Map<string, Set<number>>(); // heading -> Set<monsterNumber>

  for (const heading of TARGET_HEADINGS) {
    // 查找包含目标文本的标题元素
    const headingElement = $("h3, h2, h4, h5, h6")
      .filter((_, el) => normalizeText($(el).text()) === heading.jp)
      .first();

    if (!headingElement.length) {
      console.warn(`找不到标题：${heading.jp}`);
      continue;
    }

    // 查找标题后面的 table
    let table = headingElement.nextAll("table").first();

    // 如果没有直接找到，尝试在 div 中查找
    if (!table.length) {
      const nextDiv = headingElement.nextAll("div").first();
      if (nextDiv.length) {
        table = nextDiv.find("table").first();
      }
    }

    if (!table.length) {
      console.warn(`找不到「${heading.jp}」下的表格`);
      continue;
    }

    // 初始化该标题的去重集合
    if (!seenMonsters.has(heading.zh)) {
      seenMonsters.set(heading.zh, new Set());
    }
    const seen = seenMonsters.get(heading.zh)!;

    // 解析表格行，提取怪物编号
    // 只从第一个单元格（左边的怪物头像）提取，不提取第二个单元格（右边的任务横幅）
    table.find("tr").each((_, row) => {
      const $row = $(row);
      const cells = $row.find("th, td");

      // 只处理第一个单元格（怪物头像）
      if (cells.length > 0) {
        const firstCell = cells.get(0);
        const imageUrls = extractImagesFromCell($, firstCell, sourceUrl);

        for (const imageUrl of imageUrls) {
          const monsterNumber = extractMonsterNumber(imageUrl);
          if (monsterNumber && !seen.has(monsterNumber)) {
            seen.add(monsterNumber);
            entries.push({
              monsterNumber,
              category: heading.zh,
            });
          }
        }
      }
    });
  }

  return {
    sourceUrl,
    capturedAt: new Date().toISOString(),
    entries,
  };
}



