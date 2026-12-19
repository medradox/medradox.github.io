"use strict";

/* Otimizador de rotas — VRP capacitado resolvido no navegador.
   Construção: savings de Clarke-Wright (1964).
   Melhoria local: 2-opt intra-rota + relocate e swap entre rotas.
   Base de comparação: vizinho mais próximo sequencial (despacho guloso),
   que também passa pela melhoria local; fica a melhor das duas soluções.
   Cenário fictício gerado por semente (mulberry32), plano de 100 × 100 km,
   distâncias euclidianas. */

const PLANO = 100; // km de lado
const CORES_ROTAS = [
  "#ffb224", "#5aa9e6", "#7fd6a4", "#ef8354",
  "#b8a9e8", "#e88ca0", "#6fd3e7", "#f4e285",
  "#f4845f", "#a3d653", "#d67ab1", "#4fb3a9",
  "#c1666b", "#8ecae6", "#e9c46a", "#90be6d",
];

const $ = (id) => document.getElementById(id);
const els = {
  clientes: $("clientes"), clientesValor: $("clientes-valor"),
  veiculos: $("veiculos"), veiculosValor: $("veiculos-valor"),
  capacidade: $("capacidade"), capacidadeValor: $("capacidade-valor"),
  semente: $("semente"), aplicarSemente: $("aplicar-semente"),
  otimizar: $("otimizar"), novoCenario: $("novo-cenario"),
  mostrarBase: $("mostrar-base"), status: $("status"),
  mapa: $("mapa"), mapaDica: $("mapa-dica"), mapaTag: $("mapa-tag"),
  alerta: $("alerta-frota"),
  kpiAntes: $("kpi-antes"), kpiDepois: $("kpi-depois"),
  kpiEconomia: $("kpi-economia"), kpiEconomiaNota: $("kpi-economia-nota"),
  kpiOcupacao: $("kpi-ocupacao"), kpiRotasNota: $("kpi-rotas-nota"),
  rotasLista: $("rotas-lista"), rotasVazio: $("rotas-vazio"),
  tempoCalculo: $("tempo-calculo"), controles: $("controles"),
};

const movimentoReduzido = window.matchMedia("(prefers-reduced-motion: reduce)");

const estado = {
  semente: 42,
  deposito: { x: 50, y: 50 },
  clientes: [],        // [{ id, x, y, demanda }]
  rotas: [],           // solução otimizada: arrays de ids de clientes
  rotasBase: [],       // solução do vizinho mais próximo
  distanciaAntes: 0,
  distanciaDepois: 0,
  tempoMs: 0,
  construcao: "",
  animacaoId: null,
  progresso: 1,
};

/* ---------- Utilidades ---------- */

// Gerador pseudoaleatório com semente (mulberry32): mesmo cenário, sempre.
function mulberry32(semente) {
  let a = semente >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const fmt = (valor, casas = 1) =>
  valor.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

function parametros() {
  return {
    nClientes: Number(els.clientes.value),
    nVeiculos: Number(els.veiculos.value),
    capacidade: Number(els.capacidade.value),
  };
}

/* ---------- Cenário ---------- */

function gerarCenario(semente, nClientes) {
  const rand = mulberry32(semente);
  estado.semente = semente;
  estado.deposito = { x: 42 + rand() * 16, y: 42 + rand() * 16 };
  const clientes = [];
  let tentativas = 0;
  while (clientes.length < nClientes && tentativas < nClientes * 200) {
    tentativas++;
    const x = 6 + rand() * (PLANO - 12);
    const y = 6 + rand() * (PLANO - 12);
    const longeDoCd = Math.hypot(x - estado.deposito.x, y - estado.deposito.y) >= 11;
    const longeDosOutros = clientes.every((c) => Math.hypot(x - c.x, y - c.y) >= 6.5);
    if (!longeDoCd || !longeDosOutros) continue;
    clientes.push({ id: clientes.length + 1, x, y, demanda: 4 + Math.floor(rand() * 15) }); // 4–18 un.
  }
  // Se o plano lotar (muitos clientes), completa sem a distância mínima.
  while (clientes.length < nClientes) {
    clientes.push({
      id: clientes.length + 1,
      x: 6 + rand() * (PLANO - 12),
      y: 6 + rand() * (PLANO - 12),
      demanda: 4 + Math.floor(rand() * 15),
    });
  }
  estado.clientes = clientes;
  els.mapaTag.textContent = "semente " + semente;
}

/* ---------- Núcleo do VRP ---------- */

// Nós: 0 = depósito; 1..n = clientes (id = índice).
function ponto(no) {
  return no === 0 ? estado.deposito : estado.clientes[no - 1];
}
function dist(a, b) {
  const pa = ponto(a), pb = ponto(b);
  return Math.hypot(pa.x - pb.x, pa.y - pb.y);
}
function demanda(no) { return estado.clientes[no - 1].demanda; }
function cargaRota(rota) { return rota.reduce((soma, no) => soma + demanda(no), 0); }
function distanciaRota(rota) {
  if (rota.length === 0) return 0;
  let total = dist(0, rota[0]);
  for (let i = 1; i < rota.length; i++) total += dist(rota[i - 1], rota[i]);
  return total + dist(rota[rota.length - 1], 0);
}
function distanciaTotal(rotas) {
  return rotas.reduce((soma, rota) => soma + distanciaRota(rota), 0);
}
const clonar = (rotas) => rotas.map((rota) => rota.slice());

// Base: vizinho mais próximo sequencial, respeitando a capacidade.
function vizinhoMaisProximo(capacidade) {
  const naoAtendidos = new Set(estado.clientes.map((c) => c.id));
  const rotas = [];
  while (naoAtendidos.size > 0) {
    const rota = [];
    let carga = 0;
    let atual = 0;
    for (;;) {
      let melhor = null, melhorDist = Infinity;
      for (const id of naoAtendidos) {
        if (carga + demanda(id) > capacidade) continue;
        const d = dist(atual, id);
        if (d < melhorDist) { melhorDist = d; melhor = id; }
      }
      if (melhor === null) break;
      rota.push(melhor);
      carga += demanda(melhor);
      atual = melhor;
      naoAtendidos.delete(melhor);
    }
    rotas.push(rota);
  }
  return rotas;
}

// Construção: savings de Clarke-Wright (versão paralela).
function clarkeWright(capacidade) {
  const n = estado.clientes.length;
  let rotas = estado.clientes.map((c) => [c.id]);
  const rotaDe = new Map(estado.clientes.map((c, i) => [c.id, i]));

  const economias = [];
  for (let i = 1; i <= n; i++) {
    for (let j = i + 1; j <= n; j++) {
      economias.push({ i, j, s: dist(0, i) + dist(0, j) - dist(i, j) });
    }
  }
  economias.sort((a, b) => b.s - a.s);

  for (const { i, j } of economias) {
    const ri = rotaDe.get(i), rj = rotaDe.get(j);
    if (ri === rj) continue;
    const rotaI = rotas[ri], rotaJ = rotas[rj];
    const iNaPonta = rotaI[0] === i || rotaI[rotaI.length - 1] === i;
    const jNaPonta = rotaJ[0] === j || rotaJ[rotaJ.length - 1] === j;
    if (!iNaPonta || !jNaPonta) continue;
    if (cargaRota(rotaI) + cargaRota(rotaJ) > capacidade) continue;

    // Orienta as rotas para i fechar a primeira e j abrir a segunda.
    const a = rotaI[0] === i ? rotaI.slice().reverse() : rotaI.slice();
    const b = rotaJ[rotaJ.length - 1] === j ? rotaJ.slice().reverse() : rotaJ.slice();
    const fundida = a.concat(b);

    rotas[ri] = fundida;
    rotas[rj] = [];
    for (const no of fundida) rotaDe.set(no, ri);
  }
  rotas = rotas.filter((rota) => rota.length > 0);
  return rotas;
}

// 2-opt dentro de uma rota: inverte trechos enquanto encurtar.
function doisOpt(rota) {
  let melhorou = true;
  while (melhorou) {
    melhorou = false;
    const atual = distanciaRota(rota);
    outer:
    for (let i = 0; i < rota.length - 1; i++) {
      for (let j = i + 1; j < rota.length; j++) {
        const candidata = rota.slice(0, i)
          .concat(rota.slice(i, j + 1).reverse(), rota.slice(j + 1));
        if (distanciaRota(candidata) < atual - 1e-9) {
          rota.splice(0, rota.length, ...candidata);
          melhorou = true;
          break outer;
        }
      }
    }
  }
  return rota;
}

// Relocate: move um cliente para a melhor posição de outra rota.
function relocate(rotas, capacidade) {
  let houveMelhora = false;
  for (;;) {
    let melhorDelta = -1e-9, melhorMovimento = null;
    for (let a = 0; a < rotas.length; a++) {
      for (let p = 0; p < rotas[a].length; p++) {
        const cliente = rotas[a][p];
        const semCliente = rotas[a].filter((_, idx) => idx !== p);
        const ganhoRemocao = distanciaRota(semCliente) - distanciaRota(rotas[a]);
        for (let b = 0; b < rotas.length; b++) {
          if (b === a) continue;
          if (cargaRota(rotas[b]) + demanda(cliente) > capacidade) continue;
          for (let q = 0; q <= rotas[b].length; q++) {
            const comCliente = rotas[b].slice(0, q).concat(cliente, rotas[b].slice(q));
            const delta = ganhoRemocao + distanciaRota(comCliente) - distanciaRota(rotas[b]);
            if (delta < melhorDelta) {
              melhorDelta = delta;
              melhorMovimento = { a, p, b, q };
            }
          }
        }
      }
    }
    if (!melhorMovimento) break;
    const { a, p, b, q } = melhorMovimento;
    const [cliente] = rotas[a].splice(p, 1);
    rotas[b].splice(q, 0, cliente);
    houveMelhora = true;
  }
  return houveMelhora;
}

// Swap: troca dois clientes entre rotas diferentes.
function swap(rotas, capacidade) {
  let houveMelhora = false;
  for (;;) {
    let melhorDelta = -1e-9, melhorTroca = null;
    for (let a = 0; a < rotas.length; a++) {
      for (let b = a + 1; b < rotas.length; b++) {
        const cargaA = cargaRota(rotas[a]), cargaB = cargaRota(rotas[b]);
        const distAB = distanciaRota(rotas[a]) + distanciaRota(rotas[b]);
        for (let p = 0; p < rotas[a].length; p++) {
          for (let q = 0; q < rotas[b].length; q++) {
            const ca = rotas[a][p], cb = rotas[b][q];
            if (cargaA - demanda(ca) + demanda(cb) > capacidade) continue;
            if (cargaB - demanda(cb) + demanda(ca) > capacidade) continue;
            const novaA = rotas[a].slice(); novaA[p] = cb;
            const novaB = rotas[b].slice(); novaB[q] = ca;
            const delta = distanciaRota(novaA) + distanciaRota(novaB) - distAB;
            if (delta < melhorDelta) {
              melhorDelta = delta;
              melhorTroca = { a, b, p, q };
            }
          }
        }
      }
    }
    if (!melhorTroca) break;
    const { a, b, p, q } = melhorTroca;
    [rotas[a][p], rotas[b][q]] = [rotas[b][q], rotas[a][p]];
    houveMelhora = true;
  }
  return houveMelhora;
}

// Melhoria local completa, até nenhum movimento encurtar o total.
function melhoriaLocal(rotas, capacidade) {
  const resultado = clonar(rotas).filter((rota) => rota.length > 0);
  for (let rodada = 0; rodada < 60; rodada++) {
    const antes = distanciaTotal(resultado);
    for (const rota of resultado) doisOpt(rota);
    relocate(resultado, capacidade);
    swap(resultado, capacidade);
    for (let i = resultado.length - 1; i >= 0; i--) {
      if (resultado[i].length === 0) resultado.splice(i, 1);
    }
    if (distanciaTotal(resultado) >= antes - 1e-9) break;
  }
  return resultado;
}

function otimizar() {
  const { capacidade, nVeiculos } = parametros();
  const inicio = performance.now();

  const base = vizinhoMaisProximo(capacidade);
  const distanciaAntes = distanciaTotal(base);

  const viaSavings = melhoriaLocal(clarkeWright(capacidade), capacidade);
  const viaBase = melhoriaLocal(base, capacidade);
  const distSavings = distanciaTotal(viaSavings);
  const distBaseRefinada = distanciaTotal(viaBase);

  const usarSavings = distSavings <= distBaseRefinada;
  estado.rotas = usarSavings ? viaSavings : viaBase;
  estado.construcao = usarSavings ? "savings de Clarke-Wright" : "vizinho mais próximo refinado";
  estado.rotasBase = base;
  estado.distanciaAntes = distanciaAntes;
  estado.distanciaDepois = Math.min(distSavings, distBaseRefinada);
  estado.tempoMs = performance.now() - inicio;

  atualizarResultados(nVeiculos, capacidade);
  animarTracado();

  // Expõe o estado para conferência (testes e inspeção no console).
  window.__otimizador = {
    semente: estado.semente,
    clientes: estado.clientes.map((c) => ({ id: c.id, demanda: c.demanda })),
    capacidade, veiculos: nVeiculos,
    rotas: clonar(estado.rotas),
    rotasBase: clonar(estado.rotasBase),
    cargas: estado.rotas.map(cargaRota),
    distanciaAntes: estado.distanciaAntes,
    distanciaDepois: estado.distanciaDepois,
    tempoMs: estado.tempoMs,
    construcao: estado.construcao,
  };
}

/* ---------- Resultados na página ---------- */

function atualizarResultados(nVeiculos, capacidade) {
  const { rotas, distanciaAntes, distanciaDepois, tempoMs } = estado;
  const economiaKm = distanciaAntes - distanciaDepois;
  const economiaPct = distanciaAntes > 0 ? (economiaKm / distanciaAntes) * 100 : 0;
  const ocupacaoMedia = rotas.length
    ? rotas.reduce((soma, rota) => soma + cargaRota(rota) / capacidade, 0) / rotas.length * 100
    : 0;
  const demandaTotal = estado.clientes.reduce((soma, c) => soma + c.demanda, 0);

  els.kpiAntes.textContent = fmt(distanciaAntes);
  els.kpiDepois.textContent = fmt(distanciaDepois);
  els.kpiEconomia.textContent = "−" + fmt(economiaPct) + "%";
  els.kpiEconomiaNota.textContent = "−" + fmt(economiaKm) + " km sobre a base gulosa";
  els.kpiOcupacao.textContent = fmt(ocupacaoMedia, 0) + "%";
  els.kpiRotasNota.textContent = rotas.length <= nVeiculos
    ? rotas.length + " de " + nVeiculos + " veículos usados"
    : rotas.length + " rotas para " + nVeiculos + " veículos";
  els.tempoCalculo.textContent = "cálculo em " + fmt(tempoMs, tempoMs < 10 ? 1 : 0) + " ms";

  if (rotas.length > nVeiculos) {
    const minimoTeorico = Math.ceil(demandaTotal / capacidade);
    els.alerta.hidden = false;
    els.alerta.innerHTML =
      "<strong>Frota insuficiente.</strong> A carga total (" + demandaTotal +
      " un.) exige pelo menos " + minimoTeorico + " rotas com veículos de " + capacidade +
      " un., e a melhor solução encontrada usa " + rotas.length + " — mas só há " + nVeiculos +
      " veículos. Na prática, um veículo faria uma segunda viagem, ou seria preciso aumentar a frota ou a capacidade.";
  } else {
    els.alerta.hidden = true;
    els.alerta.textContent = "";
  }

  els.status.innerHTML =
    "<strong>Otimizado.</strong> " + estado.clientes.length + " clientes · demanda total " +
    demandaTotal + " un. · " + rotas.length + (rotas.length === 1 ? " rota" : " rotas") +
    " · construção vencedora: " + estado.construcao + ".";

  els.mapa.setAttribute("aria-label",
    "Mapa com o centro de distribuição e " + estado.clientes.length +
    " clientes. Solução otimizada com " + rotas.length + " rotas e " +
    fmt(distanciaDepois) + " km no total, contra " + fmt(distanciaAntes) +
    " km do despacho guloso. A sequência de paradas está listada abaixo do mapa.");

  // Lista de rotas
  els.rotasVazio.hidden = rotas.length > 0;
  els.rotasLista.innerHTML = "";
  rotas.forEach((rota, indice) => {
    const cor = CORES_ROTAS[indice % CORES_ROTAS.length];
    const carga = cargaRota(rota);
    const item = document.createElement("li");
    item.className = "rota";

    const sequencia = ['<span class="cd">CD</span>']
      .concat(rota.map((id) => String(id)), ['<span class="cd">CD</span>'])
      .join(' <span class="seta" aria-hidden="true">→</span> ');

    item.innerHTML =
      '<div class="rota-nome"><span class="rota-cor" style="background:' + cor + '" aria-hidden="true"></span>' +
      "<span>Rota " + (indice + 1) + "<small>" + rota.length +
      (rota.length === 1 ? " parada" : " paradas") + "</small></span></div>" +
      '<div class="rota-sequencia">' + sequencia + "</div>" +
      '<div class="rota-medidas">' +
      '<div class="rota-medida"><span>distância</span><strong>' + fmt(distanciaRota(rota)) + " km</strong></div>" +
      '<div class="rota-medida"><span>carga</span><strong>' + carga + " / " + capacidade +
      " un. (" + fmt((carga / capacidade) * 100, 0) + "%)</strong></div>" +
      '<div class="barra-carga" aria-hidden="true"><span style="width:' +
      Math.min(100, (carga / capacidade) * 100) + "%;background:" + cor + '"></span></div>' +
      "</div>";
    els.rotasLista.appendChild(item);
  });
}

/* ---------- Mapa (canvas) ---------- */

function geometriaMapa() {
  const caixa = els.mapa.getBoundingClientRect();
  const largura = caixa.width, altura = caixa.height;
  const margem = 30;
  const escala = Math.min((largura - margem * 2) / PLANO, (altura - margem * 2) / PLANO);
  const origemX = (largura - PLANO * escala) / 2;
  const origemY = (altura - PLANO * escala) / 2;
  return {
    largura, altura, escala,
    px: (x) => origemX + x * escala,
    py: (y) => origemY + (PLANO - y) * escala, // y cresce para cima no plano
  };
}

function tracarRota(ctx, rota, geo, progresso) {
  const nos = [0].concat(rota, [0]);
  const pontos = nos.map((no) => {
    const p = ponto(no);
    return { x: geo.px(p.x), y: geo.py(p.y) };
  });
  let total = 0;
  const trechos = [];
  for (let i = 1; i < pontos.length; i++) {
    const comprimento = Math.hypot(pontos[i].x - pontos[i - 1].x, pontos[i].y - pontos[i - 1].y);
    trechos.push(comprimento);
    total += comprimento;
  }
  let restante = total * progresso;
  ctx.beginPath();
  ctx.moveTo(pontos[0].x, pontos[0].y);
  for (let i = 1; i < pontos.length && restante > 0; i++) {
    if (trechos[i - 1] <= restante) {
      ctx.lineTo(pontos[i].x, pontos[i].y);
      restante -= trechos[i - 1];
    } else {
      const fracao = trechos[i - 1] === 0 ? 0 : restante / trechos[i - 1];
      ctx.lineTo(
        pontos[i - 1].x + (pontos[i].x - pontos[i - 1].x) * fracao,
        pontos[i - 1].y + (pontos[i].y - pontos[i - 1].y) * fracao
      );
      restante = 0;
    }
  }
  ctx.stroke();
}

function desenharMapa(progresso = 1) {
  const dpr = window.devicePixelRatio || 1;
  const geo = geometriaMapa();
  if (els.mapa.width !== Math.round(geo.largura * dpr) ||
      els.mapa.height !== Math.round(geo.altura * dpr)) {
    els.mapa.width = Math.round(geo.largura * dpr);
    els.mapa.height = Math.round(geo.altura * dpr);
  }
  const ctx = els.mapa.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, geo.largura, geo.altura);

  // Grade a cada 10 km + rótulos dos eixos
  ctx.strokeStyle = "rgba(242, 237, 227, 0.06)";
  ctx.lineWidth = 1;
  for (let km = 0; km <= PLANO; km += 10) {
    ctx.beginPath();
    ctx.moveTo(geo.px(km), geo.py(0));
    ctx.lineTo(geo.px(km), geo.py(PLANO));
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(geo.px(0), geo.py(km));
    ctx.lineTo(geo.px(PLANO), geo.py(km));
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(242, 237, 227, 0.16)";
  ctx.strokeRect(geo.px(0), geo.py(PLANO), PLANO * geo.escala, PLANO * geo.escala);
  ctx.fillStyle = "#a49c8a";
  ctx.font = '11px "IBM Plex Mono", monospace';
  ctx.textAlign = "center";
  for (const km of [0, 50, 100]) {
    ctx.fillText(km + " km", geo.px(km), geo.py(0) + 18);
  }
  ctx.textAlign = "right";
  for (const km of [50, 100]) {
    ctx.fillText(String(km), geo.px(0) - 6, geo.py(km) + 4);
  }

  // Rotas da base (antes), tracejadas, sob as otimizadas
  if (els.mostrarBase.checked && estado.rotasBase.length > 0) {
    ctx.strokeStyle = "rgba(198, 191, 174, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    for (const rota of estado.rotasBase) tracarRota(ctx, rota, geo, 1);
    ctx.setLineDash([]);
  }

  // Rotas otimizadas
  ctx.lineWidth = 2.5;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  estado.rotas.forEach((rota, indice) => {
    ctx.strokeStyle = CORES_ROTAS[indice % CORES_ROTAS.length];
    tracarRota(ctx, rota, geo, progresso);
  });

  // Clientes
  const corDoCliente = new Map();
  estado.rotas.forEach((rota, indice) => {
    for (const id of rota) corDoCliente.set(id, CORES_ROTAS[indice % CORES_ROTAS.length]);
  });
  const raio = estado.clientes.length > 40 ? 8 : 9.5;
  for (const cliente of estado.clientes) {
    const x = geo.px(cliente.x), y = geo.py(cliente.y);
    ctx.beginPath();
    ctx.arc(x, y, raio, 0, Math.PI * 2);
    ctx.fillStyle = "#101216";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = corDoCliente.get(cliente.id) || "#c6bfae";
    ctx.stroke();
    ctx.fillStyle = "#f2ede3";
    ctx.font = '600 ' + (cliente.id >= 10 ? 8.5 : 9.5) + 'px "IBM Plex Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(cliente.id), x, y + 0.5);
  }
  ctx.textBaseline = "alphabetic";

  // Centro de distribuição
  const cdX = geo.px(estado.deposito.x), cdY = geo.py(estado.deposito.y);
  ctx.fillStyle = "#ffb224";
  ctx.fillRect(cdX - 11, cdY - 11, 22, 22);
  ctx.strokeStyle = "#14161a";
  ctx.lineWidth = 2;
  ctx.strokeRect(cdX - 11, cdY - 11, 22, 22);
  ctx.fillStyle = "#1a1405";
  ctx.font = '700 10px "IBM Plex Mono", monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("CD", cdX, cdY + 0.5);
  ctx.textBaseline = "alphabetic";
}

function animarTracado() {
  if (estado.animacaoId !== null) cancelAnimationFrame(estado.animacaoId);
  if (movimentoReduzido.matches) {
    estado.progresso = 1;
    desenharMapa(1);
    return;
  }
  const duracao = 900;
  const inicio = performance.now();
  const passo = (agora) => {
    const t = Math.min(1, (agora - inicio) / duracao);
    estado.progresso = 1 - Math.pow(1 - t, 3); // ease-out cúbico
    desenharMapa(estado.progresso);
    estado.animacaoId = t < 1 ? requestAnimationFrame(passo) : null;
  };
  estado.animacaoId = requestAnimationFrame(passo);
}

/* ---------- Interações ---------- */

function atualizarSaidas() {
  els.clientesValor.textContent = els.clientes.value;
  els.veiculosValor.textContent = els.veiculos.value;
  els.capacidadeValor.textContent = els.capacidade.value + " un.";
}

let temporizador = null;
function agendar(acao) {
  clearTimeout(temporizador);
  temporizador = setTimeout(acao, 280);
}

els.clientes.addEventListener("input", () => {
  atualizarSaidas();
  agendar(() => {
    gerarCenario(estado.semente, Number(els.clientes.value));
    otimizar();
  });
});
for (const controle of [els.veiculos, els.capacidade]) {
  controle.addEventListener("input", () => {
    atualizarSaidas();
    agendar(otimizar);
  });
}

els.controles.addEventListener("submit", (evento) => {
  evento.preventDefault();
  otimizar();
});

els.novoCenario.addEventListener("click", () => {
  const semente = 1 + Math.floor(Math.random() * 999999);
  els.semente.value = semente;
  gerarCenario(semente, Number(els.clientes.value));
  otimizar();
});

els.aplicarSemente.addEventListener("click", () => {
  let semente = Math.trunc(Number(els.semente.value));
  if (!Number.isFinite(semente) || semente < 1) semente = 1;
  if (semente > 999999) semente = 999999;
  els.semente.value = semente;
  gerarCenario(semente, Number(els.clientes.value));
  otimizar();
});

els.mostrarBase.addEventListener("change", () => desenharMapa(estado.progresso));

// Dica com a demanda ao passar o cursor (ou tocar) sobre um cliente.
function mostrarDica(evento) {
  const caixa = els.mapa.getBoundingClientRect();
  const geo = geometriaMapa();
  const mx = evento.clientX - caixa.left;
  const my = evento.clientY - caixa.top;
  let proximo = null, menorDistancia = 16;
  for (const cliente of estado.clientes) {
    const d = Math.hypot(geo.px(cliente.x) - mx, geo.py(cliente.y) - my);
    if (d < menorDistancia) { menorDistancia = d; proximo = cliente; }
  }
  if (!proximo) {
    els.mapaDica.hidden = true;
    return;
  }
  const rotaIndice = estado.rotas.findIndex((rota) => rota.includes(proximo.id));
  els.mapaDica.textContent =
    "Cliente " + proximo.id + " · demanda " + proximo.demanda + " un." +
    (rotaIndice >= 0 ? " · rota " + (rotaIndice + 1) : "");
  els.mapaDica.hidden = false;
  const larguraDica = els.mapaDica.offsetWidth;
  const x = Math.min(Math.max(geo.px(proximo.x) + 14, 4), caixa.width - larguraDica - 4);
  const y = Math.max(geo.py(proximo.y) - 34, 4);
  els.mapaDica.style.left = x + "px";
  els.mapaDica.style.top = y + "px";
}
els.mapa.addEventListener("pointermove", mostrarDica);
els.mapa.addEventListener("pointerdown", mostrarDica);
els.mapa.addEventListener("pointerleave", () => { els.mapaDica.hidden = true; });

let temporizadorResize = null;
window.addEventListener("resize", () => {
  clearTimeout(temporizadorResize);
  temporizadorResize = setTimeout(() => desenharMapa(estado.progresso), 120);
});

/* ---------- Início ---------- */
atualizarSaidas();
gerarCenario(42, Number(els.clientes.value));
otimizar();
