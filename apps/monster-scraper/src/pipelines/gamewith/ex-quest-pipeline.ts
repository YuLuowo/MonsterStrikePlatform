import type { ScraperPipeline } from "@/core/scraper-pipeline.js";
import { HttpClient, PipelineContext, writeJsonFile, writeExToDB } from "@/services";
import { parseExData, type ExQuestSnapshot } from "@/services/ex-parser.js";

const TARGET_URL =
  "https://xn--eckwa2aa3a9c8j8bve9d.gamewith.jp/article/show/525865";

/**
 * GameWith EX クエスト爬蟲
 * 抓取 EX 任務中的怪物編號和分類信息
 */
export class ExQuestPipeline implements ScraperPipeline {
  readonly name = "ex-quest";

  async execute(ctx: PipelineContext): Promise<void> {
    const client = new HttpClient();

    ctx.log(`開始抓取 ${TARGET_URL}`);
    ctx.stats.totalFetched += 1;

    const html = await client.get(TARGET_URL, {
      referer: TARGET_URL,
      timeout: 60000,
    });

    const snapshot: ExQuestSnapshot = parseExData(html, TARGET_URL);
    await writeExToDB(snapshot.entries, ctx);
  }
}


