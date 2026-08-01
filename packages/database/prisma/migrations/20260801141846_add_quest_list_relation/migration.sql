-- AddForeignKey
ALTER TABLE "QuestListItem" ADD CONSTRAINT "QuestListItem_monsterNumber_fkey" FOREIGN KEY ("monsterNumber") REFERENCES "Monsters"("number") ON DELETE CASCADE ON UPDATE CASCADE;
