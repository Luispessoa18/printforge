# PrintForge — MVP

CAD paramétrico leve, pensado para impressão 3D. Você modela, gera peças mecânicas e a ferramenta indica a melhor forma de imprimir, com foco em ganhar tempo e cortar suportes. Exporta **3MF** (peças e cores separadas) e **STL** para fatiar no Orca, Bambu Studio ou PrusaSlicer.

Tudo roda no navegador, localmente: a geometria é calculada pelo [Manifold](https://github.com/elalish/manifold) (WASM) dentro de um Web Worker, então a interface não trava.

## Rodar

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # testes do kernel geométrico (Node)
npm run test:browser # desenho, colisões, simulação e montagem no Chrome/Chromium
npm run build      # gera dist/ estático
```

A verificação de navegador usa uma instalação local de Chrome/Chromium (ou Edge no Windows). Defina `CHROME_BIN` se o executável estiver em outro caminho; o teste usa a porta local 5193.

A pasta `dist/` já vem compilada no zip. Para servir sem Node, sirva-a na **raiz** de um domínio (nginx, `npx serve dist`, etc.). Ela precisa de servidor HTTP porque usa Web Worker e WASM, então abrir o `index.html` direto do disco não funciona.

## O que tem

| Área | Recursos |
| --- | --- |
| Modelagem | Cubo, cilindro, esfera, cone, tubo, prisma · união / subtração / interseção · corte por plano com pinos · espelhar · desfazer/refazer · editar um filho dentro da booleana (com fantasma e gizmo próprio) |
| Árvore paramétrica | Cada peça guarda os parâmetros que a geraram: mude o nº de dentes de uma engrenagem já subtraída de outra peça e tudo é recalculado |
| Texto 3D | Catálogo do Google Fonts (via Fontsource, sem chave), chave oficial opcional, upload de .ttf/.otf, várias linhas, alinhamento, kerning. Sem internet usa a Roboto embutida |
| SVG | Separa por cor ou por camada/grupo do arquivo · conserta SVG "quebrado" (junta segmentos soltos e fecha caminhos) · traço vira contorno · altura e Z inicial por camada · "empilhar camadas" · respeita a regra de preenchimento (evenodd/nonzero) · engrossar/afinar contorno |
| Engrenagens | Backlash, furos de fixação, aviso de adelgaçamento, pinhão · Reta evolvente, helicoidal, espinha de peixe, interna, cremalheira · furo redondo, em D ou com chaveta · cubo · **gerar par engrenado** (distância entre centros, fase dos dentes e hélice invertida automáticas) |
| Fixadores | Parafuso (ISO métrico M2–M20 ou customizado, trapezoidal) com cabeça sextavada, Allen, panela ou barra roscada · porca · furo roscado (ferramenta) · roscas pequenas recebem perfil engordado |
| Furos (ferramenta) | Passante, cego, roscado (impresso ou só broca p/ macho), rebaixo p/ cabeça Allen/sextavada (com camada de sacrifício), escareado 90°, alojamento de porca (axial ou lateral com rasgo), inserto de latão, oblongo · ajuste fino/médio/grosso ISO 273 · perfil em gota |
| Roscas | M1–M20 (tabela ISO: passo grosso/fino, broca, furo passante, porca ISO 4032/DIN 934, cabeças ISO 4762/4017/10642) · sentido direito/esquerdo · tolerância (folga de impressão, ISO 6g/6H + folga, ajuste manual) · helicoidal real ou visual simplificada · barra e bucha roscadas · painel "Dados técnicos" com nominal × fabricação |
| Tolerâncias | Perfis por impressora/material/processo (Config.): compensação de furo, folga de rosca, encaixe deslizante/pressão, folga vertical |
| Motores | NEMA 8/11/14/17/23, 28BYJ-48, DC 130/370/775, servos SG90/MG90S/MG996R como componentes de referência (não exportam) · **Gerar furação** (furos redondos/oblongos H ou V + cavidade central ou recorte do corpo do servo) · **Placa de montagem** no contorno do motor |
| Suportes de motor | **Criar suporte** no Inspetor do motor: base plana, L, vertical (com reforços), ajustável (oblongos), U, alojamento (luva no corpo), adaptador entre motores, com redução por engrenagens (assento de rolamento) · parafuso recomendado · checagem de colisão com o corpo do motor e com as cabeças dos parafusos |
| Eletrônica | Arduino Uno/Mega/Nano, ESP32, NodeMCU, Pico, A4988/DRV8825, ULN2003, L298N, TB6612, fim de curso, sensores, OLED/LCD, ventoinhas 30–80, bornes e peças de painel · **Gerar** base com espaçadores, só espaçadores, suporte com cantoneiras (placas sem furo), caixa + tampa (recortes dos conectores, janela do display, passagem de cabo, ventilação, colunas M3) e recortes para ventoinha/painel |
| Estruturas e encaixes | Espaçador, bucha, mancal de rolamento (bloco/flange), suporte de eixo tipo SK, caixa com tampa, encaixe macho-fêmea, arestas arredondadas/chanfradas no cubo |
| Montagem | Vínculo **concêntrico** (eixo sobre eixo, desliza e gira) e **fixo** (agrupar) · a peça vinculada acompanha a base; arrastar a peça vira deslocamento/giro no eixo · alinhar/distribuir pela mesa, seleção ou primeira peça |
| Transmissões | Polia GT2 (cubo com aperto M3), correia GT2 (livre ou fechada de tamanho comum), sem-fim (1–6 entradas, direita/esquerda) e coroa, guia linear em rabo de andorinha, pinhão engrenado na cremalheira com fase certa |
| Calculadora (aba Mecânica) | RPM, torque, relação, nº de estágios, espaço (centros/Ø máx.), eficiência; redutora ou multiplicadora; engrenagens, GT2 ou sem-fim → dentes por estágio, relação efetiva, RPM e torque de saída, potência, sentido, distância entre centros, recobrimento, avisos (adelgaçamento, espaço, abraçamento, autotravamento) · **Gerar conjunto** (no eixo do motor selecionado) |
| Simulação (aba Mecânica) | Cinemática: motor/peça de entrada, RPM, sentido, velocidade de reprodução, articulações · detecta pela geometria engrenamentos externos/internos, correias, sem-fim→coroa e pinhão→cremalheira (com fim de curso, ida e volta), travamento de trens · verificação de colisões amostrando o ciclo · não valida resistência nem torque |
| Dobradiças | Print-in-place com pinos cônicos a 45° (sai móvel da mesa) · com pino separado (furos em gota) · living hinge |
| Extras | Rolamento print-in-place de roletes · snap-fit (com estimativa de deformação) · furo para inserto de latão · furo para ímã |
| Folga | Folga global de impressão (Config.) que cada gerador pode sobrescrever |
| Análise | Mapa de overhang · detecção de **pontes** (vão máximo configurável) · beirais menores que a largura de linha não contam como suporte · volume de suporte por raycast (BVH) · prévia 3D do suporte · suporte apoiado sobre a peça · tempo e filamento estimados · marcar faces importantes |
| Orientação | Testa ~600 orientações (esfera de Fibonacci + faces do casco convexo), refina as 24 melhores com raycast e pontes e mostra um ranking com tempo, suporte e alertas. Pesos ajustáveis: tempo × suporte × acabamento. Penaliza rosca fora da vertical, risco de tombar e suporte em face marcada. Peças com orientação obrigatória (dobradiça, rolamento) avisam |
| Redutores de suporte | **Furo em gota** com um clique (detecta cilindros horizontais subtraídos) · **chanfro 45° automático** sob beirais · **sugestão de corte** que acha planos onde as partes imprimem sem suporte e corta com pinos de encaixe |
| Mesa | Volume de impressão configurável, peças fora da mesa ficam vermelhas, assentar na mesa automático, posicionamento automático sem sobreposição, "Organizar" |
| Arquivos | Importa STL (binário/ASCII), 3MF (com componentes, transformações e cores), SVG e projeto `.pfproj` · Exporta 3MF com cores, STL, projeto |

## Desenho em quatro vistas e montagem mecânica

O centro abre em **4 telas**: topo (XY), perspectiva 3D, frente (XZ) e lado (YZ). As três vistas ortogonais permitem selecionar e transformar as mesmas peças. Arraste para navegar, use a roda para zoom e `F` para enquadrar. O botão **4 telas / Vista única** alterna o layout.

- **Retângulo**: clique em dois cantos numa vista ortogonal.
- **Círculo**: clique no centro e depois num ponto do raio.
- **Polígono**: clique nos vértices e pressione `Enter`, clique no primeiro vértice ou use **Fechar**. `Backspace` remove o último ponto; `Esc` cancela.
- Defina **Extrusão** e o afastamento do **Plano** em milímetros antes de desenhar. A extrusão segue a normal do plano escolhido: +Z no topo, −Y na frente e +X no lado. Snap arredonda os pontos para 1 mm. Perfis cruzados ou sem área são recusados.

O desenho vira uma peça paramétrica: edite a extrusão e os vértices no inspetor, aplique booleanas e exporte normalmente. O desenho atual cobre perfis fechados simples; não há cotas ou restrições paramétricas de esboço.

Para articular peças existentes, selecione a base e depois a peça móvel com `Shift`. Em **Propriedades → Montagem**, escolha os eixos e o tipo: dobradiça (1 rotação), prismática (1 translação), cilíndrica (1 rotação + 1 translação), pino em rasgo, universal (2 rotações) ou esférica (3 rotações). Ajuste os limites de cada movimento no inspetor. **Simular esta articulação** abre a aba Mecânica; escolha o eixo a acionar. Estes são vínculos entre peças, não geradores automáticos dos encaixes físicos da articulação.

A montagem verifica automaticamente interferências entre todos os sólidos visíveis, incluindo motores, suportes e peças fixadas. Vermelho indica volume compartilhado acima de 0,05 mm³; clique no aviso para selecionar o par. Ferramentas e peças ocultas são excluídas; malhas abertas são indicadas como não verificadas. Ao gerar uma transmissão no motor, o sistema procura espaço livre no eixo e recusa a criação se não houver posição disponível.

**Mecânica → Verificar e Play** verifica o intervalo configurado antes de animar, bloqueia sobreposição inicial e para na primeira amostra com colisão ou no fim do intervalo verificado. Aumente a quantidade de amostras para movimentos rápidos. A simulação é cinemática: não calcula resposta física ao contato, forças, deformação ou resistência; colisões entre amostras podem passar despercebidas. As posições salvas das peças são preservadas.

## Atalhos de edição

`W` mover · `E` girar · `R` escala · `F` enquadrar · `B` assentar · `Del` excluir · `Ctrl+Z / Ctrl+Y` · `Ctrl+D` duplicar · `Shift+clique` seleção múltipla (a primeira peça é a base da subtração) · `Esc` sai do modo de marcação.

## Como fazer um furo roscado

1. Crie a peça (ex.: Cubo) e a ferramenta **Furo** com tipo *Roscado* (fica translúcida em vermelho).
2. Posicione a ferramenta: a boca do furo fica em Z = profundidade.
3. Clique na peça e depois, com Shift, na ferramenta → **Subtrair da base**.
4. Para ajustar depois, expanda a peça na lista e clique no filho: dá para mover e mudar M6 → M8 sem refazer nada.

## Estrutura

```
src/
  shared/catalog.js      schema de todos os geradores (UI + kernel) e configurações padrão
  kernel/                roda no Web Worker (e nos testes em Node)
    core.js              comandos: evaluate, worldMesh, analyze, optimize, cutSuggest, cutPins…
    evaluate.js          árvore paramétrica -> Manifold (cache LRU), primitivas, SVG, corte, chanfro 45°
    gears.js             perfil evolvente, helicoidal, interna, cremalheira
    threads.js           roscas ISO/trapezoidal por extrusão com torção
    mechanisms.js        dobradiças, rolamento, snap-fit, insertos, ímã
    text.js              Google Fonts / Fontsource / upload -> polígonos
    analysis.js          classificação de overhang, pontes, raycast de suporte, métricas, otimizador
    meshes.js            solda/conserto de malhas importadas
    worker.js, client.js RPC do worker
  io/                    STL, 3MF (leitura/escrita), SVG
  viewport/scene.js      three.js (Z para cima), gizmo, seleção, mapa de cores, prévias
  ui/                    painéis React
  engine.js              reavalia peças quando a árvore muda; agenda a análise
  ops.js                 operações (booleanas, corte, orientação, import/export, projeto)
test/kernel.test.mjs     testes do kernel
```

### Adicionar um gerador

1. Declare os parâmetros em `src/shared/catalog.js` (aparece sozinho no painel "Criar" e no inspetor).
2. Escreva a função `build(w, params, settings) -> { m: Manifold, meta, warnings }` e registre em `GEN` (`src/kernel/evaluate.js`).
3. `meta.threadAxes` faz o otimizador manter roscas na vertical; `meta.lockedOrientation` trava a orientação; `meta.tool` marca como ferramenta.

## Limites conhecidos (próximos passos)

- O tempo é uma **estimativa relativa** para comparar orientações; calibre as velocidades em Config. O tempo final vem do fatiador.
- O chanfro 45° é gerado em degraus de 2 × altura de camada e depende da orientação em que foi aplicado.
- A conversão automática em gota vale para furos feitos com Cilindro + Subtrair (não detecta furos dentro de STL importado).
- Engrenagem interna usa o perfil de uma externa como cavidade (aproximação boa para impressão, não é o perfil conjugado exato). Cônica e sem-fim ficam para a v2.
- Dobradiça: o ângulo máximo de abertura ainda não é limitado por batente.
- Malhas importadas abertas (não-manifold) são exibidas, analisadas e orientadas, mas não entram em booleanas.
- Fontes enviadas por arquivo valem só na sessão.
- Fase 2 do plano: multicor na mesma mesa com checagem de colisão (impressão sequencial), torre de purga e modificadores de preenchimento nas partes frágeis gravados no 3MF do Orca.

## Automação / depuração

Abrindo com `?debug` na URL, `window.__pf` expõe `useStore`, `ops` e `handleFiles` (útil para testes com Puppeteer/Playwright).
