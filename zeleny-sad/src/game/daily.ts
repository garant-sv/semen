// «Поручения Листика на сегодня»: three small tasks a day and a chest for all three.
// A reason to come back tomorrow, and every school task (fair, signs, questions) counts.
// Missing a day takes nothing away: the chest counter only grows.

export type DailyKind = 'harvest' | 'water' | 'fair' | 'sign' | 'quiz';

export interface DailyTask {
  kind: DailyKind;
  need: number;
  have: number;
}

export interface Daily {
  /** The local day these tasks belong to, «2026-12-01». */
  day: string;
  tasks: DailyTask[];
  /** The chest of this day has been opened. */
  claimed: boolean;
  /** Chests opened in all (the days the child finished everything). */
  chests: number;
}

/** Daily tasks start once the first systems are explained (not to pile up in the first minutes). */
export const DAILY_FROM_QUEST = 5;
export const DAILY_CHEST_PETALS = 15;
/** Away this long: «пока тебя не было, прошёл дождь», every planted bed is ready to harvest. */
export const NIGHT_RAIN_AFTER_MS = 60 * 60 * 1000;

export const DAILY_KINDS: readonly DailyKind[] = ['harvest', 'water', 'fair', 'sign', 'quiz'];

const NEED: Record<DailyKind, number> = { harvest: 6, water: 12, fair: 2, sign: 2, quiz: 1 };

const pad = (n: number) => String(n).padStart(2, '0');

/** The child's own calendar day (the phone's time zone): a new day starts at midnight there. */
export function dayKey(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** One garden task and two school ones (as far as they are open yet). */
export function makeDailyTasks(rand: () => number, open: { fair: boolean; sign: boolean; quiz: boolean }): DailyTask[] {
  const garden: DailyKind[] = rand() < 0.5 ? ['harvest', 'water'] : ['water', 'harvest'];
  const school = (['fair', 'sign', 'quiz'] as const).filter((k) => open[k]);
  for (let i = school.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [school[i], school[j]] = [school[j], school[i]];
  }
  const kinds: DailyKind[] = [garden[0], ...school.slice(0, 2)];
  if (kinds.length < 3) kinds.push(garden[1]);
  if (kinds.length < 3) kinds.push(...school.slice(2, 3));
  return kinds.slice(0, 3).map((kind) => ({ kind, need: NEED[kind], have: 0 }));
}

/** What the task asks, for the list: «Собери урожай с грядок». */
export const DAILY_TEXT: Record<DailyKind, string> = {
  harvest: 'Собери урожай с грядок',
  water: 'Полей грядки',
  fair: 'Помоги покупателям на ярмарке',
  sign: 'Заполни таблички у грядок',
  quiz: 'Ответь на вопрос Листика',
};

/** True when the tasks are of today (`now`) and all done. */
export function dailyComplete(d: Daily | undefined, now: number): boolean {
  return Boolean(d && d.day === dayKey(now) && d.tasks.length > 0 && d.tasks.every((t) => t.have >= t.need));
}

/** Tasks of today that are done (0 when there are none for today). */
export function dailyDoneCount(d: Daily | undefined, now: number): number {
  return d && d.day === dayKey(now) ? d.tasks.filter((t) => t.have >= t.need).length : 0;
}

/** Count something the child did towards today's task of this kind. */
export function countDaily(d: Daily | undefined, kind: DailyKind, now: number, n = 1) {
  if (!d || d.day !== dayKey(now)) return;
  const t = d.tasks.find((x) => x.kind === kind && x.have < x.need);
  if (t) t.have = Math.min(t.need, t.have + n);
}

/** What Listik says aloud for the day's list: whole sentences without numbers, so they can be recorded. */
export const DAILY_SAY = {
  title: 'Поручения Листика на сегодня.',
  task: (k: DailyKind, done: boolean) => (done ? `${DAILY_TEXT[k]} — готово!` : `${DAILY_TEXT[k]}.`),
  todo: 'Выполни все три — и откроется сундучок с лепестками и золотым семечком.',
  ready: 'Все поручения выполнены! Открой сундучок.',
  claimed: 'Сундучок открыт! Новые поручения будут завтра.',
  chest: 'Ты молодец! Следующее семечко, которое ты посадишь, вырастет золотым. Новые поручения — завтра!',
};

/** Every sentence of DAILY_SAY (for recording the voice and for its test). */
export const DAILY_SENTENCES: string[] = [
  DAILY_SAY.title,
  ...DAILY_KINDS.flatMap((k) => [DAILY_SAY.task(k, false), DAILY_SAY.task(k, true)]),
  DAILY_SAY.todo,
  DAILY_SAY.ready,
  DAILY_SAY.claimed,
  DAILY_SAY.chest,
];
