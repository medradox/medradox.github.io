/* ============================================================
   Projeto 03 · OEE e Qualidade (CEP)
   Dados fictícios com semente fixa; todos os indicadores,
   o Pareto e os limites de controle são calculados aqui.
   ============================================================ */
"use strict";

/* ---------- Parâmetros dos cenários (fictícios) ---------- */
const TEMPO_PLANEJADO = 450; // min por turno (8h − 30min de refeição)
const FASE_I = 30;           // amostras da fase de referência
const N_AMOSTRAS = 60;

const LINHAS = {
  A: { cicloIdeal: 0.50, mu: 502.0, sigma: 2.0, perfil: "envase principal da planta" },
  B: { cicloIdeal: 0.75, mu: 500.5, sigma: 2.6, perfil: "trocas frequentes de formato, setup longo" },
  C: { cicloIdeal: 0.40, mu: 498.5, sigma: 1.7, perfil: "linha rápida, ciclo curto" }
};

/* paradas/setup/micro/velocidade em minutos (equivalentes);
   refugo = fração da produção total;
   deslocamento = causa especial embutida (em múltiplos de sigma),
   a partir da amostra indicada (1-based). null = cenário estável. */
const CENARIOS = {
  "A-1": { paradas: 38, setup: 30, micro: 22, velocidade: 28, refugo: 0.018, deslocamento: null },
  "A-2": { paradas: 52, setup: 35, micro: 30, velocidade: 40, refugo: 0.026, deslocamento: { aPartirDe: 43, sigmas: +1.9 } },
  "A-3": { paradas: 64, setup: 30, micro: 36, velocidade: 48, refugo: 0.034, deslocamento: { aPartirDe: 38, sigmas: -1.7 } },
  "B-1": { paradas: 30, setup: 55, micro: 18, velocidade: 34, refugo: 0.015, deslocamento: null },
  "B-2": { paradas: 44, setup: 60, micro: 26, velocidade: 44, refugo: 0.022, deslocamento: { aPartirDe: 46, sigmas: +1.6 } },
  "B-3": { paradas: 58, setup: 52, micro: 32, velocidade: 52, refugo: 0.030, deslocamento: { aPartirDe: 40, sigmas: -1.8 } },
  "C-1": { paradas: 26, setup: 24, micro: 16, velocidade: 20, refugo: 0.012, deslocamento: null },
  "C-2": { paradas: 40, setup: 28, micro: 24, velocidade: 30, refugo: 0.020, deslocamento: { aPartirDe: 44, sigmas: +2.0 } },
  "C-3": { paradas: 55, setup: 26, micro: 30, velocidade: 38, refugo: 0.028, deslocamento: { aPartirDe: 36, sigmas: +1.7 } }
};

const TURNOS = {
  "1": "1º turno (06–14h)",
  "2": "2º turno (14–22h)",
  "3": "3º turno (22–06h)"
};

/* ---------- RNG com semente fixa (mulberry32 + Box–Muller) ---------- */
function mulberry32(semente) {
  let a = semente >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function normalPadrao(rng) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function sementeDoCenario(linha, turno) {
  const texto = "oee-cep-" + linha + "-" + turno;
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/* ---------- Formatação pt-BR ---------- */
const fmtNum = (v, casas = 1) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
const fmtInt = (v) => Math.round(v).toLocaleString("pt-BR");
const fmtPct = (fracao, casas = 1) => fmtNum(fracao * 100, casas) + "%";

/* ---------- Cálculo do OEE e das perdas ---------- */
function calcularOEE(linha, turno) {
  const c = CENARIOS[linha + "-" + turno];
  const ciclo = LINHAS[linha].cicloIdeal;

  const tempoOperacao = TEMPO_PLANEJADO - c.paradas - c.setup;
  const tempoBruto = tempoOperacao - c.micro - c.velocidade; // tempo a ciclo ideal
  const producaoTotal = Math.round(tempoBruto / ciclo);
  const refugoUn = Math.round(producaoTotal * c.refugo);
  const pecasBoas = producaoTotal - refugoUn;

  const disponibilidade = tempoOperacao / TEMPO_PLANEJADO;
  const performance = (ciclo * producaoTotal) / tempoOperacao;
  const qualidade = pecasBoas / producaoTotal;
  const oee = disponibilidade * performance * qualidade;
  const tempoProdutivo = pecasBoas * ciclo;

  const perdas = [
    { categoria: "Paradas inesperadas", curto: "Paradas", detalhe: "quebra, falta de material…", minutos: c.paradas, fator: "Disponibilidade" },
    { categoria: "Troca de formato e preparo (setup)", curto: "Troca/setup", detalhe: "tempo de preparar a linha", minutos: c.setup, fator: "Disponibilidade" },
    { categoria: "Paradinhas curtas (microparadas)", curto: "Paradinhas", detalhe: "travamentos rápidos, ajustes", minutos: c.micro, fator: "Performance" },
    { categoria: "Ritmo menor que o ideal", curto: "Ritmo menor", detalhe: "rodando devagar para não parar", minutos: c.velocidade, fator: "Performance" },
    { categoria: "Peças com defeito (refugo/retrabalho)", curto: "Defeito", detalhe: "tempo gasto no que não serve", minutos: refugoUn * ciclo, fator: "Qualidade" }
  ].sort((a, b) => b.minutos - a.minutos);

  const totalPerdas = perdas.reduce((s, p) => s + p.minutos, 0);
  let acumulado = 0;
  perdas.forEach((p) => {
    p.percentual = p.minutos / totalPerdas;
    acumulado += p.percentual;
    p.acumulado = acumulado;
  });

  return {
    cenario: c, ciclo, tempoOperacao, producaoTotal, refugoUn, pecasBoas,
    disponibilidade, performance, qualidade, oee, tempoProdutivo,
    perdas, totalPerdas
  };
}

/* ---------- Carta de controle (individuais) ---------- */
function gerarPontos(linha, turno, tentativa) {
  const { mu, sigma } = LINHAS[linha];
  const desl = CENARIOS[linha + "-" + turno].deslocamento;
  const rng = mulberry32(sementeDoCenario(linha, turno) + tentativa * 7919);
  const pontos = [];
  for (let i = 1; i <= N_AMOSTRAS; i++) {
    let media = mu;
    if (desl && i >= desl.aPartirDe) media += desl.sigmas * sigma;
    pontos.push(media + normalPadrao(rng) * sigma);
  }
  return pontos;
}

function limitesFaseI(pontos) {
  const base = pontos.slice(0, FASE_I);
  const cl = base.reduce((s, v) => s + v, 0) / base.length;
  let somaAM = 0;
  for (let i = 1; i < base.length; i++) somaAM += Math.abs(base[i] - base[i - 1]);
  const amBar = somaAM / (base.length - 1);
  const sigmaHat = amBar / 1.128; // d2 para n=2
  return {
    cl, amBar, sigmaHat,
    lsc: cl + 3 * sigmaHat, lic: cl - 3 * sigmaHat,
    zona2Sup: cl + 2 * sigmaHat, zona2Inf: cl - 2 * sigmaHat,
    zona1Sup: cl + sigmaHat, zona1Inf: cl - sigmaHat
  };
}

/* Regras aplicadas à Fase II (amostras 31–60). */
function detectarViolacoes(pontos, lim) {
  const violacoes = [];
  const marcados = new Set();

  // R1 — ponto além de ±3σ
  const r1 = [];
  for (let i = FASE_I; i < pontos.length; i++) {
    if (pontos[i] > lim.lsc || pontos[i] < lim.lic) r1.push(i);
  }
  if (r1.length) {
    r1.forEach((i) => marcados.add(i));
    violacoes.push({ regra: "R1", indices: r1, primeira: r1[0] });
  }

  // R2 — 8 pontos seguidos do mesmo lado da linha central
  const r2 = [];
  let sequencia = [];
  let ladoAtual = 0;
  for (let i = FASE_I; i < pontos.length; i++) {
    const lado = pontos[i] > lim.cl ? 1 : pontos[i] < lim.cl ? -1 : 0;
    if (lado !== 0 && lado === ladoAtual) sequencia.push(i);
    else { sequencia = lado === 0 ? [] : [i]; ladoAtual = lado; }
    if (sequencia.length >= 8) r2.push({ indices: sequencia.slice(), completaEm: i, lado: ladoAtual });
  }
  if (r2.length) {
    const todos = new Set();
    r2.forEach((r) => r.indices.forEach((i) => todos.add(i)));
    todos.forEach((i) => marcados.add(i));
    violacoes.push({ regra: "R2", indices: [...todos].sort((a, b) => a - b), primeira: r2[0].completaEm, lado: r2[0].lado });
  }

  // R3 — 2 de 3 pontos além de ±2σ, do mesmo lado
  const r3 = [];
  for (let i = FASE_I; i + 2 < pontos.length; i++) {
    const janela = [i, i + 1, i + 2];
    const acima = janela.filter((j) => pontos[j] > lim.zona2Sup);
    const abaixo = janela.filter((j) => pontos[j] < lim.zona2Inf);
    if (acima.length >= 2) r3.push({ indices: acima, completaEm: i + 2, lado: 1 });
    if (abaixo.length >= 2) r3.push({ indices: abaixo, completaEm: i + 2, lado: -1 });
  }
  if (r3.length) {
    const todos = new Set();
    r3.forEach((r) => r.indices.forEach((i) => todos.add(i)));
    todos.forEach((i) => marcados.add(i));
    violacoes.push({ regra: "R3", indices: [...todos].sort((a, b) => a - b), primeira: r3[0].completaEm, lado: r3[0].lado });
  }

  violacoes.sort((a, b) => a.primeira - b.primeira);
  return { violacoes, marcados };
}

/* Gera a série do cenário garantindo o comportamento pretendido:
   cenário com causa especial precisa ser detectado pela carta;
   cenário estável não pode disparar regra por acaso.
   A busca de semente é determinística (mesmo resultado sempre). */
function serieDoCenario(linha, turno) {
  const desl = CENARIOS[linha + "-" + turno].deslocamento;
  const { mu, sigma } = LINHAS[linha];
  for (let tentativa = 0; tentativa < 2000; tentativa++) {
    const pontos = gerarPontos(linha, turno, tentativa);
    const lim = limitesFaseI(pontos);
    const { violacoes, marcados } = detectarViolacoes(pontos, lim);
    // Fase I plausível: limites nem estreitos nem largos demais.
    const basePlausivel =
      lim.sigmaHat >= 0.85 * sigma && lim.sigmaHat <= 1.15 * sigma &&
      Math.abs(lim.cl - mu) <= 0.6 * sigma;
    if (!basePlausivel) continue;
    if (!desl) {
      if (violacoes.length === 0) return { pontos, lim, violacoes, marcados, tentativa };
    } else {
      // A causa especial precisa ser detectada, sem alarme falso antes dela.
      const primeira = violacoes.length ? violacoes[0].primeira + 1 : Infinity;
      const semAlarmePrevio = violacoes.every((v) => v.primeira + 1 >= desl.aPartirDe);
      if (violacoes.length > 0 && semAlarmePrevio && primeira <= desl.aPartirDe + 14) {
        return { pontos, lim, violacoes, marcados, tentativa };
      }
    }
  }
  const pontos = gerarPontos(linha, turno, 0);
  const lim = limitesFaseI(pontos);
  const { violacoes, marcados } = detectarViolacoes(pontos, lim);
  return { pontos, lim, violacoes, marcados, tentativa: 0 };
}

/* ---------- Estado ---------- */
const estado = { linha: "A", turno: "2", oee: null, cep: null };

/* ---------- Renderização: textos e tabelas ---------- */
const $ = (id) => document.getElementById(id);

function renderizarTextos() {
  const { linha, turno, oee, cep } = estado;
  const c = oee.cenario;

  $("contexto-cenario").textContent =
    `Você está vendo: Linha ${linha} (${LINHAS[linha].perfil}), ${TURNOS[turno]}. ` +
    `No ritmo ideal, ela faz ${fmtInt(60 / oee.ciclo)} embalagens por hora.`;

  /* Resposta grande + barra dos 100 minutos */
  const por100 = (minutos) => (minutos / TEMPO_PLANEJADO) * 100;
  const minParada = c.paradas + c.setup;
  const minRitmo = c.micro + c.velocidade;
  const minDefeito = oee.refugoUn * oee.ciclo;
  $("resposta-cenario").textContent = `· Linha ${linha}, ${turno}º turno`;
  $("resposta-oee").textContent = fmtNum(por100(oee.tempoProdutivo), 1);
  $("resposta-frase").innerHTML =
    `viram produto bom. Os outros <strong>${fmtNum(100 - por100(oee.tempoProdutivo), 1)} minutos</strong> ` +
    `se perdem no caminho — e esta página mostra onde.`;
  const segmentos = [
    ["bom", oee.tempoProdutivo, "Produto bom", "o que a gente quer"],
    ["parada", minParada, "Máquina parada", "paradas + troca de formato"],
    ["ritmo", minRitmo, "Ritmo menor", "paradinhas + rodando devagar"],
    ["defeito", minDefeito, "Defeito", "tempo gasto em peça ruim"]
  ];
  segmentos.forEach(([chave, minutos]) => {
    const seg = document.querySelector(`#barra-100 [data-seg="${chave}"]`);
    if (seg) seg.style.width = por100(minutos).toFixed(2) + "%";
  });
  $("legenda-100").innerHTML = segmentos.map(([chave, minutos, rotulo, detalhe]) =>
    `<li><span class="swatch swatch--${chave}" aria-hidden="true"></span><span>` +
    `<strong>${fmtNum(por100(minutos), 1)} min</strong>${rotulo} — ${detalhe}` +
    `<span class="legend-real">no turno inteiro: ${fmtNum(minutos, minutos % 1 ? 1 : 0)} de ${TEMPO_PLANEJADO} min</span></span></li>`
  ).join("");

  /* As três perguntas */
  $("kpi-disponibilidade").textContent = fmtPct(oee.disponibilidade);
  $("barra-disponibilidade").style.width = (oee.disponibilidade * 100).toFixed(1) + "%";
  $("leitura-disponibilidade").textContent =
    `A linha rodou ${fmtInt(oee.tempoOperacao)} dos ${TEMPO_PLANEJADO} minutos do turno. ` +
    `Os outros ${fmtInt(minParada)} foram paradas e troca de formato.`;
  $("formula-disponibilidade").textContent =
    `conta: ${fmtInt(oee.tempoOperacao)} ÷ ${TEMPO_PLANEJADO} min`;
  $("kpi-performance").textContent = fmtPct(oee.performance);
  $("barra-performance").style.width = (oee.performance * 100).toFixed(1) + "%";
  $("leitura-performance").textContent =
    `Rodando, ela rendeu como se tivesse trabalhado ${fmtInt(oee.tempoOperacao - minRitmo)} minutos no ritmo ideal. ` +
    `Paradinhas e ritmo menor comeram ${fmtInt(minRitmo)} minutos.`;
  $("formula-performance").textContent =
    `conta: ${fmtNum(oee.ciclo, 2)} min/un × ${fmtInt(oee.producaoTotal)} un ÷ ${fmtInt(oee.tempoOperacao)} min`;
  $("kpi-qualidade").textContent = fmtPct(oee.qualidade);
  $("barra-qualidade").style.width = (oee.qualidade * 100).toFixed(1) + "%";
  $("leitura-qualidade").textContent =
    `Saíram ${fmtInt(oee.producaoTotal)} embalagens; ${fmtInt(oee.pecasBoas)} boas de primeira ` +
    `e ${fmtInt(oee.refugoUn)} com defeito.`;
  $("formula-qualidade").textContent =
    `conta: ${fmtInt(oee.pecasBoas)} ÷ ${fmtInt(oee.producaoTotal)} embalagens`;
  $("kpi-oee").textContent = fmtPct(oee.oee);
  $("barra-oee").style.width = (oee.oee * 100).toFixed(1) + "%";
  $("formula-oee").textContent =
    `conta: ${fmtPct(oee.disponibilidade)} × ${fmtPct(oee.performance)} × ${fmtPct(oee.qualidade)}`;

  const fluxo = [
    ["Turno inteiro", `${TEMPO_PLANEJADO} min`, "7h30 de produção planejada"],
    ["Máquina rodando", `${fmtInt(oee.tempoOperacao)} min`, `<span class="flow-loss">− ${fmtInt(minParada)} min</span> de paradas e troca de formato`],
    ["No ritmo ideal, seria…", `${fmtInt(oee.tempoOperacao - minRitmo)} min`, `<span class="flow-loss">− ${fmtInt(minRitmo)} min</span> de paradinhas e ritmo menor`],
    ["Embalagens que saíram", `${fmtInt(oee.producaoTotal)} un`, `<span class="flow-loss">− ${fmtInt(oee.refugoUn)} un</span> com defeito`],
    ["Tempo que virou produto bom", `${fmtNum(oee.tempoProdutivo, 1)} min`, `${fmtInt(oee.pecasBoas)} embalagens boas × ritmo ideal`]
  ];
  $("fluxo-tempo").innerHTML = fluxo.map(([rotulo, valor, nota], i) =>
    `<li${i === fluxo.length - 1 ? ' class="is-final"' : ""}><span class="flow-step-label">${rotulo}</span><span class="flow-step-value">${valor}</span><span class="flow-step-note">${nota}</span></li>`
  ).join("");

  $("conferencia-oee").innerHTML =
    `Conferindo de dois jeitos: <strong>${fmtPct(oee.disponibilidade)} × ${fmtPct(oee.performance)} × ${fmtPct(oee.qualidade)} = ${fmtPct(oee.oee)}</strong>` +
    ` — e também ${fmtNum(oee.tempoProdutivo, 1)} min bons ÷ ${TEMPO_PLANEJADO} min de turno = ${fmtPct(oee.oee)}. ` +
    `É o mesmo número da barra lá de cima: ${fmtNum(por100(oee.tempoProdutivo), 1)} de cada 100 minutos.`;

  /* Tabela do Pareto */
  const corpo = document.querySelector("#tabela-pareto tbody");
  corpo.innerHTML = oee.perdas.map((p, i) =>
    `<tr><td><span class="rank" aria-hidden="true">${i + 1}</span>${p.categoria}<span class="legend-real">${p.detalhe}</span></td>` +
    `<td class="num">${fmtNum(p.minutos, 1)}</td><td class="num">${fmtPct(p.percentual)}</td>` +
    `<td class="num">${fmtPct(p.acumulado)}</td></tr>`
  ).join("");
  document.querySelector("#tabela-pareto tfoot").innerHTML =
    `<tr><td>Total roubado do turno</td><td class="num">${fmtNum(oee.totalPerdas, 1)}</td><td class="num">100,0%</td><td class="num">—</td></tr>`;

  const [primeira, segunda] = oee.perdas;
  $("pareto-destaque").innerHTML =
    `Os dois primeiros problemas — <strong>${primeira.categoria.toLowerCase()}</strong> e ` +
    `<strong>${segunda.categoria.toLowerCase()}</strong> — roubam <strong>${fmtNum(primeira.minutos + segunda.minutos, 0)} minutos</strong> do turno, ` +
    `ou seja, <strong>${fmtPct(segunda.acumulado, 0)} de tudo que se perde</strong>. ` +
    `Resolver só esses dois já muda o jogo; o resto é cauda.`;
  $("pareto-leitura").textContent =
    `Como ler a última coluna: ela vai somando. Na segunda linha, ela já mostra ${fmtPct(segunda.acumulado, 0)} — ` +
    `é a prova de que poucos problemas concentram quase toda a perda.`;
  $("pareto-legenda").textContent =
    `Cada barra é um problema, com os minutos que ele rouba do turno (âmbar = os dois maiores). ` +
    `A linha branca vai somando: onde ela passa de 80%, você já cobriu a maior parte das perdas. ` +
    `No total, perdem-se ${fmtNum(oee.totalPerdas, 0)} dos ${TEMPO_PLANEJADO} minutos do turno.`;

  /* Tabela de limites */
  const lim = cep.lim;
  $("tabela-limites").querySelector("tbody").innerHTML = [
    ["Peso típico no começo do turno (linha central)", fmtNum(lim.cl, 2) + " g"],
    ["Oscilação normal de uma pesagem para a vizinha", fmtNum(lim.amBar, 2) + " g"],
    ["Desvio típico estimado (σ̂ = oscilação ÷ 1,128)", fmtNum(lim.sigmaHat, 2) + " g"],
    ["Teto da faixa normal (limite superior, +3σ)", fmtNum(lim.lsc, 2) + " g"],
    ["Piso da faixa normal (limite inferior, −3σ)", fmtNum(lim.lic, 2) + " g"],
    ["Pesagens", `${N_AMOSTRAS} (1–${FASE_I} aprendendo · ${FASE_I + 1}–${N_AMOSTRAS} vigiando)`]
  ].map(([k, v]) => `<tr><td>${k}</td><td class="num">${v}</td></tr>`).join("");

  renderizarViolacoes();
}

function renderizarViolacoes() {
  const { cep } = estado;
  const caixa = $("violacoes");
  const veredito = $("veredito-cep");
  const iconeAlerta = `<span class="verdict-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3L2.5 20h19L12 3z"/><path d="M12 10v4M12 17.5v.5"/></svg></span>`;
  const iconeOk = `<span class="verdict-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/></svg></span>`;

  if (!cep.violacoes.length) {
    veredito.className = "verdict verdict--ok";
    veredito.innerHTML = iconeOk +
      `<p><strong>Tudo dentro do normal.</strong> O peso oscilou, como sempre oscila, mas nenhum sinal acendeu: ` +
      `não há evidência de que algo tenha mudado neste turno. Se o tempo bom está baixo, o problema é a perda ` +
      `de todo dia (Passo 2), não uma mudança escondida.</p>`;
    caixa.innerHTML =
      `<div class="stable-box"><p><strong>Nenhum aviso</strong> nas pesagens ${FASE_I + 1}–${N_AMOSTRAS}. ` +
      `A variação do peso é só a oscilação normal do processo — ficar ajustando a máquina a cada pesagem ` +
      `só aumentaria essa oscilação.</p></div>`;
    return;
  }

  const primeiraAmostra = Math.min(...cep.violacoes.map((v) => v.primeira + 1));
  veredito.className = "verdict verdict--alerta";
  veredito.innerHTML = iconeAlerta +
    `<p><strong>Algo mudou de verdade — o aviso acendeu na pesagem ${primeiraAmostra}.</strong> ` +
    `Não é só oscilação normal: o termômetro acendeu ${cep.violacoes.length === 1 ? "um sinal" : cep.violacoes.length + " sinais"} ` +
    `(pontos vermelhos no gráfico). Isso tem nome técnico — <strong>causa especial</strong>: ` +
    `alguma coisa específica mudou ali, como lote novo, um ajuste ou desgaste. ` +
    `O próximo passo é descobrir o quê, antes de mexer na máquina.</p>`;

  const textos = {
    R1: (v) => ({
      titulo: "Sinal 1 — pesagem fora da faixa normal",
      corpo: `A(s) pesagem(ns) ${v.indices.map((i) => i + 1).join(", ")} saiu(íram) da faixa de ` +
        `${fmtNum(cep.lim.lic, 1)} a ${fmtNum(cep.lim.lsc, 1)} g. Num processo sem mudanças, isso aconteceria ` +
        `umas 3 vezes em cada 1.000 pesagens: é improvável demais para ser azar.`
    }),
    R2: (v) => ({
      titulo: "Sinal 2 — sequência do mesmo lado",
      corpo: `Oito ou mais pesagens seguidas ${v.lado > 0 ? "acima" : "abaixo"} do peso típico, ` +
        `sequência completada na pesagem ${v.primeira + 1}. Nenhuma pesagem sozinha assusta, mas juntas elas ` +
        `denunciam que a máquina passou a mirar outro peso.`
    }),
    R3: (v) => ({
      titulo: "Sinal 3 — pesagens perto da borda",
      corpo: `2 de 3 pesagens encostadas na borda ${v.lado > 0 ? "de cima" : "de baixo"} da faixa, ` +
        `janela completada na pesagem ${v.primeira + 1}. É o aviso antecipado: a mudança aparece ` +
        `antes de qualquer pesagem sair da faixa.`
    })
  };
  caixa.innerHTML = cep.violacoes.map((v) => {
    const t = textos[v.regra](v);
    return `<div class="violation"><p><span class="violation-tag">Aviso na pesagem ${v.primeira + 1}</span></p>` +
      `<p><strong>${t.titulo}.</strong> ${t.corpo}</p></div>`;
  }).join("") +
    `<p class="table-note">O que fazer: anotar o que mudou por volta do primeiro aviso (troca de lote, ajuste, ` +
    `manutenção, operador) antes de corrigir qualquer coisa. E nada de “recalibrar” a faixa normal para o aviso sumir.</p>`;
}

/* ---------- Gráficos SVG (largura real do contêiner) ---------- */
const NS = "http://www.w3.org/2000/svg";
function el(nome, attrs, texto) {
  const n = document.createElementNS(NS, nome);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
  if (texto != null) n.textContent = texto;
  return n;
}

function desenharPareto() {
  const caixa = $("grafico-pareto");
  const largura = Math.max(300, caixa.clientWidth);
  const altura = largura < 560 ? 340 : 400;
  const m = { topo: 28, direita: 60, baixo: largura < 560 ? 72 : 56, esquerda: 44 };
  const w = largura - m.esquerda - m.direita;
  const h = altura - m.topo - m.baixo;
  const perdas = estado.oee.perdas;
  const maxMin = Math.max(...perdas.map((p) => p.minutos)) * 1.15;
  const passo = w / perdas.length;
  const larguraBarra = Math.min(72, passo * 0.58);
  const yMin = (v) => m.topo + h - (v / maxMin) * h;
  const yPct = (f) => m.topo + h - f * h;

  const svg = el("svg", { class: "chart-svg", viewBox: `0 0 ${largura} ${altura}`, width: largura, height: altura, "aria-hidden": "true" });

  // Grade horizontal + eixo esquerdo (min)
  for (let i = 0; i <= 4; i++) {
    const v = (maxMin / 4) * i, y = yMin(v);
    svg.appendChild(el("line", { class: "grid-line", x1: m.esquerda, x2: m.esquerda + w, y1: y, y2: y }));
    svg.appendChild(el("text", { class: "axis-label", x: m.esquerda - 8, y: y + 4, "text-anchor": "end" }, fmtInt(v)));
    svg.appendChild(el("text", { class: "axis-label", x: m.esquerda + w + 8, y: yPct(i / 4) + 4 }, fmtInt(i * 25) + "%"));
  }
  svg.appendChild(el("text", { class: "axis-label", x: m.esquerda - 8, y: m.topo - 12, "text-anchor": "end" }, "min"));
  svg.appendChild(el("text", { class: "axis-label", x: m.esquerda + w + 8, y: m.topo - 12 }, "somando"));
  svg.appendChild(el("line", { class: "axis-line", x1: m.esquerda, x2: m.esquerda + w, y1: m.topo + h, y2: m.topo + h }));

  // Barras + rótulos
  perdas.forEach((p, i) => {
    const cx = m.esquerda + passo * i + passo / 2;
    const y = yMin(p.minutos);
    svg.appendChild(el("rect", {
      class: "bar" + (i >= 2 ? " bar--muted" : ""),
      x: cx - larguraBarra / 2, y, width: larguraBarra, height: m.topo + h - y, rx: 3
    }));
    svg.appendChild(el("text", { class: "value-label", x: cx, y: y - 8, "text-anchor": "middle" }, fmtNum(p.minutos, 0)));
    const rotulo = el("text", { class: "axis-label--cat", x: cx, y: m.topo + h + 20, "text-anchor": "middle" });
    if (largura < 560) {
      rotulo.setAttribute("transform", `rotate(-32 ${cx} ${m.topo + h + 20})`);
      rotulo.setAttribute("text-anchor", "end");
    }
    rotulo.textContent = p.curto;
    svg.appendChild(rotulo);
  });

  // Curva acumulada
  const pontosCurva = perdas.map((p, i) => [m.esquerda + passo * i + passo / 2, yPct(p.acumulado)]);
  svg.appendChild(el("polyline", { class: "cum-line", points: pontosCurva.map((p) => p.join(",")).join(" ") }));
  pontosCurva.forEach(([x, y], i) => {
    svg.appendChild(el("circle", { class: "cum-point", cx: x, cy: y, r: 4 }));
    svg.appendChild(el("text", {
      class: "cum-label", x, y: y - 12, "text-anchor": "middle"
    }, fmtPct(perdas[i].acumulado, 0)));
  });

  caixa.replaceChildren(svg);
  caixa.setAttribute("aria-label",
    `Gráfico dos problemas que mais roubam tempo: ${perdas.map((p) => `${p.categoria}, ${fmtNum(p.minutos, 1)} minutos roubados, somando ${fmtPct(p.acumulado)} das perdas`).join("; ")}.`);
}

function desenharCEP() {
  const caixa = $("grafico-cep");
  const largura = Math.max(300, caixa.clientWidth);
  const altura = largura < 560 ? 360 : 420;
  const m = { topo: 24, direita: largura < 560 ? 54 : 104, baixo: 40, esquerda: 52 };
  const compacto = largura < 560;
  const w = largura - m.esquerda - m.direita;
  const h = altura - m.topo - m.baixo;
  const { pontos, lim, marcados } = estado.cep;

  const margem = lim.sigmaHat * 0.9;
  const yMinVal = Math.min(lim.lic, ...pontos) - margem;
  const yMaxVal = Math.max(lim.lsc, ...pontos) + margem;
  const x = (i) => m.esquerda + (i / (N_AMOSTRAS - 1)) * w;
  const y = (v) => m.topo + h - ((v - yMinVal) / (yMaxVal - yMinVal)) * h;

  const svg = el("svg", { class: "chart-svg", viewBox: `0 0 ${largura} ${altura}`, width: largura, height: altura, "aria-hidden": "true" });

  // Fundo da Fase I
  const xFase = (x(FASE_I - 1) + x(FASE_I)) / 2;
  svg.appendChild(el("rect", { class: "fase-bg", x: m.esquerda, y: m.topo, width: xFase - m.esquerda, height: h }));
  svg.appendChild(el("text", { class: "axis-label", x: m.esquerda + 8, y: m.topo + 16 }, compacto ? "APRENDENDO" : "1ª METADE · APRENDENDO O NORMAL"));
  svg.appendChild(el("text", { class: "axis-label", x: xFase + 8, y: m.topo + 16 }, compacto ? "VIGIANDO" : "2ª METADE · VIGIANDO"));
  svg.appendChild(el("line", { class: "axis-line", x1: xFase, x2: xFase, y1: m.topo, y2: m.topo + h, "stroke-dasharray": "3 4" }));

  // Zonas e limites
  const linhas = [
    { v: lim.lsc, classe: "limit-line", rotulo: compacto ? "teto" : "teto do normal " + fmtNum(lim.lsc, 1), cor: "var(--color-danger)" },
    { v: lim.zona2Sup, classe: "zone-line", rotulo: "+2σ", cor: "var(--color-text-faint)" },
    { v: lim.zona1Sup, classe: "zone-line", rotulo: "+1σ", cor: "var(--color-text-faint)" },
    { v: lim.cl, classe: "cl-line", rotulo: compacto ? "típico" : "peso típico " + fmtNum(lim.cl, 1), cor: "var(--color-accent)" },
    { v: lim.zona1Inf, classe: "zone-line", rotulo: "−1σ", cor: "var(--color-text-faint)" },
    { v: lim.zona2Inf, classe: "zone-line", rotulo: "−2σ", cor: "var(--color-text-faint)" },
    { v: lim.lic, classe: "limit-line", rotulo: compacto ? "piso" : "piso do normal " + fmtNum(lim.lic, 1), cor: "var(--color-danger)" }
  ];
  linhas.forEach(({ v, classe, rotulo, cor }) => {
    svg.appendChild(el("line", { class: classe, x1: m.esquerda, x2: m.esquerda + w, y1: y(v), y2: y(v) }));
    const t = el("text", { class: "limit-label", x: m.esquerda + w + 8, y: y(v) + 4 }, rotulo);
    t.setAttribute("fill", cor);
    svg.appendChild(t);
    svg.appendChild(el("text", { class: "axis-label", x: m.esquerda - 8, y: y(v) + 4, "text-anchor": "end" }, fmtNum(v, 0)));
  });
  svg.appendChild(el("text", { class: "axis-label", x: m.esquerda - 8, y: m.topo - 10, "text-anchor": "end" }, "g"));

  // Eixo x
  const passoX = largura < 560 ? 10 : 5;
  for (let i = 0; i < N_AMOSTRAS; i += passoX) {
    svg.appendChild(el("text", { class: "axis-label", x: x(i), y: m.topo + h + 20, "text-anchor": "middle" }, String(i + 1)));
  }
  svg.appendChild(el("text", { class: "axis-label", x: m.esquerda + w, y: m.topo + h + 36, "text-anchor": "end" }, "pesagem nº"));
  svg.appendChild(el("line", { class: "axis-line", x1: m.esquerda, x2: m.esquerda + w, y1: m.topo + h, y2: m.topo + h }));

  // Linha dos pontos
  svg.appendChild(el("polyline", {
    class: "cep-line",
    points: pontos.map((v, i) => `${x(i)},${y(v)}`).join(" ")
  }));

  // Pontos + áreas de toque (tooltip)
  const tooltip = $("tooltip");
  pontos.forEach((v, i) => {
    const violacao = marcados.has(i);
    svg.appendChild(el("circle", {
      class: "cep-point" + (violacao ? " cep-point--violacao" : ""),
      cx: x(i), cy: y(v), r: violacao ? 5 : 3.5
    }));
    const hit = el("circle", { class: "cep-hit", cx: x(i), cy: y(v), r: 14 });
    const mostrar = (evento) => {
      const diferenca = v - lim.cl;
      tooltip.textContent =
        `Pesagem ${i + 1} · ${fmtNum(v, 2)} g · ${fmtNum(Math.abs(diferenca), 2)} g ${diferenca >= 0 ? "acima" : "abaixo"} do peso típico` +
        (violacao ? " · acendeu o aviso" : "") +
        (i < FASE_I ? " · fase de aprendizado" : "");
      tooltip.hidden = false;
      const px = evento.clientX ?? 0, py = evento.clientY ?? 0;
      tooltip.style.left = Math.min(px + 14, window.innerWidth - tooltip.offsetWidth - 12) + "px";
      tooltip.style.top = Math.max(12, py - tooltip.offsetHeight - 14) + "px";
    };
    hit.addEventListener("pointerenter", mostrar);
    hit.addEventListener("pointermove", mostrar);
    hit.addEventListener("click", mostrar);
    hit.addEventListener("pointerleave", () => { tooltip.hidden = true; });
    svg.appendChild(hit);
  });

  caixa.replaceChildren(svg);
  const resumo = estado.cep.violacoes.length
    ? `Avisos: ${estado.cep.violacoes.map((v) => `sinal ${v.regra.slice(1)} na pesagem ${v.primeira + 1}`).join("; ")}.`
    : "Nenhum aviso na segunda metade do turno.";
  caixa.setAttribute("aria-label",
    `Termômetro do processo: peso de ${N_AMOSTRAS} embalagens. Peso típico ${fmtNum(lim.cl, 2)} gramas, ` +
    `faixa normal de ${fmtNum(lim.lic, 2)} a ${fmtNum(lim.lsc, 2)} gramas. ${resumo}`);
}

/* ---------- Atualização geral ---------- */
function atualizar() {
  estado.oee = calcularOEE(estado.linha, estado.turno);
  estado.cep = serieDoCenario(estado.linha, estado.turno);
  renderizarTextos();
  desenharPareto();
  desenharCEP();
  // Expõe o estado calculado para conferência externa (testes).
  window.__OEE_QUALIDADE__ = {
    linha: estado.linha, turno: estado.turno,
    disponibilidade: estado.oee.disponibilidade,
    performance: estado.oee.performance,
    qualidade: estado.oee.qualidade,
    oee: estado.oee.oee,
    tempoPlanejado: TEMPO_PLANEJADO,
    tempoOperacao: estado.oee.tempoOperacao,
    producaoTotal: estado.oee.producaoTotal,
    pecasBoas: estado.oee.pecasBoas,
    perdas: estado.oee.perdas.map((p) => ({ categoria: p.categoria, minutos: p.minutos, acumulado: p.acumulado })),
    cep: {
      pontos: estado.cep.pontos.slice(),
      cl: estado.cep.lim.cl, sigmaHat: estado.cep.lim.sigmaHat,
      amBar: estado.cep.lim.amBar, lsc: estado.cep.lim.lsc, lic: estado.cep.lim.lic,
      violacoes: estado.cep.violacoes.map((v) => ({ regra: v.regra, primeiraAmostra: v.primeira + 1, amostras: v.indices.map((i) => i + 1) }))
    }
  };
}

function ligarSegmentado(idGrupo, atributo, chave) {
  const grupo = $(idGrupo);
  grupo.addEventListener("click", (evento) => {
    const botao = evento.target.closest(".segmented-btn");
    if (!botao || botao.classList.contains("is-active")) return;
    grupo.querySelectorAll(".segmented-btn").forEach((b) => {
      const ativo = b === botao;
      b.classList.toggle("is-active", ativo);
      b.setAttribute("aria-pressed", String(ativo));
    });
    estado[chave] = botao.dataset[atributo];
    atualizar();
  });
}

ligarSegmentado("grupo-linha", "linha", "linha");
ligarSegmentado("grupo-turno", "turno", "turno");

let temporizadorResize;
window.addEventListener("resize", () => {
  clearTimeout(temporizadorResize);
  temporizadorResize = setTimeout(() => { desenharPareto(); desenharCEP(); }, 150);
});
window.addEventListener("scroll", () => { $("tooltip").hidden = true; }, { passive: true });

atualizar();
