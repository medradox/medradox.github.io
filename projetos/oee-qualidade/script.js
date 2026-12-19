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
    { categoria: "Paradas não planejadas", curto: "Paradas", minutos: c.paradas, fator: "Disponibilidade" },
    { categoria: "Setup / troca de formato", curto: "Setup", minutos: c.setup, fator: "Disponibilidade" },
    { categoria: "Microparadas", curto: "Microparadas", minutos: c.micro, fator: "Performance" },
    { categoria: "Velocidade reduzida", curto: "Veloc. reduzida", minutos: c.velocidade, fator: "Performance" },
    { categoria: "Retrabalho / refugo", curto: "Refugo/retrab.", minutos: refugoUn * ciclo, fator: "Qualidade" }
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
    `Linha ${linha} (${LINHAS[linha].perfil}) · ${TURNOS[turno]} · ciclo ideal ${fmtNum(oee.ciclo, 2)} min/un (${fmtInt(60 / oee.ciclo)} un/h).`;

  $("kpi-disponibilidade").textContent = fmtPct(oee.disponibilidade);
  $("formula-disponibilidade").textContent =
    `${fmtInt(oee.tempoOperacao)} ÷ ${TEMPO_PLANEJADO} min`;
  $("kpi-performance").textContent = fmtPct(oee.performance);
  $("formula-performance").textContent =
    `${fmtNum(oee.ciclo, 2)} × ${fmtInt(oee.producaoTotal)} ÷ ${fmtInt(oee.tempoOperacao)} min`;
  $("kpi-qualidade").textContent = fmtPct(oee.qualidade);
  $("formula-qualidade").textContent =
    `${fmtInt(oee.pecasBoas)} ÷ ${fmtInt(oee.producaoTotal)} un`;
  $("kpi-oee").textContent = fmtPct(oee.oee);
  $("formula-oee").textContent =
    `${fmtPct(oee.disponibilidade)} × ${fmtPct(oee.performance)} × ${fmtPct(oee.qualidade)}`;

  const fluxo = [
    ["Tempo planejado", `${TEMPO_PLANEJADO} min`, "turno de 8 h sem a refeição"],
    ["Tempo de operação", `${fmtInt(oee.tempoOperacao)} min`, `− ${fmtInt(c.paradas + c.setup)} min de paradas e setup`],
    ["Produção total", `${fmtInt(oee.producaoTotal)} un`, `ciclo ideal de ${fmtNum(oee.ciclo, 2)} min/un`],
    ["Peças boas", `${fmtInt(oee.pecasBoas)} un`, `− ${fmtInt(oee.refugoUn)} un de refugo/retrabalho`],
    ["Tempo plenamente produtivo", `${fmtNum(oee.tempoProdutivo, 1)} min`, "peças boas × ciclo ideal"]
  ];
  $("fluxo-tempo").innerHTML = fluxo.map(([rotulo, valor, nota]) =>
    `<li><span class="flow-step-label">${rotulo}</span><span class="flow-step-value">${valor}</span><span class="flow-step-note">${nota}</span></li>`
  ).join("");

  $("conferencia-oee").innerHTML =
    `Conferência: <strong>${fmtPct(oee.disponibilidade)} × ${fmtPct(oee.performance)} × ${fmtPct(oee.qualidade)} = ${fmtPct(oee.oee)}</strong>` +
    ` &nbsp;·&nbsp; o mesmo OEE sai de ${fmtNum(oee.tempoProdutivo, 1)} min produtivos ÷ ${TEMPO_PLANEJADO} min planejados.`;

  /* Tabela do Pareto */
  const corpo = document.querySelector("#tabela-pareto tbody");
  corpo.innerHTML = oee.perdas.map((p, i) =>
    `<tr><td><span class="rank" aria-hidden="true">${i + 1}</span>${p.categoria}</td>` +
    `<td class="num">${fmtNum(p.minutos, 1)}</td><td class="num">${fmtPct(p.percentual)}</td>` +
    `<td class="num">${fmtPct(p.acumulado)}</td></tr>`
  ).join("");
  document.querySelector("#tabela-pareto tfoot").innerHTML =
    `<tr><td>Total de perdas</td><td class="num">${fmtNum(oee.totalPerdas, 1)}</td><td class="num">100,0%</td><td class="num">—</td></tr>`;

  const [primeira, segunda] = oee.perdas;
  $("pareto-leitura").textContent =
    `Leitura: ${primeira.categoria.toLowerCase()} e ${segunda.categoria.toLowerCase()} somam ` +
    `${fmtPct(segunda.acumulado, 0)} das perdas (${fmtNum(primeira.minutos + segunda.minutos, 0)} de ${fmtNum(oee.totalPerdas, 0)} min equivalentes). ` +
    `É aí que um plano de ação rende mais por esforço — o restante é cauda.`;
  $("pareto-legenda").textContent =
    `Barras: minutos equivalentes por categoria (âmbar = as duas maiores). Linha: percentual acumulado das perdas. ` +
    `Total perdido no turno: ${fmtNum(oee.totalPerdas, 1)} min equivalentes de ${TEMPO_PLANEJADO} planejados.`;

  /* Tabela de limites */
  const lim = cep.lim;
  $("tabela-limites").querySelector("tbody").innerHTML = [
    ["Linha central (média da Fase I)", fmtNum(lim.cl, 2) + " g"],
    ["Amplitude móvel média (AM̄)", fmtNum(lim.amBar, 2) + " g"],
    ["σ̂ estimado (AM̄ ÷ 1,128)", fmtNum(lim.sigmaHat, 2) + " g"],
    ["Limite superior de controle (+3σ)", fmtNum(lim.lsc, 2) + " g"],
    ["Limite inferior de controle (−3σ)", fmtNum(lim.lic, 2) + " g"],
    ["Amostras", `${N_AMOSTRAS} (Fase I 1–${FASE_I} · Fase II ${FASE_I + 1}–${N_AMOSTRAS})`]
  ].map(([k, v]) => `<tr><td>${k}</td><td class="num">${v}</td></tr>`).join("");

  renderizarViolacoes();
}

function renderizarViolacoes() {
  const { cep } = estado;
  const caixa = $("violacoes");
  if (!cep.violacoes.length) {
    caixa.innerHTML =
      `<div class="stable-box"><p><strong>Processo sob controle estatístico</strong> neste cenário: ` +
      `nenhuma regra disparou na Fase II (amostras ${FASE_I + 1}–${N_AMOSTRAS}). ` +
      `A variação do peso é só causa comum — mexer no ajuste a cada pesagem só pioraria. ` +
      `Se o OEE está baixo, o problema é perda crônica de tempo, não instabilidade.</p></div>`;
    return;
  }
  const textos = {
    R1: (v) => ({
      titulo: "Ponto além dos limites de controle",
      corpo: `Amostra(s) ${v.indices.map((i) => i + 1).join(", ")} fora da faixa de ±3σ ` +
        `(${fmtNum(cep.lim.lic, 1)}–${fmtNum(cep.lim.lsc, 1)} g). Um ponto assim tem probabilidade de ~0,3% ` +
        `num processo estável: é sinal de causa especial, não de azar.`
    }),
    R2: (v) => ({
      titulo: "Sequência do mesmo lado da linha central",
      corpo: `Oito ou mais pontos seguidos ${v.lado > 0 ? "acima" : "abaixo"} da média da Fase I, ` +
        `sequência completada na amostra ${v.primeira + 1}. Nenhum ponto isolado assusta, mas a sequência ` +
        `denuncia deslocamento da média — a dosadora passou a mirar outro peso.`
    }),
    R3: (v) => ({
      titulo: "Pontos na zona externa (±2σ a ±3σ)",
      corpo: `2 de 3 pontos além de ${v.lado > 0 ? "+2σ" : "−2σ"}, janela completada na amostra ${v.primeira + 1}. ` +
        `É o aviso antecipado do deslocamento, antes de qualquer ponto cruzar o limite de 3σ.`
    })
  };
  caixa.innerHTML = cep.violacoes.map((v) => {
    const t = textos[v.regra](v);
    return `<div class="violation"><p><span class="violation-tag">${v.regra} · amostra ${v.primeira + 1}</span></p>` +
      `<p><strong>${t.titulo}.</strong> ${t.corpo}</p></div>`;
  }).join("") +
    `<p class="table-note">Conduta: registrar o que mudou por volta da primeira violação (troca de lote, ajuste, ` +
    `manutenção, operador) antes de corrigir o processo. Sem causa identificada, não se recalculam os limites.</p>`;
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
  const m = { topo: 28, direita: 48, baixo: largura < 560 ? 72 : 56, esquerda: 44 };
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
  svg.appendChild(el("text", { class: "axis-label", x: m.esquerda + w + 8, y: m.topo - 12 }, "acum."));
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
    `Gráfico de Pareto: ${perdas.map((p) => `${p.categoria}, ${fmtNum(p.minutos, 1)} minutos equivalentes, acumulado ${fmtPct(p.acumulado)}`).join("; ")}.`);
}

function desenharCEP() {
  const caixa = $("grafico-cep");
  const largura = Math.max(300, caixa.clientWidth);
  const altura = largura < 560 ? 360 : 420;
  const m = { topo: 24, direita: largura < 560 ? 46 : 84, baixo: 40, esquerda: 52 };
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
  svg.appendChild(el("text", { class: "axis-label", x: m.esquerda + 8, y: m.topo + 16 }, "FASE I · base"));
  svg.appendChild(el("text", { class: "axis-label", x: xFase + 8, y: m.topo + 16 }, "MONITORAMENTO"));
  svg.appendChild(el("line", { class: "axis-line", x1: xFase, x2: xFase, y1: m.topo, y2: m.topo + h, "stroke-dasharray": "3 4" }));

  // Zonas e limites
  const linhas = [
    { v: lim.lsc, classe: "limit-line", rotulo: compacto ? "LSC" : "LSC " + fmtNum(lim.lsc, 1), cor: "var(--color-danger)" },
    { v: lim.zona2Sup, classe: "zone-line", rotulo: "+2σ", cor: "var(--color-text-faint)" },
    { v: lim.zona1Sup, classe: "zone-line", rotulo: "+1σ", cor: "var(--color-text-faint)" },
    { v: lim.cl, classe: "cl-line", rotulo: compacto ? "LC" : "LC " + fmtNum(lim.cl, 1), cor: "var(--color-accent)" },
    { v: lim.zona1Inf, classe: "zone-line", rotulo: "−1σ", cor: "var(--color-text-faint)" },
    { v: lim.zona2Inf, classe: "zone-line", rotulo: "−2σ", cor: "var(--color-text-faint)" },
    { v: lim.lic, classe: "limit-line", rotulo: compacto ? "LIC" : "LIC " + fmtNum(lim.lic, 1), cor: "var(--color-danger)" }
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
  svg.appendChild(el("text", { class: "axis-label", x: m.esquerda + w, y: m.topo + h + 36, "text-anchor": "end" }, "amostra"));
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
      const desvios = (v - lim.cl) / lim.sigmaHat;
      tooltip.textContent =
        `Amostra ${i + 1} · ${fmtNum(v, 2)} g · ${desvios >= 0 ? "+" : "−"}${fmtNum(Math.abs(desvios), 2)}σ da linha central` +
        (violacao ? " · violação de regra" : "") +
        (i < FASE_I ? " · Fase I" : "");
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
    ? `Violações: ${estado.cep.violacoes.map((v) => `${v.regra} na amostra ${v.primeira + 1}`).join("; ")}.`
    : "Nenhuma violação de regra na Fase II.";
  caixa.setAttribute("aria-label",
    `Carta de individuais do peso líquido, ${N_AMOSTRAS} amostras. Linha central ${fmtNum(lim.cl, 2)} gramas, ` +
    `limite superior ${fmtNum(lim.lsc, 2)}, limite inferior ${fmtNum(lim.lic, 2)}. ${resumo}`);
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
