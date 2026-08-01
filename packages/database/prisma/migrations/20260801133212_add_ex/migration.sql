-- CreateTable
CREATE TABLE "Ex" (
    "id" SERIAL NOT NULL,
    "monsterNumber" INTEGER NOT NULL,
    "category" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Ex_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Ex_monsterNumber_idx" ON "Ex"("monsterNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Ex_monsterNumber_category_key" ON "Ex"("monsterNumber", "category");

-- AddForeignKey
ALTER TABLE "Ex" ADD CONSTRAINT "Ex_monsterNumber_fkey" FOREIGN KEY ("monsterNumber") REFERENCES "Monsters"("number") ON DELETE CASCADE ON UPDATE CASCADE;
