// Lógica do treino guiado: fases (aquecimento, rounds, descanso),
// combinações faladas e conferência dos golpes. Não mexe na tela nem no
// áudio: recebe o tempo atual e devolve sinais para a interface tratar.

export function buildPlan(level, { warmupSec = 0 } = {}) {
  const phases = [];
  if (warmupSec > 0) phases.push({ kind: 'aquecimento', sec: warmupSec });
  for (let i = 1; i <= level.rounds; i++) {
    phases.push({ kind: 'round', index: i, of: level.rounds, sec: level.roundSec });
    if (i < level.rounds) phases.push({ kind: 'descanso', sec: level.restSec });
  }
  return phases;
}

// Tempo para completar uma combinação: 1,5 s + 1,1 s por golpe.
export const comboWindowMs = (combo) => 1500 + 1100 * combo.length;
// Estimativa de quanto a voz leva para falar a combinação (inclui o atraso
// para começar a falar no celular). Usada até a voz avisar que terminou.
export const speechEstimateMs = (combo) => 900 + 550 * combo.length;
const GAP_MS = 1200; // pausa entre uma combinação e a próxima
const FIRST_CALLOUT_MS = 2000;

export class Workout {
  constructor(plan, { combos, warmupSteps = [], random = Math.random } = {}) {
    this.plan = plan;
    this.combos = combos;
    this.warmupSteps = warmupSteps;
    this.random = random;
    this.phaseIndex = -1;
    this.done = false;
    this.paused = false;
    this.stats = { comboHits: 0, comboTotal: 0, roundStrikes: 0 };
  }

  get phase() {
    return this.plan[this.phaseIndex] ?? null;
  }

  start(now) {
    this._enterPhase(0, now);
    return [{ type: 'phase', phase: this.phase }];
  }

  pause(now) {
    if (!this.paused) {
      this.paused = true;
      this.pausedAt = now;
    }
  }

  resume(now) {
    if (!this.paused) return;
    const d = now - this.pausedAt;
    this.paused = false;
    this.phaseStart += d;
    if (this.nextCalloutAt) this.nextCalloutAt += d;
    if (this.combo) this.combo.deadline += d;
  }

  remainingMs(now) {
    if (!this.phase) return 0;
    const t = this.paused ? this.pausedAt : now;
    return Math.max(0, this.phaseStart + this.phase.sec * 1000 - t);
  }

  // Chamado a cada quadro. Devolve sinais: troca de fase, nova combinação,
  // combinação perdida, passo do aquecimento, aviso de 10 segundos, fim.
  tick(now) {
    if (this.done || this.paused || !this.phase) return [];
    const out = [];
    const remaining = this.remainingMs(now);

    if (this.phase.kind === 'aquecimento') {
      const per = (this.phase.sec * 1000) / Math.max(1, this.warmupSteps.length);
      const step = Math.min(this.warmupSteps.length - 1, Math.floor((now - this.phaseStart) / per));
      if (step > this.warmupStep) {
        this.warmupStep = step;
        out.push({ type: 'warmupStep', text: this.warmupSteps[step], index: step });
      }
    }

    if (remaining <= 10000 && !this.warned && this.phase.kind !== 'aquecimento') {
      this.warned = true;
      out.push({ type: 'tenSeconds', phase: this.phase });
    }

    if (this.phase.kind === 'round') {
      if (this.combo && now > this.combo.deadline) {
        out.push({ type: 'comboMissed', combo: this.combo });
        this.combo = null;
        this.nextCalloutAt = now + GAP_MS;
      }
      if (!this.combo && now >= this.nextCalloutAt) {
        const seq = this._pickCombo();
        if (remaining > comboWindowMs(seq) * 0.6) {
          // O tempo para fazer a combinação só começa quando a voz termina de
          // falar (armCombo). Até lá vale uma estimativa da duração da fala.
          this.combo = { seq, index: 0, deadline: now + speechEstimateMs(seq) + comboWindowMs(seq), armed: false };
          this.stats.comboTotal++;
          out.push({ type: 'callout', combo: this.combo });
        } else {
          this.nextCalloutAt = Infinity; // pouco tempo: espera o fim do round
        }
      }
    }

    if (remaining <= 0) {
      if (this.phaseIndex + 1 < this.plan.length) {
        this._enterPhase(this.phaseIndex + 1, now);
        out.push({ type: 'phase', phase: this.phase });
      } else {
        this.done = true;
        this.combo = null;
        out.push({ type: 'done', stats: this.stats });
      }
    }
    return out;
  }

  // A voz terminou de falar a combinação: o tempo para executá-la começa agora.
  armCombo(combo, now) {
    if (this.combo !== combo || combo.armed) return;
    combo.armed = true;
    combo.deadline = (this.paused ? this.pausedAt : now) + comboWindowMs(combo.seq);
  }

  // Recebe um golpe detectado. Devolve o progresso da combinação, se houver.
  onStrike(strike, now) {
    if (this.done || this.paused || this.phase?.kind !== 'round') return null;
    this.stats.roundStrikes++;
    const c = this.combo;
    if (!c || now > c.deadline) return null;
    if (strike.type !== c.seq[c.index]) return { type: 'comboWrong', combo: c, got: strike.type };
    c.index++;
    if (c.index < c.seq.length) return { type: 'comboStep', combo: c };
    this.stats.comboHits++;
    this.combo = null;
    this.nextCalloutAt = now + GAP_MS;
    return { type: 'comboDone', combo: c };
  }

  _enterPhase(i, now) {
    this.phaseIndex = i;
    this.phaseStart = now;
    this.warned = false;
    this.warmupStep = -1;
    this.combo = null;
    this.nextCalloutAt = now + FIRST_CALLOUT_MS;
    this.lastCombo = null;
  }

  _pickCombo() {
    // Evita repetir a mesma combinação duas vezes seguidas.
    const options = this.combos.length > 1 ? this.combos.filter((c) => c !== this.lastCombo) : this.combos;
    const seq = options[Math.min(options.length - 1, Math.floor(this.random() * options.length))];
    this.lastCombo = seq;
    return seq;
  }
}
