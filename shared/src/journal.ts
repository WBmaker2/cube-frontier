/** Explorer journal (탐험 기록): original milestones, unlocked once per player per world. */
export interface JournalEntry { id: string; title: string; hint: string }

export const JOURNAL: JournalEntry[] = [
  { id: 'first_break', title: '첫 블록', hint: '블록을 처음 부숴 보세요.' },
  { id: 'first_tool', title: '첫 도구', hint: '도구를 하나 만들어 보세요.' },
  { id: 'deep', title: '깊은 곳', hint: '높이 20보다 아래로 내려가 보세요.' },
  { id: 'crystal_cave', title: '수정 동굴', hint: '빛석을 캐 보세요.' },
  { id: 'fire_hands', title: '불의 손', hint: '제련 항아리로 무언가를 녹여 보세요.' },
  { id: 'builder', title: '건축가', hint: '블록을 100개 놓아 보세요.' },
  { id: 'friend', title: '친구 생물', hint: '뭉치양 가까이 가 보세요.' },
  { id: 'night_owl', title: '밤을 견딤', hint: '밤 동안 머물며 아침을 맞아 보세요.' },
  { id: 'altar_light', title: '제단의 빛', hint: '수정 제단을 만들어 보세요.' },
  { id: 'together', title: '함께 해냈어요', hint: '학급 과제를 함께 끝내 보세요.' },
];
export const JOURNAL_IDS = new Set(JOURNAL.map((e) => e.id));
export const BUILDER_COUNT = 100;
export const DEEP_Y = 20;
export const FRIEND_RANGE = 3;
export function journalTitle(id: string) { return JOURNAL.find((e) => e.id === id)?.title ?? id; }

/** Suggested order for a new player: the journal doubles as a gentle tutorial. */
export const JOURNAL_ORDER = ['first_break', 'first_tool', 'fire_hands', 'builder', 'friend', 'deep', 'crystal_cave', 'night_owl', 'altar_light', 'together'];
/** The next entry to aim for (first locked one in the suggested order), or null when all are found. */
export function nextJournal(ids: Iterable<string>): JournalEntry | null {
  const have = new Set(ids);
  const id = JOURNAL_ORDER.find((i) => !have.has(i));
  return id ? JOURNAL.find((e) => e.id === id)! : null;
}
