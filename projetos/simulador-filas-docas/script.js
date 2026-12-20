"use strict";
/* Simulador de filas e docas — M/G/c por Monte Carlo (eventos discretos)
   Chegadas de Poisson (λ), descarga gama (média, CV); CV=1 => exponencial.
   Validação analítica M/M/c via Erlang C. Semente fixa = resultado reproduzível. */

/* ---------------- RNG com semente (mulberry32) ---------------- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeSamplers(rng) {
  let spare = null;
  const normal = () => { // Box-Muller
    if (spare !== null) { const v = spare; spare = null; return v; }
    let u, v, s;
    do { u = rng() * 2 - 1; v = rng() * 2 - 1; s = u * u + v * v; } while (s >= 1 || s === 0);
    const m = Math.sqrt(-2 * Math.log(s) / s);
    spare = v * m;
    return u * m;
  };
  const exponential = (mean) => -mean * Math.log(1 - rng());
  const gamma = (shape, scale) => { // Marsaglia–Tsang
    if (shape < 1) return gamma(shape + 1, scale) * Math.pow(rng(), 1 / shape);
    const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) {
      let x, v;
      do { x = normal(); v = 1 + c * x; } while (v <= 0);
      v = v * v * v;
      const u = rng();
      if (u < 1 - 0.0331 * x * x * x * x) return d * v * scale;
      if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v * scale;
    }
  };
  return { exponential, gamma };
}

/* ---------------- Modelo ---------------- */
const SPEED_BY_TEAMS = { 1: 1.0, 2: 1.55, 3: 2.0, 4: 2.35 }; // retorno decrescente, premissa declarada
const SEED = 20261219;

function effectiveServiceMin(p) { return p.tempoBase / SPEED_BY_TEAMS[p.equipes]; }

/* Uma réplica: devolve esperas (min) dos caminhões que chegam após o aquecimento. */
function runReplication(p, docas, horizonH, warmupH, seed) {
  const rng = mulberry32(seed);
  const s = makeSamplers(rng);
  const meanServiceMin = effectiveServiceMin(p);
  const shape = 1 / (p.cv * p.cv), scale = meanServiceMin * p.cv * p.cv;
  const dockFreeAt = new Array(docas).fill(0); // minutos
  const waits = [];
  let t = 0, waited = 0, busyMin = 0, arrived = 0;
  const horizonMin = horizonH * 60, warmupMin = warmupH * 60;
  for (;;) {
    t += s.exponential(60 / p.lambda);
    if (t > horizonMin) break;
    const service = s.gamma(shape, scale);
    let d = 0;
    for (let i = 1; i < docas; i++) if (dockFreeAt[i] < dockFreeAt[d]) d = i;
    const start = Math.max(t, dockFreeAt[d]);
    dockFreeAt[d] = start + service;
    if (t >= warmupMin) {
      const wait = start - t;
      waits.push(wait);
      if (wait > 1e-9) waited++;
      busyMin += service;
      arrived++;
    }
  }
  return { waits, waited, busyMin, arrived, windowMin: horizonMin - warmupMin };
}

function percentile(sorted, q) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(q * sorted.length));
  return sorted[idx];
}

/* Monte Carlo completo para um nº de docas. */
function simulate(p, docas, reps = 40, horizonH = 1000, warmupH = 100) {
  let waits = [], waited = 0, arrived = 0, busyMin = 0, windowMin = 0;
  for (let r = 0; r < reps; r++) {
    const rep = runReplication(p, docas, horizonH, warmupH, SEED + r * 7919);
    waits = waits.concat(rep.waits);
    waited += rep.waited; arrived += rep.arrived;
    busyMin += rep.busyMin; windowMin += rep.windowMin;
  }
  waits.sort((a, b) => a - b);
  const meanWait = waits.reduce((acc, w) => acc + w, 0) / Math.max(1, waits.length);
  const meanService = effectiveServiceMin(p);
  const mu = 60 / meanService, a = p.lambda / mu, rho = a / docas;
  const util = busyMin / (docas * windowMin);
  const p95 = percentile(waits, 0.95);
  const costWaitShift = p.lambda * p.turno * (meanWait / 60) * p.custoEspera;
  const costDocksShift = docas * p.turno * p.custoDoca;
  return {
    docas, rho, util, meanWait, p95,
    pWait: arrived ? waited / arrived : 0,
    meanQueue: p.lambda * meanWait / 60, // Little: Lq = λ·Wq
    meanTotal: meanWait + meanService,
    costWaitShift, costDocksShift,
    costIdleShift: Math.max(0, 1 - util) * costDocksShift,
    costTotalShift: costWaitShift + costDocksShift,
    trucks: arrived,
  };
}

/* Réplica única do turno (para animação e gráfico), começa vazia. */
function simulateShift(p, docas) {
  const rng = mulberry32(SEED + 424243);
  const s = makeSamplers(rng);
  const meanServiceMin = effectiveServiceMin(p);
  const shape = 1 / (p.cv * p.cv), scale = meanServiceMin * p.cv * p.cv;
  const dockFreeAt = new Array(docas).fill(0);
  const trucks = [];
  let t = 0, id = 0;
  const horizonMin = p.turno * 60;
  for (;;) {
    t += s.exponential(60 / p.lambda);
    if (t > horizonMin) break;
    const service = s.gamma(shape, scale);
    let d = 0;
    for (let i = 1; i < docas; i++) if (dockFreeAt[i] < dockFreeAt[d]) d = i;
    const start = Math.max(t, dockFreeAt[d]);
    dockFreeAt[d] = start + service;
    trucks.push({ id: ++id, arrival: t, start, end: start + service, dock: d, wait: start - t });
  }
  // série da fila: eventos +1 na chegada que espera, −1 no encosto
  const events = [];
  for (const tr of trucks) if (tr.wait > 1e-9) { events.push([tr.arrival, 1]); events.push([tr.start, -1]); }
  events.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const series = [[0, 0]];
  let q = 0, maxQ = 0, areaQ = 0, lastT = 0;
  for (const [et, delta] of events) {
    areaQ += q * (et - lastT); lastT = et;
    q += delta; maxQ = Math.max(maxQ, q);
    series.push([et, q]);
  }
  areaQ += q * (horizonMin - lastT);
  series.push([horizonMin, q]);
  const waits = trucks.map((tr) => tr.wait).sort((x, y) => x - y);
  return {
    trucks, series, maxQueue: maxQ,
    meanQueue: areaQ / horizonMin,
    meanWait: trucks.length ? trucks.reduce((acc, tr) => acc + tr.wait, 0) / trucks.length : 0,
    p95Wait: percentile(waits, 0.95),
  };
}

/* ---------------- Analítico M/M/c (Erlang C) ---------------- */
function erlangC(p, docas) {
  const mu = 60 / effectiveServiceMin(p);
  const a = p.lambda / mu, rho = a / docas;
  if (rho >= 1) return { stable: false, rho, a, mu };
  let sum = 0, term = 1;
  for (let k = 0; k < docas; k++) { if (k > 0) term *= a / k; sum += term; }
  const termC = term * a / docas; // a^c / c!
  const pw = (termC / (1 - rho)) / (sum + termC / (1 - rho));
  const lq = pw * rho / (1 - rho);
  const wqMin = lq / p.lambda * 60;
  const rate = docas * mu - p.lambda; // /hora
  const p95Min = pw > 0.05 ? Math.log(pw / 0.05) / rate * 60 : 0;
  return { stable: true, rho, a, mu, pw, lq, wqMin, p95Min };
}

/* ---------------- Formatação (pt-BR) ---------------- */
const fmt = {
  min: (v) => v < 1 ? `${Math.round(v * 60)} s`
    : v >= 180 ? `${(v / 60).toFixed(1).replace(".", ",")} h`
    : `${v.toFixed(v < 10 ? 1 : 0).replace(".", ",")} min`,
  pct: (v) => `${(v * 100).toFixed(1).replace(".", ",")}%`,
  num: (v, d = 2) => v.toFixed(d).replace(".", ","),
  brl: (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }),
  int: (v) => Math.round(v).toLocaleString("pt-BR"),
};
const $ = (id) => document.getElementById(id);

/* ---------------- Estado / leitura de parâmetros ---------------- */
const PAIRS = [
  ["in-lambda", "num-lambda", "lambda"], ["in-tempo", "num-tempo", "tempoBase"],
  ["in-equipes", "num-equipes", "equipes"], ["in-docas", "num-docas", "docas"],
  ["in-cv", "num-cv", "cv"],
];
function readParams() {
  const p = {};
  for (const [range] of PAIRS) p[PAIRS.find((x) => x[0] === range)[2]] = parseFloat($(range).value);
  p.equipes = Math.round(p.equipes); p.docas = Math.round(p.docas);
  p.turno = parseFloat($("in-turno").value);
  p.meta = Math.max(1, parseFloat($("in-meta").value) || 30);
  p.custoEspera = Math.max(0, parseFloat($("in-custo-espera").value) || 0);
  p.custoDoca = Math.max(0, parseFloat($("in-custo-doca").value) || 0);
  return p;
}
function updateDerivedHint(p) {
  $("hint-tempo-efetivo").textContent =
    `Tempo efetivo: ${fmt.min(effectiveServiceMin(p))} por caminhão (μ = ${fmt.num(60 / effectiveServiceMin(p))}/h por doca).`;
}

/* ---------------- Renderização ---------------- */
let last = { params: null, result: null, shift: null, comparison: null, scan: null };

function renderResults(p, r) {
  $("resumo-cenario").textContent =
    `${fmt.num(p.lambda, 1).replace(",0", "")} chegadas/h · descarga efetiva de ${fmt.min(effectiveServiceMin(p))} · ${r.docas} docas · CV ${fmt.num(p.cv)} · ${fmt.int(r.trucks)} caminhões simulados`;
  const badge = $("badge-estabilidade");
  if (r.rho >= 1) { badge.textContent = "Instável · ρ ≥ 1"; badge.className = "badge badge--danger"; }
  else if (r.rho >= 0.9) { badge.textContent = "Saturado · ρ alto"; badge.className = "badge badge--danger"; }
  else { badge.textContent = "Estável"; badge.className = "badge badge--ok"; }
  $("alerta-instavel").hidden = r.rho < 1;

  $("kpi-util").textContent = fmt.pct(Math.min(r.util, 9.99));
  $("kpi-util-sub").textContent = `ρ teórico ${fmt.pct(r.rho)} · folga de ${fmt.pct(Math.max(0, 1 - r.util))}`;
  $("kpi-espera").textContent = fmt.min(r.meanWait);
  $("kpi-p95").textContent = fmt.min(r.p95);
  $("kpi-p95-sub").textContent = r.p95 <= p.meta
    ? `dentro da meta de ${fmt.min(p.meta)}`
    : `acima da meta de ${fmt.min(p.meta)}`;
  $("kpi-pespera").textContent = fmt.pct(r.pWait);
  $("kpi-fila").textContent = `${fmt.num(r.meanQueue)} cam.`;
  $("kpi-fila-sub").textContent = `máxima no turno animado: ${last.shift.maxQueue} cam.`;
  $("kpi-total").textContent = fmt.min(r.meanTotal);

  const total = Math.max(1, r.costTotalShift);
  $("cost-bar-espera").style.width = `${r.costWaitShift / total * 100}%`;
  $("cost-bar-doca").style.width = `${r.costDocksShift / total * 100}%`;
  $("cost-bar").setAttribute("aria-label",
    `Custo por turno: espera ${fmt.brl(r.costWaitShift)}, docas abertas ${fmt.brl(r.costDocksShift)}, total ${fmt.brl(r.costTotalShift)}.`);
  $("custo-espera").textContent = fmt.brl(r.costWaitShift);
  $("custo-doca").textContent = fmt.brl(r.costDocksShift);
  $("custo-ociosa").textContent = `(ociosa: ${fmt.brl(r.costIdleShift)})`;
  $("custo-total").textContent = fmt.brl(r.costTotalShift);
}

function renderComparison(p, a, b) {
  $("th-a").textContent = `A — ${a.docas} docas (atual)`;
  $("th-b").textContent = `B — ${b.docas} docas`;
  const rows = [
    ["Utilização das docas", fmt.pct(a.util), fmt.pct(b.util), b.util - a.util, "pp", false],
    ["Espera média", fmt.min(a.meanWait), fmt.min(b.meanWait), b.meanWait - a.meanWait, "min", true],
    ["Espera P95", fmt.min(a.p95), fmt.min(b.p95), b.p95 - a.p95, "min", true],
    ["Probabilidade de esperar", fmt.pct(a.pWait), fmt.pct(b.pWait), b.pWait - a.pWait, "pp", true],
    ["Fila média", `${fmt.num(a.meanQueue)} cam.`, `${fmt.num(b.meanQueue)} cam.`, b.meanQueue - a.meanQueue, "cam", true],
    ["Custo de espera / turno", fmt.brl(a.costWaitShift), fmt.brl(b.costWaitShift), b.costWaitShift - a.costWaitShift, "brl", true],
    ["Custo das docas / turno", fmt.brl(a.costDocksShift), fmt.brl(b.costDocksShift), b.costDocksShift - a.costDocksShift, "brl", true],
    ["Custo total / turno", fmt.brl(a.costTotalShift), fmt.brl(b.costTotalShift), b.costTotalShift - a.costTotalShift, "brl", true],
  ];
  const deltaFmt = (d, kind) => {
    const sign = d > 0 ? "+" : d < 0 ? "−" : "";
    const v = Math.abs(d);
    if (kind === "pp") return `${sign}${fmt.num(v * 100, 1)} p.p.`;
    if (kind === "min") return `${sign}${fmt.min(v)}`;
    if (kind === "cam") return `${sign}${fmt.num(v)} cam.`;
    return `${sign}${fmt.brl(v)}`;
  };
  $("tabela-comparacao").querySelector("tbody").innerHTML = rows.map(([label, va, vb, d, kind, lowerBetter]) => {
    const cls = Math.abs(d) < 1e-9 ? "" : (d < 0) === lowerBetter ? "delta-good" : "delta-bad";
    return `<tr><td>${label}</td><td>${va}</td><td>${vb}</td><td class="${cls}">${deltaFmt(d, kind)}</td></tr>`;
  }).join("");
  const dP95 = a.p95 - b.p95, dCost = b.costTotalShift - a.costTotalShift;
  $("comparacao-leitura").textContent = b.docas === a.docas
    ? "Cenários iguais: altere as docas do cenário B para comparar."
    : `Leitura: ir de ${a.docas} para ${b.docas} docas ${dP95 >= 0 ? "reduz" : "aumenta"} o P95 de espera em ${fmt.min(Math.abs(dP95))} e ${dCost >= 0 ? "eleva" : "reduz"} o custo total do turno em ${fmt.brl(Math.abs(dCost))} (premissas de custo atuais).`;
}

function renderScan(p) {
  const mu = 60 / effectiveServiceMin(p), a = p.lambda / mu;
  const cMin = Math.max(1, Math.floor(a) - 1), cMax = Math.min(16, Math.ceil(a) + 5);
  const scan = [];
  for (let c = cMin; c <= cMax; c++) scan.push(simulate(p, c, 16, 600, 60));
  last.scan = scan;
  const stable = scan.filter((r) => r.rho < 1);
  const byMeta = stable.find((r) => r.p95 <= p.meta);
  const byCost = stable.reduce((best, r) => (!best || r.costTotalShift < best.costTotalShift) ? r : best, null);
  $("tabela-varredura").querySelector("tbody").innerHTML = scan.map((r) => {
    const tags = [];
    if (r.docas === p.docas) tags.push('<span class="tag tag--muted">cenário atual</span>');
    if (byMeta && r.docas === byMeta.docas) tags.push('<span class="tag">atinge a meta</span>');
    if (byCost && r.docas === byCost.docas) tags.push('<span class="tag">menor custo</span>');
    if (r.rho >= 1) tags.push('<span class="tag tag--muted">instável</span>');
    if (r.rho >= 1) return `<tr class="${r.docas === p.docas ? "is-current" : ""}"><td>${r.docas}</td><td colspan="4">capacidade abaixo da demanda (ρ = ${fmt.num(r.rho)}) — a fila cresce sem limite</td><td>${tags.join(" ")}</td></tr>`;
    return `<tr class="${r.docas === p.docas ? "is-current" : ""}"><td>${r.docas}</td><td>${fmt.pct(r.util)}</td>` +
      `<td>${fmt.min(r.meanWait)}</td><td>${fmt.min(r.p95)}</td><td>${fmt.brl(r.costTotalShift)}</td><td>${tags.join(" ") || "—"}</td></tr>`;
  }).join("");
  $("recomendacao").innerHTML = byMeta
    ? `Menor nº de docas com espera P95 ≤ ${fmt.min(p.meta)}: <strong>${byMeta.docas} docas</strong> ` +
      `(P95 simulado de ${fmt.min(byMeta.p95)}, utilização de ${fmt.pct(byMeta.util)}). ` +
      (byCost && byCost.docas !== byMeta.docas
        ? `Pelo custo total, o mínimo fica em <strong>${byCost.docas} docas</strong> (${fmt.brl(byCost.costTotalShift)}/turno) — a diferença entre os critérios é o preço da previsibilidade.`
        : `É também o ponto de menor custo total (${fmt.brl(byMeta.costTotalShift)}/turno) nas premissas atuais.`)
    : `Nenhuma configuração varrida atinge P95 ≤ ${fmt.min(p.meta)}: a meta pede mais docas, mais equipes ou descarga mais rápida — ou revisão da própria meta.`;
}

function renderValidation(p, r) {
  const an = erlangC(p, p.docas);
  const isExp = Math.abs(p.cv - 1) < 1e-9;
  $("btn-cv1").hidden = isExp;
  const tbody = $("tabela-validacao").querySelector("tbody");
  if (!an.stable) {
    tbody.innerHTML = `<tr><td colspan="4">Sem solução analítica: ρ = ${fmt.num(an.rho)} ≥ 1 (sistema instável). Erlang C exige ρ &lt; 1.</td></tr>`;
    $("validacao-leitura").textContent = "Aumente docas ou equipes até ρ < 1 para conferir a simulação contra a fórmula.";
    return;
  }
  const rows = [
    ["Utilização ρ", r.util, an.rho, fmt.pct],
    ["Probabilidade de esperar P<sub>w</sub>", r.pWait, an.pw, fmt.pct],
    ["Fila média L<sub>q</sub> (cam.)", r.meanQueue, an.lq, (v) => fmt.num(v)],
    ["Espera média W<sub>q</sub>", r.meanWait, an.wqMin, fmt.min],
    ["Espera P95", r.p95, an.p95Min, fmt.min],
  ];
  tbody.innerHTML = rows.map(([label, sim, ana, f]) => {
    const diff = ana === 0 ? 0 : (sim - ana) / ana * 100;
    return `<tr><td>${label}</td><td>${f(sim)}</td><td>${f(ana)}</td><td>${diff >= 0 ? "+" : "−"}${fmt.num(Math.abs(diff), 1)}%</td></tr>`;
  }).join("");
  $("validacao-leitura").textContent = isExp
    ? "Conferência válida: CV = 1 (descarga exponencial). Diferenças de poucos por cento são o ruído esperado do Monte Carlo com 40 réplicas; divergência grande indicaria erro no simulador."
    : `Atenção: com CV = ${fmt.num(p.cv)} a descarga não é exponencial, então a coluna analítica é só referência do caso M/M/c com a mesma média — a diferença mistura efeito da variabilidade com ruído. Ajuste CV = 1 para a conferência formal.`;
}

/* ---------------- Animação do pátio ---------------- */
const anim = {
  timeMin: 0, playing: false, speed: 15, lastFrame: null, raf: null,
  positions: new Map(), reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
};
function setupCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const key = `${w}x${h}@${dpr}`;
  if (canvas._sizeKey !== key) {
    canvas._sizeKey = key;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}
/* Caminhão em vista lateral: baú creme, cabine colorida por estado
   (âmbar = fila/chegando, verde = descarregando, grafite = saindo).
   Coordenadas locais: frente (cabine) à direita; flip=-1 espelha o desenho,
   usado na doca (traseira do baú encostada) e na saída. */
const TRUCK_CAB = { fila: "#ffb224", chegando: "#ffb224", doca: "#35c48d", saindo: "#8b93a3" };
const TRUCK_CAB_DARK = { fila: "#c97f0a", chegando: "#c97f0a", doca: "#1f8a61", saindo: "#5d6472" };
const TRUCK_STRIPE = ["#d98a1f", "#64798c", "#a85f43"]; // variação discreta da frota

function drawTruck(ctx, x, y, w, h, opts) {
  const { id, state, queuePos, flip = 1, fade = 1, beaconOn = true } = opts;
  const cab = TRUCK_CAB[state], cabDark = TRUCK_CAB_DARK[state];
  const detailed = h >= 20;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, fade));
  // sombra no chão
  ctx.fillStyle = "rgba(0,0,0,.45)";
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + h + 2, w * 0.48, Math.max(2.5, h * 0.09), 0, 0, Math.PI * 2);
  ctx.fill();
  // linhas de movimento atrás do baú (saída)
  if (state === "saindo" && detailed) {
    ctx.strokeStyle = "rgba(242,237,227,.35)"; ctx.lineWidth = 2; ctx.lineCap = "round";
    for (const [ly, len] of [[0.3, 14], [0.52, 20], [0.72, 12]]) {
      const sx = flip > 0 ? x - 4 : x + w + 4;
      ctx.beginPath(); ctx.moveTo(sx, y + h * ly);
      ctx.lineTo(sx + (flip > 0 ? -len : len), y + h * ly); ctx.stroke();
    }
  }
  ctx.translate(x + w / 2, y);
  ctx.scale(flip, 1);
  ctx.translate(-w / 2, 0);

  const wheelR = h * 0.17, groundY = h;
  const cargoW = w * 0.66, cargoBot = h * 0.78;
  // escapamento atrás da cabine
  if (detailed) {
    ctx.fillStyle = "#3a404c";
    ctx.fillRect(w * 0.662, h * 0.1, Math.max(2, w * 0.02), h * 0.68);
  }
  // chassi + tanque
  ctx.fillStyle = "#23262f";
  ctx.fillRect(w * 0.03, cargoBot, w * 0.93, h * 0.09);
  if (detailed) {
    const tank = ctx.createLinearGradient(0, h * 0.8, 0, h * 0.95);
    tank.addColorStop(0, "#aab2bf"); tank.addColorStop(1, "#5d6472");
    ctx.fillStyle = tank;
    ctx.beginPath(); ctx.roundRect(w * 0.52, h * 0.8, w * 0.13, h * 0.14, h * 0.06); ctx.fill();
  }
  // baú
  const cargo = ctx.createLinearGradient(0, 0, 0, cargoBot);
  if (state === "saindo") { cargo.addColorStop(0, "#d9d3c5"); cargo.addColorStop(1, "#b3ac9c"); }
  else { cargo.addColorStop(0, "#f6f0e0"); cargo.addColorStop(1, "#ded3bc"); }
  ctx.fillStyle = cargo;
  ctx.beginPath(); ctx.roundRect(0, 0, cargoW, cargoBot, 3); ctx.fill();
  ctx.strokeStyle = "rgba(20,22,26,.4)"; ctx.lineWidth = 1; ctx.stroke();
  // faixa lateral da frota + frisos do baú
  ctx.fillStyle = TRUCK_STRIPE[Math.abs(id) % TRUCK_STRIPE.length];
  ctx.globalAlpha *= 0.85;
  ctx.fillRect(2, h * 0.56, cargoW - 4, Math.max(2.5, h * 0.12));
  ctx.globalAlpha /= 0.85;
  if (detailed) {
    ctx.strokeStyle = "rgba(20,22,26,.13)";
    for (const fx of [0.18, 0.34, 0.5]) {
      ctx.beginPath(); ctx.moveTo(w * fx, 3); ctx.lineTo(w * fx, cargoBot - 3); ctx.stroke();
    }
    // porta traseira (extremidade esquerda do baú)
    ctx.strokeStyle = "rgba(20,22,26,.35)";
    ctx.strokeRect(1.5, 2.5, w * 0.065, cargoBot - 5);
    ctx.fillStyle = "rgba(20,22,26,.5)";
    for (const fy of [0.18, 0.5, 0.82]) ctx.fillRect(w * 0.055, h * fy, 2, 3);
    // losango da frota
    ctx.strokeStyle = "rgba(69,76,90,.55)"; ctx.lineWidth = 1.4;
    const dx = w * 0.42, dy = h * 0.3, dr = h * 0.13;
    ctx.beginPath();
    ctx.moveTo(dx, dy - dr); ctx.lineTo(dx + dr, dy); ctx.lineTo(dx, dy + dr); ctx.lineTo(dx - dr, dy);
    ctx.closePath(); ctx.stroke();
  }
  // cabine: teto, para-brisa inclinado, focinho
  const cabGrad = ctx.createLinearGradient(0, h * 0.14, 0, h * 0.84);
  cabGrad.addColorStop(0, cab); cabGrad.addColorStop(1, cabDark);
  ctx.fillStyle = cabGrad;
  ctx.beginPath();
  ctx.moveTo(w * 0.685, h * 0.84);
  ctx.lineTo(w * 0.685, h * 0.22);
  ctx.quadraticCurveTo(w * 0.685, h * 0.15, w * 0.75, h * 0.145);
  ctx.lineTo(w * 0.855, h * 0.145);
  ctx.lineTo(w * 0.965, h * 0.48);           // para-brisa
  ctx.quadraticCurveTo(w * 0.99, h * 0.53, w * 0.99, h * 0.6);
  ctx.lineTo(w * 0.99, h * 0.84);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(20,22,26,.45)"; ctx.lineWidth = 1; ctx.stroke();
  // vidro lateral / para-brisa
  const glass = ctx.createLinearGradient(w * 0.7, h * 0.2, w * 0.95, h * 0.5);
  glass.addColorStop(0, "#33465c"); glass.addColorStop(1, "#16202c");
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(w * 0.71, h * 0.46);
  ctx.lineTo(w * 0.71, h * 0.24);
  ctx.lineTo(w * 0.845, h * 0.235);
  ctx.lineTo(w * 0.925, h * 0.46);
  ctx.closePath(); ctx.fill();
  if (detailed) { // reflexo no vidro
    ctx.fillStyle = "rgba(242,237,227,.2)";
    ctx.beginPath();
    ctx.moveTo(w * 0.76, h * 0.46); ctx.lineTo(w * 0.83, h * 0.24);
    ctx.lineTo(w * 0.87, h * 0.24); ctx.lineTo(w * 0.8, h * 0.46);
    ctx.closePath(); ctx.fill();
    // porta + maçaneta + espelho
    ctx.strokeStyle = "rgba(20,22,26,.3)";
    ctx.strokeRect(w * 0.705, h * 0.22, w * 0.155, h * 0.6);
    ctx.fillStyle = "rgba(20,22,26,.55)";
    ctx.fillRect(w * 0.815, h * 0.52, w * 0.04, 2);
    ctx.strokeStyle = "#23262f"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(w * 0.9, h * 0.3); ctx.lineTo(w * 0.955, h * 0.25); ctx.stroke();
    ctx.fillStyle = "#23262f";
    ctx.fillRect(w * 0.95, h * 0.2, Math.max(2.5, w * 0.025), h * 0.16);
  }
  // grade, farol e para-choque
  ctx.fillStyle = "#23262f";
  ctx.fillRect(w * 0.958, h * 0.6, w * 0.032, h * 0.18);
  ctx.fillRect(w * 0.935, h * 0.79, w * 0.06, h * 0.09);
  ctx.fillStyle = state === "saindo" || state === "chegando" ? "#ffe9b0" : "#f2ede3";
  ctx.beginPath(); ctx.arc(w * 0.972, h * 0.555, Math.max(1.8, h * 0.045), 0, Math.PI * 2); ctx.fill();
  // giroflex no teto (fila) / luz de status (doca)
  if (state === "fila" || state === "doca") {
    const bx = w * 0.77, by = h * 0.13;
    if (beaconOn) {
      ctx.fillStyle = state === "fila" ? "rgba(255,178,36,.3)" : "rgba(53,196,141,.3)";
      ctx.beginPath(); ctx.arc(bx, by, h * 0.13, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = cabDark;
    ctx.beginPath(); ctx.arc(bx, by, Math.max(2, h * 0.055), Math.PI, 0); ctx.fill();
  }
  // rodas: tandem traseiro + dianteira
  for (const fx of [0.15, 0.27, 0.845]) {
    const cx = w * fx, cy = groundY - wheelR;
    ctx.fillStyle = "#0d0f12";
    ctx.beginPath(); ctx.arc(cx, cy, wheelR, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#3a404c"; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = "#c6bfae";
    ctx.beginPath(); ctx.arc(cx, cy, wheelR * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#454c5a";
    ctx.beginPath(); ctx.arc(cx, cy, wheelR * 0.16, 0, Math.PI * 2); ctx.fill();
  }
  // selo com a posição na fila (só de frente, p/ não espelhar o número)
  if (queuePos && flip > 0.3) {
    const r = Math.max(7.5, Math.min(9.5, h * 0.27));
    const cx = r + 2, cy = r + 2;
    ctx.fillStyle = "#14161a";
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#ffb224"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = "#f2ede3";
    ctx.font = `700 ${queuePos >= 10 ? 9 : 10.5}px "IBM Plex Mono", monospace`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(queuePos), cx, cy + 0.5);
    ctx.textBaseline = "alphabetic";
  }
  ctx.restore();
}

function drawYard() {
  const canvas = $("canvas-patio");
  const { ctx, w, h } = setupCanvas(canvas);
  const p = last.params, shift = last.shift;
  if (!p || !shift) return;
  const t = anim.timeMin, docas = p.docas;

  /* ---- layout responsivo: tudo cabe na largura, sem corte lateral ---- */
  const compact = w < 440;
  const buildingW = compact ? 50 : Math.min(104, Math.max(84, w * 0.15));
  const buildingX = w - buildingW;
  let truckW = compact ? Math.min(64, Math.max(54, w * 0.21))
                       : Math.min(86, Math.max(68, w * 0.12));
  const padTop = compact ? 64 : 76;                                   // relógio + rótulos de zona
  const laneH = Math.min(56, Math.max(44, truckW * 0.44 + 22));
  const yardBottom = h - laneH;                        // faixa de entrada/saída embaixo
  const bayH = (yardBottom - padTop) / docas;
  const truckH = Math.min(truckW * 0.44, bayH * 0.8);
  const dockTruckX = buildingX - truckW - 5;
  const queueLeft = 12, queueGap = compact ? 10 : 16;
  const queueRight = dockTruckX - 18;                  // corredor de manobra
  const queueCols = Math.max(1, Math.floor((queueRight - queueLeft + queueGap) / (truckW + queueGap)));
  const rowH = truckH + (compact ? 15 : 19);
  const queueRows = Math.max(1, Math.floor((yardBottom - padTop - 6) / rowH));
  const queueCapacity = queueCols * queueRows;
  const slotX = (col) => queueLeft + col * (truckW + queueGap);
  const slotY = (row) => padTop + 6 + row * rowH;
  const laneY = yardBottom + (laneH - truckH) / 2;

  /* ---- estados no instante t ---- */
  const queue = shift.trucks.filter((tr) => tr.arrival <= t && t < tr.start);
  const servingByDock = new Map();
  for (const tr of shift.trucks) {
    if (tr.start <= t && t < tr.end) servingByDock.set(tr.dock, tr);
  }

  /* ---- chão do pátio ---- */
  const ground = ctx.createLinearGradient(0, 0, 0, h);
  ground.addColorStop(0, "#14171d"); ground.addColorStop(1, "#0f1115");
  ctx.fillStyle = ground; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(69,76,90,.16)"; ctx.lineWidth = 1;
  for (let x = 24; x < buildingX; x += 48) { ctx.beginPath(); ctx.moveTo(x, padTop - 14); ctx.lineTo(x, yardBottom); ctx.stroke(); }
  for (let y = padTop + 24; y < yardBottom; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(buildingX, y); ctx.stroke(); }

  // vagas da fila (serpente: posição 1 é a mais perto das docas)
  ctx.setLineDash([5, 5]);
  for (let i = 0; i < queueCapacity; i++) {
    const row = Math.floor(i / queueCols);
    const col = row % 2 === 0 ? queueCols - 1 - (i % queueCols) : i % queueCols;
    ctx.strokeStyle = i === 0 ? "rgba(255,178,36,.55)" : "rgba(69,76,90,.28)";
    ctx.beginPath();
    ctx.roundRect(slotX(col) - 4, slotY(row) - 4, truckW + 8, truckH + 9, 6);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // corredor de manobra + setas para as docas
  ctx.strokeStyle = "rgba(198,191,174,.22)"; ctx.setLineDash([7, 7]);
  ctx.beginPath(); ctx.moveTo(queueRight + 9, padTop); ctx.lineTo(queueRight + 9, yardBottom); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(255,178,36,.4)"; ctx.lineWidth = 2; ctx.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const cy = padTop + (yardBottom - padTop) * (0.25 + i * 0.25), cx = queueRight + 9;
    ctx.beginPath();
    ctx.moveTo(cx - 4, cy - 6); ctx.lineTo(cx + 4, cy); ctx.lineTo(cx - 4, cy + 6);
    ctx.stroke();
  }
  ctx.lineWidth = 1;

  /* ---- faixa de entrada/saída ---- */
  ctx.fillStyle = "#171a20"; ctx.fillRect(0, yardBottom, w, laneH);
  ctx.strokeStyle = "rgba(198,191,174,.3)"; ctx.setLineDash([10, 8]);
  ctx.beginPath(); ctx.moveTo(0, yardBottom + laneH / 2); ctx.lineTo(w, yardBottom + laneH / 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#9a958a"; ctx.font = '600 9px "IBM Plex Mono", monospace'; ctx.textAlign = "left";
  ctx.fillText("ENTRADA →", 12, yardBottom + 13);
  ctx.textAlign = "right";
  ctx.fillText("← SAÍDA", Math.max(90, buildingX - 10), yardBottom + 13);
  ctx.textAlign = "left";

  /* ---- prédio do CD e portas das docas ---- */
  const facade = ctx.createLinearGradient(buildingX, 0, w, 0);
  facade.addColorStop(0, "#22262f"); facade.addColorStop(1, "#171a20");
  ctx.fillStyle = facade; ctx.fillRect(buildingX, 0, buildingW, yardBottom);
  ctx.fillStyle = "#ffb224"; ctx.fillRect(buildingX, 0, 2, yardBottom);
  ctx.strokeStyle = "rgba(69,76,90,.35)";
  for (let x = buildingX + 18; x < w; x += 18) {
    ctx.beginPath(); ctx.moveTo(x, 34); ctx.lineTo(x, yardBottom); ctx.stroke();
  }
  ctx.fillStyle = "#c6bfae"; ctx.font = '700 11px "IBM Plex Mono", monospace'; ctx.textAlign = "center";
  ctx.fillText("DOCAS", buildingX + buildingW / 2, 24);
  ctx.textAlign = "left";
  // rótulo da zona da fila
  ctx.fillStyle = "#ffb224"; ctx.fillRect(12, padTop - 16, 14, 3);
  ctx.fillStyle = "#c6bfae"; ctx.font = '700 11px "IBM Plex Mono", monospace';
  ctx.fillText("FILA", 32, padTop - 6);

  for (let d = 0; d < docas; d++) {
    const cy = padTop + bayH * (d + 0.5);
    const occupied = servingByDock.has(d);
    // guias de roda no chão, da porta até o caminhão
    ctx.strokeStyle = "rgba(198,191,174,.25)"; ctx.setLineDash([6, 5]);
    for (const gy of [cy - truckH * 0.42, cy + truckH * 0.42]) {
      ctx.beginPath(); ctx.moveTo(dockTruckX - 8, gy); ctx.lineTo(buildingX, gy); ctx.stroke();
    }
    ctx.setLineDash([]);
    // porta basculante com lamelas
    const doorW = Math.min(buildingW - 14, 40);
    const doorH = Math.min(bayH * 0.78, Math.max(18, truckH * 1.12));
    const doorX = buildingX + 7, doorY = cy - doorH / 2;
    ctx.fillStyle = occupied ? "#2b3038" : "#1d2027";
    ctx.beginPath(); ctx.roundRect(doorX, doorY, doorW, doorH, 3); ctx.fill();
    ctx.strokeStyle = occupied ? "rgba(53,196,141,.65)" : "#454c5a"; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(154,149,138,.35)";
    for (let ly = doorY + 6; ly < doorY + doorH - 3; ly += 6) {
      ctx.beginPath(); ctx.moveTo(doorX + 3, ly); ctx.lineTo(doorX + doorW - 3, ly); ctx.stroke();
    }
    // faixa zebrada na base da porta
    const hzY = doorY + doorH - 5;
    for (let hx = doorX + 2; hx < doorX + doorW - 4; hx += 8) {
      ctx.fillStyle = ((hx / 8) | 0) % 2 ? "#ffb224" : "#14161a";
      ctx.fillRect(hx, hzY, 6, 3);
    }
    // placa da doca + luz de status
    ctx.fillStyle = "#f2ede3";
    ctx.font = `700 ${d + 1 >= 10 ? 9 : 10}px "IBM Plex Mono", monospace`; ctx.textAlign = "center";
    ctx.fillText(`D${d + 1}`, doorX + doorW / 2 - 3, doorY + 12);
    ctx.textAlign = "left";
    const lampX = doorX + doorW - 6, lampY = doorY + 7;
    if (occupied) {
      ctx.fillStyle = "rgba(53,196,141,.35)";
      ctx.beginPath(); ctx.arc(lampX, lampY, 7, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = occupied ? "#35c48d" : "#454c5a";
    ctx.beginPath(); ctx.arc(lampX, lampY, 3, 0, Math.PI * 2); ctx.fill();
    // plataforma niveladora quando há caminhão encostado
    if (occupied) {
      ctx.fillStyle = "#454c5a";
      ctx.fillRect(dockTruckX + truckW - 2, cy + truckH * 0.28, 8, 4);
    }
  }

  /* ---- posições-alvo ---- */
  const targets = new Map();
  const hiddenQueue = Math.max(0, queue.length - (queueCapacity - (queue.length > queueCapacity ? 1 : 0)));
  const visibleQueue = queue.slice(0, queue.length - hiddenQueue);
  visibleQueue.forEach((tr, i) => {
    const row = Math.floor(i / queueCols);
    const col = row % 2 === 0 ? queueCols - 1 - (i % queueCols) : i % queueCols;
    targets.set(tr.id, { x: slotX(col), y: slotY(row), state: "fila", queuePos: i + 1, flip: 1 });
  });
  for (const tr of shift.trucks) {
    if (tr.start <= t && t < tr.end) {
      const cy = padTop + bayH * (tr.dock + 0.5);
      targets.set(tr.id, {
        x: dockTruckX, y: cy - truckH / 2, state: "doca", flip: -1,
        progress: (t - tr.start) / (tr.end - tr.start),
      });
    } else if (tr.end <= t && t < tr.end + 4) { // saindo: desce p/ a faixa e sai pela esquerda
      const k = (t - tr.end) / 4, cy = padTop + bayH * (tr.dock + 0.5);
      const drop = Math.min(1, k * 2.8), dropEase = drop * drop * (3 - 2 * drop);
      targets.set(tr.id, {
        x: dockTruckX - Math.pow(k, 0.65) * (dockTruckX + truckW + 24),
        y: (cy - truckH / 2) + (laneY - (cy - truckH / 2)) * dropEase,
        state: "saindo", flip: -1, fade: k > 0.72 ? 1 - (k - 0.72) / 0.28 : 1,
      });
    } else if (tr.arrival - 3 <= t && t < tr.arrival) { // chegando pela faixa de entrada
      const k = (t - (tr.arrival - 3)) / 3;
      targets.set(tr.id, { x: -truckW + k * (truckW + 16), y: laneY, state: "chegando", flip: 1 });
    }
  }

  /* ---- suavização (desligada com reduced-motion) ---- */
  const alpha = anim.reduced ? 1 : 1 - Math.exp(-(anim.frameDt || 1 / 60) * 10);
  for (const [id, target] of targets) {
    const cur = anim.positions.get(id);
    if (!cur) anim.positions.set(id, { ...target });
    else {
      cur.x += (target.x - cur.x) * alpha;
      cur.y += (target.y - cur.y) * alpha;
      cur.flip = (cur.flip ?? target.flip) + (target.flip - (cur.flip ?? target.flip)) * alpha;
      cur.state = target.state; cur.queuePos = target.queuePos;
      cur.progress = target.progress; cur.fade = target.fade;
    }
  }
  for (const id of [...anim.positions.keys()]) if (!targets.has(id)) anim.positions.delete(id);

  // excedente da fila: resumo na última vaga, sem estourar o pátio
  if (hiddenQueue > 0) {
    const i = queueCapacity - 1;
    const row = Math.floor(i / queueCols);
    const col = row % 2 === 0 ? queueCols - 1 - (i % queueCols) : i % queueCols;
    const bx = slotX(col), by = slotY(row);
    ctx.fillStyle = "rgba(255,178,36,.1)";
    ctx.beginPath(); ctx.roundRect(bx - 4, by - 4, truckW + 8, truckH + 9, 6); ctx.fill();
    ctx.fillStyle = "#ffb224"; ctx.textAlign = "center";
    ctx.font = '800 15px "IBM Plex Mono", monospace';
    ctx.fillText(`+${hiddenQueue}`, bx + truckW / 2, by + truckH / 2 + 1);
    ctx.font = '600 9px "IBM Plex Mono", monospace'; ctx.fillStyle = "#c6bfae";
    ctx.fillText("NA FILA", bx + truckW / 2, by + truckH / 2 + 13);
    ctx.textAlign = "left";
  }

  const beaconOn = anim.reduced || Math.floor(t * 2) % 2 === 0;
  // doca/fila primeiro, chegando/saindo por cima
  const ordered = [...anim.positions.entries()]
    .sort((a, b) => (a[1].state === "saindo" || a[1].state === "chegando" ? 1 : 0)
                  - (b[1].state === "saindo" || b[1].state === "chegando" ? 1 : 0));
  for (const [id, pos] of ordered) {
    drawTruck(ctx, pos.x, pos.y, truckW, truckH, {
      id, state: pos.state, queuePos: pos.queuePos,
      flip: Math.abs(pos.flip) < 0.12 ? Math.sign(pos.flip || 1) * 0.12 : pos.flip,
      fade: pos.fade !== undefined ? pos.fade : 1, beaconOn,
    });
    if (pos.progress !== undefined && bayH >= 42) {
      const barY = pos.y + truckH + 7;
      ctx.fillStyle = "#2c313b";
      ctx.beginPath(); ctx.roundRect(pos.x, barY, truckW, 4, 2); ctx.fill();
      ctx.fillStyle = "#35c48d";
      ctx.beginPath(); ctx.roundRect(pos.x, barY, Math.max(4, truckW * Math.min(1, pos.progress)), 4, 2); ctx.fill();
    }
  }

  // relógio e estado (texto curto p/ caber no mobile)
  const hh = String(Math.floor(t / 60)).padStart(2, "0"), mm = String(Math.floor(t % 60)).padStart(2, "0");
  $("relogio-turno").textContent = `${hh}:${mm}`;
  $("estado-patio").textContent = `· fila ${queue.length} · docas ${servingByDock.size}/${docas}`;
  const scrub = $("in-scrub");
  if (document.activeElement !== scrub) scrub.value = Math.round(t);
}

function drawQueueChart() {
  const canvas = $("canvas-fila");
  const { ctx, w, h } = setupCanvas(canvas);
  const p = last.params, shift = last.shift;
  if (!p || !shift) return;
  const horizon = p.turno * 60, maxQ = Math.max(4, shift.maxQueue);
  const padL = 34, padR = 12, padT = 14, padB = 26;
  const X = (t) => padL + (w - padL - padR) * t / horizon;
  const Y = (q) => h - padB - (h - padT - padB) * q / maxQ;
  ctx.fillStyle = "#121419"; ctx.fillRect(0, 0, w, h);
  ctx.font = '500 10px "IBM Plex Mono", monospace'; ctx.textAlign = "right";
  for (let q = 0; q <= maxQ; q += Math.max(1, Math.ceil(maxQ / 4))) {
    ctx.strokeStyle = "#23262f"; ctx.beginPath(); ctx.moveTo(padL, Y(q)); ctx.lineTo(w - padR, Y(q)); ctx.stroke();
    ctx.fillStyle = "#9a958a"; ctx.fillText(String(q), padL - 6, Y(q) + 3);
  }
  ctx.textAlign = "center";
  for (let hr = 0; hr <= p.turno; hr += p.turno / 4) {
    ctx.fillStyle = "#9a958a"; ctx.fillText(`${hr}h`, X(hr * 60), h - 8);
  }
  // área + linha em degraus
  ctx.beginPath();
  shift.series.forEach(([t, q], i) => {
    if (i === 0) ctx.moveTo(X(t), Y(q));
    else { ctx.lineTo(X(t), Y(shift.series[i - 1][1])); ctx.lineTo(X(t), Y(q)); }
  });
  ctx.lineTo(X(horizon), Y(0));
  ctx.strokeStyle = "#ffb224"; ctx.lineWidth = 2; ctx.stroke();
  ctx.lineTo(X(0), Y(0)); ctx.closePath();
  ctx.fillStyle = "rgba(255,178,36,.14)"; ctx.fill();
  // média
  ctx.strokeStyle = "#3ddc97"; ctx.lineWidth = 1; ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.moveTo(padL, Y(shift.meanQueue)); ctx.lineTo(w - padR, Y(shift.meanQueue)); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#3ddc97"; ctx.textAlign = "left";
  ctx.fillText(`média ${fmt.num(shift.meanQueue)}`, padL + 6, Y(shift.meanQueue) - 5);
  // playhead
  ctx.strokeStyle = "#f2ede3"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(X(anim.timeMin), padT); ctx.lineTo(X(anim.timeMin), h - padB); ctx.stroke();
  $("fila-resumo").textContent =
    `Neste turno: ${shift.trucks.length} caminhões, fila média de ${fmt.num(shift.meanQueue)}, máxima de ${shift.maxQueue}, ` +
    `espera média de ${fmt.min(shift.meanWait)} e P95 de ${fmt.min(shift.p95Wait)} (começa vazio; os KPIs da seção 02 são de regime permanente).`;
}
function frame(now) {
  if (!anim.playing) return;
  if (anim.lastFrame === null) anim.lastFrame = now;
  const dt = Math.min(0.1, (now - anim.lastFrame) / 1000);
  anim.frameDt = dt;
  anim.lastFrame = now;
  anim.timeMin += dt * anim.speed;
  const horizon = last.params.turno * 60;
  if (anim.timeMin >= horizon) { anim.timeMin = horizon; setPlaying(false); }
  drawYard(); drawQueueChart();
  if (anim.playing) anim.raf = requestAnimationFrame(frame);
}
function setPlaying(play) {
  anim.playing = play; anim.lastFrame = null;
  const btn = $("btn-play");
  btn.textContent = play ? "Pausar" : "Reproduzir";
  btn.setAttribute("aria-pressed", String(play));
  if (play) anim.raf = requestAnimationFrame(frame);
  else if (anim.raf) cancelAnimationFrame(anim.raf);
}

/* ---------------- Execução principal ---------------- */
function runAll() {
  const p = readParams();
  updateDerivedHint(p);
  const t0 = performance.now();
  const result = simulate(p, p.docas);
  last.params = p; last.result = result;
  last.shift = simulateShift(p, p.docas);
  anim.timeMin = 0; anim.positions.clear();
  $("in-scrub").max = p.turno * 60;
  renderResults(p, result);
  const docasB = Math.min(16, Math.max(1, Math.round(parseFloat($("in-docas-b").value) || p.docas + 1)));
  last.comparison = simulate(p, docasB);
  renderComparison(p, result, last.comparison);
  renderScan(p);
  renderValidation(p, result);
  drawYard(); drawQueueChart();
  const secs = ((performance.now() - t0) / 1000).toFixed(1).replace(".", ",");
  $("run-note").textContent =
    `40 réplicas × 1.000 h (100 h de aquecimento descartadas) + varredura e comparação, calculados em ${secs} s no navegador. Semente fixa: repetir dá o mesmo resultado.`;
  if (!anim.reduced) setPlaying(true); else setPlaying(false);
}

/* ---------------- Eventos ---------------- */
for (const [rangeId, numId] of PAIRS) {
  const range = $(rangeId), num = $(numId);
  range.addEventListener("input", () => { num.value = range.value; updateDerivedHint(readParams()); });
  num.addEventListener("change", () => {
    const v = Math.min(parseFloat(range.max), Math.max(parseFloat(range.min), parseFloat(num.value) || parseFloat(range.value)));
    range.value = v; num.value = v; updateDerivedHint(readParams());
  });
}
$("form-parametros").addEventListener("submit", (e) => { e.preventDefault(); runAll(); });
$("btn-comparar").addEventListener("click", () => {
  const p = readParams();
  const docasB = Math.min(16, Math.max(1, Math.round(parseFloat($("in-docas-b").value) || p.docas + 1)));
  $("in-docas-b").value = docasB;
  if (!last.result || JSON.stringify(p) !== JSON.stringify(last.params)) { runAll(); return; }
  last.comparison = simulate(p, docasB);
  renderComparison(p, last.result, last.comparison);
});
$("btn-mais-uma").addEventListener("click", () => {
  $("in-docas-b").value = Math.min(16, readParams().docas + 1);
  $("btn-comparar").click();
});
$("btn-cv1").addEventListener("click", () => {
  $("in-cv").value = 1; $("num-cv").value = 1; runAll();
});
$("btn-play").addEventListener("click", () => {
  if (!anim.playing && anim.timeMin >= last.params.turno * 60) { anim.timeMin = 0; anim.positions.clear(); }
  setPlaying(!anim.playing);
  drawYard(); drawQueueChart();
});
$("btn-reiniciar").addEventListener("click", () => {
  anim.timeMin = 0; anim.positions.clear(); drawYard(); drawQueueChart();
  if (!anim.reduced) setPlaying(true);
});
document.querySelectorAll("[data-speed]").forEach((btn) => {
  btn.addEventListener("click", () => {
    anim.speed = parseFloat(btn.dataset.speed);
    document.querySelectorAll("[data-speed]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
  });
});
$("in-scrub").addEventListener("input", (e) => {
  anim.timeMin = parseFloat(e.target.value);
  anim.positions.clear(); drawYard(); drawQueueChart();
});
let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { drawYard(); drawQueueChart(); }, 120);
});

/* API mínima para conferência automatizada (testes) */
window.SimuladorFilas = { simulate, simulateShift, erlangC, effectiveServiceMin, getLast: () => last };

runAll();
