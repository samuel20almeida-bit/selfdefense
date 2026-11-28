# Contador de Golpes

Protótipo web que **conta e classifica golpes de boxe pela câmera**: jab, direto, gancho e uppercut. Roda direto no navegador, no celular ou no computador, sem instalar nada e sem custo.

- Detecção de pose com o [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker), do Google (código aberto, licença Apache 2.0)
- **Tudo roda no seu aparelho**: o vídeo não é enviado para nenhum servidor
- Contagem total, golpes por minuto, contagem por tipo e por mão
- Aviso de **guarda baixa** quando a outra mão não protege o rosto
- **Modo desafio**: o app fala um golpe e você tem cerca de 1,7 segundo para acertá-lo
- Funciona com a câmera ao vivo ou com um vídeo gravado

## Como usar

1. Abra a página. Ela precisa estar em `https` ou em `localhost`, senão o navegador bloqueia a câmera.
2. Toque em **Iniciar câmera** e permita o acesso.
3. Fique a uns 2 metros, com o tronco e os dois braços inteiros no quadro. De frente ou levemente de lado (uns 45°) funciona melhor.
4. Em **Ajustes**, escolha a base: **ortodoxa** (esquerda na frente) ou **canhota**. Isso define o que é jab e o que é direto.
5. Se golpes não forem contados, aumente a **sensibilidade**. Se aparecerem golpes falsos, diminua.

## Rodar no computador

```bash
npm start
```

Depois abra <http://localhost:8080>. Também funciona com qualquer servidor estático, por exemplo `python3 -m http.server 8080`.

## Publicar de graça (GitHub Pages)

No GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, escolha a branch `main` e a pasta `/ (root)`. Em um ou dois minutos, a página fica disponível em `https://<seu-usuario>.github.io/selfdefense/`. Esse endereço já é `https`, então a câmera funciona no celular.

## Como funciona

A cada quadro, o MediaPipe estima 33 pontos do corpo em 3D (em metros). O arquivo [`src/punch.js`](src/punch.js) analisa cada braço separadamente:

1. **Posição relativa ao ombro**: o punho é medido em relação ao ombro do mesmo lado. Assim, andar ou balançar o corpo não conta como golpe.
2. **Máquina de estados**: `guarda` → o punho acelera acima de um limite → `golpe` → o punho para ou começa a voltar → classifica e conta → `recuperação` (espera o braço voltar, para a volta não ser contada como outro golpe) → `guarda`.
3. **Filtros**: deslocamento mínimo (proporcional à largura dos ombros, então funciona perto ou longe da câmera) e duração mínima e máxima.
4. **Classificação**, pelo deslocamento do punho nos eixos do tronco e pelo ângulo do cotovelo:

| Golpe | Regra |
|---|---|
| Uppercut | movimento predominante para cima |
| Gancho | movimento lateral para dentro, com o cotovelo dobrado (menos de 135°) |
| Jab | movimento para a frente com a mão da frente |
| Direto | movimento para a frente com a mão de trás |

5. **Guarda baixa**: no momento do golpe, a outra mão está bem abaixo da linha dos ombros.

## Testes

Os testes usam movimentos sintéticos (sem câmera) e cobrem cada tipo de golpe, base canhota, golpes seguidos, movimento lento, deslocamento do corpo inteiro, guarda baixa e sensibilidade.

```bash
npm test
```

## Limitações

- Os limites foram calibrados com movimentos simulados. **Ainda precisam de ajuste com vídeos reais**; use "Mostrar dados técnicos" nos ajustes para ver velocidade, extensão e ângulo do cotovelo ao vivo.
- Golpes vindos direto na direção da câmera são os mais difíceis: a profundidade (eixo z) é a coordenada mais imprecisa do modelo. Ficar levemente de lado ajuda.
- As velocidades mostradas são estimativas do modelo de pose, não medições físicas.
- Não mede força. Para isso, seria preciso um sensor, como o acelerômetro de um relógio.
- O MediaPipe é carregado de uma CDN pública (jsDelivr) e o modelo, do Google Cloud Storage. Por isso, a primeira abertura precisa de internet.
