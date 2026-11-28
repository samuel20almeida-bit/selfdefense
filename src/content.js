// Conteúdo do app: níveis de treino, combinações, aquecimento e fichas de técnica.
//
// IMPORTANTE: textos técnicos escritos como primeira versão. Antes de divulgar
// o app, devem ser revisados por uma professora ou professor de Muay Thai.

export const LEVELS = [
  {
    id: 'iniciante',
    name: 'Iniciante',
    description: 'Guarda, socos retos, teep e joelhada.',
    rounds: 3,
    roundSec: 120,
    restSec: 60,
    combos: [
      ['jab'],
      ['jab', 'direto'],
      ['teep'],
      ['direto', 'joelhada'],
      ['jab', 'jab', 'direto'],
      ['jab', 'teep'],
      ['jab', 'direto', 'joelhada'],
    ],
  },
  {
    id: 'intermediario',
    name: 'Intermediário',
    description: 'Entram gancho, uppercut, cotovelada e chute circular.',
    rounds: 4,
    roundSec: 150,
    restSec: 60,
    combos: [
      ['jab', 'direto', 'chute'],
      ['jab', 'cotovelada'],
      ['teep', 'jab', 'direto'],
      ['gancho', 'joelhada'],
      ['direto', 'gancho', 'chute'],
      ['jab', 'uppercut', 'gancho'],
      ['jab', 'direto', 'cotovelada', 'joelhada'],
    ],
  },
  {
    id: 'avancado',
    name: 'Avançado',
    description: 'Combinações longas misturando as oito armas.',
    rounds: 5,
    roundSec: 180,
    restSec: 60,
    combos: [
      ['jab', 'direto', 'gancho', 'chute'],
      ['teep', 'jab', 'direto', 'joelhada'],
      ['jab', 'cotovelada', 'cotovelada', 'joelhada'],
      ['direto', 'gancho', 'direto', 'chute'],
      ['jab', 'uppercut', 'gancho', 'joelhada', 'joelhada'],
      ['teep', 'teep', 'chute'],
      ['jab', 'direto', 'gancho', 'cotovelada', 'joelhada'],
    ],
  },
];

export const WARMUP = {
  seconds: 90,
  steps: [
    'Aquecimento. Polichinelos, num ritmo confortável.',
    'Gire os ombros para trás e para a frente.',
    'Gire o quadril devagar, para os dois lados.',
    'Agachamentos leves.',
    'Eleve os joelhos alternando, no lugar.',
    'Socos leves no ar, soltando os braços.',
  ],
};

export const TECHNIQUES = [
  {
    id: 'guarda',
    name: 'Guarda e base',
    thai: 'Jot muay',
    level: 'iniciante',
    how: [
      'Pés na largura dos ombros, o pé esquerdo um passo à frente (base ortodoxa).',
      'Peso distribuído, joelhos levemente dobrados, calcanhar de trás um pouco elevado.',
      'Mãos na altura das sobrancelhas, cotovelos fechados protegendo as costelas.',
      'Queixo levemente abaixado, olhos à frente.',
    ],
    mistakes: ['Baixar as mãos depois de golpear.', 'Pés alinhados um ao lado do outro (perde o equilíbrio).'],
    daily:
      'A guarda é a sua posição de partida para tudo: protege o rosto e deixa você pronta para se afastar ou reagir.',
  },
  {
    id: 'jab',
    name: 'Jab',
    thai: 'Mat trong (mão da frente)',
    level: 'iniciante',
    how: [
      'Da guarda, estique o braço da frente em linha reta.',
      'Gire o punho no final, com a palma para baixo.',
      'A outra mão fica no rosto.',
      'Volte pelo mesmo caminho, rápido.',
    ],
    mistakes: ['Abrir o cotovelo para o lado.', 'Deixar o braço esticado depois do golpe.'],
    daily: 'Rápido e difícil de ver chegando: mantém alguém à distância e abre caminho para você sair.',
  },
  {
    id: 'direto',
    name: 'Direto',
    thai: 'Mat trong (mão de trás)',
    level: 'iniciante',
    how: [
      'Gire o quadril e o pé de trás, como quem amassa algo no chão com a ponta do pé.',
      'Estique o braço de trás em linha reta, usando a força da rotação.',
      'A mão da frente protege o rosto.',
      'Volte para a guarda.',
    ],
    mistakes: ['Socar só com o braço, sem girar o quadril.', 'Inclinar o corpo demais para a frente.'],
    daily: 'É o seu golpe de mão mais forte. Usado junto com o jab, cria a abertura para se afastar.',
  },
  {
    id: 'gancho',
    name: 'Gancho',
    thai: 'Mat wiang san',
    level: 'intermediario',
    how: [
      'Cotovelo dobrado em cerca de 90°, braço na altura do ombro.',
      'Gire o quadril e o pé do mesmo lado do braço.',
      'O punho faz um arco curto em direção ao centro.',
    ],
    mistakes: ['Abrir demais o arco (fica lento e previsível).', 'Baixar a outra mão.'],
    daily: 'Funciona a curta distância, quando a pessoa já está perto demais para um soco reto.',
  },
  {
    id: 'uppercut',
    name: 'Uppercut',
    thai: 'Mat seuy',
    level: 'intermediario',
    how: [
      'Dobre levemente os joelhos.',
      'Suba o punho de baixo para cima, com a palma virada para você.',
      'A força vem das pernas e do quadril, não só do braço.',
    ],
    mistakes: ['Baixar a mão antes de subir (avisa o golpe).', 'Subir longe demais do corpo.'],
    daily: 'Útil quando alguém está muito próximo e inclinado na sua direção.',
  },
  {
    id: 'cotovelada',
    name: 'Cotovelada',
    thai: 'Sok',
    level: 'intermediario',
    how: [
      'Dobre o braço por completo, com a mão perto do próprio ombro.',
      'Gire o quadril e passe a ponta do cotovelo na horizontal, na altura do rosto.',
      'A outra mão fica na guarda.',
    ],
    mistakes: ['Abrir o braço (o golpe tem que ser curto).', 'Não girar o corpo.'],
    daily:
      'Uma das armas mais fortes a curta distância: funciona colada, quando não há espaço para socar.',
  },
  {
    id: 'joelhada',
    name: 'Joelhada',
    thai: 'Khao trong',
    level: 'iniciante',
    how: [
      'Se precisar, segure com as mãos à frente, como se puxasse algo para baixo.',
      'Suba o joelho de trás com força, para a frente e para cima.',
      'Empurre o quadril para a frente e fique na ponta do pé de apoio.',
    ],
    mistakes: ['Subir o joelho sem projetar o quadril.', 'Perder o equilíbrio para trás.'],
    daily: 'A curta distância, quando alguém te agarra, é um dos golpes mais fortes que existem.',
  },
  {
    id: 'teep',
    name: 'Teep',
    thai: 'Teep trong',
    level: 'iniciante',
    how: [
      'Suba o joelho (da perna da frente ou de trás) até a altura da cintura.',
      'Estique a perna empurrando com a sola ou a ponta do pé, na altura do abdômen.',
      'Projete o quadril para a frente e volte o pé para a base.',
    ],
    mistakes: ['Chutar sem subir o joelho antes.', 'Inclinar o tronco demais para trás.'],
    daily: 'É um "empurrão" com a perna: cria distância de quem se aproxima demais, e distância é o que você precisa para sair.',
  },
  {
    id: 'chute',
    name: 'Chute circular',
    thai: 'Tae tad',
    level: 'intermediario',
    how: [
      'Dê um pequeno passo para o lado com o pé da frente.',
      'Gire sobre a ponta do pé de apoio, girando o quadril por completo.',
      'Acerte com a canela, não com o pé, e mantenha a perna quase esticada.',
      'O braço do mesmo lado desce para dar impulso; o outro protege o rosto.',
    ],
    mistakes: ['Não girar o pé de apoio (sobrecarrega o joelho).', 'Chutar alto antes de dominar o chute baixo.'],
    daily:
      'O golpe mais forte do Muay Thai. No dia a dia, prefira o chute baixo, na coxa: é mais rápido e você corre menos risco de perder o equilíbrio.',
  },
];

export const SAFETY_NOTE =
  'O treino te deixa mais forte, rápida e confiante. Mas, numa situação real, o objetivo nunca é "vencer": é criar uma chance de sair e pedir ajuda.';

// ---------------------------------------------------------------------------
// Programa de 4 semanas para iniciantes: 3 treinos por semana, ~13-18 min.
// Cada treino tem aquecimento, um round técnico lento com o golpe do dia,
// rounds com combinações (só com golpes já ensinados) e alongamento.
// A ordem dos golpes segue a progressão comum no Muay Thai: guarda e socos
// retos, teep, joelhada, golpes curtos (gancho e cotovelada), uppercut e,
// por último, o chute circular, que exige mais equilíbrio.
//
// IMPORTANTE: primeira versão; deve ser revisada por uma professora ou
// professor de Muay Thai antes de divulgar.

export const COOLDOWN = {
  seconds: 90,
  steps: [
    'Alongamento. Ande devagar e solte os braços.',
    'Puxe um braço sobre o peito, segure, e troque de lado.',
    'Segure o pé atrás para alongar a coxa, um lado de cada vez.',
    'Respire fundo três vezes, bem devagar. Ótimo trabalho.',
  ],
};

export const PROGRAM_WEEKS = [
  { week: 1, title: 'Base e guarda', goal: 'Postura, guarda, socos retos e o teep para criar distância.' },
  { week: 2, title: 'Joelhos e combinações', goal: 'A joelhada e as primeiras combinações, sempre com a guarda alta.' },
  { week: 3, title: 'Curta distância', goal: 'Gancho e cotovelada: o que fazer quando alguém está perto demais.' },
  { week: 4, title: 'Chute e tudo junto', goal: 'Uppercut, chute circular baixo e um treino final com as oito armas.' },
];

export const PROGRAM = [
  {
    id: 'p01',
    week: 1,
    title: 'Guarda e jab',
    learn: ['guarda', 'jab'],
    tip: 'Mãos na altura das sobrancelhas e queixo baixo. Depois de cada jab, a mão volta pelo mesmo caminho até o rosto.',
    drill: ['jab'],
    rounds: 2,
    roundSec: 90,
    restSec: 60,
    combos: [['jab'], ['jab', 'jab']],
  },
  {
    id: 'p02',
    week: 1,
    title: 'Direto e o 1-2',
    learn: ['direto'],
    tip: 'O direto nasce do giro do quadril e do pé de trás. Pense em girar o corpo, não em empurrar o braço.',
    drill: ['direto'],
    rounds: 3,
    roundSec: 90,
    restSec: 60,
    combos: [['jab'], ['direto'], ['jab', 'direto'], ['jab', 'jab', 'direto']],
  },
  {
    id: 'p03',
    week: 1,
    title: 'Teep: o seu espaço',
    learn: ['teep'],
    tip: 'Suba o joelho antes de esticar a perna e empurre com a sola do pé. O teep afasta quem chega perto demais.',
    drill: ['teep'],
    rounds: 3,
    roundSec: 90,
    restSec: 60,
    combos: [['teep'], ['jab', 'direto'], ['jab', 'teep'], ['teep', 'jab', 'direto']],
  },
  {
    id: 'p04',
    week: 2,
    title: 'Joelhada',
    learn: ['joelhada'],
    tip: 'Projete o quadril para a frente e fique na ponta do pé de apoio. A força vem do quadril, não só da perna.',
    drill: ['joelhada'],
    rounds: 3,
    roundSec: 120,
    restSec: 60,
    combos: [['joelhada'], ['direto', 'joelhada'], ['jab', 'direto', 'joelhada'], ['teep']],
  },
  {
    id: 'p05',
    week: 2,
    title: 'Guarda alta o tempo todo',
    learn: [],
    tip: 'A mão que não está golpeando fica colada no rosto. O app avisa quando a guarda cai: tente terminar sem nenhum aviso.',
    drill: ['jab', 'direto'],
    rounds: 3,
    roundSec: 120,
    restSec: 60,
    combos: [['jab', 'direto'], ['jab', 'jab', 'direto'], ['jab', 'direto', 'joelhada'], ['teep', 'jab', 'direto']],
  },
  {
    id: 'p06',
    week: 2,
    title: 'Distância',
    learn: [],
    tip: 'Teep para afastar, socos para entrar, joelhada quando estiver perto. Pense sempre em criar espaço para sair.',
    drill: ['teep', 'joelhada'],
    rounds: 3,
    roundSec: 120,
    restSec: 60,
    combos: [['teep', 'jab', 'direto'], ['jab', 'teep'], ['direto', 'joelhada'], ['teep', 'teep'], ['jab', 'direto', 'joelhada', 'teep']],
  },
  {
    id: 'p07',
    week: 3,
    title: 'Gancho',
    learn: ['gancho'],
    tip: 'Cotovelo na altura do ombro e braço dobrado em 90°. O gancho é curto: gire o quadril junto com o braço.',
    drill: ['gancho'],
    rounds: 3,
    roundSec: 120,
    restSec: 60,
    combos: [['gancho'], ['jab', 'gancho'], ['jab', 'direto', 'gancho'], ['gancho', 'joelhada']],
  },
  {
    id: 'p08',
    week: 3,
    title: 'Cotovelada',
    learn: ['cotovelada'],
    tip: 'Braço totalmente dobrado, mão perto do próprio ombro. É um golpe curto, para quando não há espaço para socar.',
    drill: ['cotovelada'],
    rounds: 3,
    roundSec: 120,
    restSec: 60,
    combos: [['cotovelada'], ['jab', 'cotovelada'], ['direto', 'cotovelada', 'joelhada'], ['jab', 'direto', 'gancho']],
  },
  {
    id: 'p09',
    week: 3,
    title: 'Colada e saindo',
    learn: [],
    tip: 'Se alguém está perto demais: cotovelada ou joelhada, depois teep para abrir distância. O objetivo é sempre sair.',
    drill: ['cotovelada', 'joelhada'],
    rounds: 4,
    roundSec: 120,
    restSec: 60,
    combos: [['cotovelada', 'joelhada'], ['gancho', 'joelhada'], ['cotovelada', 'joelhada', 'teep'], ['jab', 'direto', 'gancho'], ['joelhada', 'joelhada', 'teep']],
  },
  {
    id: 'p10',
    week: 4,
    title: 'Uppercut',
    learn: ['uppercut'],
    tip: 'Dobre um pouco os joelhos e suba o punho de baixo para cima, perto do corpo. A força vem das pernas.',
    drill: ['uppercut'],
    rounds: 4,
    roundSec: 120,
    restSec: 60,
    combos: [['uppercut'], ['jab', 'uppercut'], ['direto', 'uppercut', 'gancho'], ['jab', 'direto', 'joelhada']],
  },
  {
    id: 'p11',
    week: 4,
    title: 'Chute circular baixo',
    learn: ['chute'],
    tip: 'Gire o pé de apoio e acerte com a canela, na altura da coxa. Comece devagar: equilíbrio antes de força.',
    drill: ['chute'],
    rounds: 4,
    roundSec: 120,
    restSec: 60,
    combos: [['chute'], ['jab', 'direto', 'chute'], ['teep', 'chute'], ['jab', 'chute']],
  },
  {
    id: 'p12',
    week: 4,
    title: 'Treino final: as oito armas',
    learn: [],
    tip: 'Mantenha a guarda e termine todos os rounds. Depois, faça o teste de 30 segundos e compare com o seu começo.',
    drill: ['jab', 'direto', 'teep', 'joelhada'],
    rounds: 4,
    roundSec: 150,
    restSec: 60,
    combos: [
      ['jab', 'direto', 'chute'],
      ['teep', 'jab', 'direto', 'joelhada'],
      ['jab', 'cotovelada', 'joelhada'],
      ['direto', 'gancho', 'chute'],
      ['jab', 'uppercut', 'gancho'],
      ['cotovelada', 'joelhada', 'teep'],
    ],
  },
];
