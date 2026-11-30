export interface MonsterRow {
  number: string;
  name: string | null;
  image_url: string | null;
  source_url: string | null;
  element: string | null;
  type: string | null;
  evolution: string | null;
  obtain_method: string | null;
  star: number | null;
  category: string | null;
  info: string[];
  passive: string[];
  abilities: string[];
  ss: string | null;
}

export interface ExEntry {
  monsterNumber: number;
  category: string;
}

export interface QuestEntry {
  questId: number;
  startAt: string;
  endAt: string;
  difficulty: string | null;
  questName: string | null;
  questUrl: string | null;
  imageAlt: string | null;
  imageUrl: string | null;
}

export interface QuestListItem {
  monsterNumber: number;
  tier: "1-5" | "6-10";
}

export interface ScraperResult {
  pipeline: string;
  count: number;
  processed: number;
}
