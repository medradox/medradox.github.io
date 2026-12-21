# Portfólio — André Medrado

Site pessoal de André Medrado, Especialista em Logística e Analista de
Dados/BI (Power BI · SQL · Python), publicado via GitHub Pages.

**Acesse: https://medradox.github.io**

São **14 projetos** na vitrine: 10 demos hospedadas e clicáveis neste site,
1 vídeo de resultados e 3 estudos de caso no GitHub (priorização de
processos em Python/SQL, indicadores de desempenho em Power BI e calendário
de contribuições). Currículo público em
[`curriculo/`](curriculo/): https://medradox.github.io/curriculo/

HTML, CSS e JavaScript puros, sem build e sem CDN: grade editorial grafite e
âmbar, nome formado por chuva de código estilo Matrix (termos de operação e
dados convergindo para a tipografia), painel vivo de Torre de Controle
demonstrativo e projetos como vitrine clicável — cada card abre a demo, o
simulador, o vídeo, a imagem ou o código.

## Projetos hospedados (clicáveis)

- **Torre de Controle — visual do Power BI hospedado** em
  [`projetos/torre-de-controle/`](projetos/torre-de-controle/):
  https://medradox.github.io/projetos/torre-de-controle/
  O visual customizado original (Mayke Ribeiro/Exys; modelo, DAX/JSON e
  lógica do André) rodando fora do Power BI em tela cheia, com os dados
  fictícios do arquivo: operação, planejamento, otimização e analítica.
- **Projeto de Controle de Armazém de Tintas — visual do Power BI hospedado** em
  [`projetos/gemeo-digital/`](projetos/gemeo-digital/):
  https://medradox.github.io/projetos/gemeo-digital/
  O visual customizado original do André (Three.js) rodando fora do Power BI,
  alimentado pelos valores das medidas DAX extraídos do arquivo (dados já
  fictícios): trimestres, vistas do CD, paletes e empilhadeiras clicáveis.
- **Outubro Rosa — editorial de dados do Power BI hospedado** em
  [`projetos/outubro-rosa-editorial/`](projetos/outubro-rosa-editorial/):
  https://medradox.github.io/projetos/outubro-rosa-editorial/
  Página editorial longa (1440×8950) recriada fielmente: fundo original,
  blocos HTML gerados pelas medidas DAX originais executadas no navegador e
  segmentações de estado, ano e motivo do exame recalculando como no
  relatório, com dados oficiais agregados do arquivo.
- **Simulador de filas e docas** em
  [`projetos/simulador-filas-docas/`](projetos/simulador-filas-docas/):
  https://medradox.github.io/projetos/simulador-filas-docas/
  Teoria das filas M/G/c e Monte Carlo no navegador, validado contra
  M/M/c (Erlang C), com recomendação de dimensionamento. Dados fictícios.
- **Otimizador de rotas** em
  [`projetos/otimizador-rotas/`](projetos/otimizador-rotas/):
  https://medradox.github.io/projetos/otimizador-rotas/
  VRP capacitado com savings de Clarke-Wright e melhoria local 2-opt,
  comparado ao despacho guloso. Dados fictícios.
- **OEE e qualidade** em [`projetos/oee-qualidade/`](projetos/oee-qualidade/):
  https://medradox.github.io/projetos/oee-qualidade/
  OEE decomposto, Pareto de perdas e carta de controle com causa especial
  detectada, por linha e turno. Dados fictícios.
- **Simulador de rotas e fretes** em [`simulador/`](simulador/):
  https://medradox.github.io/simulador/
  Cenários de transporte com distância, peso, modalidade e prazo: custo
  estimado, transit time, custo por tonelada e cenário otimizado.
  Parâmetros sintéticos, sem ser cotação real.
- **Abastecimento de supermercado** em
  [`projetos/abastecimento-supermercado/`](projetos/abastecimento-supermercado/):
  https://medradox.github.io/projetos/abastecimento-supermercado/
  Simulação de estoque em 90 dias com ponto de pedido, estoque de
  segurança por nível de serviço, ruptura e custos, com Monte Carlo de
  200 réplicas. Dados fictícios.
- **Automatização de processos logísticos** em
  [`projetos/automacao-logistica/`](projetos/automacao-logistica/):
  https://medradox.github.io/projetos/automacao-logistica/
  Simulador de fluxo de pedidos e embarques automatizado (RPA, Power
  Automate, n8n e APIs): manual contra automatizado em tempo, custo,
  erros e SLA, com economia e payback recalculando. Dados fictícios.
- **Previsão de demanda e S&OP** em
  [`projetos/previsao-demanda-sop/`](projetos/previsao-demanda-sop/):
  https://medradox.github.io/projetos/previsao-demanda-sop/
  Três métodos de previsão com backtest, faixa de incerteza e leitura de
  S&OP. Dados fictícios.
- **Vídeo de resultados** (Remotion, 1080×1350, 20s) embutido no card
  de projeto.

Os dados dos dois dashboards já são fictícios nos arquivos originais e são
exibidos como estão, com selo de demonstração pública.

## Estrutura (tamanhos aproximados)

| Arquivo | Tamanho |
| --- | ---: |
| `index.html` — conteúdo e SEO | 47 KB |
| `styles.css` — grade editorial, responsivo, acessibilidade | 30 KB |
| `script.js` — Matrix do nome, painel vivo, filtros | 19 KB |
| `projetos/torre-de-controle/` — visual original + dados do arquivo | 2,1 MB |
| `projetos/gemeo-digital/` — visual original + dados extraídos | 1,6 MB |
| `projetos/outubro-rosa-editorial/` — editorial fiel + medidas DAX no navegador | 1,7 MB |
| `projetos/simulador-filas-docas/` — filas M/G/c + Monte Carlo | 86 KB |
| `projetos/otimizador-rotas/` — VRP Clarke-Wright + 2-opt | 59 KB |
| `projetos/oee-qualidade/` — OEE, Pareto e carta de controle | 86 KB |
| `DESIGN-SYSTEM.md` — tokens de design (replicável no Figma) | 4 KB |
| `assets/filas-docas-capa.jpg` / `otimizador-rotas-capa.jpg` / `oee-qualidade-capa.jpg` | 92 / 80 / 76 KB |
| `assets/outubro-rosa-capa.jpg` — captura do editorial hospedado | 140 KB |
| `simulador/` — simulador interativo (html/css/js) | 98 KB |
| `projetos/previsao-demanda-sop/` — previsão, backtest e S&OP | 49 KB |
| `projetos/automacao-logistica/` — fluxo automatizado, economia e payback | 22 KB |
| `curriculo/` — currículo público imprimível em A4 | 10 KB |
| `assets/portfolio-andre-medrado.mp4` — vídeo 1080×1350, 20s | 3,3 MB |
| `assets/torre-de-controle-capa.jpg` — captura do visual hospedado | 148 KB |
| `assets/gemeo-digital-capa.jpg` — captura do visual hospedado | 211 KB |
| `assets/simulador-capa.jpg` — captura do simulador | 99 KB |
| `assets/abastecimento-supermercado-capa.jpg` — captura da simulação | 124 KB |
| `assets/previsao-demanda-capa.jpg` / `automacao-logistica-capa.jpg` | 110 / 108 KB |
| `assets/og-cover.jpg` — capa de compartilhamento 1200×630 | 110 KB |
| `projetos/abastecimento-supermercado/` — estoque, ruptura e Monte Carlo | 64 KB |
| `assets/video-poster.jpg` — pôster do vídeo | 64 KB |
| `assets/andre-medrado.jpg` — foto (avatar pequeno) | 4 KB |
| `favicon.svg` / `.nojekyll` | 0,2 KB / 0 KB |

Total do site: aproximadamente **10,9 MB** (vídeo 3,4 MB + projetos Power BI hospedados 5,3 MB).
