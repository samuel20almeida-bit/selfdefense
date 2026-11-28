import { StrikeDetector, STRIKES, STRIKE_TYPES } from './strikes.js';
import { LEVELS, WARMUP, TECHNIQUES, SAFETY_NOTE } from './content.js';
import { buildPlan, Workout } from './training.js';
import {
  ACHIEVEMENTS,
  addSession,
  clearProgress,
  currentStreak,
  loadProgress,
  rankFor,
  saveProgress,
} from './progress.js';
import { beep, bell, speak, stopSpeaking, unlockAudio } from './audio.js';
import { Recorder } from './recorder.js';

// MediaPipe é carregado de uma CDN pública, com versão fixa.
const MP_VERSION = '0.10.35';
const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODELS = {
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
};
const COLORS = {
  jab: '#5aa9ff',
  direto: '#ff4d8d',
  gancho: '#b57bff',
  uppercut: '#3fd58a',
  cotovelada: '#ffb547',
  joelhada: '#ff7a45',
  teep: '#4dd6d6',
  chute: '#ff5d5d',
  guarda: '#f6eef8',
};
const LIMB_POINTS = {
  'arm-left': [11, 13, 15],
  'arm-right': [12, 14, 16],
  'leg-left': [23, 25, 27],
  'leg-right': [24, 26, 28],
};
const MODE_TEXT = {
  guiado: ['Treino guiado', 'Escolha o nível abaixo e toque em Começar.'],
  livre: ['Treino livre', 'Treine no seu ritmo. O app conta e reconhece cada golpe.'],
  teste: ['Teste de 30 segundos', 'Quantos golpes você consegue em 30 segundos? Bata o seu recorde.'],
};
const MODE_LABEL = { guiado: 'Guiado', livre: 'Livre', teste: 'Teste 30s' };
const TEST_SEC = 30;
const PRAISE = ['Isso!', 'Boa!', 'Muito bem!', 'Perfeito!', 'Mandou bem!'];

const $ = (id) => document.getElementById(id);
const el = new Proxy({}, { get: (cache, id) => (cache[id] ??= $(id)) });
const ctx = el.overlay.getContext('2d');

// ---------- estado ----------
let vision = null;
let fileset = null;
let landmarker = null;
let stream = null;
let running = false; // vídeo (câmera ou arquivo) rodando
let source = null; // 'camera' | 'file'
let lastVideoTime = -1;
let lastPoseAt = 0;
let fps = 0;
let lastFrameAt = 0;
let mode = 'guiado';
let levelId = LEVELS[0].id;
let session = null;
let wakeLock = null;
let progress = loadProgress();
let recorder = null;
let calibFile = null;
const detector = new StrikeDetector();
const highlight = {};

// ---------- utilidades ----------
const fmtTime = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const fmtElapsed = (ms) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const say = (text, opts) => {
  if (el.voice.checked) speak(text, opts);
};
const level = () => LEVELS.find((l) => l.id === levelId);

function setStatus(text, kind = '') {
  el.status.textContent = text;
  el.status.className = `status ${kind}`;
}

// ---------- navegação ----------
document.querySelectorAll('.tab').forEach((tab) =>
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === tab));
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${tab.dataset.view}`));
    if (tab.dataset.view === 'progresso') renderProgress();
    window.scrollTo(0, 0);
  }),
);

document.querySelectorAll('.mode').forEach((btn) =>
  btn.addEventListener('click', () => {
    if (session) return;
    mode = btn.dataset.mode;
    document.querySelectorAll('.mode').forEach((b) => b.classList.toggle('active', b === btn));
    renderModeSetup();
  }),
);

function renderModeSetup() {
  const [title, text] = MODE_TEXT[mode];
  el.placeholderTitle.textContent = title;
  el.placeholderText.textContent = text;
  el.levelPicker.hidden = mode !== 'guiado';
  el.warmupRow.hidden = mode !== 'guiado';
  el.comboStats.hidden = mode !== 'guiado';
}

function renderLevels() {
  el.levelPicker.innerHTML = '';
  for (const l of LEVELS) {
    const b = document.createElement('button');
    b.className = `level${l.id === levelId ? ' active' : ''}`;
    const mins = Math.round((l.rounds * l.roundSec + (l.rounds - 1) * l.restSec) / 60);
    b.innerHTML = `<strong></strong><span></span><em>${l.rounds} rounds de ${fmtElapsed(l.roundSec * 1000)} · ~${mins} min</em>`;
    b.querySelector('strong').textContent = l.name;
    b.querySelector('span').textContent = l.description;
    b.addEventListener('click', () => {
      levelId = l.id;
      renderLevels();
    });
    el.levelPicker.append(b);
  }
}

// ---------- modelo ----------
async function loadModel(kind) {
  setStatus('Carregando detector…');
  el.btnStart.disabled = true;
  try {
    if (!vision) {
      vision = await import(`${MP_URL}/vision_bundle.mjs`);
      fileset = await vision.FilesetResolver.forVisionTasks(`${MP_URL}/wasm`);
    }
    landmarker?.close();
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: MODELS[kind], delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      landmarker = await vision.PoseLandmarker.createFromOptions(fileset, options('GPU'));
    } catch {
      landmarker = await vision.PoseLandmarker.createFromOptions(fileset, options('CPU'));
    }
    setStatus('Pronto', 'ok');
    el.btnStart.disabled = false;
  } catch (err) {
    console.error(err);
    setStatus('Não foi possível carregar o detector. Verifique a internet e recarregue.', 'err');
  }
}

// ---------- vídeo ----------
async function startCamera() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
  } catch (err) {
    console.error(err);
    setStatus('Sem acesso à câmera. Permita o uso da câmera nas configurações do navegador.', 'err');
    return false;
  }
  el.video.srcObject = stream;
  source = 'camera';
  el.mirror.checked = true;
  applyMirror();
  await el.video.play();
  startLoop();
  return true;
}

async function startFile(file) {
  if (session) endSession({ save: false });
  el.video.srcObject = null;
  el.video.src = URL.createObjectURL(file);
  source = 'file';
  el.mirror.checked = false;
  applyMirror();
  await el.video.play();
  startLoop();
  startSession({ mode: 'livre', save: false });
}

function startLoop() {
  running = true;
  lastVideoTime = -1;
  lastPoseAt = performance.now();
  detector.reset();
  el.placeholder.hidden = true;
  requestAnimationFrame(loop);
}

function stopVideo() {
  running = false;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  el.video.pause();
  if (source === 'file' && el.video.src) URL.revokeObjectURL(el.video.src);
  el.video.removeAttribute('src');
  el.video.srcObject = null;
  source = null;
  ctx.clearRect(0, 0, el.overlay.width, el.overlay.height);
  el.placeholder.hidden = false;
  el.frameHint.hidden = true;
}

function applyMirror() {
  el.stage.classList.toggle('mirrored', el.mirror.checked);
}

// ---------- sessão ----------
async function onStartClick() {
  unlockAudio();
  if (!(await startCamera())) return;
  startSession({ mode, save: true });
}

function startSession({ mode: m, save }) {
  const now = performance.now();
  session = {
    mode: m,
    save,
    strikes: [],
    elapsedMs: 0,
    runningSince: now,
    paused: false,
    roundsDone: 0,
    workout: null,
    test: null,
  };
  detector.reset();
  renderStats();
  setRunningUi(true);
  el.stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
  requestWakeLock();
  if (m === 'guiado') {
    const l = level();
    const plan = buildPlan(l, { warmupSec: el.warmup.checked ? WARMUP.seconds : 0 });
    session.workout = new Workout(plan, { combos: l.combos, warmupSteps: WARMUP.steps });
    handleSignals(session.workout.start(now));
  } else if (m === 'teste') {
    session.test = { phase: 'countdown', start: now, lastCount: 4, count: 0 };
    say('Prepare-se. Golpes variados, o mais rápido que puder.');
  } else if (source === 'camera') {
    say('Treino livre. Quando quiser, comece.');
  }
}

function sessionElapsed() {
  if (!session) return 0;
  return session.elapsedMs + (session.runningSince != null ? performance.now() - session.runningSince : 0);
}

function togglePause() {
  if (!session?.workout) return;
  const now = performance.now();
  if (session.paused) {
    session.paused = false;
    session.runningSince = now;
    session.workout.resume(now);
    el.btnPause.textContent = 'Pausar';
    el.bigText.hidden = true;
    say('Vamos voltar.');
  } else {
    session.paused = true;
    session.elapsedMs = sessionElapsed();
    session.runningSince = null;
    session.workout.pause(now);
    el.btnPause.textContent = 'Continuar';
    showBigText('Pausado');
    stopSpeaking();
  }
}

function endSession({ completed = false, save = session?.save, quiet = false } = {}) {
  if (!session) return;
  const s = session;
  const durationMs = sessionElapsed();
  session = null;
  setRunningUi(false);
  releaseWakeLock();
  stopSpeaking();
  el.phase.hidden = true;
  el.combo.hidden = true;
  el.bigText.hidden = true;
  stopVideo();

  const counts = {};
  for (const p of s.strikes) counts[p.type] = (counts[p.type] ?? 0) + 1;
  const record = {
    date: Date.now(),
    mode: s.mode,
    durationMs: Math.round(durationMs),
    strikes: s.strikes.length,
    counts,
    comboHits: s.workout?.stats.comboHits ?? 0,
    comboTotal: s.workout?.stats.comboTotal ?? 0,
    roundsDone: s.roundsDone,
    completed,
    test30: s.test ? s.test.count : null,
  };
  const prevBest = progress.best30;
  let xp = 0;
  let unlocked = [];
  if (save && (record.strikes > 0 || completed)) {
    const r = addSession(progress, record);
    progress = r.progress;
    xp = r.xp;
    unlocked = r.unlocked;
    saveProgress(progress);
  }
  if (!quiet && (record.strikes > 0 || completed || s.test)) showSummary(record, { xp, unlocked, prevBest, saved: save });
}

function setRunningUi(on) {
  el.btnStart.hidden = on;
  el.btnEnd.hidden = !on;
  el.btnPause.hidden = !(on && session?.mode === 'guiado');
  el.btnPause.textContent = 'Pausar';
  el.levelPicker.hidden = on || mode !== 'guiado';
  el.warmupRow.hidden = on || mode !== 'guiado';
  document.querySelectorAll('.mode').forEach((b) => (b.disabled = on));
}

async function requestWakeLock() {
  try {
    wakeLock = await navigator.wakeLock?.request('screen');
  } catch {
    wakeLock = null;
  }
}
function releaseWakeLock() {
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}

// ---------- laço principal ----------
function loop() {
  if (!running) return;
  const v = el.video;
  const now = performance.now();
  if (v.ended) {
    endSession({ save: false });
    return;
  }
  if (landmarker && v.readyState >= 2 && v.currentTime !== lastVideoTime) {
    lastVideoTime = v.currentTime;
    fps = fps * 0.9 + (1000 / Math.max(1, now - lastFrameAt)) * 0.1;
    lastFrameAt = now;
    if (el.overlay.width !== v.videoWidth) {
      el.overlay.width = v.videoWidth;
      el.overlay.height = v.videoHeight;
    }
    const result = landmarker.detectForVideo(v, now);
    const image = result.landmarks?.[0];
    const world = result.worldLandmarks?.[0];
    if (image) lastPoseAt = now;
    const strikes = detector.update({ image, world, width: v.videoWidth, height: v.videoHeight }, now);
    for (const s of strikes) onStrike(s, now);
    if (recorder) recorder.addFrame(now, image, world);
    draw(image, now);
    renderFrameHint(!!image, now);
    if (el.debug.checked) renderDebug(!!image);
  }
  // A sessão pode terminar no meio destas chamadas (fim do treino ou do teste).
  if (session?.workout) handleSignals(session.workout.tick(now));
  if (session?.test) tickTest(now);
  if (session) renderClock();
  if (recorder) tickCalibration(now);
  requestAnimationFrame(loop);
}

// ---------- golpes ----------
function onStrike(s, now) {
  highlight[`${s.limb}-${s.side}`] = { at: now, color: COLORS[s.type] };
  recorder?.addEvent(now, s);
  if (!session || session.paused) return;
  if (session.test && session.test.phase !== 'go') return;
  session.strikes.push({ ...s, at: sessionElapsed() });
  if (session.test) session.test.count++;
  showFlash(s);
  if (el.sound.checked) beep(700 + STRIKE_TYPES.indexOf(s.type) * 60, 0.08, 0.1);
  if (session.workout) handleComboResult(session.workout.onStrike(s, now));
  renderStats();
}

let flashTimer = 0;
function showFlash(s) {
  el.flash.replaceChildren(s.name);
  el.flash.style.color = COLORS[s.type];
  if (s.guardDown) {
    const small = document.createElement('small');
    small.textContent = 'Guarda alta!';
    el.flash.append(small);
  }
  el.flash.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.flash.classList.remove('show'), 550);
}

function showBigText(text, cls = '') {
  el.bigText.textContent = text;
  el.bigText.className = `big-text ${cls}`;
  el.bigText.hidden = false;
}

// ---------- treino guiado ----------
function handleSignals(signals) {
  for (const sig of signals) {
    switch (sig.type) {
      case 'phase':
        onPhase(sig.phase);
        break;
      case 'warmupStep':
        showBigText(sig.text.replace(/^Aquecimento\. /, ''));
        say(sig.text);
        break;
      case 'tenSeconds':
        if (sig.phase.kind === 'round') {
          beep(1200, 0.08);
          setTimeout(() => beep(1200, 0.08), 180);
          say('Dez segundos! Força!', { interrupt: false });
        } else say('Prepare-se.', { interrupt: false });
        break;
      case 'callout':
        renderCombo(sig.combo);
        sayCombo(sig.combo);
        renderStats();
        break;
      case 'comboMissed':
        renderCombo(sig.combo, { missed: true });
        break;
      case 'done':
        session.roundsDone++;
        bell(3);
        say('Treino concluído! Parabéns!');
        endSession({ completed: true });
        return;
    }
  }
}

// Fala a combinação; o tempo para executá-la começa quando a voz termina.
function sayCombo(combo) {
  const arm = () => session?.workout?.armCombo(combo, performance.now());
  if (!el.voice.checked) {
    arm();
    return;
  }
  speak(combo.seq.map((t) => STRIKES[t].name).join(', '), { rate: 1.2, onEnd: arm });
}

function onPhase(phase) {
  el.phase.hidden = false;
  el.phase.className = `phase ${phase.kind === 'descanso' ? 'rest' : phase.kind === 'aquecimento' ? 'warm' : ''}`;
  el.combo.hidden = true;
  if (phase.kind === 'aquecimento') {
    el.phaseName.textContent = 'Aquecimento';
  } else if (phase.kind === 'round') {
    el.phaseName.textContent = `Round ${phase.index} de ${phase.of}`;
    el.bigText.hidden = true;
    bell(1);
    say(phase.index === 1 ? 'Round 1. Guarda alta. Vamos!' : `Round ${phase.index}. Vamos!`, { interrupt: false });
  } else {
    session.roundsDone++;
    el.phaseName.textContent = 'Descanso';
    showBigText('Respire fundo e solte os braços');
    bell(2);
    say('Descanso. Respire fundo.', { interrupt: false });
  }
  renderStats();
}

function renderCombo(combo, { missed = false } = {}) {
  el.combo.hidden = false;
  el.combo.replaceChildren(
    ...combo.seq.map((t, i) => {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.textContent = STRIKES[t].name;
      if (i < combo.index) chip.classList.add('hit');
      else if (missed) chip.classList.add('miss');
      else if (i === combo.index) chip.classList.add('current');
      return chip;
    }),
  );
}

function handleComboResult(r) {
  if (!r) return;
  if (r.type === 'comboWrong') {
    el.combo.children[r.combo.index]?.classList.add('wrong');
    return;
  }
  renderCombo(r.combo);
  if (r.type === 'comboDone') {
    beep(1320, 0.1, 0.12);
    if (Math.random() < 0.4) say(PRAISE[Math.floor(Math.random() * PRAISE.length)], { interrupt: false });
    setTimeout(() => {
      if (session?.workout && !session.workout.combo) el.combo.hidden = true;
    }, 700);
  }
  renderStats();
}

// ---------- teste de 30 segundos ----------
function tickTest(now) {
  const t = session.test;
  if (session.paused) return;
  if (t.phase === 'countdown') {
    const left = Math.ceil((t.start + 3000 - now) / 1000);
    if (left !== t.lastCount && left > 0) {
      t.lastCount = left;
      showBigText(String(left), 'count');
      beep(660, 0.1);
    }
    if (left <= 0) {
      t.phase = 'go';
      t.goAt = now;
      el.bigText.hidden = true;
      el.phase.hidden = false;
      el.phase.className = 'phase';
      el.phaseName.textContent = 'Teste';
      bell(1);
      say('Já!');
    }
    return;
  }
  const remaining = t.goAt + TEST_SEC * 1000 - now;
  el.phaseTime.textContent = fmtTime(remaining);
  if (remaining <= 0) {
    bell(2);
    say(`Tempo! ${t.count} golpes.`);
    endSession({ completed: false });
  }
}

// ---------- desenho ----------
function draw(lm, now) {
  const { width: w, height: h } = el.overlay;
  ctx.clearRect(0, 0, w, h);
  if (!lm) return;
  const thin = Math.max(2, w / 320);
  const line = (a, b) => {
    if ((a.visibility ?? 1) < 0.4 || (b.visibility ?? 1) < 0.4) return;
    ctx.beginPath();
    ctx.moveTo(a.x * w, a.y * h);
    ctx.lineTo(b.x * w, b.y * h);
    ctx.stroke();
  };
  ctx.lineWidth = thin;
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  for (const { start, end } of vision.PoseLandmarker.POSE_CONNECTIONS) {
    if (start < 11 || end < 11) continue; // sem o rosto
    line(lm[start], lm[end]);
  }
  for (const [key, pts] of Object.entries(LIMB_POINTS)) {
    const hl = highlight[key];
    const k = hl ? Math.max(0, 1 - (now - hl.at) / 350) : 0;
    if (k <= 0) continue;
    ctx.globalAlpha = k;
    ctx.lineWidth = Math.max(6, w / 100);
    ctx.strokeStyle = hl.color;
    line(lm[pts[0]], lm[pts[1]]);
    line(lm[pts[1]], lm[pts[2]]);
    ctx.globalAlpha = 1;
    ctx.lineWidth = thin;
  }
  ctx.fillStyle = '#fff';
  for (let i = 11; i < lm.length; i++) {
    if ((lm[i].visibility ?? 1) < 0.4) continue;
    ctx.beginPath();
    ctx.arc(lm[i].x * w, lm[i].y * h, Math.max(3, w / 220), 0, Math.PI * 2);
    ctx.fill();
  }
}

function renderFrameHint(hasPose, now) {
  let text = '';
  if (!hasPose && now - lastPoseAt > 1200) text = 'Não estou te vendo. Fique de corpo inteiro no quadro.';
  else if (hasPose && !detector.legsVisible) text = 'Seus pés não aparecem: joelhadas, teep e chutes não serão contados. Afaste-se um pouco.';
  else if (session && sessionElapsed() > 4000 && fps < 12)
    text = `Seu aparelho está analisando poucos quadros (~${Math.round(fps)} por segundo) e alguns golpes podem não ser contados. Feche outros apps ou use o modelo Leve.`;
  el.frameHint.textContent = text;
  el.frameHint.hidden = !text || !session;
}

// ---------- painel ----------
function buildTypeBars() {
  el.types.innerHTML = '';
  for (const t of STRIKE_TYPES) {
    const li = document.createElement('li');
    li.dataset.type = t;
    li.innerHTML = `<span></span><span class="track"><span class="fill" style="background:${COLORS[t]}"></span></span><span class="count">0</span>`;
    li.firstChild.textContent = STRIKES[t].name;
    el.types.append(li);
  }
}

function renderStats() {
  const ps = session?.strikes ?? [];
  el.total.textContent = ps.length;
  const counts = Object.fromEntries(STRIKE_TYPES.map((t) => [t, 0]));
  let left = 0;
  let guard = 0;
  for (const p of ps) {
    counts[p.type]++;
    if (p.side === 'left') left++;
    if (p.guardDown) guard++;
  }
  const max = Math.max(1, ...Object.values(counts));
  for (const li of el.types.children) {
    const c = counts[li.dataset.type];
    li.querySelector('.count').textContent = c;
    li.querySelector('.fill').style.width = `${(c / max) * 100}%`;
  }
  el.sideLeft.textContent = left;
  el.sideRight.textContent = ps.length - left;
  el.guardDown.textContent = guard;
  const st = session?.workout?.stats;
  el.comboScore.textContent = st ? `${st.comboHits} de ${st.comboTotal}` : '0 de 0';
  renderClock();
}

function renderClock() {
  const ms = sessionElapsed();
  el.timer.textContent = fmtElapsed(ms);
  const w = session?.workout;
  if (w && w.phase) el.phaseTime.textContent = fmtTime(w.remainingMs(performance.now()));
  const windowMs = Math.min(60000, ms);
  if (!session || windowMs < 5000) {
    el.ppm.textContent = '0';
    return;
  }
  const recent = session.strikes.filter((p) => p.at >= ms - windowMs).length;
  el.ppm.textContent = Math.round((recent / windowMs) * 60000);
}

function renderDebug(hasPose) {
  el.debugOut.hidden = false;
  const rows = Object.entries(detector.live).map(([k, l]) =>
    l ? `${k.padEnd(9)} ${l.state.padEnd(7)} vel ${l.speed.toFixed(1).padStart(4)} T/s  alcance ${l.reach.toFixed(2)}  ângulo ${l.angle.toFixed(0)}°` : `${k.padEnd(9)} escondido ou fora do quadro`,
  );
  el.debugOut.textContent = `pose: ${hasPose ? 'sim' : 'não'}  ~${fps.toFixed(0)} fps\n${rows.join('\n')}`;
}

// ---------- resumo ----------
function showSummary(r, { xp, unlocked, prevBest, saved }) {
  el.sumTitle.textContent =
    r.test30 != null ? (r.test30 > prevBest && saved ? 'Novo recorde!' : 'Teste concluído') : r.completed ? 'Treino concluído!' : 'Bom treino!';
  el.sumStrikes.textContent = r.strikes;
  el.sumTime.textContent = fmtElapsed(r.durationMs);
  el.sumXp.textContent = saved ? `+${xp}` : '—';
  const parts = [];
  if (r.mode === 'guiado') parts.push(`Combinações certas: ${r.comboHits} de ${r.comboTotal}. Rounds: ${r.roundsDone}.`);
  if (r.test30 != null) parts.push(`${r.test30} golpes em 30 segundos. Seu recorde: ${Math.max(prevBest, saved ? r.test30 : 0)}.`);
  const top = Object.entries(r.counts).sort((a, b) => b[1] - a[1])[0];
  if (top) parts.push(`Golpe mais usado: ${STRIKES[top[0]].name} (${top[1]}).`);
  if (!saved) parts.push('Análise de vídeo: não conta para o seu progresso.');
  el.sumDetail.textContent = parts.join(' ');
  el.sumAch.replaceChildren(
    ...unlocked.map((a) => {
      const li = document.createElement('li');
      li.textContent = `🏅 ${a.name}`;
      return li;
    }),
  );
  el.summary.showModal();
}

// ---------- técnicas ----------
function renderTechniques() {
  el.safetyNote.textContent = SAFETY_NOTE;
  const levelName = Object.fromEntries(LEVELS.map((l) => [l.id, l.name]));
  for (const t of TECHNIQUES) {
    const d = document.createElement('details');
    d.className = 'tech';
    d.innerHTML = `
      <summary>
        <span class="dot" style="background:${COLORS[t.id]}"></span>
        <span><span class="t-name"></span><br /><span class="t-thai"></span></span>
        <span class="t-level"></span>
      </summary>
      <h3>Como fazer</h3><ol class="how"></ol>
      <h3>Erros comuns</h3><ul class="mistakes"></ul>
      <p class="daily"><strong>No dia a dia:</strong> <span></span></p>`;
    d.querySelector('.t-name').textContent = t.name;
    d.querySelector('.t-thai').textContent = t.thai;
    d.querySelector('.t-level').textContent = levelName[t.level];
    const li = (text) => Object.assign(document.createElement('li'), { textContent: text });
    d.querySelector('.how').append(...t.how.map(li));
    d.querySelector('.mistakes').append(...t.mistakes.map(li));
    d.querySelector('.daily span').textContent = t.daily;
    el.techList.append(d);
  }
}

// ---------- progresso ----------
function renderProgress() {
  const r = rankFor(progress.xp);
  el.rankName.textContent = r.name;
  el.xp.textContent = progress.xp.toLocaleString('pt-BR');
  el.rankBar.style.width = `${Math.round(r.fraction * 100)}%`;
  el.rankNext.textContent = r.next ? `Faltam ${r.toNext.toLocaleString('pt-BR')} XP para ${r.next}` : 'Nível máximo!';
  el.pStreak.textContent = currentStreak(progress);
  el.pTotal.textContent = progress.totalStrikes.toLocaleString('pt-BR');
  el.pSessions.textContent = progress.sessions.length;
  el.pBest.textContent = progress.best30;
  el.achList.replaceChildren(
    ...ACHIEVEMENTS.map((a) => {
      const li = document.createElement('li');
      li.className = progress.achievements.includes(a.id) ? 'on' : '';
      li.innerHTML = '<strong></strong><span></span>';
      li.firstChild.textContent = `${progress.achievements.includes(a.id) ? '🏅' : '🔒'} ${a.name}`;
      li.lastChild.textContent = a.desc;
      return li;
    }),
  );
  if (!progress.sessions.length) {
    el.sessionList.innerHTML = '<li><span>Nenhum treino ainda. Bora começar?</span></li>';
    return;
  }
  el.sessionList.replaceChildren(
    ...progress.sessions.slice(0, 20).map((s) => {
      const li = document.createElement('li');
      const date = new Date(s.date).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
      li.innerHTML = '<span></span><span class="meta"></span>';
      li.firstChild.textContent = `${date} · ${MODE_LABEL[s.mode] ?? s.mode}`;
      li.lastChild.textContent = `${s.strikes} golpes · ${fmtElapsed(s.durationMs)} · +${s.xp} XP`;
      return li;
    }),
  );
}

// ---------- calibração ----------
async function startCalibration() {
  if (recorder) return;
  unlockAudio();
  if (!session) {
    if (!(await startCamera())) return;
    startSession({ mode: 'livre', save: false });
  }
  recorder = new Recorder({
    model: el.model.value,
    stance: el.stance.value,
    sensitivity: Number(el.sensitivity.value),
    width: el.video.videoWidth,
    height: el.video.videoHeight,
    userAgent: navigator.userAgent,
  });
  recorder.start(performance.now());
  el.btnCalib.disabled = true;
  el.stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function tickCalibration(now) {
  const st = recorder.step(now);
  if (st.done) {
    calibFile = recorder.toFile();
    recorder = null;
    el.btnCalib.disabled = false;
    el.bigText.hidden = true;
    el.phase.hidden = true;
    say('Pronto! Obrigada.');
    endSession({ save: false, quiet: true });
    el.calibDone.showModal();
    return;
  }
  el.phase.hidden = false;
  el.phase.className = 'phase warm';
  el.phaseName.textContent = `Calibração · ${st.seg.text}`;
  el.phaseTime.textContent = fmtTime(st.remaining * 1000);
  if (st.changed) {
    say(st.seg.say);
    showBigText(st.seg.text);
    setTimeout(() => {
      if (recorder) el.bigText.hidden = true;
    }, 1500);
  }
}

async function saveCalibration() {
  if (!calibFile) return;
  try {
    if (navigator.canShare?.({ files: [calibFile] })) {
      await navigator.share({ files: [calibFile], title: 'Calibração Thai Girl' });
      return;
    }
  } catch (err) {
    if (err?.name === 'AbortError') return;
  }
  const url = URL.createObjectURL(calibFile);
  const a = Object.assign(document.createElement('a'), { href: url, download: calibFile.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ---------- eventos ----------
el.btnStart.addEventListener('click', onStartClick);
el.btnEnd.addEventListener('click', () => {
  if (recorder) {
    recorder = null;
    el.btnCalib.disabled = false;
  }
  endSession({ completed: false });
});
el.btnCalib.addEventListener('click', startCalibration);
el.calibSave.addEventListener('click', saveCalibration);
el.calibClose.addEventListener('click', () => el.calibDone.close());
el.btnPause.addEventListener('click', togglePause);
el.fileVideo.addEventListener('change', () => {
  const f = el.fileVideo.files[0];
  if (f) {
    unlockAudio();
    startFile(f);
  }
  el.fileVideo.value = '';
});
el.stance.addEventListener('change', () => detector.setOptions({ stance: el.stance.value }));
el.sensitivity.addEventListener('input', () => {
  const s = Number(el.sensitivity.value);
  el.sensOut.textContent = s.toFixed(1);
  detector.setOptions({ sensitivity: s });
});
el.model.addEventListener('change', () => loadModel(el.model.value));
el.mirror.addEventListener('change', applyMirror);
el.debug.addEventListener('change', () => (el.debugOut.hidden = !el.debug.checked));
el.sumClose.addEventListener('click', () => {
  el.summary.close();
  renderStats();
});
el.btnClear.addEventListener('click', () => {
  if (!confirm('Apagar todo o seu progresso neste aparelho? Isso não pode ser desfeito.')) return;
  clearProgress();
  progress = loadProgress();
  renderProgress();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && session?.workout && !session.paused) togglePause();
  if (document.visibilityState === 'visible' && session && !wakeLock) requestWakeLock();
});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

renderLevels();
renderModeSetup();
buildTypeBars();
renderStats();
renderTechniques();
renderProgress();
loadModel(el.model.value);
