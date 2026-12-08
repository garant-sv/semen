// Тесты расчёта «Компаса»: node --test kompas/tests
// data.js и logic.js — обычные скрипты страницы, поэтому грузим их в одну песочницу, как в браузере.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const site = path.join(__dirname, '..', 'site');
const ctx = vm.createContext({ btoa, atob, escape, unescape, encodeURIComponent, decodeURIComponent, Date, Math, JSON, console });
for (const f of ['data.js', 'missions.js', 'logic.js']) vm.runInContext(fs.readFileSync(path.join(site, f), 'utf8'), ctx, { filename: f });
const K = new Proxy({}, { get: (_, name) => vm.runInContext(String(name), ctx) });
const plain = (v) => JSON.parse(JSON.stringify(v));

// Прохождение теста с заданным правилом ответов: карточки → пары → уточнения → готовность.
function attempt({ love, like = [], wishTrack = '', wishProg = '', grades = {}, hard = [], why = {}, ms = 3000 }) {
  const steps = [], ans = [];
  for (const [scale] of K.CARDS) { steps.push({ type: 'card', scale }); ans.push(scale === love ? 3 : like.includes(scale) ? 2 : 1); }
  const focus = [love, ...like].slice(0, 3);
  for (let i = 0; i < focus.length; i++) for (let j = i + 1; j < focus.length; j++) {
    steps.push({ type: 'pair', opts: [{ scale: focus[i] }, { scale: focus[j] }] }); ans.push(0);
  }
  steps.push({ type: 'facet', scale: love }); ans.push(1);
  const track = K.SC2TR[love];
  for (const [t] of K.READY) if (t === track) { steps.push({ type: 'ready', track: t }); ans.push(3); }
  const R = K.score(steps, ans, steps.map(() => ms));
  return K.sanAttempt({ name: 'Семён', schoolId: 'msk-548-zilart', grade: 4, date: 1796600000000, grades, fav: ['math'], hard, why,
    wishTrack, wishProg, pct: R.pct, lvl: R.lvl, ready: R.ready, facet: R.facet, focus: R.focus, total: R.total, bad: R.bad }, '');
}
const school = () => K.SCHOOLS['msk-548-zilart'];
const prog = (id) => school().programs.find((p) => p.id === id);

test('шкалы: любимое направление выходит в лидеры', () => {
  const a = attempt({ love: 'tech', like: ['math', 'art'] });
  assert.equal(K.ranked(a.tr)[0].k, 'it');
  assert.equal(a.pct.tech, 100);
  assert.equal(a.bad, false);
  assert.equal(a.ready.it, 6);
  assert.equal(a.ready.art, null, 'готовность вне лидеров не спрашивали');
});

test('слишком быстрые ответы помечаются как ненадёжные', () => {
  assert.equal(attempt({ love: 'tech', like: ['math'], ms: 400 }).bad, true);
});

test('вывод: явный лидер получает программу своей школы', () => {
  const v = K.verdict(attempt({ love: 'tech', like: ['math', 'art'] }), school());
  assert.equal(v.kind, 'go');
  assert.match(v.cls[0].name, /программирования и робототехники/);
});

test('вывод: природа лидирует, но программа только с 7 класса', () => {
  const v = K.verdict(attempt({ love: 'nat', like: ['media', 'lang'] }), school());
  assert.equal(v.kind, 'tie');
  assert.match(v.text, /с 7 класса/);
});

test('вывод: без данных школы классы не называются', () => {
  const a = attempt({ love: 'tech', like: ['math', 'art'] });
  const v = K.verdict(a, null);
  assert.equal(v.cls.length, 0);
  assert.match(v.text, /Программы этой школы пока не добавлены/);
});

test('разбор под цель: тройка по предмету вступительных и чужое желание видны', () => {
  const a = attempt({ love: 'tech', like: ['math', 'art'], wishTrack: 'art', wishProg: 'art', grades: { math: 4, rus: 3 }, hard: ['rus'], why: { rus: 1 } });
  a.wishName = K.wishName(a, school());
  const g = plain(K.gaps(a, prog('it')));
  assert.ok(g.some((x) => x.l === 'bad' && /Русский язык: со слов ребёнка тройка/.test(x.t)));
  assert.ok(g.some((x) => x.l === 'bad' && /Информатика/.test(x.t)), 'нет оценки по информатике, а работа есть');
  assert.ok(g.some((x) => x.l === 'warn' && /выбрал другое/.test(x.t)));
  assert.ok(g.some((x) => /труднее всего: диктанты/.test(x.t)));
});

test('разбор под цель: готовность, которую тест не спрашивал, так и названа', () => {
  const a = attempt({ love: 'tech', like: ['math', 'art'] });
  a.wishName = K.wishName(a, school());
  assert.ok(plain(K.gaps(a, prog('chin'))).some((x) => /тест не спрашивал/.test(x.t)));
});

test('код результата: KP2 восстанавливает попытку и помещается в ссылку', () => {
  const a = attempt({ love: 'tech', like: ['math', 'art'], wishTrack: 'art', wishProg: 'art', grades: { math: 4, rus: 3, inf: 5 }, hard: ['rus', 'eng'], why: { rus: 1, eng: 2 } });
  const code = K.encode(a);
  assert.match(code, /^KP2\.[A-Za-z0-9_-]+$/);
  assert.ok(code.length < 320, 'код длиной ' + code.length);
  const b = K.decode('https://kompas.kvestapp.ru/#r=' + code);
  for (const f of ['name', 'schoolId', 'grade', 'date', 'grades', 'fav', 'hard', 'why', 'facet', 'pct', 'lvl', 'ready', 'focus', 'wishTrack', 'wishProg', 'bad', 'key'])
    assert.deepEqual(plain(b[f]), plain(a[f]), f);
  assert.equal(b.via, 'code');
});

test('код результата: своя школа и перенос строк в коде', () => {
  const a = K.sanAttempt({ name: 'Маша', city: 'Казань', school: 'Лицей № 5', grade: 5, date: 1796600000000, pct: { art: 80, lang: 10, math: 20, tech: 30, nat: 40, media: 50 } }, '');
  const code = K.encode(a);
  const b = K.decode(code.slice(0, 30) + '\n ' + code.slice(30));
  assert.equal(b.city, 'Казань');
  assert.equal(b.school, 'Лицей № 5');
  assert.equal(b.key, a.key);
});

test('код результата: прежний формат KP1 читается, мусор отклоняется', () => {
  const old = { v: 1, name: 'Семён', schoolId: 'msk-548-zilart', grade: 4, date: 1796600000123, grades: { math: 5 }, fav: 'math', hard: 'rus',
    wishTrack: 'it', wishProg: 'it', pct: { art: 10, lang: 20, math: 70, tech: 90, nat: 30, media: 40 }, ready: { art: 2, lang: 2, math: 4, it: 6 }, total: 200000, bad: false };
  const code = 'KP1.' + Buffer.from(JSON.stringify(old)).toString('base64url');
  const b = K.decode(code);
  assert.equal(b.name, 'Семён');
  assert.deepEqual(plain(b.fav), ['math']);
  assert.equal(b.ready.it, 6);
  assert.equal(K.decode('KP2.xxxx'), null);
  assert.equal(K.decode('привет'), null);
  assert.equal(K.decode('KP2.' + Buffer.from('[2]').toString('base64url')), null);
});

test('чужие данные в попытке обрезаются и приводятся к допустимым значениям', () => {
  const a = K.sanAttempt({ name: 'x'.repeat(500), grade: 99, date: -5, pct: { art: 1e9, tech: 'много' }, ready: { it: 77 }, fav: ['math', 'взлом', 'rus', 'eng', 'art'], wishTrack: '__proto__' }, '');
  assert.equal(a.name.length, 40);
  assert.equal(a.grade, 11);
  assert.equal(a.pct.art, 100);
  assert.equal(a.pct.tech, 0);
  assert.equal(a.ready.it, 6);
  assert.deepEqual(plain(a.fav), ['math', 'rus', 'eng']);
  assert.equal(a.wishTrack, '');
});

test('данные школы: только известные направления и ссылки https', () => {
  const s = K.sanSchool({ name: 'Школа', city: 'Город', source: 'javascript:alert(1)', programs: [
    { id: 'a', from: 5, track: 'math', title: 'Математика', exams: ['math', 'взлом'], pres: 'http://example.com/x.pdf' },
    { id: 'b', from: 5, track: 'нет такого', title: 'Лишняя' }], resources: [{ t: 'Сайт', u: 'https://example.com' }, { t: 'Плохая', u: 'ftp://x' }] }, 'id1');
  assert.equal(s.source, '');
  assert.equal(s.programs.length, 1);
  assert.deepEqual(plain(s.programs[0].exams), ['math']);
  assert.equal(s.programs[0].pres, '');
  assert.equal(s.resources[1].u, '');
});

test('в анкете школы 548 четыре программы 5 класса и у каждой есть испытания', () => {
  const cur = K.curProgs(school(), 4);
  assert.deepEqual(plain(cur.map((p) => p.id)), ['art', 'chin', 'math', 'it']);
  for (const p of cur) assert.ok(p.exams.length >= 3 && p.examsText && /^https:/.test(p.pres));
});

// Ссылка Семёна от 08.12.2026 (версия 0.1.0): «Задачи и логика» в выбор из двух не попали.
const SEMYON = 'KP2.WzIsItCh0LXQvNGR0L0iLCJtc2stNTQ4LXppbGFydCIsNCwxNzk2NzQyNDIyLCIwMDQ1NTUiLCIzNDUiLCIxMDIiLCIxMC0iLCItLS0wLTAiLFs1OCwzMyw0Miw4MywzOCw3MV0sWzkyLDY3LDgzLDkyLDc1LDkyXSwiLS0tNS01IiwtMSwiIiwzMzEsMCwiMTAwMTAxIl0';

test('несравненные направления не делятся пополам: 83% по карточкам не превращается в 42%', () => {
  const a = K.decode(SEMYON);
  assert.deepEqual(plain(a.focus), ['art', 'tech', 'media']);
  assert.equal(a.pct.tech, 83);
  assert.equal(a.pct.math, 52, 'было 42 = 83 / 2');
  for (const k of ['lang', 'math', 'nat']) assert.ok(a.pct[k] <= a.pct.art, k + ' не выше самого слабого из сравненных');
  assert.ok(a.pct.lang < a.pct.nat && a.pct.nat < a.pct.math, 'порядок по карточкам сохраняется');
  assert.equal(a.tr.it, 74);
  assert.deepEqual(plain(a.slow), []);
  assert.deepEqual(plain(a.pace), {});
  const g = plain(K.gaps(a, prog('math')));
  assert.ok(!g.some((x) => /сейчас низкий/.test(x.t)));
});

test('трудные выборы и темп: записываются, переживают ссылку и попадают в сводку', () => {
  const steps = [], ans = [], times = [];
  for (const [scale] of K.CARDS) { steps.push({ type: 'card', scale }); ans.push(scale === 'tech' ? 3 : 2); times.push(3000); }
  const F = ['tech', 'media', 'art', 'math'];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    steps.push({ type: 'pair', opts: [{ scale: F[i] }, { scale: F[j] }] }); ans.push(0);
    times.push(F[i] === 'tech' && F[j] === 'media' ? 14000 : 4000);
  }
  const R = K.score(steps, ans, times);
  assert.deepEqual(plain(R.slow), [['tech', 'media']]);
  assert.deepEqual(plain(R.pace), { card: 30, pair: 40, ready: 0 });
  for (const k of ['lang', 'nat']) assert.ok(R.pct[k] <= Math.min(...F.map((f) => R.pct[f])));
  const a = K.sanAttempt({ name: 'Семён', schoolId: 'msk-548-zilart', grade: 4, date: 1796600000000, pct: R.pct, lvl: R.lvl, focus: R.focus, slow: R.slow, pace: R.pace, ready: R.ready, total: R.total }, '');
  const code = K.encode(a);
  assert.ok(code.length < 340, 'код длиной ' + code.length);
  const b = K.decode(code);
  assert.deepEqual(plain(b.slow), [['tech', 'media']]);
  assert.deepEqual(plain(b.pace), plain(a.pace));
  assert.deepEqual(plain(b.pct), plain(a.pct));
  assert.match(K.paceText(b), /«Техника и программы» или «Видео, сцена, истории»/);
});

// ---------- неделя проб ----------
function solvable(L) {
  // перебор всех программ длиной до L.max (для уровней с повтором) или поиск пути (без повтора)
  const C = ['U', 'D', 'L', 'R'];
  if (!L.rep) {
    const seen = new Set([L.start.join()]), q = [[L.start, 0]];
    while (q.length) {
      const [[x, y], d] = q.shift();
      if (x === L.goal[0] && y === L.goal[1]) return d <= L.max;
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = x + dx, ny = y + dy, k = nx + ',' + ny;
        if (nx < 0 || ny < 0 || nx >= L.w || ny >= L.h || L.walls.includes(k) || seen.has(k)) continue;
        seen.add(k); q.push([[nx, ny], d + 1]);
      }
    }
    return false;
  }
  const go = (p) => { if (p.length && K.robotRun(L, p).ok) return true; if (p.length >= L.max) return false; return C.some((c) => go(p.concat(c))); };
  return go([]);
}

test('миссии: у каждого направления по две, ответы в пределах вариантов, все уровни робота проходимы', () => {
  for (const k of K.KEYS) assert.equal(K.MIS_BY_SC[k].length, 2, k);
  for (const m of K.MISSIONS) {
    for (const t of [...(m.tasks || []), ...(m.extra || []).filter((x) => x.q), ...(m.guess ? [m.guess] : [])])
      assert.ok(t.a === -1 || (t.a >= 0 && t.a < t.opts.length), m.id + ': ' + t.q);
    if (m.kind === 'robot') for (const L of [...m.levels, ...m.extra]) {
      assert.ok(!L.walls.includes(L.start.join()) && !L.walls.includes(L.goal.join()), m.id);
      assert.ok(solvable(L), m.id + ': уровень ' + JSON.stringify(L.start) + '→' + JSON.stringify(L.goal));
    }
  }
  // уровень с повтором нельзя пройти «в лоб»: без повтора путь длиннее, чем разрешено команд
  const L = K.MISSIONS.find((m) => m.id === 'it2').levels[2];
  assert.ok(!solvable({ ...L, rep: 0 }));
  assert.equal(K.robotRun(L, ['D', 'R']).ok, true);
  assert.equal(K.robotRun(L, ['R', 'D']).crash, true);
});

test('неделя проб: две миссии лидерам, две загадочные из несравненных, одна миссия в день', () => {
  const a = K.decode(SEMYON);
  a.week = K.weekPlan(a, () => 0);
  assert.deepEqual(plain(a.week.plan.map((id) => K.MISSIONS[K.MIS_IDX[id]].sc)), ['tech', 'media', 'math', 'tech', 'nat', 'media']);
  assert.deepEqual(plain(a.week.plan), ['it1', 'media1', 'math1', 'it2', 'nat1', 'media2']);
  const day = 864e5;
  assert.deepEqual(plain(K.weekNext(a, a.date + 60000)), { i: 0, open: true });
  a.week.res[0] = K.sanRes({ d: 0, ok: 4, n: 4, s: 300, lk: 2, xa: 1, x: 2, xn: 2, t: 6 });
  assert.deepEqual(plain(K.weekNext(a, a.date + 60000)), { i: 1, open: false }, 'вторая миссия в тот же день закрыта');
  assert.deepEqual(plain(K.weekNext(a, a.date + 60000, true)), { i: 1, open: true }, '?fast=1');
  assert.deepEqual(plain(K.weekNext(a, a.date + day)), { i: 1, open: true });
});

test('неделя проб: результаты едут в ссылке, отчёт различает «нравится, но трудно» и скрытый интерес', () => {
  const a = K.decode(SEMYON);
  a.week = K.weekPlan(a, () => 0);
  const R = (o) => K.sanRes({ s: 400, xa: 0, x: 0, xn: 0, t: 0, sk: 0, ...o });
  a.week.res = [R({ d: 0, ok: 4, n: 4, lk: 2, xa: 1, x: 1, xn: 2 }), R({ d: 1, ok: 1, n: 2, lk: 2 }), R({ d: 2, ok: 4, n: 4, lk: 2 }),
    R({ d: 3, ok: 4, n: 4, lk: 1 }), R({ d: 5, ok: 0, n: 0, lk: -1, sk: 1 }), R({ d: 6, ok: 1, n: 2, lk: 2 })];
  a.week.re = { w: { tech: 3, media: 1, math: 2, nat: 0 }, fav: 'it1', d: 7 };
  a.week = K.sanWeek(a.week);
  const code = K.encode(a);
  assert.ok(code.length < 700, 'код длиной ' + code.length);
  const b = K.decode(code);
  assert.deepEqual(plain(b.week), plain(a.week));
  assert.ok(K.weekProgress(b) === 8);
  const rep = plain(K.weekReport(b));
  assert.match(rep.find((o) => o.sc === 'tech').t, /подтвердился делом/);
  assert.match(rep.find((o) => o.sc === 'math').t, /скрытый интерес/);
  assert.match(rep.find((o) => o.sc === 'nat').t, /пропустил/);
  assert.match(rep.find((o) => o.sc === 'media').t, /нравится, но пока трудно/);
  assert.match(K.weekRecheck(b), /Лидер теста подтвердился.*«Робот-курьер»/);
  // попытка без недели: старые ссылки читаются как раньше
  assert.equal(K.decode(SEMYON).week, null);
});
