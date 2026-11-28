// Testes do detector com movimentos sintéticos (sem câmera).
// Rodar com: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PunchDetector, LM, elbowAngle } from '../src/punch.js';

// Coordenadas no estilo do MediaPipe (metros, y para baixo, z negativo = em
// direção à câmera). A pessoa está de frente para a câmera.
const FPS = 30;
const DT = 1000 / FPS;

const v = (x, y, z) => ({ x, y, z });
const lerpV = (a, b, k) => v(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);

const BASE = {
  [LM.NOSE]: v(0, -0.62, -0.1),
  [LM.L_SHOULDER]: v(0.18, -0.45, 0),
  [LM.R_SHOULDER]: v(-0.18, -0.45, 0),
  [LM.L_HIP]: v(0.1, 0, 0),
  [LM.R_HIP]: v(-0.1, 0, 0),
};

// Guarda: punhos na altura do queixo, cotovelos para baixo.
const GUARD = {
  left: { e: v(0.2, -0.27, -0.15), w: v(0.12, -0.52, -0.22) },
  right: { e: v(-0.2, -0.27, -0.15), w: v(-0.12, -0.52, -0.22) },
};

// Posições de pico de cada golpe (braço, cotovelo, punho).
const PEAK = {
  retoEsq: { e: v(0.16, -0.47, -0.3), w: v(0.1, -0.5, -0.6) },
  retoDir: { e: v(-0.14, -0.47, -0.3), w: v(-0.05, -0.5, -0.6) },
  ganchoDir: { e: v(-0.28, -0.47, -0.2), w: v(0.15, -0.5, -0.35) }, // arco lateral, cotovelo dobrado
  uppercutDir: { e: v(-0.16, -0.3, -0.25), w: v(-0.08, -0.75, -0.3) }, // de baixo para cima
};
const UPPERCUT_START = { e: v(-0.2, -0.2, -0.12), w: v(-0.12, -0.3, -0.25) };

function pose(left, right, offset = v(0, 0, 0)) {
  const lm = Array.from({ length: 33 }, () => v(0, 0, 0));
  for (const [i, p] of Object.entries(BASE)) lm[i] = p;
  lm[LM.L_ELBOW] = left.e;
  lm[LM.L_WRIST] = left.w;
  lm[LM.R_ELBOW] = right.e;
  lm[LM.R_WRIST] = right.w;
  return lm.map((p) => v(p.x + offset.x, p.y + offset.y, p.z + offset.z));
}

const armLerp = (a, b, k) => ({ e: lerpV(a.e, b.e, k), w: lerpV(a.w, b.w, k) });

// Sequência: parado, vai ao pico em `outMs`, volta em `backMs`, parado.
function punchFrames(side, from, peak, { outMs = 150, backMs = 200, holdMs = 300 } = {}) {
  const frames = [];
  const push = (arm) =>
    frames.push(side === 'left' ? pose(arm, GUARD.right) : pose(GUARD.left, arm));
  for (let t = 0; t < holdMs; t += DT) push(from);
  for (let t = DT; t <= outMs; t += DT) push(armLerp(from, peak, t / outMs));
  for (let t = DT; t <= backMs; t += DT) push(armLerp(peak, from, t / backMs));
  for (let t = 0; t < holdMs; t += DT) push(from);
  return frames;
}

function run(frames, options) {
  const det = new PunchDetector(options);
  const events = [];
  frames.forEach((f, i) => events.push(...det.update(f, i * DT)));
  return events;
}

test('ângulo do cotovelo', () => {
  assert.equal(Math.round(elbowAngle(v(0, 0, 0), v(1, 0, 0), v(2, 0, 0))), 180);
  assert.equal(Math.round(elbowAngle(v(0, 0, 0), v(1, 0, 0), v(1, 1, 0))), 90);
});

test('parado não conta nada', () => {
  const frames = Array.from({ length: 90 }, () => pose(GUARD.left, GUARD.right));
  assert.deepEqual(run(frames), []);
});

test('jab com a mão da frente (base ortodoxa)', () => {
  const ev = run(punchFrames('left', GUARD.left, PEAK.retoEsq));
  assert.equal(ev.length, 1);
  assert.equal(ev[0].type, 'jab');
  assert.equal(ev[0].hand, 'left');
  assert.equal(ev[0].guardDown, false);
});

test('direto com a mão de trás', () => {
  const ev = run(punchFrames('right', GUARD.right, PEAK.retoDir));
  assert.equal(ev.length, 1);
  assert.equal(ev[0].type, 'direto');
});

test('base canhota inverte jab e direto', () => {
  const ev = run(punchFrames('right', GUARD.right, PEAK.retoDir), { stance: 'canhota' });
  assert.equal(ev[0].type, 'jab');
});

test('gancho', () => {
  const ev = run(punchFrames('right', GUARD.right, PEAK.ganchoDir));
  assert.equal(ev.length, 1);
  assert.equal(ev[0].type, 'gancho');
});

test('uppercut', () => {
  const ev = run(punchFrames('right', UPPERCUT_START, PEAK.uppercutDir));
  assert.equal(ev.length, 1);
  assert.equal(ev[0].type, 'uppercut');
});

test('movimento lento do braço não é golpe', () => {
  const ev = run(punchFrames('left', GUARD.left, PEAK.retoEsq, { outMs: 1500, backMs: 1500 }));
  assert.equal(ev.length, 0);
});

test('mover o corpo inteiro não é golpe', () => {
  const frames = [];
  for (let i = 0; i < 30; i++) frames.push(pose(GUARD.left, GUARD.right, v(0, 0, (-0.6 * i) / 6)));
  assert.equal(run(frames).length, 0);
});

test('dois jabs seguidos contam dois', () => {
  const one = punchFrames('left', GUARD.left, PEAK.retoEsq, { holdMs: 100 });
  const ev = run([...one, ...one]);
  assert.equal(ev.length, 2);
  assert.ok(ev.every((e) => e.type === 'jab'));
});

test('guarda baixa é sinalizada', () => {
  const lowRight = { e: v(-0.2, -0.15, -0.05), w: v(-0.2, 0.05, -0.1) };
  const frames = punchFrames('left', GUARD.left, PEAK.retoEsq).map((f) => {
    f[LM.R_ELBOW] = lowRight.e;
    f[LM.R_WRIST] = lowRight.w;
    return f;
  });
  const ev = run(frames);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].guardDown, true);
});

test('sensibilidade baixa ignora golpes mais fracos', () => {
  const frames = punchFrames('left', GUARD.left, PEAK.retoEsq);
  assert.equal(run(frames).length, 1);
  assert.equal(run(frames, { sensitivity: 0.4 }).length, 0);
  assert.equal(run(frames, { sensitivity: 1.5 }).length, 1);
});
