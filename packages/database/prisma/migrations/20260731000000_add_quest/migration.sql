-- CreateTable
CREATE TABLE "quest" (
    "id" SERIAL NOT NULL,
    "questId" INTEGER NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "difficulty" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "quest_questId_idx" ON "quest"("questId");

-- CreateIndex
CREATE INDEX "quest_startAt_idx" ON "quest"("startAt");

-- CreateIndex
CREATE UNIQUE INDEX "quest_questId_startAt_endAt_difficulty_key" ON "quest"("questId", "startAt", "endAt", "difficulty");

-- AddForeignKey
ALTER TABLE "quest" ADD CONSTRAINT "quest_questId_fkey" FOREIGN KEY ("questId") REFERENCES "Monsters"("number") ON DELETE CASCADE ON UPDATE CASCADE;

