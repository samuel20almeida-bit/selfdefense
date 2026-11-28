# Thai Girl

App web de **Muay Thai para mulheres** que querem treinar em casa e se sentir mais seguras no dia a dia. A câmera do celular reconhece os golpes em tempo real, sem instalar nada e sem custo.

## O que o app faz

- **Reconhece as oito armas do Muay Thai** pela câmera: jab, direto, gancho, uppercut, cotovelada, joelhada, teep e chute circular.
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

São 27 testes com movimentos sintéticos, sem câmera. Eles cobrem cada um dos oito golpes, casos que **não** devem contar (passo, corpo inteiro se movendo, movimento lento, pernas fora do quadro), o treino guiado (fases, combinações, pausa) e o progresso (XP, sequência de dias, conquistas).

## Como funciona

| Arquivo | O que faz |
|---|---|
| `src/strikes.js` | Detector de golpes. Cada membro tem uma máquina de estados (guarda → golpe → recuperação), medida em relação ao ombro ou ao quadril, em 3D. A classificação usa a direção do movimento nos eixos do tronco e o ângulo do cotovelo ou do joelho. |
| `src/training.js` | Treino guiado: fases, combinações e conferência dos golpes. |
| `src/content.js` | Níveis, combinações, aquecimento e fichas de técnica. |
| `src/progress.js` | XP, níveis, sequência de dias e conquistas (salvos no `localStorage`). |
| `src/audio.js` | Sino de round, bipes e voz em português (tudo gerado no navegador). |
| `src/app.js` | Interface, câmera e MediaPipe Pose. |
| `sw.js` | Cache para abrir rápido e funcionar sem internet. |

A detecção de pose usa o [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker), do Google (licença Apache 2.0), carregado da CDN jsDelivr.

## Antes de divulgar

- **Revisão técnica**: os textos de técnica são uma primeira versão e precisam ser revisados por uma professora ou professor de Muay Thai.
- **Calibração com vídeos reais**: os limites do detector foram ajustados com movimentos simulados. Use "Mostrar dados técnicos" nos ajustes para ver velocidade, extensão e ângulos ao vivo.
- Chutes vindos direto na direção da câmera são os mais difíceis de reconhecer. Ficar levemente de lado (uns 45°) ajuda.
- As velocidades são estimativas do modelo de pose, não medições físicas. O app não mede força.
