// Progresso da aluna: histórico, XP, nível, sequência de dias e conquistas.
// Fica salvo só no aparelho (localStorage). As funções de cálculo são puras
// para poderem ser testadas.

const KEY = 'thaigirl:progresso:v1';

export const RANKS = [
  { xp: 0, name: 'Iniciante' },
  { xp: 500, name: 'Aprendiz' },
  { xp: 2000, name: 'Guerreira' },
  { xp: 6000, name: 'Nak Muay' },
  { xp: 15000, name: 'Mestra' },
];

export const ACHIEVEMENTS = [
  { id: 'primeiro-treino', name: 'Primeiro treino', desc: 'Concluiu o primeiro treino.' },
  { id: '100-golpes', name: 'Cem num dia', desc: '100 golpes em um único treino.' },
  { id: '1000-golpes', name: 'Mil golpes', desc: '1.000 golpes no total.' },
  { id: 'oito-armas', name: 'As oito armas', desc: 'Usou os 8 tipos de golpe.' },
  { id: 'sequencia-3', name: 'Constância', desc: 'Treinou 3 dias seguidos.' },
  { id: 'sequencia-7', name: 'Uma semana inteira', desc: 'Treinou 7 dias seguidos.' },
  { id: 'treino-completo', name: 'Até o último round', desc: 'Concluiu um treino guiado inteiro.' },
  { id: 'programa-semana-1', name: 'Primeira semana', desc: 'Concluiu a semana 1 do programa.' },
  { id: 'programa-completo', name: '4 semanas', desc: 'Concluiu o programa para iniciantes.' },
];

export function emptyProgress() {
  return {
    sessions: [],
    totalStrikes: 0,
    xp: 0,
    counts: {},
    streak: { count: 0, lastDay: null },
    best30: 0,
    achievements: [],
    program: { done: [] }, // ids dos treinos do programa concluídos
  };
}

export function rankFor(xp) {
  let i = 0;
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1].xp) i++;
  const next = RANKS[i + 1];
  return {
    name: RANKS[i].name,
    index: i,
    next: next?.name ?? null,
    toNext: next ? next.xp - xp : 0,
    fraction: next ? (xp - RANKS[i].xp) / (next.xp - RANKS[i].xp) : 1,
  };
}

// Dia local no formato AAAA-MM-DD.
export function dayKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysBetween(a, b) {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86400000);
}

export function sessionXp(s) {
  return s.strikes + 30 * (s.roundsDone ?? 0) + 15 * (s.comboHits ?? 0) + (s.completed ? 100 : 0) + (s.programId && s.completed ? 50 : 0) + 20;
}

// Registra um treino. Devolve o novo progresso e as conquistas desbloqueadas.
// session: { date, mode, durationMs, strikes, counts, comboHits, comboTotal, roundsDone, completed, test30 }
export function addSession(progress, session) {
  const p = structuredClone(progress);
  const xp = sessionXp(session);
  p.sessions.unshift({ ...session, xp });
  p.sessions = p.sessions.slice(0, 200);
  p.totalStrikes += session.strikes;
  p.xp += xp;
  for (const [k, n] of Object.entries(session.counts ?? {})) p.counts[k] = (p.counts[k] ?? 0) + n;
  if (session.test30 != null) p.best30 = Math.max(p.best30, session.test30);

  const today = dayKey(session.date);
  if (p.streak.lastDay !== today) {
    const gap = p.streak.lastDay ? daysBetween(p.streak.lastDay, today) : null;
    p.streak.count = gap === 1 ? p.streak.count + 1 : 1;
    p.streak.lastDay = today;
  }

  const unlocked = [];
  const unlock = (id) => {
    if (!p.achievements.includes(id)) {
      p.achievements.push(id);
      unlocked.push(ACHIEVEMENTS.find((a) => a.id === id));
    }
  };
  unlock('primeiro-treino');
  if (session.strikes >= 100) unlock('100-golpes');
  if (p.totalStrikes >= 1000) unlock('1000-golpes');
  if (Object.values(p.counts).filter((n) => n > 0).length >= 8) unlock('oito-armas');
  if (p.streak.count >= 3) unlock('sequencia-3');
  if (p.streak.count >= 7) unlock('sequencia-7');
  if (session.completed) unlock('treino-completo');
  if (session.programId && session.completed) {
    p.program ??= { done: [] };
    if (!p.program.done.includes(session.programId)) p.program.done.push(session.programId);
    const weekIds = session.programWeekIds ?? [];
    if (session.programWeek === 1 && weekIds.length && weekIds.every((id) => p.program.done.includes(id))) unlock('programa-semana-1');
    if (session.programTotal && p.program.done.length >= session.programTotal) unlock('programa-completo');
  }
  return { progress: p, unlocked, xp };
}

// Sequência "viva": conta só se o último treino foi hoje ou ontem.
export function currentStreak(progress, now = Date.now()) {
  const { lastDay, count } = progress.streak;
  if (!lastDay) return 0;
  return daysBetween(lastDay, dayKey(now)) <= 1 ? count : 0;
}

export function loadProgress() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = { ...emptyProgress(), ...JSON.parse(raw) };
      p.program ??= { done: [] };
      return p;
    }
  } catch {
    // armazenamento indisponível (aba privativa etc.)
  }
  return emptyProgress();
}

export function saveProgress(p) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}

export function clearProgress() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignora
  }
}
