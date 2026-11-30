import "dotenv/config";
import { prisma } from "@repo/db";
import { pipelines } from "./pipelines.js";

function log(message: string): void {
  console.log(`[${new Date().toISOString()}] ${message}`);
}

async function main(): Promise<void> {
  const names = process.argv.slice(2);
  const selected = names.length ? names : Object.keys(pipelines);
  let failed = false;

  for (const name of selected) {
    const pipeline = pipelines[name];
    if (!pipeline) {
      console.error(`找不到 Pipeline "${name}"。可用: ${Object.keys(pipelines).join(", ")}`);
      failed = true;
      continue;
    }
    try {
      const result = await pipeline.run();
      log(`${result.pipeline}: 抓取 ${result.count} 筆，寫入 ${result.processed} 筆`);
    } catch (error) {
      failed = true;
      console.error(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  process.exitCode = failed ? 1 : 0;
  await prisma.$disconnect();
}

void main();
