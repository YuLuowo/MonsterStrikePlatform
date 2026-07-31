-- CreateTable
CREATE TABLE "Linkup" (
    "id" SERIAL NOT NULL,
    "name" TEXT,
    "url" TEXT,
    "timeText" TEXT,
    "startAt" TIMESTAMP(3),
    "endAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Linkup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Linkup_startAt_idx" ON "Linkup"("startAt");

-- CreateIndex
CREATE INDEX "Linkup_name_idx" ON "Linkup"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Linkup_name_url_startAt_endAt_key" ON "Linkup"("name", "url", "startAt", "endAt");

-- RenameTable
ALTER TABLE "quest" RENAME TO "Quest";

-- RenameIndex
ALTER INDEX "quest_pkey" RENAME TO "Quest_pkey";
ALTER INDEX "quest_questId_idx" RENAME TO "Quest_questId_idx";
ALTER INDEX "quest_startAt_idx" RENAME TO "Quest_startAt_idx";
ALTER INDEX "quest_questId_startAt_endAt_difficulty_key" RENAME TO "Quest_questId_startAt_endAt_difficulty_key";

-- RenameConstraint
ALTER TABLE "Quest" RENAME CONSTRAINT "quest_questId_fkey" TO "Quest_questId_fkey";

