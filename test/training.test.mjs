import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, Workout, comboWindowMs, speechEstimateMs } from '../src/training.js';
import { LEVELS, TECHNIQUES } from '../src/content.js';
import { STRIKE_TYPES } from '../src/strikes.js';
import { addSession, emptyProgress, rankFor, currentStreak } from '../src/progress.js';

const level = { rounds: 2, roundSec: 20, restSec: 5, combos: [['jab', 'direto'], ['teep']] };

// Roda o treino de `from` até `to` em passos de 100 ms, juntando os sinais.
function advance(w, from, to) {
  const out = [];
  for (let t = from; t <= to; t += 100) out.push(...w.tick(t));
  return out;
}

test('plano: aquecimento, rounds e descansos (sem descanso no fim)', () => {
  const plan = buildPlan(level, { warmupSec: 30 });
  assert.deepEqual(plan.map((p) => p.kind), ['aquecimento', 'round', 'descanso', 'round']);
});

test('treino passa pelas fases e termina', () => {
  const w = new Workout(buildPlan(level), { combos: level.combos, random: () => 0 });
  w.start(0);
  const sig = advance(w, 0, 46000);
  const phases = sig.filter((s) => s.type === 'phase').map((s) => s.phase.kind);
  assert.deepEqual(phases, ['descanso', 'round']);
  assert.ok(sig.some((s) => s.type === 'done'));
  assert.ok(w.done);
});

test('combinação completa conta acerto', () => {
  const w = new Workout(buildPlan(level), { combos: [['jab', 'direto']] });
  w.start(0);
  const sig = advance(w, 0, 2100);
  assert.ok(sig.some((s) => s.type === 'callout'));
  assert.equal(w.onStrike({ type: 'jab' }, 2300).type, 'comboStep');
  assert.equal(w.onStrike({ type: 'direto' }, 2600).type, 'comboDone');
  assert.equal(w.stats.comboHits, 1);
});

test('golpe errado não avança a combinação', () => {
  const w = new Workout(buildPlan(level), { combos: [['jab', 'direto']] });
  w.start(0);
  advance(w, 0, 2100);
  assert.equal(w.onStrike({ type: 'teep' }, 2300).type, 'comboWrong');
  assert.equal(w.combo.index, 0);
});

test('combinação não feita a tempo é perdida', () => {
  const w = new Workout(buildPlan(level), { combos: [['jab', 'direto']] });
  w.start(0);
  const sig = advance(w, 0, 2000 + speechEstimateMs(['jab', 'direto']) + comboWindowMs(['jab', 'direto']) + 200);
  assert.ok(sig.some((s) => s.type === 'comboMissed'));
  assert.equal(w.stats.comboHits, 0);
});

test('o tempo da combinação começa quando a voz termina de falar', () => {
  const w = new Workout(buildPlan(level), { combos: [['jab', 'direto']] });
  w.start(0);
  advance(w, 0, 2000);
  const combo = w.combo;
  // A voz demorou 4 s para terminar (atraso do celular + fala).
  advance(w, 2100, 6000);
  assert.equal(w.combo, combo, 'não pode perder a combinação enquanto a voz fala');
  w.armCombo(combo, 6000);
  assert.equal(w.onStrike({ type: 'jab' }, 6000 + comboWindowMs(combo.seq) - 600).type, 'comboStep');
  assert.equal(w.onStrike({ type: 'direto' }, 6000 + comboWindowMs(combo.seq) - 300).type, 'comboDone');
});

test('golpes feitos enquanto a voz ainda fala também valem', () => {
  const w = new Workout(buildPlan(level), { combos: [['jab', 'direto']] });
  w.start(0);
  advance(w, 0, 2000);
  assert.equal(w.onStrike({ type: 'jab' }, 2600).type, 'comboStep');
  assert.equal(w.onStrike({ type: 'direto' }, 3000).type, 'comboDone');
});

test('pausa congela o tempo', () => {
  const w = new Workout(buildPlan(level), { combos: level.combos });
  w.start(0);
  w.pause(5000);
  assert.deepEqual(w.tick(60000), []);
  w.resume(60000);
  assert.equal(w.remainingMs(60000), 15000);
});

test('conteúdo: combinações só usam golpes que o detector conhece', () => {
  for (const l of LEVELS) for (const c of l.combos) for (const s of c) assert.ok(STRIKE_TYPES.includes(s), s);
  for (const s of STRIKE_TYPES) assert.ok(TECHNIQUES.some((t) => t.id === s), `ficha faltando: ${s}`);
});

test('progresso: XP, nível e conquistas', () => {
  const { progress, unlocked } = addSession(emptyProgress(), {
    date: new Date(2026, 10, 1, 10).getTime(),
    strikes: 120,
    counts: { jab: 100, direto: 20 },
  });
  assert.equal(progress.totalStrikes, 120);
  assert.ok(progress.xp > 120);
  assert.deepEqual(unlocked.map((a) => a.id), ['primeiro-treino', '100-golpes']);
  assert.equal(rankFor(0).name, 'Iniciante');
  assert.equal(rankFor(2500).name, 'Guerreira');
});

test('progresso: sequência de dias', () => {
  let p = emptyProgress();
  const day = (d) => new Date(2026, 10, d, 19).getTime();
  for (const d of [1, 2, 2, 3]) p = addSession(p, { date: day(d), strikes: 10 }).progress;
  assert.equal(p.streak.count, 3);
  assert.ok(p.achievements.includes('sequencia-3'));
  assert.equal(currentStreak(p, day(4)), 3);
  assert.equal(currentStreak(p, day(6)), 0);
  p = addSession(p, { date: day(6), strikes: 10 }).progress;
  assert.equal(p.streak.count, 1);
});

// ---------- programa de 4 semanas ----------
import { PROGRAM, PROGRAM_WEEKS, WARMUP, COOLDOWN } from '../src/content.js';
import { planSeconds } from '../src/training.js';
import { nextSession, sessionStatus, learnedUntil, trainedProgramToday } from '../src/program.js';

test('programa: 4 semanas, 3 treinos por semana', () => {
  assert.equal(PROGRAM.length, 12);
  assert.equal(PROGRAM_WEEKS.length, 4);
  for (const w of [1, 2, 3, 4]) assert.equal(PROGRAM.filter((s) => s.week === w).length, 3);
  assert.equal(new Set(PROGRAM.map((s) => s.id)).size, 12);
});

test('programa: só cobra golpes que já foram ensinados', () => {
  for (const s of PROGRAM) {
    const learned = learnedUntil(s.id);
    for (const t of [...s.drill, ...s.combos.flat()]) assert.ok(learned.has(t), `${s.id} usa "${t}" antes de ensinar`);
  }
  // e, no fim, ensina as oito armas
  const all = learnedUntil(PROGRAM.at(-1).id);
  for (const t of STRIKE_TYPES) assert.ok(all.has(t), `o programa não ensina ${t}`);
});

test('programa: duração cresce aos poucos (entre 8 e 20 min)', () => {
  const mins = PROGRAM.map((s) =>
    planSeconds(buildPlan(s, { warmupSec: WARMUP.seconds, cooldownSec: COOLDOWN.seconds, drill: s.drill })) / 60,
  );
  for (const m of mins) assert.ok(m >= 8 && m <= 20, `${m} min`);
  for (let i = 1; i < mins.length; i++) assert.ok(mins[i] >= mins[i - 1], 'não pode ficar mais curto');
});

test('programa: treinos liberados em ordem, feitos podem ser repetidos', () => {
  assert.equal(nextSession([]).id, 'p01');
  assert.equal(sessionStatus('p01', []), 'proximo');
  assert.equal(sessionStatus('p02', []), 'bloqueado');
  assert.equal(sessionStatus('p01', ['p01']), 'feito');
  assert.equal(nextSession(['p01']).id, 'p02');
  assert.equal(nextSession(PROGRAM.map((s) => s.id)), null);
});

test('programa: treino com round técnico e alongamento', () => {
  const s = PROGRAM[0];
  const plan = buildPlan(s, { warmupSec: 90, warmupSteps: ['a'], cooldownSec: 90, cooldownSteps: ['b', 'c'], drill: s.drill });
  assert.deepEqual(plan.map((p) => p.kind), ['aquecimento', 'round', 'descanso', 'round', 'descanso', 'round', 'alongamento']);
  assert.ok(plan[1].technical);
  const w = new Workout(plan, { combos: s.combos });
  w.start(0);
  const sig = advance(w, 0, planSeconds(plan) * 1000 + 200);
  assert.deepEqual(sig.filter((x) => x.type === 'warmupStep').map((x) => x.text), ['a', 'b', 'c']);
  // no round técnico só aparecem os golpes do dia, um de cada vez
  assert.ok(sig.some((x) => x.type === 'callout'));
  assert.ok(sig.some((x) => x.type === 'done'));
  assert.equal(w.stats.roundsDone, 3);
});

test('programa: conclusão marca o treino, a semana 1 e as 4 semanas', () => {
  let p = emptyProgress();
  const week1 = PROGRAM.filter((s) => s.week === 1).map((s) => s.id);
  PROGRAM.forEach((s, i) => {
    p = addSession(p, {
      date: new Date(2026, 10, 1 + i * 2, 19).getTime(),
      strikes: 50,
      completed: true,
      programId: s.id,
      programWeek: s.week,
      programWeekIds: PROGRAM.filter((x) => x.week === s.week).map((x) => x.id),
      programTotal: PROGRAM.length,
    }).progress;
    if (i === 2) assert.ok(p.achievements.includes('programa-semana-1'));
  });
  assert.deepEqual(p.program.done, PROGRAM.map((s) => s.id));
  assert.ok(p.achievements.includes('programa-completo'));
  assert.ok(week1.every((id) => p.program.done.includes(id)));
  assert.ok(trainedProgramToday(p.sessions, new Date(2026, 10, 23, 21).getTime()));
  assert.ok(!trainedProgramToday(p.sessions, new Date(2026, 10, 24, 21).getTime()));
});
