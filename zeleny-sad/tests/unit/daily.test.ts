import { describe, expect, it } from 'vitest';
import { DAILY_CHEST_PETALS, DAILY_FROM_QUEST, NIGHT_RAIN_AFTER_MS, dailyComplete, dayKey, makeDailyTasks } from '../../src/game/daily';
import {
  answerQuiz,
  answerSign,
  claimDailyChest,
  ensureDaily,
  harvest,
  newGame,
  nightRain,
  plantSeed,
  plotStatus,
  serveCustomer,
  water,
} from '../../src/game/state';
import { QUESTIONS } from '../../src/game/quiz';
import { WORDS, viewWord } from '../../src/game/russian';
import { GOLDEN_PITY } from '../../src/game/data';
import { parseSave } from '../../src/game/save';

const T0 = new Date(2026, 11, 1, 10, 0, 0).getTime(); // 1 December, 10:00 local time
const rand = () => 0.3;

function ready() {
  const s = newGame(T0);
  s.profile.grade = 3;
  s.questIndex = DAILY_FROM_QUEST;
  return s;
}

describe('daily tasks', () => {
  it('come from the fifth quest, one garden task and two school ones, new each day', () => {
    const s = newGame(T0);
    expect(ensureDaily(s, T0, rand)).toBe(false);
    s.questIndex = DAILY_FROM_QUEST;
    expect(ensureDaily(s, T0, rand)).toBe(true);
    expect(ensureDaily(s, T0 + 3600_000, rand)).toBe(false); // same day
    const kinds = s.daily!.tasks.map((t) => t.kind);
    expect(kinds).toHaveLength(3);
    expect(kinds.filter((k) => k === 'harvest' || k === 'water')).toHaveLength(1);
    expect(s.daily!.day).toBe(dayKey(T0));
    expect(ensureDaily(s, T0 + 24 * 3600_000, rand)).toBe(true);
    expect(s.daily!.tasks.every((t) => t.have === 0)).toBe(true);
    // Nothing school-like is open yet: garden tasks fill the list.
    expect(makeDailyTasks(rand, { fair: false, sign: false, quiz: false }).map((t) => t.kind).sort()).toEqual(['harvest', 'water']);
  });

  it('count what the child does, and the chest opens once all are done', () => {
    const s = ready();
    ensureDaily(s, T0, rand);
    s.daily!.tasks = [
      { kind: 'water', need: 1, have: 0 },
      { kind: 'harvest', need: 1, have: 0 },
      { kind: 'fair', need: 1, have: 0 },
    ];
    expect(claimDailyChest(s, T0).ok).toBe(false);
    plantSeed(s, 0, 'daisy', T0);
    water(s, 0, T0);
    for (let t = 1; t <= 3; t++) {
      water(s, 0, T0 + t * 10_000);
    }
    harvest(s, 0, T0 + 60_000);
    s.fair.queue = 1;
    s.fair.lastAt = T0;
    serveCustomer(s, 'failed', T0 + 60_000); // not solved: does not count
    expect(dailyComplete(s.daily, T0 + 60_000)).toBe(false);
    s.fair.queue = 1;
    serveCustomer(s, 'second', T0 + 60_000);
    expect(dailyComplete(s.daily, T0 + 60_000)).toBe(true);
    const before = s.petals;
    expect(claimDailyChest(s, T0 + 60_000)).toMatchObject({ ok: true, petals: DAILY_CHEST_PETALS });
    expect(s.petals).toBe(before + DAILY_CHEST_PETALS);
    expect(s.stats.sinceGolden).toBe(GOLDEN_PITY); // the next seed is golden
    expect(s.daily!.chests).toBe(1);
    expect(claimDailyChest(s, T0 + 60_000).ok).toBe(false); // once a day
    // Yesterday's tasks do not count today.
    const tomorrow = T0 + 24 * 3600_000;
    plantSeed(s, 1, 'daisy', tomorrow);
    water(s, 1, tomorrow);
    expect(s.daily!.tasks[0].have).toBe(1);
  });
});

describe('night rain and magic water', () => {
  it('after an hour away every planted bed is ready; a short break changes nothing', () => {
    const s = ready();
    plantSeed(s, 0, 'daisy', T0);
    plantSeed(s, 1, 'daisy', T0);
    water(s, 1, T0);
    expect(nightRain(s, T0, T0 + NIGHT_RAIN_AFTER_MS - 1000)).toEqual([]);
    const changes = nightRain(s, T0, T0 + NIGHT_RAIN_AFTER_MS);
    expect(changes.map((c) => c.plot)).toEqual([0, 1]);
    expect(plotStatus(s, 0, T0 + NIGHT_RAIN_AFTER_MS)).toBe('ready');
    expect(nightRain(s, 0, T0)).toEqual([]); // never seen before: no rain
  });

  it('a right sign finishes the bed’s stage, a wrong one takes nothing', () => {
    const s = ready();
    plantSeed(s, 0, 'daisy', T0);
    const w = WORDS[0];
    s.plots[0].sign = { id: w.id, solved: false };
    const r = answerSign(s, 0, viewWord(w).answer, T0);
    expect(r).toMatchObject({ ok: true, correct: true, magic: true });
    expect(s.plots[0].stage).toBe(1);
    plantSeed(s, 1, 'daisy', T0);
    s.plots[1].sign = { id: w.id, solved: false };
    const wrong = w.options.find((o) => o !== viewWord(w).answer)!;
    expect(answerSign(s, 1, wrong, T0)).toMatchObject({ ok: true, correct: false, magic: false });
    expect(s.plots[1].stage).toBe(0);
  });

  it('a right answer to Listik waters every bed that waits for water', () => {
    const s = ready();
    plantSeed(s, 0, 'daisy', T0);
    plantSeed(s, 1, 'daisy', T0);
    const q = QUESTIONS[0];
    expect(answerQuiz(s, q.id, q.options[0], T0)).toMatchObject({ correct: true, rained: 2 });
    expect(plotStatus(s, 0, T0)).toBe('growing');
    expect(s.stats.watered).toBe(0); // rain is not the child's watering
  });
});

describe('daily tasks in the save', () => {
  it('survive saving and loading, and nonsense is dropped', () => {
    const s = ready();
    ensureDaily(s, T0, rand);
    s.daily!.tasks[0].have = 1;
    s.seenAt = T0;
    const { state } = parseSave(JSON.stringify(s), T0);
    expect(state.daily).toEqual(s.daily);
    expect(state.seenAt).toBe(T0);
    const bad = { ...s, daily: { day: '<script>', tasks: [{ kind: 'x' }], claimed: 1 } };
    expect(parseSave(JSON.stringify(bad), T0).state.daily).toBeUndefined();
    const big = { ...s, daily: { day: '2026-12-01', tasks: [{ kind: 'quiz', need: 1, have: 99 }, { kind: 'nope' }], claimed: false, chests: -5 } };
    expect(parseSave(JSON.stringify(big), T0).state.daily).toEqual({ day: '2026-12-01', tasks: [{ kind: 'quiz', need: 1, have: 1 }], claimed: false, chests: 0 });
  });
});
