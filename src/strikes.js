// Detector de golpes de Muay Thai a partir dos pontos do corpo (MediaPipe Pose).
//
// Versão 2, calibrada com vídeo real de sombra filmado de lado, com celular.
// Lições da versão 1 (que contava golpes falsos e trocava lado e tipo):
//
// - A profundidade (eixo z) do MediaPipe é muito imprecisa com uma câmera só.
//   Por isso o detector trabalha na IMAGEM 2D e usa o 3D só como apoio
//   (ângulos quando a pessoa está de frente).
// - De lado, a largura dos ombros na imagem quase some. A régua é a altura do
//   tronco (meio dos ombros até o meio do quadril): "T".
// - O braço de trás fica escondido atrás do corpo e o MediaPipe "copia" o
//   movimento do outro braço nele. Pontos com baixa confiança ou colados na
//   borda da imagem são ignorados, e quando os dois braços "golpeiam" ao mesmo
//   tempo só conta o movimento mais forte.
// - Mexer o corpo move o punho rápido, mas não estica o braço. Cada golpe tem
//   uma assinatura própria; movimento rápido sozinho não conta.
//
// Fluxo por membro: parado -> rajada de movimento rápido -> fim da rajada ->
// classificação pela forma do movimento -> espera curta para resolver
// conflito com o outro membro -> golpe.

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

// Distâncias em alturas de tronco (T); velocidades em T por segundo.
export const DEFAULTS = {
  stance: 'ortodoxa', // 'ortodoxa' (lado esquerdo na frente) ou 'canhota'
  sensitivity: 1, // > 1 aceita movimentos menores, < 1 exige movimentos maiores
  minVisibility: 0.5, // confiança mínima no pico do golpe
  trackVisibility: 0.3, // abaixo disso o membro deixa de ser acompanhado
  edgeMargin: 0.02, // fração da imagem: ponto colado na borda não é confiável
  smoothingSec: 0.03,
  holdMs: 160, // espera antes de confirmar, para comparar com o outro membro
  conflictMs: 170, // golpes de membros opostos mais próximos que isso disputam
  debounceMs: 220, // mesmo membro: intervalo mínimo entre golpes
  arm: {
    startSpeed: 2.5,
    endSpeed: 1.2,
    maxBurstMs: 650,
    straightReach: 0.3, // reto: braço estica pelo menos isso
    straightAngle: 130, // ...e o cotovelo chega a esse ângulo na imagem
    straightAngle3d: 110, // ...e em 3D (no vídeo real: retos 150-160°, ganchos < 70°)
    straightAngle3dOnly: 150, // de frente o ângulo na imagem engana; basta o 3D bem esticado
    straightMaxWristDrop: 0.6, // ...com o punho no máximo isso abaixo do ombro
    // Uppercut, medido em relação à cabeça (ao subir de uma esquiva, cabeça e
    // punho sobem juntos, então isso não conta):
    uppercutRise: 0.4, // punho sobe pelo menos isso em direção à cabeça
    uppercutStartLow: 0.45, // ...começando bem abaixo do nariz
    uppercutTop: 0.25, // ...e chegando perto da altura do queixo
    hookElbowTop: 0.18, // gancho: cotovelo sobe até perto da linha dos ombros
    hookElbowLift: 0.12, // ...subindo pelo menos isso
    hookMaxAngle: 100, // ...com o braço dobrado
    elbowMaxExt3d: 0.42, // cotovelada: punho bem perto do ombro (3D)
    elbowMaxAngle3d: 60,
    guardDropT: 0.35, // guarda baixa: punho isso abaixo da linha dos ombros
  },
  leg: {
    startSpeed: 2.5,
    endSpeed: 1.0,
    maxBurstMs: 900,
    kneeRise: 0.45, // joelhada: joelho sobe isso
    kneeTop: 0.2, // ...até perto da altura do quadril
    kneeMaxAngle: 110,
    kickRise: 0.5, // chute/teep: pé sobe isso
    kickAngle: 120, // ...com a perna estendida (joelhada fica abaixo de 110)
    highKickTop: 0.1, // pé acima disso (abaixo do quadril) = chute circular
    lowKickRise: 0.3, // chute baixo: pé sobe pouco...
    lowKickSpeed: 4.5, // ...mas varre muito rápido
  },
};

// ---------- geometria ----------
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angle2 = (a, j, b) => {
  const u = { x: a.x - j.x, y: a.y - j.y };
  const v = { x: b.x - j.x, y: b.y - j.y };
  const c = (u.x * v.x + u.y * v.y) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
};
export function jointAngle(a, j, b) {
  const u = { x: a.x - j.x, y: a.y - j.y, z: (a.z ?? 0) - (j.z ?? 0) };
  const v = { x: b.x - j.x, y: b.y - j.y, z: (b.z ?? 0) - (j.z ?? 0) };
  const c = (u.x * v.x + u.y * v.y + u.z * v.z) / (Math.hypot(u.x, u.y, u.z) * Math.hypot(v.x, v.y, v.z) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}
const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));

const LIMBS = [
  { kind: 'arm', side: 'left', ids: [LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST] },
  { kind: 'arm', side: 'right', ids: [LM.R_SHOULDER, LM.R_ELBOW, LM.R_WRIST] },
  { kind: 'leg', side: 'left', ids: [LM.L_HIP, LM.L_KNEE, LM.L_ANKLE] },
  { kind: 'leg', side: 'right', ids: [LM.R_HIP, LM.R_KNEE, LM.R_ANKLE] },
];
const keyOf = (l) => `${l.kind}-${l.side}`;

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
    this.limbs = Object.fromEntries(
      LIMBS.map((l) => [keyOf(l), { ...l, state: 'parado', prev: null, smooth: null, history: [], burst: null }]),
    );
    this.pending = [];
    this.recent = [];
    this.lastEmitted = {};
    this.live = {};
    this.legsVisible = true;
    this.lastT = null;
  }

  // frame: { image, world, width, height }
  //   image: 33 pontos normalizados {x, y, visibility} (0..1 na imagem)
  //   world: 33 pontos em metros (opcional; usado como apoio)
  //   width/height: tamanho do vídeo em pixels (proporção da imagem)
  // t: tempo em milissegundos. Retorna os golpes confirmados neste quadro.
  update(frame, t) {
    const out = [];
    const image = frame?.image;
    if (this.lastT != null && t - this.lastT > 300) this._resetMotion(); // buraco grande entre quadros
    this.lastT = t;
    if (!image || image.length < 29) {
      this._resetMotion();
      return this._flush(t, out);
    }
    const W = frame.width || 1;
    const H = frame.height || 1;
    const o = this.options;
    const px = (i) => ({ x: image[i].x * W, y: image[i].y * H, v: image[i].visibility ?? 1, nx: image[i].x, ny: image[i].y });
    const ls = px(LM.L_SHOULDER);
    const rs = px(LM.R_SHOULDER);
    const lh = px(LM.L_HIP);
    const rh = px(LM.R_HIP);
    const midS = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
    const midH = { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 };
    const T = dist2(midS, midH);
    if (T < 5) return this._flush(t, out);

    const inFrame = (p) => p.nx > o.edgeMargin && p.nx < 1 - o.edgeMargin && p.ny > o.edgeMargin && p.ny < 1 - o.edgeMargin;
    const ok = (p) => p.v >= o.trackVisibility && inFrame(p);
    const legPts = [LM.L_KNEE, LM.R_KNEE, LM.L_ANKLE, LM.R_ANKLE].map(px);
    this.legsVisible = legPts.every((p) => p.v >= o.minVisibility && inFrame(p));

    const nose = px(LM.NOSE);
    const ctx = { px, ok, T, world: frame.world, t, midS, nose };
    for (const limb of Object.values(this.limbs)) this._updateLimb(limb, ctx);
    return this._flush(t, out);
  }

  _resetMotion() {
    for (const l of Object.values(this.limbs)) {
      l.state = 'parado';
      l.prev = null;
      l.smooth = null;
      l.history = [];
      l.burst = null;
    }
  }

  _updateLimb(limb, { px, ok, T, world, t, nose }) {
    const o = this.options;
    const p = o[limb.kind];
    const [ri, mi, ti] = limb.ids;
    const root = px(ri);
    const mid = px(mi);
    const tip = px(ti);
    const visible = ok(mid) && ok(tip) && root.v >= o.trackVisibility;
    const key = keyOf(limb);
    if (!visible) {
      // Membro escondido ou fora do quadro: descarta o que estava medindo.
      limb.state = 'parado';
      limb.burst = null;
      limb.prev = null;
      limb.smooth = null;
      limb.history = [];
      this.live[key] = null;
      return;
    }

    // Posições relativas à raiz (ombro ou quadril), em T, com suavização leve.
    const raw = {
      tx: (tip.x - root.x) / T,
      ty: (tip.y - root.y) / T,
      mx: (mid.x - root.x) / T,
      my: (mid.y - root.y) / T,
      hy: (tip.y - nose.y) / T, // ponta em relação à cabeça
    };
    const dt = limb.prev ? (t - limb.prev.t) / 1000 : 0;
    if (!limb.smooth || dt <= 0) limb.smooth = { ...raw };
    else {
      const k = 1 - Math.exp(-dt / o.smoothingSec);
      for (const c of Object.keys(raw)) limb.smooth[c] += (raw[c] - limb.smooth[c]) * k;
    }
    const s = limb.smooth;

    let angle3 = null;
    let ext3 = null;
    if (world?.[ri] && world[mi] && world[ti]) {
      angle3 = jointAngle(world[ri], world[mi], world[ti]);
      ext3 = dist3(world[ri], world[ti]) / (dist3(world[ri], world[mi]) + dist3(world[mi], world[ti]) || 1);
    }
    const sample = {
      t,
      reach: Math.hypot(s.tx, s.ty),
      tx: s.tx,
      ty: s.ty, // positivo = abaixo da raiz
      mx: s.mx,
      my: s.my,
      hy: s.hy,
      angle2: angle2({ x: 0, y: 0 }, { x: s.mx, y: s.my }, { x: s.tx, y: s.ty }),
      angle3,
      ext3,
      vis: Math.min(mid.v, tip.v),
    };
    const prev = limb.prev;
    limb.prev = sample;
    limb.history.push(sample);
    while (limb.history.length && t - limb.history[0].t > 800) limb.history.shift();
    if (!prev || dt <= 0) return;

    // Velocidade da ponta (punho/pé) ou da articulação do meio (cotovelo/joelho),
    // a que for maior: a cotovelada e a joelhada mexem mais o meio.
    const speed = Math.max(Math.hypot(sample.tx - prev.tx, sample.ty - prev.ty), Math.hypot(sample.mx - prev.mx, sample.my - prev.my)) / dt;
    // Com poucos quadros por segundo, o golpe aparece "pela metade" entre dois
    // quadros e a velocidade medida cai. O limite acompanha o intervalo.
    const fpsScale = Math.min(1, Math.max(0.35, 0.045 / dt));
    const sens = o.sensitivity / fpsScale;
    this.live[key] = { speed, reach: sample.reach, angle: Math.max(sample.angle2, sample.angle3 ?? 0), state: limb.state };

    if (limb.state === 'parado') {
      if (speed >= p.startSpeed / sens) {
        limb.state = 'rajada';
        // linha de base: o quadro anterior e um pouco antes (mão recolhida)
        const before = limb.history.filter((h) => t - h.t <= 250 && h !== sample);
        limb.burst = { start: t, base: prev, before, samples: [sample], slow: 0 };
      }
      return;
    }

    const b = limb.burst;
    b.samples.push(sample);
    b.slow = speed < p.endSpeed / sens ? b.slow + 1 : 0;
    const tooLong = t - b.start > p.maxBurstMs;
    // Movimento de ida e volta: quando a ponta começa a voltar, a rajada acaba.
    const away = Math.hypot(sample.tx - b.base.tx, sample.ty - b.base.ty);
    b.maxAway = Math.max(b.maxAway ?? 0, away);
    const reversed = b.maxAway >= 0.25 && away <= b.maxAway - 0.2;
    if (b.slow < 2 && !tooLong && !reversed) return;

    limb.state = 'parado';
    limb.burst = null;
    const cand = limb.kind === 'arm' ? this._classifyArm(limb, b) : this._classifyLeg(limb, b);
    // O golpe só vale se o membro estava bem visível no momento principal;
    // isso barra o braço escondido que "copia" o movimento do outro.
    if (o.debug) o.debug.push({ t, limb: key, cand: cand && { ...cand } });
    if (cand && cand.vis >= o.minVisibility) {
      cand.detectedAt = t;
      this.pending.push(cand);
    }
  }

  _classifyArm(limb, b) {
    const p = this.options.arm;
    const k = 1 / this.options.sensitivity;
    const all = [...b.before, b.base, ...b.samples];
    const peak = b.samples.reduce((m, s) => (s.reach > m.reach ? s : m), b.samples[0]);
    const lowReach = Math.min(...all.filter((s) => s.t <= peak.t).map((s) => s.reach));
    const reachGain = peak.reach - lowReach;
    const peakAngle = Math.max(peak.angle2, peak.angle3 ?? 0);
    const a3 = peak.angle3 ?? 180;
    const straightArm = (peak.angle2 >= p.straightAngle && a3 >= p.straightAngle3d) || (peak.angle3 ?? 0) >= p.straightAngle3dOnly;
    const base = b.base;
    const topWrist = b.samples.reduce((m, s) => (s.hy < m.hy ? s : m), b.samples[0]);
    const lowStart = Math.max(...b.before.map((s) => s.hy), base.hy);
    const rise = lowStart - topWrist.hy;
    const topElbow = b.samples.reduce((m, s) => (s.my < m.my ? s : m), b.samples[0]);
    const elbowLift = base.my - topElbow.my;
    const bent = Math.min(topElbow.angle2, topElbow.angle3 ?? 180);

    let type = null;
    let strength = 0;
    let at = peak;
    if (reachGain >= p.straightReach * k && straightArm && peak.ty <= p.straightMaxWristDrop) {
      const lead = this.options.stance === 'canhota' ? 'right' : 'left';
      type = limb.side === lead ? 'jab' : 'direto';
      strength = reachGain / p.straightReach;
    } else if (
      rise >= p.uppercutRise * k &&
      lowStart >= p.uppercutStartLow &&
      topWrist.hy <= p.uppercutTop &&
      reachGain < p.straightReach * k
    ) {
      type = 'uppercut';
      strength = rise / p.uppercutRise;
      at = topWrist;
    } else if (topElbow.my <= p.hookElbowTop && elbowLift >= p.hookElbowLift * k && bent <= p.hookMaxAngle) {
      const tight = topElbow.ext3 != null && topElbow.ext3 <= p.elbowMaxExt3d && (topElbow.angle3 ?? 180) <= p.elbowMaxAngle3d;
      type = tight ? 'cotovelada' : 'gancho';
      strength = elbowLift / p.hookElbowLift;
      at = topElbow;
    }
    if (!type) return null;
    return {
      type,
      limb: 'arm',
      side: limb.side,
      t: at.t,
      strength,
      durationMs: Math.round(at.t - b.base.t),
      reach: reachGain,
      angle: Math.round(peakAngle),
      vis: at.vis,
    };
  }

  _classifyLeg(limb, b) {
    const p = this.options.leg;
    const k = 1 / this.options.sensitivity;
    const base = b.base;
    const baseKnee = Math.max(base.my, ...b.before.map((s) => s.my));
    const baseAnkle = Math.max(base.ty, ...b.before.map((s) => s.ty));
    const topKnee = b.samples.reduce((m, s) => (s.my < m.my ? s : m), b.samples[0]);
    const topAnkle = b.samples.reduce((m, s) => (s.ty < m.ty ? s : m), b.samples[0]);
    const kneeRise = baseKnee - topKnee.my;
    const ankleRise = baseAnkle - topAnkle.ty;
    const kneeBent = Math.min(topKnee.angle2, topKnee.angle3 ?? 180);
    const legStraight = Math.max(topAnkle.angle2, topAnkle.angle3 ?? 0);
    const maxSweep = b.samples.reduce((m, s, i) => {
      const q = i ? b.samples[i - 1] : base;
      const d = (s.t - q.t) / 1000;
      return d > 0 ? Math.max(m, Math.abs(s.tx - q.tx) / d) : m;
    }, 0);

    let type = null;
    let strength = 0;
    let at = topAnkle;
    if (ankleRise >= p.kickRise * k && legStraight >= p.kickAngle) {
      type = topAnkle.ty <= p.highKickTop ? 'chute' : 'teep';
      strength = ankleRise / p.kickRise;
    } else if (kneeRise >= p.kneeRise * k && topKnee.my <= p.kneeTop && kneeBent <= p.kneeMaxAngle) {
      type = 'joelhada';
      strength = kneeRise / p.kneeRise;
      at = topKnee;
    } else if (ankleRise >= p.lowKickRise * k && legStraight >= p.kickAngle && maxSweep >= p.lowKickSpeed / this.options.sensitivity) {
      type = 'chute';
      strength = ankleRise / p.kickRise;
    }
    if (!type) return null;
    return {
      type,
      limb: 'leg',
      side: limb.side,
      t: at.t,
      strength,
      durationMs: Math.round(at.t - base.t),
      reach: ankleRise,
      angle: Math.round(type === 'joelhada' ? kneeBent : legStraight),
      vis: at.vis,
    };
  }

  // Confirma golpes depois de uma espera curta. Se dois membros opostos
  // "golpearam" quase juntos, fica só o movimento mais forte.
  _flush(t, out) {
    const o = this.options;
    const keep = [];
    for (const c of this.pending) {
      if (t - c.detectedAt < o.holdMs) {
        keep.push(c);
        continue;
      }
      const rival = this.pending.find(
        (r) => r !== c && r.limb === c.limb && r.side !== c.side && Math.abs(r.t - c.t) <= o.conflictMs && !r.dropped,
      );
      const emittedRival = this.recent.find(
        (r) => r.limb === c.limb && r.side !== c.side && Math.abs(r.t - c.t) <= o.conflictMs && r.strength >= c.strength,
      );
      if ((rival && rival.strength > c.strength) || emittedRival) {
        if (o.debug) o.debug.push({ t, dropped: c.type, side: c.side, at: c.t, by: (rival || emittedRival).side });
        c.dropped = true;
        continue;
      }
      if (rival) rival.dropped = true;
      const last = this.lastEmitted[`${c.limb}-${c.side}`];
      if (last != null && c.t - last < o.debounceMs) continue;
      this.lastEmitted[`${c.limb}-${c.side}`] = c.t;
      this.recent.push(c);
      out.push(this._finish(c));
    }
    this.pending = keep.filter((c) => !c.dropped);
    this.recent = this.recent.filter((r) => t - r.t < 1000);
    return out;
  }

  _finish(c) {
    return {
      type: c.type,
      name: STRIKES[c.type].name,
      limb: c.limb,
      side: c.side,
      t: c.t,
      durationMs: c.durationMs,
      reach: c.reach,
      angle: c.angle,
      strength: c.strength,
      guardDown: this._guardDown(c),
    };
  }

  // Guarda baixa no momento do golpe: num golpe de braço, a outra mão
  // deveria estar perto do rosto; num golpe de perna, pelo menos uma.
  _guardDown(c) {
    const drop = this.options.arm.guardDropT;
    const low = (side) => {
      const s = this.limbs[`arm-${side}`].prev;
      return s ? s.ty > drop : false;
    };
    if (c.limb === 'arm') return low(c.side === 'left' ? 'right' : 'left');
    return low('left') && low('right');
  }
}
