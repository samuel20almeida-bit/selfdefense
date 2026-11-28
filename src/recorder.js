// Gravação para calibração: guarda só os pontos do corpo (nenhuma imagem),
// seguindo um roteiro falado, para ajustar o detector com movimentos reais.
// Os pontos do rosto (exceto o nariz) são descartados.

export const CALIBRATION_SCRIPT = [
  { until: 6, label: 'parada', text: 'Fique parada, em guarda', say: 'Fique parada, em guarda.' },
  { until: 14, label: 'mexendo', text: 'Mexa o corpo, sem golpear', say: 'Agora mexa o corpo, sem golpear.' },
  { until: 24, label: 'jab', text: '5 jabs', say: 'Cinco jabs, no seu ritmo.' },
  { until: 34, label: 'direto', text: '5 diretos', say: 'Agora, cinco diretos.' },
  { until: 46, label: 'livre', text: 'Golpes à vontade', say: 'Agora, golpes à vontade.' },
];

const r4 = (x) => Math.round(x * 10000) / 10000;
const FACE = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

export class Recorder {
  constructor(meta = {}) {
    this.meta = meta;
    this.frames = [];
    this.events = [];
    this.startAt = null;
    this.segIndex = -1;
  }

  start(now) {
    this.startAt = now;
  }

  get durationSec() {
    return CALIBRATION_SCRIPT[CALIBRATION_SCRIPT.length - 1].until;
  }

  // Devolve { seg, changed, done } para a interface falar e mostrar o roteiro.
  step(now) {
    const sec = (now - this.startAt) / 1000;
    const i = CALIBRATION_SCRIPT.findIndex((s) => sec < s.until);
    if (i < 0) return { done: true };
    const changed = i !== this.segIndex;
    this.segIndex = i;
    return { seg: CALIBRATION_SCRIPT[i], changed, remaining: CALIBRATION_SCRIPT[i].until - sec, done: false };
  }

  addFrame(now, image, world) {
    const t = r4((now - this.startAt) / 1000);
    this.frames.push({
      t,
      image: image ? image.map((p, i) => (FACE.has(i) ? null : [r4(p.x), r4(p.y), r4(p.visibility ?? 1)])) : null,
      world: world ? world.map((p, i) => (FACE.has(i) ? null : [r4(p.x), r4(p.y), r4(p.z)])) : null,
    });
  }

  addEvent(now, e) {
    this.events.push({ t: r4((now - this.startAt) / 1000), type: e.type, side: e.side, strength: r4(e.strength ?? 0) });
  }

  toJSON() {
    return {
      app: 'thai-girl',
      kind: 'calibracao',
      version: 1,
      createdAt: new Date().toISOString(),
      script: CALIBRATION_SCRIPT.map(({ until, label }) => ({ until, label })),
      ...this.meta,
      frames: this.frames,
      events: this.events,
    };
  }

  toFile() {
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const blob = new Blob([JSON.stringify(this.toJSON())], { type: 'application/json' });
    return new File([blob], `thai-girl-calibracao-${stamp}.json`, { type: 'application/json' });
  }
}
