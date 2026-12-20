'use strict';
/* Abastecimento de supermercado — política de revisão contínua (Q, R).
   Lógica pura separada do DOM para validação numérica fora do navegador. */

const Z_POR_NIVEL = { '0.9': 1.2816, '0.95': 1.6449, '0.975': 1.9600, '0.99': 2.3263 };
const DIAS = 90;
const REPLICAS = 200;

function mulberry32(semente) {
  let a = semente >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Normal via Box-Muller sobre o gerador com semente. */
function sorteadorNormal(rng) {
  let reserva = null;
  return function (media, desvio) {
    if (desvio === 0) return media;
    if (reserva !== null) { const v = reserva; reserva = null; return media + desvio * v; }
    let u = 0, v = 0;
    while (u === 0) u = rng();
    const r = Math.sqrt(-2 * Math.log(u));
    const theta = 2 * Math.PI * rng();
    reserva = r * Math.sin(theta);
    return media + desvio * r * Math.cos(theta);
  };
}

function dimensionar(p) {
  const z = Z_POR_NIVEL[String(p.nivelServico)];
  const demandaEspera = p.demandaMedia * p.leadTime;
  const desvioEspera = p.desvio * Math.sqrt(p.leadTime);
  const estoqueSeguranca = z * desvioEspera;
  const pontoPedido = Math.ceil(demandaEspera + estoqueSeguranca);
  let lote = p.loteManual;
  if (p.politica === 'auto') {
    const D = p.demandaMedia * 365;          // demanda anual
    const H = p.custoManter * 365;           // manter 1 un. por um ano
    lote = H > 0 ? Math.max(10, Math.round(Math.sqrt(2 * D * p.custoPedido / H))) : Math.round(p.demandaMedia * 10);
  }
  return { z, demandaEspera, desvioEspera, estoqueSeguranca, pontoPedido, lote };
}

function simular(p, semente) {
  const dim = dimensionar(p);
  const rng = mulberry32(semente);
  const normal = sorteadorNormal(rng);
  // Começa com meio lote acima do ponto de pedido: prateleira abastecida, sem folga infinita.
  let estoque = dim.pontoPedido + Math.round(dim.lote / 2);
  const estoqueInicial = estoque;
  const emTransito = []; // {chegada: dia, qtd}
  const dias = [];
  let demandaTotal = 0, atendidaTotal = 0, faltaTotal = 0, diasRuptura = 0;
  let somaEstoque = 0, pedidos = 0, unidadesPedidas = 0;

  for (let dia = 1; dia <= DIAS; dia++) {
    let chegou = 0;
    for (let i = emTransito.length - 1; i >= 0; i--) {
      if (emTransito[i].chegada === dia) { chegou += emTransito[i].qtd; estoque += emTransito[i].qtd; emTransito.splice(i, 1); }
    }
    const demanda = Math.max(0, Math.round(normal(p.demandaMedia, p.desvio)));
    const atendida = Math.min(estoque, demanda);
    const falta = demanda - atendida;
    estoque -= atendida; // nunca negativo: falta vira venda perdida registrada
    demandaTotal += demanda; atendidaTotal += atendida; faltaTotal += falta;
    if (falta > 0) diasRuptura++;
    somaEstoque += estoque;

    const posicao = estoque + emTransito.reduce((s, o) => s + o.qtd, 0);
    let pedidoHoje = 0;
    if (posicao <= dim.pontoPedido) {
      const lotes = Math.max(1, Math.ceil((dim.pontoPedido + 1 - posicao) / dim.lote));
      pedidoHoje = lotes * dim.lote;
      // Pedido ao fim do dia: cobre L dias completos de venda e chega na manhã seguinte.
      emTransito.push({ chegada: dia + p.leadTime + 1, qtd: pedidoHoje });
      pedidos++; unidadesPedidas += pedidoHoje;
    }
    dias.push({ dia, demanda, atendida, falta, estoque, chegou, pedido: pedidoHoje,
                emTransito: emTransito.reduce((s, o) => s + o.qtd, 0) });
  }

  const estoqueMedio = somaEstoque / DIAS;
  const custoPedir = pedidos * p.custoPedido;
  const custoManter = estoqueMedio * p.custoManter * DIAS;
  const custoFalta = faltaTotal * p.custoFalta;
  return {
    dim, dias, estoqueInicial, demandaTotal, atendidaTotal, faltaTotal, diasRuptura,
    estoqueMedio, pedidos, unidadesPedidas,
    nivelServicoAtingido: demandaTotal ? atendidaTotal / demandaTotal : 1,
    custoPedir, custoManter, custoFalta,
    custoTotal: custoPedir + custoManter + custoFalta,
    estoqueMaximo: Math.max(estoqueInicial, ...dias.map(d => d.estoque + d.atendida))
  };
}

function monteCarlo(p, sementeBase) {
  const servicos = [], custos = [], estoques = [];
  let comRuptura = 0, somaDiasRuptura = 0;
  for (let i = 0; i < REPLICAS; i++) {
    const r = simular(p, (sementeBase * 1000003 + i * 7919 + 13) >>> 0);
    servicos.push(r.nivelServicoAtingido); custos.push(r.custoTotal); estoques.push(r.estoqueMedio);
    if (r.diasRuptura > 0) comRuptura++;
    somaDiasRuptura += r.diasRuptura;
  }
  const media = a => a.reduce((s, x) => s + x, 0) / a.length;
  const ordenado = [...custos].sort((a, b) => a - b);
  const percentil = q => ordenado[Math.min(REPLICAS - 1, Math.floor(q * REPLICAS))];
  return {
    servicoMedio: media(servicos),
    servicoMin: Math.min(...servicos),
    fracaoComRuptura: comRuptura / REPLICAS,
    diasRupturaMedio: somaDiasRuptura / REPLICAS,
    custoMedio: media(custos), custoP10: percentil(0.10), custoP90: percentil(0.90),
    estoqueMedio: media(estoques)
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { dimensionar, simular, monteCarlo, Z_POR_NIVEL, DIAS, REPLICAS };
}

/* ---------------- DOM ---------------- */
if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const fmtInt = n => Math.round(n).toLocaleString('pt-BR');
  const fmtBRL = n => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const fmtBRL2 = n => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtPct = (n, casas = 1) => (n * 100).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }) + '%';
  const fmtNum = (n, casas = 1) => n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

  const estado = { nivelServico: 0.95, politica: 'auto', resultado: null, params: null, tocando: false, timer: null };
  const reduzMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function lerParams() {
    return {
      demandaMedia: +$('demanda').value,
      desvio: +$('desvio').value,
      leadTime: +$('leadtime').value,
      nivelServico: estado.nivelServico,
      politica: estado.politica,
      loteManual: +$('lote').value,
      custoPedido: Math.max(0, +$('custo-pedido').value || 0),
      custoManter: Math.max(0, +$('custo-manter').value || 0),
      custoFalta: Math.max(0, +$('custo-falta').value || 0)
    };
  }

  function atualizarSaidas() {
    $('demanda-valor').textContent = $('demanda').value + ' un./dia';
    $('desvio-valor').textContent = '±' + $('desvio').value + ' un.';
    $('leadtime-valor').textContent = $('leadtime').value + (+$('leadtime').value === 1 ? ' dia' : ' dias');
    $('lote-valor').textContent = fmtInt(+$('lote').value) + ' un.';
    const z = Z_POR_NIVEL[String(estado.nivelServico)];
    $('z-texto').textContent = fmtPct(estado.nivelServico, estado.nivelServico === 0.975 ? 1 : 0) + ' → z = ' + fmtNum(z, 3) + '.';
  }

  /* Prateleira: 4 fileiras × 10 posições = 40 garrafas proporcionais à capacidade.
     Garrafa PET de 2 L desenhada em SVG, sem marca: ombro curvo, gargalo com
     anel de apoio, tampa frisada, líquido escuro translúcido com bolhas,
     reflexo lateral, rótulo genérico e base petaloide. */
  const POSICOES = 40;
  const SILHUETA_PET = 'M20 15h8v5.5c0 2.8 1.6 4.6 4.2 6.3C36.5 29.6 39 33.8 39.4 40L40 99q0 5-6.4 5q-3.2-4-6.4 0q-3.2-4-6.4 0q-3.2-4-6.4 0q-3.2-4-6.4 0L8.6 40C9 33.8 11.5 29.6 15.8 26.8C18.4 25.1 20 23.3 20 20.5Z';
  const DEFS_PET =
    '<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>' +
    '<clipPath id="pet-recorte"><path d="' + SILHUETA_PET + '"/></clipPath>' +
    '<linearGradient id="pet-liquido" x1="0" y1="0" x2="1" y2="0">' +
    '<stop offset="0" stop-color="#1d0f08"/><stop offset=".28" stop-color="#4a2410"/>' +
    '<stop offset=".52" stop-color="#6b3418"/><stop offset=".78" stop-color="#3a1c0d"/>' +
    '<stop offset="1" stop-color="#160b05"/></linearGradient>' +
    '<linearGradient id="pet-vidro" x1="0" y1="0" x2="1" y2="0">' +
    '<stop offset="0" stop-color="#f2ede3" stop-opacity=".05"/><stop offset=".3" stop-color="#f2ede3" stop-opacity=".16"/>' +
    '<stop offset=".55" stop-color="#f2ede3" stop-opacity=".03"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient>' +
    '<linearGradient id="pet-rotulo" x1="0" y1="0" x2="1" y2="0">' +
    '<stop offset="0" stop-color="#d98a06"/><stop offset=".35" stop-color="#ffb224"/>' +
    '<stop offset=".7" stop-color="#f5a50c"/><stop offset="1" stop-color="#b96f04"/></linearGradient>' +
    '<linearGradient id="pet-tampa" x1="0" y1="0" x2="1" y2="0">' +
    '<stop offset="0" stop-color="#c97e05"/><stop offset=".45" stop-color="#ffb224"/><stop offset="1" stop-color="#a86603"/></linearGradient>' +
    '</defs></svg>';
  const GARRAFA_PET =
    '<svg class="garrafa" viewBox="0 0 48 112" aria-hidden="true" focusable="false">' +
    '<ellipse class="pet-sombra" cx="24" cy="107.5" rx="15" ry="2.6"/>' +
    '<g class="pet-cheia" clip-path="url(#pet-recorte)">' +
    '<rect x="6" y="29" width="36" height="78" fill="url(#pet-liquido)"/>' +
    '<ellipse cx="24" cy="30.5" rx="12.5" ry="2.8" fill="#8a4d22" opacity=".75"/>' +
    '<g fill="#ffd9a0"><circle cx="17" cy="46" r="1.1" opacity=".5"/><circle cx="29" cy="40" r=".8" opacity=".45"/>' +
    '<circle cx="33" cy="52" r="1.3" opacity=".35"/><circle cx="15" cy="92" r=".9" opacity=".4"/>' +
    '<circle cx="27" cy="96" r="1.1" opacity=".35"/><circle cx="35" cy="88" r=".7" opacity=".45"/></g>' +
    '<rect x="6" y="59" width="36" height="25" fill="url(#pet-rotulo)"/>' +
    '<path d="M6 72c6-5 12 3 18-1s12 3 18-1v14H6Z" fill="#f2ede3" opacity=".92"/>' +
    '<circle cx="24" cy="67.5" r="4.6" fill="#f2ede3"/><circle cx="24" cy="67.5" r="2.7" fill="#c97e05"/>' +
    '<rect x="6" y="59" width="36" height="1.6" fill="#f2ede3" opacity=".55"/>' +
    '<rect x="6" y="82.4" width="36" height="1.6" fill="#7a4a06" opacity=".5"/>' +
    '<rect x="6" y="14" width="36" height="94" fill="url(#pet-vidro)"/>' +
    '<path d="M13.5 36c-.8 20-.8 42 .2 64" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" opacity=".3"/>' +
    '<path d="M17.5 34c-.5 10-.5 20 0 30" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".22"/>' +
    '<g stroke="#000" stroke-width="1" opacity=".14"><path d="M12 44v52M36 44v52"/></g>' +
    '</g>' +
    '<path class="pet-contorno" d="' + SILHUETA_PET + '"/>' +
    '<g class="pet-detalhes">' +
    '<rect x="16.8" y="15.8" width="14.4" height="3.4" rx="1.6" fill="#d8cfba" opacity=".9"/>' +
    '<rect x="18.6" y="11.6" width="10.8" height="3" rx="1" fill="#8a5a10"/>' +
    '<rect x="19" y="1.6" width="10" height="10.4" rx="2.2" fill="url(#pet-tampa)"/>' +
    '<g stroke="#7a4a06" stroke-width="1.1" opacity=".65"><path d="M21.4 3v7.4M24 3v7.4M26.6 3v7.4"/></g>' +
    '<rect x="20.2" y="2.6" width="2" height="8" rx="1" fill="#fff" opacity=".35"/>' +
    '</g></svg>';
  function montarGondola() {
    const g = $('gondola');
    g.innerHTML = DEFS_PET;
    for (let fileira = 0; fileira < 4; fileira++) {
      const prateleira = document.createElement('div');
      prateleira.className = 'prateleira';
      for (let i = 0; i < 10; i++) {
        const caixa = document.createElement('span');
        caixa.className = 'caixa vazia';
        caixa.innerHTML = GARRAFA_PET;
        prateleira.appendChild(caixa);
      }
      g.appendChild(prateleira);
    }
  }

  function mostrarDia(dia) {
    const r = estado.resultado; if (!r) return;
    const d = r.dias[dia - 1];
    const capacidade = Math.max(r.estoqueMaximo, r.dim.pontoPedido + r.dim.lote);
    const cheias = Math.round(POSICOES * d.estoque / capacidade);
    const caixas = $('gondola').querySelectorAll('.caixa');
    caixas.forEach((c, i) => {
      // Preenche de baixo para cima, como quem repõe a gôndola.
      const indiceDeBaixo = POSICOES - 1 - i;
      c.classList.toggle('vazia', indiceDeBaixo >= cheias);
      c.classList.toggle('baixa', indiceDeBaixo < cheias && d.estoque <= r.dim.pontoPedido);
    });
    $('gondola').setAttribute('aria-label',
      `Prateleira no dia ${dia}: ${fmtInt(d.estoque)} unidades em estoque` + (d.falta > 0 ? `, com falta de ${fmtInt(d.falta)} unidades` : '') + '.');
    $('prateleira-tag').textContent = `dia ${dia} de ${DIAS}`;
    $('leitura-dia').textContent = `Dia ${dia} · ${fmtInt(d.estoque)} un. na prateleira`;
    const partes = [`vendeu ${fmtInt(d.atendida)} de ${fmtInt(d.demanda)} pedidas`];
    if (d.chegou > 0) partes.push(`chegaram ${fmtInt(d.chegou)} un. do CD`);
    if (d.pedido > 0) partes.push(`pedido de ${fmtInt(d.pedido)} un. disparado`);
    if (d.emTransito > 0) partes.push(`${fmtInt(d.emTransito)} un. a caminho`);
    $('leitura-detalhe').textContent = partes.join(' · ') + '.';
    const selo = $('selo-ruptura');
    selo.hidden = d.falta === 0;
    if (d.falta > 0) selo.textContent = `Prateleira vazia: faltaram ${fmtInt(d.falta)} un. neste dia`;
    $('dia').value = dia;
    marcarCursorGrafico(dia);
  }

  function desenharGrafico(r, p) {
    const svg = $('grafico');
    const W = 720, H = 330, m = { t: 18, r: 16, b: 34, l: 52 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const yMax = Math.ceil(Math.max(r.estoqueMaximo, r.dim.pontoPedido) * 1.12 / 50) * 50;
    const x = dia => m.l + (dia - 1) / (DIAS - 1) * iw;
    const y = v => m.t + ih - v / yMax * ih;
    let s = '';
    // Faixas de ruptura
    for (const d of r.dias) if (d.falta > 0)
      s += `<rect class="g-ruptura-faixa" x="${(x(d.dia) - iw / DIAS / 2).toFixed(1)}" y="${m.t}" width="${(iw / DIAS).toFixed(1)}" height="${ih}"/>`;
    // Grade horizontal (4 linhas)
    for (let i = 0; i <= 4; i++) {
      const v = yMax * i / 4;
      s += `<line class="g-grade" x1="${m.l}" y1="${y(v)}" x2="${W - m.r}" y2="${y(v)}"/>` +
           `<text class="g-eixo" x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${fmtInt(v)}</text>`;
    }
    for (const dia of [1, 15, 30, 45, 60, 75, 90])
      s += `<text class="g-eixo" x="${x(dia)}" y="${H - 12}" text-anchor="middle">${dia}</text>`;
    s += `<text class="g-eixo" x="${W - m.r}" y="${H - 12}" text-anchor="end" dy="-14">dias</text>`;
    // Estoque de segurança (faixa) e ponto de pedido
    const ySS = y(r.dim.estoqueSeguranca);
    s += `<rect class="g-seguranca" x="${m.l}" y="${ySS}" width="${iw}" height="${m.t + ih - ySS}"/>`;
    s += `<line class="g-ponto" x1="${m.l}" y1="${y(r.dim.pontoPedido)}" x2="${W - m.r}" y2="${y(r.dim.pontoPedido)}"/>`;
    s += `<text class="g-rotulo-ponto" x="${W - m.r}" y="${y(r.dim.pontoPedido) - 6}" text-anchor="end">ponto de pedido R = ${fmtInt(r.dim.pontoPedido)} un.</text>`;
    // Área + linha do estoque
    const pontos = r.dias.map(d => `${x(d.dia).toFixed(1)},${y(d.estoque).toFixed(1)}`).join(' ');
    s += `<polygon class="g-area" points="${m.l},${m.t + ih} ${pontos} ${W - m.r},${m.t + ih}"/>`;
    s += `<polyline class="g-linha" points="${pontos}"/>`;
    // Marcadores: pedido (triângulo no topo), chegada (círculo), ruptura (x na base)
    for (const d of r.dias) {
      if (d.pedido > 0) s += `<path class="g-pedido" d="M ${x(d.dia)} ${m.t + 2} l 5 8 l -10 0 z"><title>Dia ${d.dia}: pedido de ${fmtInt(d.pedido)} un.</title></path>`;
      if (d.chegou > 0) s += `<circle class="g-chegada" cx="${x(d.dia)}" cy="${y(d.estoque)}" r="4"><title>Dia ${d.dia}: chegaram ${fmtInt(d.chegou)} un.</title></circle>`;
      if (d.falta > 0) s += `<path class="g-ruptura-x" d="M ${x(d.dia) - 4} ${m.t + ih - 10} l 8 8 M ${x(d.dia) + 4} ${m.t + ih - 10} l -8 8"><title>Dia ${d.dia}: ruptura, faltaram ${fmtInt(d.falta)} un.</title></path>`;
    }
    s += `<line id="g-cursor" class="g-cursor" x1="${x(90)}" y1="${m.t}" x2="${x(90)}" y2="${m.t + ih}"/>`;
    s += `<rect id="g-captura" x="${m.l}" y="${m.t}" width="${iw}" height="${ih}" fill="transparent"/>`;
    svg.innerHTML = '<title id="grafico-titulo">Nível de estoque em 90 dias</title>' +
      `<desc id="grafico-desc">Estoque médio de ${fmtInt(r.estoqueMedio)} unidades, ponto de pedido de ${fmtInt(r.dim.pontoPedido)} unidades, ${r.diasRuptura} dias com ruptura em 90.</desc>` + s;
    estado.grafico = { x, m, iw };
    const captura = svg.querySelector('#g-captura');
    captura.addEventListener('pointermove', ev => {
      const caixa = svg.getBoundingClientRect();
      const px = (ev.clientX - caixa.left) / caixa.width * W;
      const dia = Math.min(DIAS, Math.max(1, Math.round(1 + (px - m.l) / iw * (DIAS - 1))));
      mostrarDia(dia);
      const d = r.dias[dia - 1];
      const dica = $('grafico-dica');
      dica.hidden = false;
      dica.textContent = `Dia ${dia}: ${fmtInt(d.estoque)} un. · vendeu ${fmtInt(d.atendida)}/${fmtInt(d.demanda)}` +
        (d.falta ? ` · faltaram ${fmtInt(d.falta)}` : '') + (d.pedido ? ` · pediu ${fmtInt(d.pedido)}` : '') + (d.chegou ? ` · chegou ${fmtInt(d.chegou)}` : '');
      dica.style.left = Math.min(82, Math.max(2, px / W * 100)) + '%';
    });
    captura.addEventListener('pointerleave', () => { $('grafico-dica').hidden = true; });
  }

  function marcarCursorGrafico(dia) {
    const cursor = document.querySelector('#g-cursor');
    if (cursor && estado.grafico) {
      const px = estado.grafico.x(dia);
      cursor.setAttribute('x1', px); cursor.setAttribute('x2', px);
    }
  }

  function renderizar() {
    const p = lerParams();
    const semente = Math.max(1, Math.floor(+$('semente').value || 1));
    const r = simular(p, semente);
    const mc = monteCarlo(p, semente);
    estado.resultado = r; estado.params = p;
    atualizarSaidas();

    $('kpi-servico').textContent = fmtPct(r.nivelServicoAtingido);
    $('kpi-servico-nota').textContent = `${fmtInt(r.atendidaTotal)} de ${fmtInt(r.demandaTotal)} un. atendidas (meta ${fmtPct(p.nivelServico, p.nivelServico === 0.975 ? 1 : 0)} no ciclo)`;
    $('kpi-ruptura').textContent = `${r.diasRuptura} de ${DIAS}`;
    $('kpi-ruptura-nota').textContent = r.faltaTotal
      ? `${fmtPct(r.diasRuptura / DIAS)} dos dias · ${fmtInt(r.faltaTotal)} un. não vendidas`
      : 'nenhuma venda perdida neste cenário';
    $('kpi-estoque').textContent = fmtInt(r.estoqueMedio) + ' un.';
    $('kpi-estoque-nota').textContent = `≈ ${fmtNum(r.estoqueMedio / p.demandaMedia)} dias de venda parados`;
    $('kpi-custo').textContent = fmtBRL(r.custoTotal);
    $('grafico-tag').textContent = 'semente ' + semente;
    $('pedidos-tag').textContent = `${r.pedidos} pedidos de ${fmtInt(r.dim.lote)} un.`;

    desenharGrafico(r, p);
    mostrarDia(+$('dia').value || DIAS);
    $('grafico-resumo').textContent =
      `Em 90 dias: ${r.pedidos} pedidos, estoque médio de ${fmtInt(r.estoqueMedio)} un., ` +
      (r.diasRuptura ? `${r.diasRuptura} dia(s) com ruptura (${fmtInt(r.faltaTotal)} un. perdidas).` : 'nenhum dia com ruptura.') +
      ` A faixa verde na base é o estoque de segurança (${fmtInt(r.dim.estoqueSeguranca)} un.): entrar nela significa que a folga está sendo consumida.`;

    // Custos
    const total = Math.max(1, r.custoTotal);
    $('custo-barra').innerHTML =
      `<span class="seg seg-pedir" style="width:${r.custoPedir / total * 100}%"></span>` +
      `<span class="seg seg-manter" style="width:${r.custoManter / total * 100}%"></span>` +
      `<span class="seg seg-falta" style="width:${r.custoFalta / total * 100}%"></span>`;
    $('custo-barra').setAttribute('aria-label',
      `Custo total ${fmtBRL(r.custoTotal)}: pedir ${fmtBRL(r.custoPedir)}, manter ${fmtBRL(r.custoManter)}, faltar ${fmtBRL(r.custoFalta)}.`);
    $('custo-pedir-valor').textContent = fmtBRL(r.custoPedir);
    $('custo-pedir-nota').textContent = `${r.pedidos} × ${fmtBRL(p.custoPedido)}`;
    $('custo-manter-valor').textContent = fmtBRL(r.custoManter);
    $('custo-falta-valor').textContent = fmtBRL(r.custoFalta);
    $('custo-falta-nota').textContent = r.faltaTotal ? `${fmtInt(r.faltaTotal)} un. × ${fmtBRL2(p.custoFalta)}` : 'sem falta neste cenário';
    const maior = [['pedir', r.custoPedir], ['manter estoque', r.custoManter], ['faltar produto', r.custoFalta]]
      .sort((a, b) => b[1] - a[1])[0];
    $('custo-leitura').textContent =
      `O maior peso aqui é ${maior[0]} (${fmtPct(maior[1] / total, 0)} do total). ` +
      (p.politica === 'auto'
        ? 'Com o lote econômico, pedir e manter tendem a se equilibrar; o que sobra é o preço da incerteza.'
        : 'Compare com o lote automático para ver se o tamanho manual do pedido está ajudando ou atrapalhando.');

    // Conta preenchida
    $('f-demanda-espera').textContent = `${fmtInt(p.demandaMedia)} un./dia × ${p.leadTime} dias = ${fmtInt(r.dim.demandaEspera)} un.`;
    $('f-seguranca').textContent = `z ${fmtNum(r.dim.z, 3)} × ${fmtInt(p.desvio)} × √${p.leadTime} = ${fmtNum(r.dim.estoqueSeguranca)} un.`;
    $('f-ponto').textContent = `${fmtInt(r.dim.demandaEspera)} + ${fmtNum(r.dim.estoqueSeguranca)} = ${fmtInt(r.dim.pontoPedido)} un.`;
    $('f-lote').textContent = p.politica === 'auto'
      ? `LEC = √(2 × ${fmtInt(p.demandaMedia * 365)} × ${fmtBRL(p.custoPedido)} / ${fmtBRL2(p.custoManter * 365)}) = ${fmtInt(r.dim.lote)} un.`
      : `${fmtInt(r.dim.lote)} un. (definido manualmente)`;
    $('f-nota').textContent =
      `Tradução: quando estoque + pedidos a caminho caírem a ${fmtInt(r.dim.pontoPedido)} un., pede-se ${fmtInt(r.dim.lote)} un. ` +
      `Isso cobre os ${p.leadTime} dias de espera (${fmtInt(r.dim.demandaEspera)} un. esperadas) com uma folga de ${fmtInt(r.dim.estoqueSeguranca)} un. para dias de venda forte.`;
    $('lote-ajuda').textContent = p.politica === 'auto'
      ? `Lote econômico atual: ${fmtInt(r.dim.lote)} un. (≈ ${fmtNum(r.dim.lote / p.demandaMedia)} dias de venda por pedido).`
      : 'Lote fixo definido por você, sem otimização de custo.';

    // Leitura do cenário + Monte Carlo
    $('leitura-cenario').textContent =
      `Neste cenário (semente ${semente}), a loja vendeu em média ${fmtNum(r.demandaTotal / DIAS)} un./dia, fez ${r.pedidos} pedidos e ` +
      (r.diasRuptura
        ? `ficou sem produto em ${r.diasRuptura} dia(s), perdendo ${fmtInt(r.faltaTotal)} vendas. `
        : 'não ficou sem produto nenhum dia. ') +
      `O atendimento foi de ${fmtPct(r.nivelServicoAtingido)} da demanda — repare que ele pode superar a meta de ${fmtPct(p.nivelServico, 0)}, porque a meta protege o período de espera, não cada unidade vendida.`;

    $('mc-servico').textContent = fmtPct(mc.servicoMedio);
    $('mc-servico-nota').textContent = `pior réplica: ${fmtPct(mc.servicoMin)} · meta do ciclo: ${fmtPct(p.nivelServico, p.nivelServico === 0.975 ? 1 : 0)}`;
    $('mc-ruptura').textContent = fmtPct(mc.fracaoComRuptura, 0);
    $('mc-ruptura-nota').textContent = `média de ${fmtNum(mc.diasRupturaMedio)} dias de ruptura por trimestre`;
    $('mc-custo').textContent = fmtBRL(mc.custoMedio);
    $('mc-custo-nota').textContent = `entre ${fmtBRL(mc.custoP10)} e ${fmtBRL(mc.custoP90)} em 80% das réplicas`;
    $('mc-estoque').textContent = fmtInt(mc.estoqueMedio) + ' un.';
    $('mc-leitura').textContent =
      `Repetindo o trimestre 200 vezes com a mesma política, o atendimento médio fica em ${fmtPct(mc.servicoMedio)} e ` +
      `${fmtPct(mc.fracaoComRuptura, 0)} dos trimestres têm pelo menos um dia de prateleira vazia. ` +
      (mc.fracaoComRuptura > 0.5
        ? 'Ou seja: ruptura ocasional não é falha da operação — é o risco que o nível de serviço escolhido aceita. Suba a meta e compare o custo dessa tranquilidade.'
        : 'A folga atual está segurando bem a variabilidade — vale testar se uma meta menor barateia sem machucar o atendimento.');
  }

  function pararReproducao() {
    estado.tocando = false;
    clearInterval(estado.timer);
    $('play').textContent = '▶ Reproduzir os 90 dias';
    $('play').setAttribute('aria-pressed', 'false');
  }

  function reproduzir() {
    if (estado.tocando) { pararReproducao(); return; }
    estado.tocando = true;
    $('play').textContent = '⏸ Pausar';
    $('play').setAttribute('aria-pressed', 'true');
    let dia = +$('dia').value >= DIAS ? 1 : +$('dia').value;
    mostrarDia(dia);
    estado.timer = setInterval(() => {
      dia++;
      if (dia > DIAS) { pararReproducao(); return; }
      mostrarDia(dia);
    }, reduzMovimento ? 220 : 110);
  }

  function ligarSegmentado(id, atributo, aoEscolher) {
    $(id).addEventListener('click', ev => {
      const botao = ev.target.closest('button'); if (!botao) return;
      $(id).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === botao)));
      aoEscolher(botao.dataset[atributo]);
      renderizar();
    });
  }

  montarGondola();
  ligarSegmentado('nivel-servico', 'nivel', v => { estado.nivelServico = +v; });
  ligarSegmentado('politica', 'politica', v => {
    estado.politica = v;
    $('campo-lote').hidden = v !== 'manual';
  });
  for (const id of ['demanda', 'desvio', 'leadtime', 'lote', 'custo-pedido', 'custo-manter', 'custo-falta'])
    $(id).addEventListener('input', renderizar);
  $('dia').addEventListener('input', () => { pararReproducao(); mostrarDia(+$('dia').value); });
  $('play').addEventListener('click', reproduzir);
  $('controles').addEventListener('submit', ev => {
    ev.preventDefault();
    pararReproducao();
    $('dia').value = 1;
    renderizar();
    $('status').textContent = `Simulação refeita com a semente ${$('semente').value}. Reproduzindo os 90 dias…`;
    reproduzir();
  });
  $('aplicar-semente').addEventListener('click', () => {
    pararReproducao(); renderizar();
    $('status').textContent = `Cenário da semente ${$('semente').value} aplicado.`;
  });
  $('novo-cenario').addEventListener('click', () => {
    pararReproducao();
    $('semente').value = 1 + Math.floor(Math.random() * 99999);
    $('dia').value = DIAS;
    renderizar();
    $('status').textContent = `Novo cenário sorteado: semente ${$('semente').value}.`;
  });

  renderizar();
}
