// Regras do programa de 4 semanas: qual é o próximo treino, quais estão
// liberados e se a aluna já treinou hoje. Funções puras, testáveis.
import { PROGRAM, PROGRAM_WEEKS } from './content.js';
import { dayKey } from './progress.js';

// Próximo treino: o primeiro ainda não concluído (ou null, se acabou).
export function nextSession(done, program = PROGRAM) {
  return program.find((s) => !done.includes(s.id)) ?? null;
}

// 'feito' | 'proximo' | 'bloqueado'. Os treinos são liberados em ordem;
// os já feitos podem ser repetidos.
export function sessionStatus(id, done, program = PROGRAM) {
  if (done.includes(id)) return 'feito';
  return nextSession(done, program)?.id === id ? 'proximo' : 'bloqueado';
}

export function weekInfo(week) {
  return PROGRAM_WEEKS.find((w) => w.week === week);
}

export function weekIds(week, program = PROGRAM) {
  return program.filter((s) => s.week === week).map((s) => s.id);
}

// Número do treino dentro da semana (1, 2 ou 3).
export function dayInWeek(session, program = PROGRAM) {
  return weekIds(session.week, program).indexOf(session.id) + 1;
}

// Golpes que a aluna já aprendeu até este treino (inclusive).
export function learnedUntil(id, program = PROGRAM) {
  const learned = new Set();
  for (const s of program) {
    for (const t of s.learn) learned.add(t);
    if (s.id === id) break;
  }
  return learned;
}

// Já concluiu um treino do programa hoje? (descanso faz parte)
export function trainedProgramToday(sessions, now = Date.now()) {
  const today = dayKey(now);
  return sessions.some((s) => s.programId && s.completed && dayKey(s.date) === today);
}
