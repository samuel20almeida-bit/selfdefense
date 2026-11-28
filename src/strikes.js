// Detector de golpes de Muay Thai a partir dos pontos do corpo (MediaPipe Pose).
//
// Entrada: os "world landmarks" do MediaPipe (33 pontos em metros, centrados
// no quadril). Em 3D, a extensão do membro e os ângulos das articulações não
// dependem de onde a câmera está.
//
// Cada membro (2 braços e 2 pernas) tem uma máquina de estados própria:
//   guarda -> (acelera) -> golpe -> (para ou começa a voltar)
//          -> classifica e conta -> recuperação -> guarda
//
// Braços são medidos em relação ao ombro e pernas em relação ao quadril do
// mesmo lado. Assim, andar ou balançar o corpo não vira golpe.

export const LM = {
  NOSE: 0,
  L_SHOULDER: 11,
  R_SHOULDER: 12,
  L_ELBOW: 13,
  R_ELBOW: 14,
  L_WRIST: 15,
  R_WRIST: 16,
  L_HIP: 23,
  R_HIP: 24,
  L_KNEE: 25,
  R_KNEE: 26,
  L_ANKLE: 27,
  R_ANKLE: 28,
};

export const STRIKES = {
  jab: { name: 'Jab', limb: 'arm' },
  direto: { name: 'Direto', limb: 'arm' },
  gancho: { name: 'Gancho', limb: 'arm' },
  uppercut: { name: 'Uppercut', limb: 'arm' },
  cotovelada: { name: 'Cotovelada', limb: 'arm' },
  joelhada: { name: 'Joelhada', limb: 'leg' },
  teep: { name: 'Teep', limb: 'leg' },
  chute: { name: 'Chute circular', limb: 'leg' },
};
export const STRIKE_TYPES = Object.keys(STRIKES);

export const DEFAULTS = {
  stance: 'ortodoxa', // 'ortodoxa' (lado esquerdo na frente) ou 'canhota'
  sensitivity: 1, // > 1 deixa mais sensível, < 1 menos
  smoothing: 0.55, // suavização exponencial (0 = nenhuma, perto de 1 = muita)
  arm: {
    startSpeed: 1.1, // m/s, relativo ao ombro
    endSpeed: 0.45,
    minDisplacement: 0.3, // em larguras de ombro
    minDurationMs: 40,
    maxDurationMs: 700,
    recoverMs: 650,
  },
  leg: {
    startSpeed: 1.4, // m/s, relativo ao quadril
    endSpeed: 0.5,
    minDisplacement: 0.45,
    minLift: 0.4, // joelho ou tornozelo precisa subir isso (larguras de ombro)
    minDurationMs: 60,
    maxDurationMs: 900,
    recoverMs: 900,
  },
  elbowMaxAngle: 65, // cotovelada: braço bem dobrado...
  elbowMaxExtension: 0.45, // ...e punho perto do ombro
  hookMaxAngle: 135, // acima disso o braço está esticado demais para gancho
  kneeMaxAngle: 110, // joelhada: perna dobrada no pico
};

// ---------- vetores 3D ----------
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a) => Math.sqrt(dot(a, a));
const norm = (a) => scale(a, 1 / (len(a) || 1));
const mid = (a, b) => scale(add(a, b), 0.5);
const lerp = (a, b, k) => add(a, scale(sub(b, a), k));

export function jointAngle(a, joint, b) {
  const u = sub(a, joint);
  const v = sub(b, joint);
  const c = dot(u, v) / (len(u) * len(v) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}

// Eixos do tronco: "across" vai do ombro esquerdo para o direito da pessoa,
// "up" vai do quadril para os ombros; o resto é "para a frente".
export function torsoFrame(lm) {
  const ls = lm[LM.L_SHOULDER];
  const rs = lm[LM.R_SHOULDER];
  const midS = mid(ls, rs);
  const midH = mid(lm[LM.L_HIP], lm[LM.R_HIP]);
  const across = norm(sub(rs, ls));
  let up = sub(midS, midH);
  up = norm(sub(up, scale(across, dot(up, across))));
  return { across, up, midShoulder: midS, shoulderWidth: len(sub(rs, ls)) || 0.35 };
}

// Decompõe um deslocamento nos eixos do tronco. "inward" é positivo em
// direção à linha do meio do corpo.
function components(d, frame, side) {
  const inward = dot(d, frame.across) * (side === 'left' ? 1 : -1);
  const up = dot(d, frame.up);
  const total = len(d);
  const forward = Math.sqrt(Math.max(0, total * total - inward * inward - up * up));
  return { forward, inward, up, total };
}

export function classifyArm({ side, tipD, peakAngle, peakExt, frame, stance, o = DEFAULTS }) {
  const sw = frame.shoulderWidth;
  const c = components(tipD, frame, side);
  if (peakAngle < o.elbowMaxAngle && peakExt < o.elbowMaxExtension) return { type: 'cotovelada', c };
  if (c.up > 0.25 * sw && c.up >= 0.9 * Math.max(c.forward, Math.abs(c.inward))) return { type: 'uppercut', c };
  if (c.inward > 0.8 * c.forward && peakAngle < o.hookMaxAngle) return { type: 'gancho', c };
  const lead = stance === 'canhota' ? 'right' : 'left';
  return { type: side === lead ? 'jab' : 'direto', c };
}

export function classifyLeg({ side, tipD, peakAngle, frame, o = DEFAULTS }) {
  const c = components(tipD, frame, side);
  if (peakAngle < o.kneeMaxAngle) return { type: 'joelhada', c };
  // Perna esticada: o chute circular varre de lado, o teep empurra para a frente.
  if (Math.abs(c.inward) > 0.7 * c.forward) return { type: 'chute', c };
  return { type: 'teep', c };
}

const LIMBS = [
  { kind: 'arm', side: 'left', ids: [LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST] },
  { kind: 'arm', side: 'right', ids: [LM.R_SHOULDER, LM.R_ELBOW, LM.R_WRIST] },
  { kind: 'leg', side: 'left', ids: [LM.L_HIP, LM.L_KNEE, LM.L_ANKLE] },
  { kind: 'leg', side: 'right', ids: [LM.R_HIP, LM.R_KNEE, LM.R_ANKLE] },
];

const limbKey = (l) => `${l.kind}-${l.side}`;

export class StrikeDetector {
  constructor(options = {}) {
    this.options = {
      ...DEFAULTS,
      ...options,
      arm: { ...DEFAULTS.arm, ...options.arm },
      leg: { ...DEFAULTS.leg, ...options.leg },
    };
    this.reset();
  }

  setOptions(options) {
    Object.assign(this.options, options);
  }

  reset() {
    this.limbs = Object.fromEntries(LIMBS.map((l) => [limbKey(l), { ...l, state: 'guarda', prev: null, smooth: null }]));
    this.live = {};
    this.legsVisible = true;
  }

  // world: 33 pontos {x, y, z} em metros; t: tempo em ms; image (opcional):
  // os pontos normalizados da imagem, usados só para saber se as pernas
  // aparecem no quadro.
  update(world, t, image) {
    if (!world || world.length < 29) return [];
    const frame = torsoFrame(world);
    const vis = (i) => (image?.[i]?.visibility ?? 1) >= 0.5;
    this.legsVisible = [LM.L_KNEE, LM.R_KNEE, LM.L_ANKLE, LM.R_ANKLE].every(vis);
    const events = [];
    for (const limb of Object.values(this.limbs)) {
      if (limb.kind === 'leg' && !this.legsVisible) {
        limb.state = 'guarda';
        limb.prev = null;
        limb.smooth = null;
        this.live[limbKey(limb)] = null;
        continue;
      }
      const ev = this._updateLimb(limb, world, frame, t);
      if (ev) events.push(ev);
    }
    return events;
  }

  _updateLimb(limb, world, frame, t) {
    const o = this.options;
    const p = o[limb.kind];
    const [ri, mi, ti] = limb.ids;
    const raw = { r: world[ri], m: world[mi], t: world[ti] };

    // Suavização para reduzir o tremor do modelo de pose.
    const k = 1 - o.smoothing;
    limb.smooth = limb.smooth
      ? { r: lerp(limb.smooth.r, raw.r, k), m: lerp(limb.smooth.m, raw.m, k), t: lerp(limb.smooth.t, raw.t, k) }
      : { ...raw };
    const { r, m, t: tip } = limb.smooth;
    const relTip = sub(tip, r);
    const relMid = sub(m, r);
    const limbLen = len(sub(r, m)) + len(sub(m, tip)) || 1;
    const ext = len(relTip) / limbLen;
    const angle = jointAngle(r, m, tip);

    const prev = limb.prev;
    limb.prev = { t, relTip, relMid };
    if (!prev || t <= prev.t) return null;
    const dt = (t - prev.t) / 1000;
    if (dt > 0.25) {
      limb.state = 'guarda'; // buraco grande entre quadros: recomeça
      return null;
    }
    const speed = Math.max(len(sub(relTip, prev.relTip)), len(sub(relMid, prev.relMid))) / dt;
    const s = o.sensitivity;
    const sw = frame.shoulderWidth;
    this.live[limbKey(limb)] = { speed, ext, angle, state: limb.state };

    if (limb.state === 'guarda') {
      if (speed > p.startSpeed / s) {
        limb.state = 'golpe';
        limb.start = { t: prev.t, relTip: prev.relTip, relMid: prev.relMid, frame };
        limb.peak = { t, relTip, relMid, disp: 0, angle, ext };
        limb.maxSpeed = speed;
      }
      return null;
    }

    const start = limb.start;
    const disp = Math.max(len(sub(relTip, start.relTip)), len(sub(relMid, start.relMid)));

    if (limb.state === 'golpe') {
      limb.maxSpeed = Math.max(limb.maxSpeed, speed);
      if (disp >= limb.peak.disp) limb.peak = { t, relTip, relMid, disp, angle, ext };
      const duration = t - start.t;
      const turningBack = disp < limb.peak.disp * 0.85;
      const stopped = speed < p.endSpeed / s;
      if (!(turningBack || stopped || duration > p.maxDurationMs)) return null;

      limb.state = 'recuperacao';
      limb.endT = t;
      const peak = limb.peak;
      const strikeMs = peak.t - start.t;
      if (peak.disp < (p.minDisplacement / s) * sw || strikeMs < p.minDurationMs || duration > p.maxDurationMs) {
        return null;
      }
      const tipD = sub(peak.relTip, start.relTip);
      let result;
      if (limb.kind === 'arm') {
        result = classifyArm({
          side: limb.side,
          tipD,
          peakAngle: peak.angle,
          peakExt: peak.ext,
          frame: start.frame,
          stance: o.stance,
          o,
        });
      } else {
        // Pernas: o joelho ou o pé precisa subir; passos e ajustes de base não contam.
        const lift = Math.max(dot(tipD, start.frame.up), dot(sub(peak.relMid, start.relMid), start.frame.up));
        if (lift < (p.minLift / s) * sw) return null;
        result = classifyLeg({ side: limb.side, tipD, peakAngle: peak.angle, frame: start.frame, o });
      }
      return {
        type: result.type,
        name: STRIKES[result.type].name,
        limb: limb.kind,
        side: limb.side,
        t: peak.t,
        durationMs: Math.round(strikeMs),
        speed: limb.maxSpeed,
        reach: peak.disp / sw,
        angle: Math.round(peak.angle),
        guardDown: this._guardDown(limb, world, frame),
        components: result.c,
      };
    }

    // recuperação: espera o membro voltar e desacelerar, para a volta não
    // ser contada como outro golpe.
    const back = disp < limb.peak.disp * 0.5;
    if ((back && speed < (p.endSpeed / s) * 1.5) || t - limb.endT > p.recoverMs) limb.state = 'guarda';
    return null;
  }

  // Guarda baixa: num golpe de braço, a outra mão deveria proteger o rosto;
  // num golpe de perna, pelo menos uma das mãos.
  _guardDown(limb, world, frame) {
    const low = (i) => dot(sub(world[i], frame.midShoulder), frame.up) < -0.35 * frame.shoulderWidth;
    if (limb.kind === 'arm') return low(limb.side === 'left' ? LM.R_WRIST : LM.L_WRIST);
    return low(LM.L_WRIST) && low(LM.R_WRIST);
  }
}
