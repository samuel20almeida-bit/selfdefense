import { PunchDetector, PUNCH_NAMES } from './punch.js';

// MediaPipe é carregado de uma CDN pública, com versão fixa.
const MP_VERSION = '0.10.35';
const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODELS = {
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
};
const TYPES = ['jab', 'direto', 'gancho', 'uppercut'];
const COLORS = { jab: '#4da3ff', direto: '#ff5a36', gancho: '#c77dff', uppercut: '#3ccf7a' };
const ARM = { left: [11, 13, 15], right: [12, 14, 16] };

const $ = (id) => document.getElementById(id);
const el = {
  status: $('status'),
  stage: $('stage'),
  video: $('video'),
  canvas: $('overlay'),
  flash: $('flash'),
  callout: $('callout'),
  placeholder: $('placeholder'),
  btnCamera: $('btnCamera'),
  fileVideo: $('fileVideo'),
  btnStop: $('btnStop'),
  btnReset: $('btnReset'),
  stance: $('stance'),
  sensitivity: $('sensitivity'),
  sensOut: $('sensOut'),
  model: $('model'),
  mirror: $('mirror'),
  sound: $('sound'),
  debug: $('debug'),
  debugOut: $('debugOut'),
  total: $('total'),
  ppm: $('ppm'),
  timer: $('timer'),
  types: $('types'),
  handLeft: $('handLeft'),
  handRight: $('handRight'),
  guardDown: $('guardDown'),
  btnChallenge: $('btnChallenge'),
  challengeScore: $('challengeScore'),
  history: $('history'),
};
const ctx = el.canvas.getContext('2d');

let vision = null; // módulo do MediaPipe
let fileset = null;
let landmarker = null;
let stream = null;
let running = false;
let lastVideoTime = -1;
let lastFrameT = 0;
let fps = 0;
const detector = new PunchDetector();
const highlight = { left: 0, right: 0, color: { left: '#fff', right: '#fff' } };

// ---------- sessão ----------
const session = {
  punches: [],
  elapsedMs: 0,
  runningSince: null,
};
const elapsed = () => session.elapsedMs + (session.runningSince ? performance.now() - session.runningSince : 0);

function resetSession() {
  session.punches = [];
  session.elapsedMs = 0;
  session.runningSince = running ? performance.now() : null;
  detector.reset();
  el.history.innerHTML = '';
  challenge.hits = 0;
  challenge.attempts = 0;
  renderStats();
  renderChallenge();
}

// ---------- modelo ----------
function setStatus(text, kind = '') {
  el.status.textContent = text;
  el.status.className = `status ${kind}`;
}

async function loadModel(kind) {
  setStatus('Carregando modelo…');
  el.btnCamera.disabled = true;
  try {
    if (!vision) {
      vision = await import(`${MP_URL}/vision_bundle.mjs`);
      fileset = await vision.FilesetResolver.forVisionTasks(`${MP_URL}/wasm`);
    }
    if (landmarker) landmarker.close();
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
    el.btnCamera.disabled = false;
  } catch (err) {
    console.error(err);
    setStatus('Não foi possível carregar o modelo. Verifique a conexão e recarregue.', 'err');
  }
}

// ---------- fontes de vídeo ----------
async function startCamera() {
  stopSource();
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
  } catch (err) {
    console.error(err);
    setStatus('Sem acesso à câmera. Permita o uso da câmera no navegador (a página precisa estar em https).', 'err');
    return;
  }
  el.video.srcObject = stream;
  el.mirror.checked = true;
  applyMirror();
  await el.video.play();
  begin();
}

async function startFile(file) {
  stopSource();
  el.video.srcObject = null;
  el.video.src = URL.createObjectURL(file);
  el.mirror.checked = false;
  applyMirror();
  await el.video.play();
  begin();
}

function begin() {
  running = true;
  lastVideoTime = -1;
  detector.reset();
  session.runningSince = performance.now();
  el.placeholder.hidden = true;
  el.btnStop.disabled = false;
  requestAnimationFrame(loop);
}

function stopSource() {
  if (session.runningSince) {
    session.elapsedMs += performance.now() - session.runningSince;
    session.runningSince = null;
  }
  running = false;
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  el.video.pause();
  if (el.video.src) URL.revokeObjectURL(el.video.src);
  el.video.removeAttribute('src');
  el.btnStop.disabled = true;
  stopChallenge();
}

function applyMirror() {
  el.stage.classList.toggle('mirrored', el.mirror.checked);
}

// ---------- laço principal ----------
function loop() {
  if (!running) return;
  const v = el.video;
  if (v.ended) {
    stopSource();
    el.placeholder.hidden = false;
    return;
  }
  if (landmarker && v.readyState >= 2 && v.currentTime !== lastVideoTime) {
    lastVideoTime = v.currentTime;
    const now = performance.now();
    fps = fps * 0.9 + (1000 / Math.max(1, now - lastFrameT)) * 0.1;
    lastFrameT = now;
    if (el.canvas.width !== v.videoWidth) {
      el.canvas.width = v.videoWidth;
      el.canvas.height = v.videoHeight;
    }
    const result = landmarker.detectForVideo(v, now);
    const image = result.landmarks?.[0];
    const world = result.worldLandmarks?.[0];
    if (world) for (const p of detector.update(world, now)) onPunch(p);
    draw(image, now);
    if (el.debug.checked) renderDebug(!!image);
  }
  renderClock();
  requestAnimationFrame(loop);
}

// ---------- desenho ----------
function draw(lm, now) {
  const { width: w, height: h } = el.canvas;
  ctx.clearRect(0, 0, w, h);
  if (!lm) return;
  const conns = vision.PoseLandmarker.POSE_CONNECTIONS;
  ctx.lineWidth = Math.max(2, w / 320);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  for (const { start, end } of conns) {
    if (start < 11 || end < 11) continue; // ignora o rosto
    line(lm[start], lm[end]);
  }
  // Destaca o braço que acabou de golpear.
  for (const side of ['left', 'right']) {
    const k = Math.max(0, 1 - (now - highlight[side]) / 350);
    if (k <= 0) continue;
    ctx.globalAlpha = k;
    ctx.lineWidth = Math.max(6, w / 110);
    ctx.strokeStyle = highlight.color[side];
    const [s, e, wr] = ARM[side];
    line(lm[s], lm[e]);
    line(lm[e], lm[wr]);
    ctx.globalAlpha = 1;
    ctx.lineWidth = Math.max(2, w / 320);
  }
  ctx.fillStyle = '#fff';
  for (let i = 11; i < lm.length; i++) {
    if ((lm[i].visibility ?? 1) < 0.4) continue;
    ctx.beginPath();
    ctx.arc(lm[i].x * w, lm[i].y * h, Math.max(3, w / 220), 0, Math.PI * 2);
    ctx.fill();
  }

  function line(a, b) {
    if ((a.visibility ?? 1) < 0.4 || (b.visibility ?? 1) < 0.4) return;
    ctx.beginPath();
    ctx.moveTo(a.x * w, a.y * h);
    ctx.lineTo(b.x * w, b.y * h);
    ctx.stroke();
  }
}

// ---------- golpes ----------
const handName = (hand) => (hand === 'left' ? 'esquerda' : 'direita');

function onPunch(p) {
  p.at = elapsed();
  session.punches.push(p);
  highlight[p.hand] = performance.now();
  highlight.color[p.hand] = COLORS[p.type];
  showFlash(p);
  beep(p.type);
  addHistory(p);
  challenge.check(p);
  renderStats();
}

let flashTimer = 0;
function showFlash(p) {
  el.flash.innerHTML = '';
  el.flash.style.color = COLORS[p.type];
  el.flash.append(p.name);
  if (p.guardDown) {
    const small = document.createElement('small');
    small.textContent = 'Guarda baixa!';
    el.flash.append(small);
  }
  el.flash.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.flash.classList.remove('show'), 550);
}

function addHistory(p) {
  const li = document.createElement('li');
  const left = document.createElement('span');
  const tag = document.createElement('span');
  tag.className = 'tag';
  tag.style.color = COLORS[p.type];
  tag.textContent = p.name;
  left.append(tag, ` · mão ${handName(p.hand)}`);
  const meta = document.createElement('span');
  meta.className = 'meta';
  meta.textContent = `${p.speed.toFixed(1)} m/s · ${p.durationMs} ms${p.guardDown ? ' · guarda baixa' : ''}`;
  li.append(left, meta);
  el.history.prepend(li);
  while (el.history.children.length > 30) el.history.lastChild.remove();
}

let audioCtx = null;
function beep(type) {
  if (!el.sound.checked) return;
  try {
    audioCtx ??= new AudioContext();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = { jab: 880, direto: 660, gancho: 520, uppercut: 1040 }[type];
    gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.12);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.13);
  } catch {
    // áudio indisponível: ignora
  }
}

// ---------- estatísticas ----------
function buildTypeBars() {
  el.types.innerHTML = '';
  for (const t of TYPES) {
    const li = document.createElement('li');
    li.innerHTML = `<span>${PUNCH_NAMES[t]}</span><span class="track"><span class="fill" style="background:${COLORS[t]}"></span></span><span class="count">0</span>`;
    li.dataset.type = t;
    el.types.append(li);
  }
}

function renderStats() {
  const ps = session.punches;
  el.total.textContent = ps.length;
  const counts = Object.fromEntries(TYPES.map((t) => [t, 0]));
  let left = 0;
  let guard = 0;
  for (const p of ps) {
    counts[p.type]++;
    if (p.hand === 'left') left++;
    if (p.guardDown) guard++;
  }
  const max = Math.max(1, ...Object.values(counts));
  for (const li of el.types.children) {
    const c = counts[li.dataset.type];
    li.querySelector('.count').textContent = c;
    li.querySelector('.fill').style.width = `${(c / max) * 100}%`;
  }
  el.handLeft.textContent = left;
  el.handRight.textContent = ps.length - left;
  el.guardDown.textContent = guard;
  renderClock();
}

function renderClock() {
  const ms = elapsed();
  const s = Math.floor(ms / 1000);
  el.timer.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  // Golpes por minuto nos últimos 60 segundos.
  const windowMs = Math.min(60000, ms);
  if (windowMs < 5000) {
    el.ppm.textContent = '0';
    return;
  }
  const recent = session.punches.filter((p) => p.at >= ms - windowMs).length;
  el.ppm.textContent = Math.round((recent / windowMs) * 60000);
}

function renderDebug(hasPose) {
  el.debugOut.hidden = false;
  const fmt = (side) => {
    const l = detector.live[side];
    if (!l) return `${side}: —`;
    return `${side === 'left' ? 'esq' : 'dir'}: ${l.state.padEnd(11)} vel ${l.speed.toFixed(2)} m/s  ext ${l.ext.toFixed(2)}  cotovelo ${l.angle.toFixed(0)}°`;
  };
  el.debugOut.textContent = `pose: ${hasPose ? 'sim' : 'não'}  ~${fps.toFixed(0)} fps\n${fmt('left')}\n${fmt('right')}`;
}

// ---------- modo desafio ----------
const challenge = {
  active: false,
  timer: 0,
  current: null, // { type, until }
  hits: 0,
  attempts: 0,
  check(p) {
    if (!this.active || !this.current || this.current.done) return;
    if (performance.now() > this.current.until) return;
    if (p.type === this.current.type) {
      this.current.done = true;
      this.hits++;
      el.callout.className = 'callout hit';
      renderChallenge();
    }
  },
};

function nextCallout() {
  if (!challenge.active) return;
  if (challenge.current && !challenge.current.done) el.callout.className = 'callout miss';
  setTimeout(() => {
    if (!challenge.active) return;
    const type = TYPES[Math.floor(Math.random() * TYPES.length)];
    challenge.current = { type, until: performance.now() + 1700, done: false };
    challenge.attempts++;
    el.callout.hidden = false;
    el.callout.className = 'callout';
    el.callout.textContent = PUNCH_NAMES[type];
    speak(PUNCH_NAMES[type]);
    renderChallenge();
  }, 500);
  challenge.timer = setTimeout(nextCallout, 2800);
}

function speak(text) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'pt-BR';
  u.rate = 1.15;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

function startChallenge() {
  challenge.active = true;
  challenge.hits = 0;
  challenge.attempts = 0;
  el.btnChallenge.textContent = 'Parar desafio';
  renderChallenge();
  nextCallout();
}

function stopChallenge() {
  challenge.active = false;
  clearTimeout(challenge.timer);
  challenge.current = null;
  el.callout.hidden = true;
  el.btnChallenge.textContent = 'Começar desafio';
}

function renderChallenge() {
  el.challengeScore.textContent = challenge.attempts ? `${challenge.hits} de ${challenge.attempts}` : '—';
}

// ---------- eventos ----------
el.btnCamera.addEventListener('click', startCamera);
el.fileVideo.addEventListener('change', () => {
  const f = el.fileVideo.files[0];
  if (f) startFile(f);
  el.fileVideo.value = '';
});
el.btnStop.addEventListener('click', () => {
  stopSource();
  el.placeholder.hidden = false;
  ctx.clearRect(0, 0, el.canvas.width, el.canvas.height);
});
el.btnReset.addEventListener('click', resetSession);
el.stance.addEventListener('change', () => detector.setOptions({ stance: el.stance.value }));
el.sensitivity.addEventListener('input', () => {
  const s = Number(el.sensitivity.value);
  el.sensOut.textContent = s.toFixed(1);
  detector.setOptions({ sensitivity: s });
});
el.model.addEventListener('change', () => loadModel(el.model.value));
el.mirror.addEventListener('change', applyMirror);
el.debug.addEventListener('change', () => {
  el.debugOut.hidden = !el.debug.checked;
});
el.btnChallenge.addEventListener('click', () => (challenge.active ? stopChallenge() : startChallenge()));

buildTypeBars();
renderStats();
loadModel(el.model.value);
