-- CreateTable
CREATE TABLE "QuestListItem" (
    "id" SERIAL NOT NULL,
    "monsterNumber" INTEGER NOT NULL,
    "tier" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuestListItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QuestListItem_monsterNumber_idx" ON "QuestListItem"("monsterNumber");

-- CreateIndex
CREATE UNIQUE INDEX "QuestListItem_monsterNumber_tier_key" ON "QuestListItem"("monsterNumber", "tier");
