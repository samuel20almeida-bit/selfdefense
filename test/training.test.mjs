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
