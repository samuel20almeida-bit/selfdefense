// Detector de golpes a partir dos pontos do corpo (MediaPipe Pose).
//
// Entrada: os "world landmarks" do MediaPipe (33 pontos em metros, centrados no
// quadril). Usar coordenadas 3D deixa a extensão do braço e o ângulo do
// cotovelo independentes de onde a câmera está.
//
// Ideia geral, por braço:
//   guarda -> (punho acelera) -> golpe -> (punho para ou começa a voltar)
//          -> classifica e conta -> recuperação -> guarda
//
// Tudo é medido em relação ao ombro do mesmo lado, para que andar ou
// balançar o corpo não seja confundido com um golpe.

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
};

export const PUNCH_NAMES = {
  jab: 'Jab',
  direto: 'Direto',
  gancho: 'Gancho',
  uppercut: 'Uppercut',
};

export const DEFAULTS = {
  stance: 'ortodoxa', // 'ortodoxa' (mão esquerda na frente) ou 'canhota'
  sensitivity: 1, // > 1 deixa mais sensível, < 1 menos
  startSpeed: 1.1, // m/s (velocidade do punho relativa ao ombro) para iniciar um golpe
  endSpeed: 0.45, // m/s abaixo disso o golpe terminou
  minDisplacement: 0.3, // deslocamento mínimo do punho, em larguras de ombro
  minDurationMs: 40,
  maxDurationMs: 700,
  recoverMs: 650, // tempo máximo esperando o braço voltar
  smoothing: 0.55, // suavização exponencial (0 = nenhuma, perto de 1 = muita)
  hookMaxElbow: 135, // graus: acima disso o braço está esticado demais para gancho
};

// ---------- vetores 3D ----------
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a) => Math.sqrt(dot(a, a));
const norm = (a) => {
  const l = len(a) || 1;
  return scale(a, 1 / l);
};
const mid = (a, b) => scale(add(a, b), 0.5);
const lerp = (a, b, k) => add(a, scale(sub(b, a), k));

export function elbowAngle(shoulder, elbow, wrist) {
  const a = sub(shoulder, elbow);
  const b = sub(wrist, elbow);
  const c = dot(a, b) / ((len(a) * len(b)) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}

// Eixos do tronco: "across" vai do ombro esquerdo para o direito da pessoa,
// "up" vai do quadril para os ombros. O que sobra é a direção "para a frente".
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

// Classifica um golpe pelo deslocamento do punho (do início ao pico) e pelo
// ângulo do cotovelo no pico.
export function classify({ side, displacement, frame, peakElbow, stance }) {
  const sw = frame.shoulderWidth;
  // Para dentro = em direção à linha do meio do corpo.
  const inward = dot(displacement, frame.across) * (side === 'left' ? 1 : -1);
  const up = dot(displacement, frame.up);
  const total = len(displacement);
  const forward = Math.sqrt(Math.max(0, total * total - inward * inward - up * up));

  let type;
  if (up > 0.25 * sw && up >= 0.9 * Math.max(forward, Math.abs(inward))) {
    type = 'uppercut';
  } else if (inward > 0.8 * forward && peakElbow < DEFAULTS.hookMaxElbow) {
    type = 'gancho';
  } else {
    const lead = stance === 'canhota' ? 'right' : 'left';
    type = side === lead ? 'jab' : 'direto';
  }
  return { type, components: { forward, inward, up } };
}

function makeArm(side) {
  return {
    side,
    state: 'guarda',
    prev: null, // { t, rel, ext }
    smooth: null, // { s, e, w }
    start: null,
    peak: null,
    maxSpeed: 0,
    endT: 0,
  };
}

export class PunchDetector {
  constructor(options = {}) {
    this.options = { ...DEFAULTS, ...options };
    this.reset();
  }

  setOptions(options) {
    Object.assign(this.options, options);
  }

  reset() {
    this.arms = { left: makeArm('left'), right: makeArm('right') };
    this.live = { left: null, right: null };
  }

  // world: array de 33 pontos {x, y, z}; t: tempo em milissegundos.
  // Retorna a lista de golpes detectados neste quadro.
  update(world, t) {
    if (!world || world.length < 25) return [];
    const frame = torsoFrame(world);
    const events = [];
    for (const side of ['left', 'right']) {
      const ev = this._updateArm(this.arms[side], world, frame, t);
      if (ev) events.push(ev);
    }
    return events;
  }

  _updateArm(arm, world, frame, t) {
    const o = this.options;
    const ids =
      arm.side === 'left'
        ? [LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST]
        : [LM.R_SHOULDER, LM.R_ELBOW, LM.R_WRIST];
    const raw = { s: world[ids[0]], e: world[ids[1]], w: world[ids[2]] };

    // Suavização para reduzir o tremor do modelo de pose.
    if (!arm.smooth) arm.smooth = { ...raw };
    else {
      const k = 1 - o.smoothing;
      arm.smooth = {
        s: lerp(arm.smooth.s, raw.s, k),
        e: lerp(arm.smooth.e, raw.e, k),
        w: lerp(arm.smooth.w, raw.w, k),
      };
    }
    const { s, e, w } = arm.smooth;
    const rel = sub(w, s);
    const armLen = len(sub(s, e)) + len(sub(e, w)) || 1;
    const ext = len(rel) / armLen;
    const angle = elbowAngle(s, e, w);

    const prev = arm.prev;
    arm.prev = { t, rel, ext };
    if (!prev || t <= prev.t) return null;
    const dt = (t - prev.t) / 1000;
    if (dt > 0.25) {
      // Buraco grande (pessoa saiu do quadro, aba em segundo plano): recomeça.
      arm.state = 'guarda';
      return null;
    }
    const speed = len(sub(rel, prev.rel)) / dt;
    const startSpeed = o.startSpeed / o.sensitivity;
    const endSpeed = o.endSpeed / o.sensitivity;
    const minDisp = (o.minDisplacement / o.sensitivity) * frame.shoulderWidth;

    this.live[arm.side] = { speed, ext, angle, state: arm.state };

    if (arm.state === 'guarda') {
      if (speed > startSpeed) {
        arm.state = 'golpe';
        arm.start = { t: prev.t, rel: prev.rel };
        arm.peak = { t, rel, disp: len(sub(rel, prev.rel)), angle, ext };
        arm.maxSpeed = speed;
      }
      return null;
    }

    if (arm.state === 'golpe') {
      const disp = len(sub(rel, arm.start.rel));
      arm.maxSpeed = Math.max(arm.maxSpeed, speed);
      if (disp >= arm.peak.disp) arm.peak = { t, rel, disp, angle, ext };
      const duration = t - arm.start.t;
      const turningBack = disp < arm.peak.disp * 0.85;
      const stopped = speed < endSpeed;
      if (!(turningBack || stopped || duration > o.maxDurationMs)) return null;

      arm.state = 'recuperacao';
      arm.endT = t;
      const punchDuration = arm.peak.t - arm.start.t;
      if (arm.peak.disp < minDisp || punchDuration < o.minDurationMs || duration > o.maxDurationMs) {
        return null;
      }
      const displacement = sub(arm.peak.rel, arm.start.rel);
      const { type, components } = classify({
        side: arm.side,
        displacement,
        frame,
        peakElbow: arm.peak.angle,
        stance: o.stance,
      });
      return {
        type,
        name: PUNCH_NAMES[type],
        hand: arm.side,
        t: arm.peak.t,
        durationMs: Math.round(punchDuration),
        speed: arm.maxSpeed,
        reach: arm.peak.disp / frame.shoulderWidth,
        elbowAngle: Math.round(arm.peak.angle),
        guardDown: this._guardDown(arm.side, world, frame),
        components,
      };
    }

    // recuperação: espera o punho voltar para perto de onde começou e
    // desacelerar. Sem isso, a volta do braço seria contada como outro golpe.
    const back = len(sub(rel, arm.start.rel)) < arm.peak.disp * 0.5;
    if ((back && speed < endSpeed * 1.5) || t - arm.endT > o.recoverMs) arm.state = 'guarda';
    return null;
  }

  // A outra mão deveria estar protegendo o rosto (perto da altura dos ombros
  // ou acima) enquanto um golpe é lançado.
  _guardDown(side, world, frame) {
    const other = side === 'left' ? world[LM.R_WRIST] : world[LM.L_WRIST];
    const height = dot(sub(other, frame.midShoulder), frame.up);
    return height < -0.35 * frame.shoulderWidth;
  }
}
