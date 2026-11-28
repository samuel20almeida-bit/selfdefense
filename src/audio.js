// Sons gerados no próprio navegador (sem arquivos de áudio) e voz sintetizada.

let ctx = null;

function audio() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// No iPhone, áudio e voz só funcionam depois de um toque da usuária.
// Chamar isto dentro do clique em "Começar".
export function unlockAudio() {
  try {
    audio();
    if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
  } catch {
    // sem áudio: o app continua funcionando
  }
}

export function beep(freq = 880, dur = 0.12, vol = 0.15) {
  try {
    const a = audio();
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, a.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
    osc.connect(gain).connect(a.destination);
    osc.start();
    osc.stop(a.currentTime + dur + 0.01);
  } catch {
    // ignora
  }
}

// Sino de round: algumas frequências "metálicas" que decaem devagar.
export function bell(times = 1) {
  try {
    const a = audio();
    for (let i = 0; i < times; i++) {
      const t0 = a.currentTime + i * 0.32;
      for (const [f, v] of [[830, 0.22], [1660, 0.08], [2490, 0.05], [3320, 0.03]]) {
        const osc = a.createOscillator();
        const gain = a.createGain();
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(v, t0 + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.4);
        osc.connect(gain).connect(a.destination);
        osc.start(t0);
        osc.stop(t0 + 1.5);
      }
    }
  } catch {
    // ignora
  }
}

let voice = null;
function pickVoice() {
  const voices = speechSynthesis.getVoices();
  voice =
    voices.find((v) => v.lang === 'pt-BR' && /female|luciana|francisca|maria|vitoria|feminina/i.test(v.name)) ||
    voices.find((v) => v.lang === 'pt-BR') ||
    voices.find((v) => v.lang?.startsWith('pt')) ||
    null;
}
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
}

let current = null; // referência mantida para o iOS não descartar a fala antes do fim

// onEnd é chamado quando a fala termina (ou não pode acontecer).
export function speak(text, { interrupt = true, rate = 1.1, onEnd } = {}) {
  if (!('speechSynthesis' in window)) {
    onEnd?.();
    return;
  }
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'pt-BR';
    u.rate = rate;
    if (voice) u.voice = voice;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      if (current === u) current = null;
      onEnd?.();
    };
    u.onend = finish;
    u.onerror = finish;
    if (interrupt) speechSynthesis.cancel();
    current = u;
    speechSynthesis.speak(u);
  } catch {
    onEnd?.();
  }
}

export function stopSpeaking() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
