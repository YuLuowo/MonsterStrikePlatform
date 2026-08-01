import type { ScraperPipeline } from "@/core/scraper-pipeline.js";
import { HttpClient, PipelineContext, writeQuestListToDB } from "@/services";
import { parseQuestList } from "@/services/quest-list-parser.js";

const TARGET_URL = "https://xn--eckwa2aa3a9c8j8bve9d.gamewith.jp/article/show/507315";

export class QuestListPipeline implements ScraperPipeline {
  readonly name = "quest-list";

  async execute(ctx: PipelineContext): Promise<void> {
    const client = new HttpClient();
    ctx.log(`開始抓取 ${TARGET_URL}`);
    ctx.stats.totalFetched += 1;

    const html = await client.get(TARGET_URL, { referer: TARGET_URL, timeout: 60000 });
    const snapshot = parseQuestList(html, TARGET_URL);

    const sec1 = snapshot.sections.find((s) => s.label === "1〜5階層");
    const sec6 = snapshot.sections.find((s) => s.label === "6〜10階層");

    const tier1 = (sec1?.upper ?? sec1?.monsterNumbers ?? []).slice(0, 5);
    let tier6 = (sec6?.upper ?? sec6?.monsterNumbers ?? []).slice(0, 5);

    while (tier6.length < 5) tier6.push(9101);

    const items = [] as { monsterNumber: number; tier: string }[];
    for (const n of tier1) items.push({ monsterNumber: n, tier: "1-5" });
    for (const n of tier6) items.push({ monsterNumber: n, tier: "6-10" });

    ctx.log(`準備寫入 ${items.length} 筆 quest-list 記錄`);
    await writeQuestListToDB(items as any, ctx);

    ctx.log("完成");
  }
}

