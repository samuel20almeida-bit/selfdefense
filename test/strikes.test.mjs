// Testes do detector com movimentos sintéticos (sem câmera).
// Rodar com: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StrikeDetector, LM, jointAngle } from '../src/strikes.js';

// Coordenadas no estilo do MediaPipe: metros, y para baixo, z negativo em
// direção à câmera. A pessoa está de frente para a câmera.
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

// Posição de guarda: punhos na altura do queixo, de pé.
const GUARD = {
  left: { m: v(0.2, -0.27, -0.15), t: v(0.12, -0.52, -0.22) },
  right: { m: v(-0.2, -0.27, -0.15), t: v(-0.12, -0.52, -0.22) },
};
const STAND = {
  left: { m: v(0.11, 0.45, -0.02), t: v(0.12, 0.88, 0) },
  right: { m: v(-0.11, 0.45, -0.02), t: v(-0.12, 0.88, 0) },
};

// Picos de cada golpe: m = cotovelo/joelho, t = punho/tornozelo.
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

function pose({ arms = {}, legs = {}, offset = v(0, 0, 0) } = {}) {
  const lm = Array.from({ length: 33 }, () => v(0, 0, 0));
  for (const [i, p] of Object.entries(BASE)) lm[i] = p;
  const a = { ...GUARD, ...arms };
  const l = { ...STAND, ...legs };
  [lm[LM.L_ELBOW], lm[LM.L_WRIST]] = [a.left.m, a.left.t];
  [lm[LM.R_ELBOW], lm[LM.R_WRIST]] = [a.right.m, a.right.t];
  [lm[LM.L_KNEE], lm[LM.L_ANKLE]] = [l.left.m, l.left.t];
  [lm[LM.R_KNEE], lm[LM.R_ANKLE]] = [l.right.m, l.right.t];
  return lm.map((p) => v(p.x + offset.x, p.y + offset.y, p.z + offset.z));
}

const limbLerp = (a, b, k) => ({ m: lerpV(a.m, b.m, k), t: lerpV(a.t, b.t, k) });

// Parado, vai ao pico em `outMs`, volta em `backMs`, parado.
function strikeFrames(kind, side, from, peak, { outMs = 150, backMs = 200, holdMs = 300 } = {}) {
  const frames = [];
  const push = (limb) => frames.push(pose({ [kind === 'arm' ? 'arms' : 'legs']: { [side]: limb } }));
  for (let t = 0; t < holdMs; t += DT) push(from);
  for (let t = DT; t <= outMs; t += DT) push(limbLerp(from, peak, t / outMs));
  for (let t = DT; t <= backMs; t += DT) push(limbLerp(peak, from, t / backMs));
  for (let t = 0; t < holdMs; t += DT) push(from);
  return frames;
}

function run(frames, options, image) {
  const det = new StrikeDetector(options);
  const events = [];
  frames.forEach((f, i) => events.push(...det.update(f, i * DT, image)));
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
  const ev = run(strikeFrames('arm', 'right', GUARD.right, PEAK.retoDir), { stance: 'canhota' });
  assert.deepEqual(types(ev), ['jab']);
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
  const image = Array.from({ length: 33 }, (_, i) => ({ visibility: i >= 25 ? 0.1 : 0.99 }));
  const frames = strikeFrames('leg', 'right', STAND.right, PEAK.chuteDir, { outMs: 250 });
  assert.equal(run(frames, {}, image).length, 0);
});

test('movimento lento não é golpe', () => {
  const ev = run(strikeFrames('arm', 'left', GUARD.left, PEAK.retoEsq, { outMs: 1500, backMs: 1500 }));
  assert.equal(ev.length, 0);
});

test('mover o corpo inteiro não é golpe', () => {
  const frames = [];
  for (let i = 0; i < 30; i++) frames.push(pose({ offset: v(0, 0, (-0.6 * i) / 6) }));
  assert.equal(run(frames).length, 0);
});

test('dois jabs seguidos contam dois', () => {
  const one = strikeFrames('arm', 'left', GUARD.left, PEAK.retoEsq, { holdMs: 100 });
  assert.deepEqual(types(run([...one, ...one])), ['jab', 'jab']);
});

test('guarda baixa é sinalizada', () => {
  const lowRight = { m: v(-0.2, -0.15, -0.05), t: v(-0.2, 0.05, -0.1) };
  const frames = strikeFrames('arm', 'left', GUARD.left, PEAK.retoEsq).map((f) => {
    f[LM.R_ELBOW] = lowRight.m;
    f[LM.R_WRIST] = lowRight.t;
    return f;
  });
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
