# Thai Girl

App web de **Muay Thai para mulheres** que querem treinar em casa e se sentir mais seguras no dia a dia. A câmera do celular reconhece os golpes em tempo real, sem instalar nada e sem custo.

## O que o app faz

- **Reconhece as oito armas do Muay Thai** pela câmera: jab, direto, gancho, uppercut, cotovelada, joelhada, teep e chute circular.
- **Programa de 4 semanas para iniciantes**: 12 treinos (3 por semana) de 9 a 18 minutos. Cada um tem aquecimento, um **round técnico** lento com o golpe do dia, rounds com combinações que só usam golpes já ensinados, e alongamento. Os golpes entram aos poucos: guarda, jab, direto e teep na semana 1; joelhada na 2; gancho e cotovelada na 3; uppercut e chute circular baixo na 4. Os treinos são liberados em ordem, e o app sugere um dia de descanso entre eles.
- **Treino guiado**: aquecimento, rounds com sino e descanso. A voz da treinadora chama combinações ("jab, direto, joelhada") e o app confere se você fez cada golpe na ordem certa. São três níveis: iniciante, intermediário e avançado.
- **Treino livre**: conta os golpes e mostra golpes por minuto, contagem por tipo e por lado, e alerta de guarda baixa.
- **Teste de 30 segundos**: quantos golpes você consegue? Bata o seu recorde.
- **Técnicas**: uma ficha para cada golpe, com como fazer, erros comuns e **para que ele serve no dia a dia**.
- **Progresso**: XP, níveis (Iniciante → Aprendiz → Guerreira → Nak Muay → Mestra), sequência de dias, conquistas e histórico.
- **Ajuda**: botões para ligar 190 e Ligue 180, além do WhatsApp do Ligue 180.
- **Privacidade**: a câmera é processada **só no aparelho**. Nenhuma imagem é enviada para servidores, e o progresso fica salvo no próprio celular.
- **Instalável (PWA)**: dá para adicionar à tela inicial do iPhone e do Android e funciona sem internet depois do primeiro uso.

## Como usar

1. Abra a página. Ela precisa estar em `https` ou em `localhost`, senão o navegador bloqueia a câmera.
2. Apoie o celular e fique a uns 2–3 metros, **de corpo inteiro no quadro**. Sem os pés aparecendo, joelhadas, teep e chutes não são contados, e o app avisa.
3. Escolha o modo e toque em **Começar**.
4. Em **Ajustes**, escolha a base (ortodoxa ou canhota) e ajuste a sensibilidade se golpes não forem contados ou se aparecerem golpes falsos.

**Para instalar no celular:** no iPhone, abra no Safari → Compartilhar → "Adicionar à Tela de Início". No Android, abra no Chrome → menu → "Instalar app".

## Publicar de graça (GitHub Pages)

**Settings → Pages → Build and deployment → Source: Deploy from a branch**, branch `main`, pasta `/ (root)`. O endereço fica `https://<usuario>.github.io/selfdefense/`.

## Rodar no computador

```bash
npm start
```

Depois abra <http://localhost:8080>.

## Testes

```bash
npm test
```

São 38 testes com movimentos sintéticos, sem câmera, vistos como por uma câmera a 45°. Eles cobrem cada um dos oito golpes, casos que **não** devem contar (passo, corpo se mexendo, movimento lento, pernas fora do quadro, braço escondido "copiando" o outro), o treino guiado (fases, combinações, pausa, sincronia com a voz), o programa (liberação em ordem, nenhum golpe cobrado antes de ser ensinado) e o progresso (XP, sequência de dias, conquistas).

## Calibração com movimentos reais

Se os golpes forem contados errado no seu celular:

1. No app, abra **Ajustes → Gravar calibração (45 s)** e siga a voz: ficar parada, mexer o corpo sem golpear, 5 jabs, 5 diretos e golpes à vontade.
2. Toque em **Salvar arquivo**. O arquivo guarda **só os pontos do corpo**, sem nenhuma imagem e sem os pontos do rosto.
3. Envie o arquivo para a pasta `calibracao/` do repositório (no GitHub: **Add file → Upload files**).
4. Para ver o que o detector conta em cada trecho:

```bash
node tools/avaliar-calibracao.mjs calibracao/arquivo.json
```

## Como funciona

| Arquivo | O que faz |
|---|---|
| `src/strikes.js` | Detector de golpes (versão 2, calibrada com vídeo real). Trabalha na imagem 2D, medindo tudo em alturas de tronco. Cada membro tem "rajadas" de movimento rápido, e cada rajada é classificada pela forma: o braço estica (reto), o punho sobe até o rosto (uppercut) ou o cotovelo sobe até o ombro (gancho/cotovelada). Membros escondidos são ignorados, e quando os dois lados "golpeiam" juntos, só vale o mais forte. |
| `src/recorder.js` | Gravação de calibração (só pontos do corpo). |
| `tools/avaliar-calibracao.mjs` | Roda o detector sobre um arquivo de calibração. |
| `src/training.js` | Treino guiado: fases, combinações e conferência dos golpes. |
| `src/content.js` | Níveis, combinações, aquecimento, alongamento, fichas de técnica e o programa de 4 semanas. |
| `src/program.js` | Regras do programa: próximo treino, liberação em ordem, descanso. |
| `src/progress.js` | XP, níveis, sequência de dias e conquistas (salvos no `localStorage`). |
| `src/audio.js` | Sino de round, bipes e voz em português (tudo gerado no navegador). |
| `src/app.js` | Interface, câmera e MediaPipe Pose. |
| `sw.js` | Cache para abrir rápido e funcionar sem internet. |

A detecção de pose usa o [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker), do Google (licença Apache 2.0), carregado da CDN jsDelivr.

## Antes de divulgar

- **Revisão técnica**: os textos de técnica e o programa de 4 semanas são uma primeira versão e precisam ser revisados por uma professora ou professor de Muay Thai.
- **Calibração**: o detector foi ajustado com um vídeo real de sombra (boxe) filmado de lado com celular. Num vídeo de 39 s com 31 socos retos, ele acerta 28–29 retos com 3–6 detecções falsas, entre 15 e 30 quadros por segundo. Ganchos e uppercuts são menos precisos. **Cotovelada, joelhada, teep e chute ainda não foram testados com vídeo real**; para isso, grave calibrações com esses golpes.
- Golpes vindos direto na direção da câmera são os mais difíceis de reconhecer. **Fique de lado ou a 45° da câmera.**
- Abaixo de ~10 quadros por segundo (celulares mais simples), parte dos golpes não é contada. O app avisa quando isso acontece.
- As velocidades são estimativas do modelo de pose, não medições físicas. O app não mede força.
