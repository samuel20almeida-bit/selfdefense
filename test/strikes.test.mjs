// Testes do detector com movimentos sintéticos (sem câmera).
// Rodar com: npm test
//
// Os movimentos são montados em 3D (metros, y para baixo, z negativo em
// direção à câmera) e projetados na imagem como uma câmera vendo a pessoa
// a 45°, que é como o app pede para treinar. A calibração principal do
// detector foi feita com vídeo real; estes testes protegem as regras.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StrikeDetector, LM, jointAngle } from '../src/strikes.js';

const FPS = 30;
const DT = 1000 / FPS;
const SIZE = 1000;

const v = (x, y, z) => ({ x, y, z });
const lerpV = (a, b, k) => v(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);

const BASE = {
  [LM.NOSE]: v(0, -0.62, -0.1),
  [LM.L_SHOULDER]: v(0.18, -0.45, 0),
  [LM.R_SHOULDER]: v(-0.18, -0.45, 0),
  [LM.L_HIP]: v(0.1, 0, 0),
  [LM.R_HIP]: v(-0.1, 0, 0),
};

// Guarda: punhos no queixo, cotovelos para baixo; de pé.
const GUARD = {
  left: { m: v(0.2, -0.27, -0.15), t: v(0.12, -0.52, -0.22) },
  right: { m: v(-0.2, -0.27, -0.15), t: v(-0.12, -0.52, -0.22) },
};
const STAND = {
  left: { m: v(0.11, 0.45, -0.02), t: v(0.12, 0.88, 0) },
  right: { m: v(-0.11, 0.45, -0.02), t: v(-0.12, 0.88, 0) },
};

// Picos: m = cotovelo/joelho, t = punho/tornozelo.
const PEAK = {
  retoEsq: { m: v(0.16, -0.47, -0.3), t: v(0.1, -0.5, -0.6) },
  retoDir: { m: v(-0.14, -0.47, -0.3), t: v(-0.05, -0.5, -0.6) },
  ganchoDir: { m: v(-0.28, -0.47, -0.2), t: v(0.15, -0.5, -0.35) },
  uppercutDir: { m: v(-0.16, -0.3, -0.25), t: v(-0.08, -0.75, -0.3) },
  cotoveladaDir: { m: v(0.02, -0.45, -0.3), t: v(-0.12, -0.5, -0.1) },
  joelhadaDir: { m: v(-0.08, -0.1, -0.35), t: v(-0.1, 0.3, -0.2) },
  teepDir: { m: v(-0.1, 0.02, -0.44), t: v(-0.1, 0.05, -0.87) },
  chuteDir: { m: v(0.05, -0.05, -0.38), t: v(0.35, -0.25, -0.45) },
  passoDir: { m: v(-0.11, 0.42, -0.2), t: v(-0.12, 0.8, -0.3) },
};
const UPPERCUT_START = { m: v(-0.2, -0.2, -0.12), t: v(-0.12, -0.3, -0.25) };

// Câmera a 45°, projeção ortográfica simples.
const C = Math.SQRT1_2;
const project = (p) => ({ x: 0.5 + (p.x * C - p.z * C) * 0.5, y: 0.45 + p.y * 0.5 });

function pose({ arms = {}, legs = {}, offset = v(0, 0, 0), vis = {} } = {}) {
  const lm = Array.from({ length: 33 }, () => v(0, 0, 0));
  for (const [i, p] of Object.entries(BASE)) lm[i] = p;
  const a = { ...GUARD, ...arms };
  const l = { ...STAND, ...legs };
  [lm[LM.L_ELBOW], lm[LM.L_WRIST]] = [a.left.m, a.left.t];
  [lm[LM.R_ELBOW], lm[LM.R_WRIST]] = [a.right.m, a.right.t];
  [lm[LM.L_KNEE], lm[LM.L_ANKLE]] = [l.left.m, l.left.t];
  [lm[LM.R_KNEE], lm[LM.R_ANKLE]] = [l.right.m, l.right.t];
  const world = lm.map((p) => v(p.x + offset.x, p.y + offset.y, p.z + offset.z));
  const image = world.map((p, i) => ({ ...project(p), visibility: vis[i] ?? 0.95 }));
  return { image, world, width: SIZE, height: SIZE };
}

const limbLerp = (a, b, k) => ({ m: lerpV(a.m, b.m, k), t: lerpV(a.t, b.t, k) });

// Parado, vai ao pico em `outMs`, volta em `backMs`, parado.
function strikeFrames(kind, side, from, peak, { outMs = 150, backMs = 200, holdMs = 300, vis } = {}) {
  const frames = [];
  const push = (limb) => frames.push(pose({ [kind === 'arm' ? 'arms' : 'legs']: { [side]: limb }, vis }));
  for (let t = 0; t < holdMs; t += DT) push(from);
  for (let t = DT; t <= outMs; t += DT) push(limbLerp(from, peak, t / outMs));
  for (let t = DT; t <= backMs; t += DT) push(limbLerp(peak, from, t / backMs));
  for (let t = 0; t < holdMs + 300; t += DT) push(from);
  return frames;
}

function run(frames, options) {
  const det = new StrikeDetector(options);
  const events = [];
  frames.forEach((f, i) => events.push(...det.update(f, i * DT)));
  return events;
}

const types = (ev) => ev.map((e) => e.type);

test('ângulo da articulação', () => {
  assert.equal(Math.round(jointAngle(v(0, 0, 0), v(1, 0, 0), v(2, 0, 0))), 180);
  assert.equal(Math.round(jointAngle(v(0, 0, 0), v(1, 0, 0), v(1, 1, 0))), 90);
});

test('parado não conta nada', () => {
  assert.deepEqual(run(Array.from({ length: 90 }, () => pose())), []);
});

test('jab com o braço da frente (base ortodoxa)', () => {
  const ev = run(strikeFrames('arm', 'left', GUARD.left, PEAK.retoEsq));
  assert.deepEqual(types(ev), ['jab']);
  assert.equal(ev[0].side, 'left');
  assert.equal(ev[0].limb, 'arm');
  assert.equal(ev[0].guardDown, false);
});

test('direto com o braço de trás', () => {
  assert.deepEqual(types(run(strikeFrames('arm', 'right', GUARD.right, PEAK.retoDir))), ['direto']);
});

test('base canhota inverte jab e direto', () => {
  assert.deepEqual(types(run(strikeFrames('arm', 'right', GUARD.right, PEAK.retoDir), { stance: 'canhota' })), ['jab']);
});

test('gancho', () => {
  assert.deepEqual(types(run(strikeFrames('arm', 'right', GUARD.right, PEAK.ganchoDir))), ['gancho']);
});

test('uppercut', () => {
  assert.deepEqual(types(run(strikeFrames('arm', 'right', UPPERCUT_START, PEAK.uppercutDir))), ['uppercut']);
});

test('cotovelada', () => {
  assert.deepEqual(types(run(strikeFrames('arm', 'right', GUARD.right, PEAK.cotoveladaDir))), ['cotovelada']);
});

test('joelhada', () => {
  const ev = run(strikeFrames('leg', 'right', STAND.right, PEAK.joelhadaDir, { outMs: 200 }));
  assert.deepEqual(types(ev), ['joelhada']);
  assert.equal(ev[0].limb, 'leg');
});

test('teep', () => {
  assert.deepEqual(types(run(strikeFrames('leg', 'right', STAND.right, PEAK.teepDir, { outMs: 250 }))), ['teep']);
});

test('chute circular', () => {
  assert.deepEqual(types(run(strikeFrames('leg', 'right', STAND.right, PEAK.chuteDir, { outMs: 250 }))), ['chute']);
});

test('dar um passo não é golpe', () => {
  assert.equal(run(strikeFrames('leg', 'right', STAND.right, PEAK.passoDir, { outMs: 250 })).length, 0);
});

test('pernas fora do quadro: chutes são ignorados', () => {
  const vis = Object.fromEntries([25, 26, 27, 28].map((i) => [i, 0.1]));
  assert.equal(run(strikeFrames('leg', 'right', STAND.right, PEAK.chuteDir, { outMs: 250, vis })).length, 0);
});

test('braço escondido não conta golpe', () => {
  const vis = { [LM.R_ELBOW]: 0.35, [LM.R_WRIST]: 0.35 };
  assert.equal(run(strikeFrames('arm', 'right', GUARD.right, PEAK.retoDir, { vis })).length, 0);
});

test('braço escondido que "copia" o outro: só conta o braço visível', () => {
  // O MediaPipe às vezes move o braço escondido junto com o golpe do outro.
  const frames = [];
  const seq = (k) => ({ left: limbLerp(GUARD.left, PEAK.retoEsq, k), right: limbLerp(GUARD.right, PEAK.retoDir, k * 0.8) });
  const vis = { [LM.R_ELBOW]: 0.4, [LM.R_WRIST]: 0.4 };
  for (let i = 0; i < 10; i++) frames.push(pose({ vis }));
  for (let i = 1; i <= 5; i++) frames.push(pose({ arms: seq(i / 5), vis }));
  for (let i = 1; i <= 6; i++) frames.push(pose({ arms: seq(1 - i / 6), vis }));
  for (let i = 0; i < 20; i++) frames.push(pose({ vis }));
  const ev = run(frames);
  assert.deepEqual(ev.map((e) => `${e.side} ${e.type}`), ['left jab']);
});

test('dois braços juntos: conta só o movimento mais forte', () => {
  const frames = [];
  const seq = (k) => ({ left: limbLerp(GUARD.left, PEAK.retoEsq, k), right: limbLerp(GUARD.right, PEAK.retoDir, k * 0.75) });
  for (let i = 0; i < 10; i++) frames.push(pose());
  for (let i = 1; i <= 5; i++) frames.push(pose({ arms: seq(i / 5) }));
  for (let i = 1; i <= 6; i++) frames.push(pose({ arms: seq(1 - i / 6) }));
  for (let i = 0; i < 20; i++) frames.push(pose());
  assert.equal(run(frames).length, 1);
});

test('movimento lento não é golpe', () => {
  assert.equal(run(strikeFrames('arm', 'left', GUARD.left, PEAK.retoEsq, { outMs: 1500, backMs: 1500 })).length, 0);
});

test('mover o corpo inteiro não é golpe', () => {
  const frames = [];
  for (let i = 0; i < 40; i++) frames.push(pose({ offset: v(0.4 * Math.sin(i / 3), 0.15 * Math.sin(i / 2), 0) }));
  assert.equal(run(frames).length, 0);
});

test('dois jabs seguidos contam dois', () => {
  const one = strikeFrames('arm', 'left', GUARD.left, PEAK.retoEsq, { holdMs: 100 });
  assert.deepEqual(types(run([...one, ...one])), ['jab', 'jab']);
});

test('guarda baixa é sinalizada', () => {
  const lowRight = { m: v(-0.2, -0.15, -0.05), t: v(-0.2, 0.05, -0.1) };
  const frames = [];
  for (let t = 0; t < 300; t += DT) frames.push(pose({ arms: { right: lowRight } }));
  for (let t = DT; t <= 150; t += DT) frames.push(pose({ arms: { right: lowRight, left: limbLerp(GUARD.left, PEAK.retoEsq, t / 150) } }));
  for (let t = DT; t <= 200; t += DT) frames.push(pose({ arms: { right: lowRight, left: limbLerp(PEAK.retoEsq, GUARD.left, t / 200) } }));
  for (let t = 0; t < 500; t += DT) frames.push(pose({ arms: { right: lowRight } }));
  const ev = run(frames);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].guardDown, true);
});

test('sensibilidade muda o limite', () => {
  const frames = strikeFrames('arm', 'left', GUARD.left, PEAK.retoEsq);
  assert.equal(run(frames).length, 1);
  assert.equal(run(frames, { sensitivity: 0.4 }).length, 0);
  assert.equal(run(frames, { sensitivity: 1.5 }).length, 1);
});
