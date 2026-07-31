import type { ScraperPipeline } from "@/core/scraper-pipeline.js";
import { HttpClient, PipelineContext, writeJsonFile, writeQuestsToDB } from "@/services";
import { parseGameWithSchedule, type GameWithScheduleSnapshot } from "@/services/gamewith-schedule-parser.js";

const TARGET_URL = "https://xn--eckwa2aa3a9c8j8bve9d.gamewith.jp/";

/**
 * GameWith モンスト首頁中「絶級クエストの降臨スケジュール」區塊爬蟲。
 * 目前會先將解析結果寫成 JSON，接著寫入 `quest` 資料表，方便前端直接透過 questId
 * 對應到 `Monsters.number` 再 include monster 名稱。
 */
export class GameWithSchedulePipeline implements ScraperPipeline {
    readonly name = "gamewith-schedule";

    async execute(ctx: PipelineContext): Promise<void> {
        const client = new HttpClient();

        ctx.log(`開始抓取 ${TARGET_URL}`);
        ctx.stats.totalFetched += 1;

        const html = await client.get(TARGET_URL, {
            referer: TARGET_URL,
            timeout: 60000,
        });

        const snapshot: GameWithScheduleSnapshot = parseGameWithSchedule(html, TARGET_URL);
        await writeQuestsToDB(snapshot.entries, ctx);
    }
}


