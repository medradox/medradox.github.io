/* Simulador de rotas e fretes — Andre Medrado
   Modelo demonstrativo com dados fictícios. Não é cotação real.
   Movimento em CSS/JS puro (contagens, rota, sparklines): funciona sem
   internet. O GSAP (CDN) é só um aprimoramento (parallax de ponteiro). */
(function () {
  "use strict";

  /* ---------- parâmetros sintéticos do modelo ---------- */
  var MODALIDADES = {
    dedicado: {
      nome: "Dedicado",
      fixo: 900,            // R$ por saída
      porKm: 4.6,           // R$/km
      pedagioPorKm: 0.35,   // R$/km
      capacidadeRefT: 27,   // t, referência p/ fator de ocupação
      velocidadeKmDia: 550,
      manuseioDias: 0.5
    },
    fracionado: {
      nome: "Fracionado",
      fixo: 140,
      tarifaKgBase: 0.18,        // R$/kg
      tarifaKgKm: 0.00045,       // R$/(kg·km)
      minimo: 220,               // R$
      velocidadeKmDia: 380,
      manuseioDias: 1.0
    },
    transferencia: {
      nome: "Transferência",
      fixo: 650,
      porKm: 3.9,
      pedagioPorKm: 0.35,
      capacidadeRefT: 30,
      velocidadeKmDia: 500,
      manuseioDias: 1.5
    }
  };

  var URGENCIA_POR_DIA = 0.18;   // +18% por dia faltante
  var URGENCIA_TETO = 0.6;       // teto de +60%
  var DESCONTO_JANELA = 0.04;    // 4% com prazo folgado (>= transit + 2 dias)
  var GANHO_OTIMIZACAO = 0.06;   // 6% consolidação/roteirização no cenário otimizado
  var VELOCIDADE_MAX_KM_DIA = 900; // limite físico p/ viabilidade do prazo

  /* ---------- elementos ---------- */
  var $ = function (id) { return document.getElementById(id); };
  var elDistancia = $("distancia"), elDistanciaRange = $("distancia-range");
  var elPeso = $("peso"), elPesoUnidade = $("peso-unidade");
  var elPrazo = $("prazo"), elPrazoRange = $("prazo-range");
  var radiosModalidade = document.querySelectorAll('input[name="modalidade"]');
  var reduzMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.__simuladorPronto = true;
  if (window.__simuladorMotionTimer) clearTimeout(window.__simuladorMotionTimer);
  /* duração de uma volta do pulso da rota; ligada ao transit time */
  var pulsoDuracaoMs = 3600;

  var fmtBRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  var fmtBRL2 = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var fmtNum = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

  function arredondaMeioDia(dias) { return Math.ceil(dias * 2) / 2; }
  function fmtDias(dias) {
    var texto = fmtNum.format(dias);
    return texto + (dias === 1 ? " dia" : " dias");
  }

  /* ---------- números que contam (JS puro, sem CDN) ----------
     Cada valor anima do número exibido ao novo com easing de pouso e
     formato pt-BR. Com movimento reduzido, o valor final entra direto.
     Arrastar um slider apenas redireciona a contagem em andamento. */
  var contagens = {}; /* id -> {valor, raf} */
  function easePouso(t) { return 1 - Math.pow(1 - t, 3); }
  function contarPara(id, destino, formatar, duracao) {
    var el = $(id);
    if (!el) return;
    var estado = contagens[id] || (contagens[id] = { valor: null, raf: null });
    if (estado.raf) cancelAnimationFrame(estado.raf);
    if (reduzMovimento || !isFinite(destino)) {
      estado.valor = destino;
      el.textContent = formatar(destino);
      el.classList.remove("contando");
      return;
    }
    var primeira = estado.valor === null;
    var origem = primeira ? 0 : estado.valor;
    if (origem === destino) { el.textContent = formatar(destino); return; }
    var inicio = null, total = duracao || 680;
    if (primeira) total = Math.max(total, 1150); /* estreia conta com calma */
    el.classList.add("contando");
    function quadro(agora) {
      if (inicio === null) inicio = agora;
      var t = Math.min(1, (agora - inicio) / total);
      estado.valor = origem + (destino - origem) * easePouso(t);
      el.textContent = formatar(estado.valor);
      if (t < 1) {
        estado.raf = requestAnimationFrame(quadro);
      } else {
        estado.valor = destino;
        estado.raf = null;
        el.textContent = formatar(destino);
        el.classList.remove("contando");
      }
    }
    estado.raf = requestAnimationFrame(quadro);
  }
  function cancelarContagens() {
    Object.keys(contagens).forEach(function (id) {
      if (contagens[id].raf) cancelAnimationFrame(contagens[id].raf);
      contagens[id] = { valor: null, raf: null };
      var el = $(id);
      if (el) el.classList.remove("contando");
    });
  }
  var fmtPctEconomia = function (v) { return "−" + fmtNum.format(v) + "%"; };
  var fmtBRL0 = function (v) { return fmtBRL.format(v); };
  var fmtBRL2f = function (v) { return fmtBRL2.format(v); };

  /* ---------- núcleo do modelo ---------- */
  function calcular(modalidade, distanciaKm, pesoKg, prazoDias) {
    var p = MODALIDADES[modalidade];
    var pesoT = pesoKg / 1000;
    var parcelas = [];

    var variavel, pedagio = 0;
    if (modalidade === "fracionado") {
      variavel = Math.max(p.minimo - p.fixo, pesoKg * (p.tarifaKgBase + p.tarifaKgKm * distanciaKm));
      parcelas.push(["Custo fixo de coleta/triagem", p.fixo]);
      parcelas.push(["Tarifa por peso e distância", variavel]);
    } else {
      var ocupacao = Math.min(1, pesoT / p.capacidadeRefT);
      var fatorOcupacao = 0.85 + 0.15 * ocupacao;
      variavel = p.porKm * distanciaKm * fatorOcupacao;
      pedagio = p.pedagioPorKm * distanciaKm;
      parcelas.push(["Custo fixo de saída", p.fixo]);
      parcelas.push(["Custo variável (" + fmtNum.format(distanciaKm) + " km × R$ " +
        p.porKm.toFixed(2).replace(".", ",") + "/km × ocupação)", variavel]);
      parcelas.push(["Pedágio estimado", pedagio]);
    }

    var subtotal = p.fixo + variavel + pedagio;
    var transitNatural = arredondaMeioDia(p.manuseioDias + distanciaKm / p.velocidadeKmDia);
    var transitMinimo = arredondaMeioDia(0.5 + distanciaKm / VELOCIDADE_MAX_KM_DIA);

    var ajuste = 0, ajusteRotulo = null, transit = transitNatural, viavel = true;
    if (prazoDias < transitNatural) {
      var faltam = transitNatural - prazoDias;
      ajuste = Math.min(URGENCIA_TETO, URGENCIA_POR_DIA * faltam);
      ajusteRotulo = "Taxa de urgência (+" + Math.round(ajuste * 100) + "%)";
      transit = prazoDias;
      viavel = prazoDias >= transitMinimo;
    } else if (prazoDias >= transitNatural + 2) {
      ajuste = -DESCONTO_JANELA;
      ajusteRotulo = "Desconto de janela folgada (−4%)";
    }

    var custo = subtotal * (1 + ajuste);
    if (ajusteRotulo) parcelas.push([ajusteRotulo, subtotal * ajuste]);

    return {
      modalidade: modalidade, custo: custo, transit: transit,
      transitNatural: transitNatural, transitMinimo: transitMinimo,
      viavel: viavel, ajuste: ajuste, parcelas: parcelas
    };
  }

  function otimizar(atual, distanciaKm, pesoKg, prazoDias) {
    var melhor = null;
    Object.keys(MODALIDADES).forEach(function (mod) {
      [prazoDias, prazoDias + 1].forEach(function (prazo) {
        var c = calcular(mod, distanciaKm, pesoKg, prazo);
        if (!c.viavel) return;
        var custoOtimizado = c.custo * (1 - GANHO_OTIMIZACAO);
        if (!melhor || custoOtimizado < melhor.custo) {
          melhor = { modalidade: mod, prazo: prazo, transit: c.transit, custo: custoOtimizado };
        }
      });
    });
    /* Se nada viável ou o "otimizado" não ganha do atual, mantém a modalidade
       atual só com o ganho de roteirização. */
    var piso = atual.custo * (1 - GANHO_OTIMIZACAO);
    if (!melhor || melhor.custo > piso) {
      melhor = { modalidade: atual.modalidade, prazo: prazoDias, transit: atual.transit, custo: piso };
    }
    melhor.economiaPct = Math.max(0, (atual.custo - melhor.custo) / atual.custo * 100);
    melhor.economiaRs = Math.max(0, atual.custo - melhor.custo);
    return melhor;
  }

  /* ---------- sparklines dos tiles de KPI ----------
     Cada sparkline amostra o próprio modelo variando uma entrada, com o
     ponto destacado na posição do valor atual. É leitura, não decoração:
     custo × distância, transit × distância, custo/t × peso,
     custo/t·km × distância e economia por modalidade. */
  function pontosSpark(valores, incluirZero) {
    var min = Math.min.apply(null, valores), max = Math.max.apply(null, valores);
    if (incluirZero) { min = Math.min(min, 0); max = Math.max(max, 0); }
    if (max === min) { max = min + 1; }
    var folga = (max - min) * 0.12;
    min -= folga; max += folga;
    var coords = valores.map(function (v, i) {
      var x = valores.length === 1 ? 60 : 4 + i * (112 / (valores.length - 1));
      var y = 32 - (v - min) / (max - min) * 28;
      return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    });
    return {
      coords: coords,
      linha: coords.map(function (c) { return c[0] + "," + c[1]; }).join(" "),
      zeroY: Math.round((32 - (0 - min) / (max - min) * 28) * 10) / 10
    };
  }

  function desenharSpark(nome, valores, indiceAtual, incluirZero) {
    var svg = document.querySelector('[data-spark="' + nome + '"]');
    if (!svg) return;
    var p = pontosSpark(valores, incluirZero);
    var linha = svg.querySelector(".spark-line");
    var fundo = svg.querySelector(".spark-area");
    var ponto = svg.querySelector(".spark-dot");
    var extras = svg.querySelectorAll(".spark-dot-extra");
    var zero = svg.querySelector(".spark-zero");

    function aplicarCoords(coords, zeroY) {
      var linhaPts = coords.map(function (c) {
        return (Math.round(c[0] * 10) / 10) + "," + (Math.round(c[1] * 10) / 10);
      }).join(" ");
      linha.setAttribute("points", linhaPts);
      fundo.setAttribute("points", linhaPts + " 116,36 4,36");
      var atualC = coords[indiceAtual] || coords[coords.length - 1];
      ponto.setAttribute("cx", atualC[0]);
      ponto.setAttribute("cy", atualC[1]);
      extras.forEach(function (c, i) {
        if (coords[i]) { c.setAttribute("cx", coords[i][0]); c.setAttribute("cy", coords[i][1]); }
      });
      if (zero) { zero.setAttribute("y1", zeroY); zero.setAttribute("y2", zeroY); }
    }

    /* Interpolação em JS puro: a linha desliza dos pontos anteriores aos
       novos (mesma contagem de pontos). Sem CDN funciona igual; com
       movimento reduzido ou na primeira vez, troca direto. */
    if (svg._sparkRaf) cancelAnimationFrame(svg._sparkRaf);
    var anteriores = svg._sparkCoords;
    if (!reduzMovimento && anteriores && anteriores.length === p.coords.length) {
      var zeroAnterior = svg._sparkZeroY;
      var inicio = null;
      var passo = function (agora) {
        if (inicio === null) inicio = agora;
        var t = Math.min(1, (agora - inicio) / 560);
        var e = easePouso(t);
        var coords = p.coords.map(function (c, i) {
          return [anteriores[i][0] + (c[0] - anteriores[i][0]) * e,
                  anteriores[i][1] + (c[1] - anteriores[i][1]) * e];
        });
        aplicarCoords(coords, zeroAnterior + (p.zeroY - zeroAnterior) * e);
        svg._sparkRaf = t < 1 ? requestAnimationFrame(passo) : null;
      };
      svg._sparkRaf = requestAnimationFrame(passo);
    } else {
      aplicarCoords(p.coords, p.zeroY);
    }
    svg._sparkCoords = p.coords;
    svg._sparkZeroY = p.zeroY;
  }

  function limparSparks() {
    document.querySelectorAll(".spark").forEach(function (svg) {
      if (svg._sparkRaf) cancelAnimationFrame(svg._sparkRaf);
      svg._sparkCoords = null;
      svg.querySelector(".spark-line").setAttribute("points", "");
      svg.querySelector(".spark-area").setAttribute("points", "");
      svg.querySelectorAll("circle").forEach(function (c) {
        c.removeAttribute("cx"); c.removeAttribute("cy");
      });
    });
  }

  function desenharSparks(entrada, atual) {
    var pesoT = entrada.pesoKg / 1000;
    var fatoresDist = [0.25, 0.5, 0.75, 1, 1.5, 2, 3];
    var dists = fatoresDist.map(function (f) {
      return Math.min(5000, Math.max(10, entrada.distancia * f));
    });
    var porDist = dists.map(function (d) {
      return calcular(entrada.modalidade, d, entrada.pesoKg, entrada.prazo);
    });
    desenharSpark("custo", porDist.map(function (c) { return c.custo; }), 3, false);
    desenharSpark("transit", porDist.map(function (c) { return c.transitNatural; }), 3, false);
    desenharSpark("custo-tkm", porDist.map(function (c, i) {
      return c.custo / (pesoT * dists[i]);
    }), 3, false);

    var fatoresPeso = [0.25, 0.5, 1, 2, 4];
    desenharSpark("custo-t", fatoresPeso.map(function (f) {
      var kg = Math.min(40000, Math.max(10, entrada.pesoKg * f));
      return calcular(entrada.modalidade, entrada.distancia, kg, entrada.prazo).custo / (kg / 1000);
    }), 2, false);

    /* economia ao adotar cada modalidade (melhor prazo entre o pedido e
       +1 dia, com o ganho de roteirização), em % sobre o custo atual */
    var ordem = ["dedicado", "fracionado", "transferencia"];
    var economias = ordem.map(function (mod) {
      var melhor = Infinity;
      [entrada.prazo, entrada.prazo + 1].forEach(function (prazo) {
        var c = calcular(mod, entrada.distancia, entrada.pesoKg, prazo);
        if (c.viavel) melhor = Math.min(melhor, c.custo * (1 - GANHO_OTIMIZACAO));
      });
      if (!isFinite(melhor)) melhor = atual.custo;
      return (atual.custo - melhor) / atual.custo * 100;
    });
    desenharSpark("economia", economias, ordem.indexOf(entrada.modalidade), true);
  }

  /* brilho breve nos tiles principais quando o valor muda */
  var flashTimer = null;
  function destacarTiles() {
    if (reduzMovimento) return;
    var tiles = document.querySelectorAll(".kpi--main, .kpi--economia");
    tiles.forEach(function (t) { t.classList.add("flash"); });
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () {
      tiles.forEach(function (t) { t.classList.remove("flash"); });
    }, 380);
  }

  /* ---------- validação ---------- */
  function mostrarErro(input, erroId, mensagem) {
    var el = $(erroId);
    if (mensagem) {
      el.textContent = mensagem;
      el.hidden = false;
      input.setAttribute("aria-invalid", "true");
    } else {
      el.textContent = "";
      el.hidden = true;
      input.removeAttribute("aria-invalid");
    }
    return !mensagem;
  }

  function lerEntradas() {
    var distancia = parseFloat(String(elDistancia.value).replace(",", "."));
    var pesoValor = parseFloat(String(elPeso.value).replace(",", "."));
    var pesoKg = elPesoUnidade.value === "t" ? pesoValor * 1000 : pesoValor;
    var prazo = parseFloat(String(elPrazo.value).replace(",", "."));
    var modalidade = document.querySelector('input[name="modalidade"]:checked').value;

    var ok = true;
    ok = mostrarErro(elDistancia, "distancia-erro",
      isNaN(distancia) ? "Informe a distância da rota em quilômetros." :
      distancia < 10 ? "A distância mínima do modelo é 10 km." :
      distancia > 5000 ? "A distância máxima do modelo é 5.000 km." : "") && ok;
    ok = mostrarErro(elPeso, "peso-erro",
      isNaN(pesoValor) ? "Informe o peso da carga." :
      pesoKg < 10 ? "O peso mínimo do modelo é 10 kg." :
      pesoKg > 40000 ? "O peso máximo do modelo é 40 t. Para cargas maiores, divida em mais de um veículo." : "") && ok;
    ok = mostrarErro(elPrazo, "prazo-erro",
      isNaN(prazo) ? "Informe o prazo desejado em dias." :
      prazo < 1 ? "O prazo mínimo é 1 dia." :
      prazo > 30 ? "O prazo máximo do modelo é 30 dias." : "") && ok;

    if (!ok) return null;
    return { distancia: distancia, pesoKg: pesoKg, prazo: Math.round(prazo), modalidade: modalidade };
  }

  /* ---------- rota viva: redesenho + veículo + comboio de pulsos ----------
     Ao mudar distância/modalidade/preset, o traço sólido se redesenha
     (stroke-dashoffset) e o veículo acompanha a ponta do desenho; depois
     segue em loop com velocidade ligada ao transit time. Os nós acendem
     quando o veículo passa. Tudo em JS puro; movimento reduzido deixa o
     veículo parado na consolidação. */
  var rota = {
    caminho: null, comprimento: 0, fase: 0.55, ultimoQuadro: null,
    redesenhoInicio: null, redesenhoDuracao: 980, fracaoConsolidacao: 0.55,
    nos: []
  };
  var ultimaDistanciaRota = null, ultimaModalidadeRota = null, forcarRedesenho = false;

  function prepararRota() {
    rota.caminho = $("rota-path");
    if (!rota.caminho || !rota.caminho.getTotalLength) return false;
    rota.comprimento = rota.caminho.getTotalLength();
    /* fração do caminho mais próxima do nó de consolidação (430,176) */
    var melhorDist = Infinity;
    for (var i = 0; i <= 240; i++) {
      var pt = rota.caminho.getPointAtLength(rota.comprimento * i / 240);
      var d = Math.pow(pt.x - 430, 2) + Math.pow(pt.y - 176, 2);
      if (d < melhorDist) { melhorDist = d; rota.fracaoConsolidacao = i / 240; }
    }
    rota.nos = [
      { fracao: 0, el: $("no-origem") },
      { fracao: rota.fracaoConsolidacao, el: $("no-consolidacao") },
      { fracao: 1, el: $("no-destino") }
    ];
    var desenho = $("rota-desenho");
    if (desenho) {
      desenho.style.strokeDasharray = rota.comprimento;
      desenho.style.strokeDashoffset = rota.comprimento;
    }
    return true;
  }

  function redesenharRota() {
    if (reduzMovimento || !rota.caminho) return;
    var desenho = $("rota-desenho");
    var svg = rota.caminho.ownerSVGElement;
    var painel = svg.closest(".route-panel");
    rota.redesenhoInicio = performance.now();
    if (svg) svg.classList.add("desenhando");
    if (painel) painel.classList.add("desenhando");
    if (desenho && desenho.animate) {
      if (desenho._anim) desenho._anim.cancel();
      desenho._anim = desenho.animate([
        { strokeDashoffset: rota.comprimento, opacity: 1 },
        { strokeDashoffset: 0, opacity: 1, offset: 0.82 },
        { strokeDashoffset: 0, opacity: 0 }
      ], { duration: rota.redesenhoDuracao, easing: "cubic-bezier(0.22, 0.61, 0.36, 1)" });
      desenho._anim.onfinish = function () {
        if (svg) svg.classList.remove("desenhando");
        if (painel) painel.classList.remove("desenhando");
      };
    }
  }

  function posicionarNaRota(fracao, agora) {
    var caminho = rota.caminho, comp = rota.comprimento;
    function ponto(f) { return caminho.getPointAtLength(comp * (((f % 1) + 1) % 1)); }
    var cabeca = ponto(fracao);
    var pulso = $("rota-pulso"), halo = $("rota-pulso-halo");
    if (pulso) { pulso.setAttribute("cx", cabeca.x); pulso.setAttribute("cy", cabeca.y); }
    if (halo) {
      halo.setAttribute("cx", cabeca.x); halo.setAttribute("cy", cabeca.y);
      halo.setAttribute("r", 12 + Math.sin(agora / 280) * 3.5);
    }
    [["rota-pulso-2", 0.045], ["rota-pulso-3", 0.09]].forEach(function (par) {
      var el = $(par[0]);
      if (!el) return;
      var f = fracao - par[1];
      el.style.opacity = f < 0 && rota.redesenhoInicio !== null ? "0" : "";
      var pt = ponto(f);
      el.setAttribute("cx", pt.x); el.setAttribute("cy", pt.y);
    });
    var veiculo = $("rota-veiculo");
    if (veiculo) {
      var adiante = ponto(fracao + 0.012);
      var angulo = Math.atan2(adiante.y - cabeca.y, adiante.x - cabeca.x) * 180 / Math.PI;
      angulo = Math.max(-34, Math.min(34, angulo));
      veiculo.setAttribute("transform",
        "translate(" + cabeca.x.toFixed(1) + " " + cabeca.y.toFixed(1) + ") rotate(" + angulo.toFixed(1) + ") scale(1.28)");
    }
    rota.nos.forEach(function (no) {
      if (!no.el) return;
      var dist = Math.abs(fracao - no.fracao);
      dist = Math.min(dist, 1 - dist);
      no.el.classList.toggle("ativo", dist < 0.04);
    });
  }

  function iniciarRota() {
    if (!prepararRota()) return;
    if (reduzMovimento) { posicionarNaRota(rota.fracaoConsolidacao, 0); return; }
    function quadro(agora) {
      if (rota.ultimoQuadro === null) rota.ultimoQuadro = agora;
      var dt = agora - rota.ultimoQuadro;
      rota.ultimoQuadro = agora;
      if (rota.redesenhoInicio !== null) {
        var t = (agora - rota.redesenhoInicio) / rota.redesenhoDuracao;
        if (t >= 1) {
          rota.redesenhoInicio = null;
          rota.fase = 0;
        } else {
          rota.fase = easePouso(t);
        }
      } else {
        rota.fase = (rota.fase + dt / pulsoDuracaoMs) % 1;
      }
      posicionarNaRota(rota.fase, agora);
      requestAnimationFrame(quadro);
    }
    requestAnimationFrame(quadro);
  }

  /* ---------- sliders: preenchimento âmbar + bolha de valor ---------- */
  function atualizarSlider(range, numero, bolha, formatar) {
    var min = Number(range.min), max = Number(range.max);
    var valor = parseFloat(String(numero.value).replace(",", "."));
    if (isNaN(valor)) valor = Number(range.value);
    var pct = Math.max(0, Math.min(100, (valor - min) / (max - min) * 100));
    range.style.setProperty("--preenchimento", pct.toFixed(1) + "%");
    var wrap = range.closest(".slider-wrap");
    if (wrap) wrap.style.setProperty("--pos", pct.toFixed(1) + "%");
    if (bolha) bolha.textContent = formatar(valor);
  }
  function atualizarSliders() {
    atualizarSlider(elDistanciaRange, elDistancia, $("distancia-bolha"),
      function (v) { return fmtNum.format(v) + " km"; });
    atualizarSlider(elPrazoRange, elPrazo, $("prazo-bolha"),
      function (v) { return fmtDias(Math.round(v)); });
  }

  /* ---------- renderização ---------- */
  var ultimaRecomendacao = null, ultimoStatus = null;
  function limparSaidas(mensagem) {
    cancelarContagens();
    ["detalhe-custo", "detalhe-economia", "detalhe-transit",
     "detalhe-custo-t", "detalhe-custo-tkm", "otimizado-tag"].forEach(function (id) {
      var el = $(id); if (el) el.innerHTML = "";
    });
    document.querySelectorAll(".modalidade.recomendada").forEach(function (el) {
      el.classList.remove("recomendada");
    });
    ultimaRecomendacao = null;
    ["out-custo", "out-transit", "out-custo-t", "out-custo-tkm",
     "valor-atual", "valor-otimizado", "out-economia",
     "hero-custo", "hero-economia", "hero-transit", "rota-resumo"].forEach(function (id) {
      $(id).textContent = "—";
    });
    limparSparks();
    $("barra-atual").style.width = "0%";
    $("barra-otimizado").style.width = "0%";
    $("out-status").textContent = mensagem;
    $("out-otimizado").textContent = "Corrija os campos destacados para ver o cenário otimizado.";
    $("tabela-composicao").innerHTML = "";
    $("grafico").setAttribute("aria-label",
      "Gráfico de barras comparando o custo do cenário atual com o cenário otimizado. Sem dados: entradas inválidas.");
  }

  function atualizar() {
    var entrada = lerEntradas();
    if (!entrada) {
      limparSaidas("Ajuste os campos destacados em vermelho para recalcular.");
      return;
    }

    var atual = calcular(entrada.modalidade, entrada.distancia, entrada.pesoKg, entrada.prazo);
    var otimizado = otimizar(atual, entrada.distancia, entrada.pesoKg, entrada.prazo);
    var pesoT = entrada.pesoKg / 1000;

    contarPara("out-custo", atual.custo, fmtBRL0);
    contarPara("out-transit", atual.transit, fmtDias, 560);
    contarPara("out-custo-t", atual.custo / pesoT, fmtBRL0);
    contarPara("out-custo-tkm", atual.custo / (pesoT * entrada.distancia), fmtBRL2f);

    /* espelho da primeira tela + resumo do mapa + sparklines + pulso */
    contarPara("hero-custo", atual.custo, fmtBRL0);
    contarPara("hero-economia", otimizado.economiaPct, fmtPctEconomia, 620);
    contarPara("hero-transit", atual.transit, fmtDias, 560);
    $("rota-resumo").textContent =
      fmtNum.format(entrada.distancia) + " km · " + MODALIDADES[entrada.modalidade].nome +
      " · " + fmtDias(atual.transit);
    desenharSparks(entrada, atual);
    destacarTiles();
    atualizarSliders();
    /* transit menor = veículo mais rápido percorrendo a rota */
    pulsoDuracaoMs = Math.min(6500, Math.max(1800, 1200 + atual.transit * 750));
    /* redesenha a rota quando a geometria do problema muda */
    if (forcarRedesenho || entrada.distancia !== ultimaDistanciaRota ||
        entrada.modalidade !== ultimaModalidadeRota) {
      redesenharRota();
    }
    forcarRedesenho = false;
    ultimaDistanciaRota = entrada.distancia;
    ultimaModalidadeRota = entrada.modalidade;
    var faixa = document.querySelector(".hero-result");
    if (faixa && !reduzMovimento) {
      faixa.classList.remove("atualizou");
      void faixa.offsetWidth;
      faixa.classList.add("atualizou");
    }

    var status = $("out-status");
    if (!atual.viavel) {
      status.innerHTML = "<span class=\"alerta\">Prazo inviável neste modelo:</span> o mínimo físico para " +
        fmtNum.format(entrada.distancia) + " km é " + fmtDias(atual.transitMinimo) +
        ". O custo exibido já inclui a taxa de urgência máxima aplicável.";
    } else if (atual.ajuste > 0) {
      status.innerHTML = "Prazo menor que o transit time natural (<strong>" + fmtDias(atual.transitNatural) +
        "</strong>): taxa de urgência de <strong>+" + Math.round(atual.ajuste * 100) + "%</strong> aplicada.";
    } else if (atual.ajuste < 0) {
      status.innerHTML = "<span class=\"ok\">Janela folgada:</span> prazo bem acima do transit time natural (" +
        fmtDias(atual.transitNatural) + ") rende <strong>4% de desconto</strong>.";
    } else {
      status.innerHTML = "Prazo compatível com o transit time natural de <strong>" +
        fmtDias(atual.transitNatural) + "</strong>, sem taxa nem desconto.";
    }

    if (status.innerHTML !== ultimoStatus) {
      ultimoStatus = status.innerHTML;
      if (!reduzMovimento) {
        status.classList.remove("mudou");
        void status.offsetWidth;
        status.classList.add("mudou");
      }
    }

    /* gráfico de barras */
    var maior = Math.max(atual.custo, otimizado.custo);
    $("barra-atual").style.width = (atual.custo / maior * 100).toFixed(1) + "%";
    $("barra-otimizado").style.width = (otimizado.custo / maior * 100).toFixed(1) + "%";
    contarPara("valor-atual", atual.custo, fmtBRL0, 620);
    contarPara("valor-otimizado", otimizado.custo, fmtBRL0, 620);
    $("grafico").setAttribute("aria-label",
      "Gráfico de barras: cenário atual " + fmtBRL.format(atual.custo) +
      ", cenário otimizado " + fmtBRL.format(otimizado.custo) +
      ", economia de " + fmtNum.format(otimizado.economiaPct) + "%.");

    /* cenário otimizado */
    contarPara("out-economia", otimizado.economiaPct, fmtPctEconomia, 620);
    var partes = [];
    if (otimizado.modalidade !== entrada.modalidade) {
      partes.push("Trocar <strong>" + MODALIDADES[entrada.modalidade].nome.toLowerCase() +
        "</strong> por <strong>" + MODALIDADES[otimizado.modalidade].nome.toLowerCase() + "</strong>");
    } else {
      partes.push("Manter a modalidade <strong>" + MODALIDADES[otimizado.modalidade].nome.toLowerCase() + "</strong>");
    }
    if (otimizado.prazo > entrada.prazo) {
      partes.push("aceitar <strong>" + fmtDias(otimizado.prazo) + "</strong> de prazo (1 dia a mais)");
    }
    partes.push("consolidar a carga e otimizar a rota (−6%)");
    $("out-otimizado").innerHTML =
      partes.join(", ") + ": custo de <strong>" + fmtBRL.format(otimizado.custo) +
      "</strong>, transit time de <strong>" + fmtDias(otimizado.transit) +
      "</strong> e economia de <strong>" + fmtBRL.format(otimizado.economiaRs) + "</strong> por viagem.";

    /* o que mudou na recomendação ganha destaque visual */
    var recomendacao = otimizado.modalidade + "|" + otimizado.prazo;
    var cartao = $("cartao-otimizado");
    $("otimizado-tag").textContent =
      "Recomendado: " + MODALIDADES[otimizado.modalidade].nome +
      (otimizado.prazo > entrada.prazo ? " · " + fmtDias(otimizado.prazo) : "");
    if (ultimaRecomendacao !== null && recomendacao !== ultimaRecomendacao &&
        cartao && !reduzMovimento) {
      cartao.classList.remove("mudou");
      void cartao.offsetWidth;
      cartao.classList.add("mudou");
      setTimeout(function () { cartao.classList.remove("mudou"); }, 950);
    }
    ultimaRecomendacao = recomendacao;
    /* selo no card da modalidade recomendada (quando é outra) */
    document.querySelectorAll(".modalidade").forEach(function (card) {
      card.classList.toggle("recomendada",
        card.getAttribute("data-modalidade") === otimizado.modalidade &&
        otimizado.modalidade !== entrada.modalidade);
    });

    /* detalhes revelados no hover/toque de cada tile de KPI */
    $("detalhe-custo").innerHTML =
      "<strong>" + fmtBRL2.format(atual.custo / entrada.distancia) + "/km</strong> em " +
      fmtNum.format(entrada.distancia) + " km de " + MODALIDADES[entrada.modalidade].nome.toLowerCase() +
      (atual.ajuste > 0 ? ", já com urgência de +" + Math.round(atual.ajuste * 100) + "%." :
       atual.ajuste < 0 ? ", já com 4% de desconto de janela." : ", sem taxa nem desconto.");
    $("detalhe-economia").innerHTML =
      "<strong>" + fmtBRL.format(otimizado.economiaRs) + " por viagem</strong> " +
      (otimizado.modalidade !== entrada.modalidade
        ? "trocando para " + MODALIDADES[otimizado.modalidade].nome.toLowerCase()
        : "mantendo " + MODALIDADES[otimizado.modalidade].nome.toLowerCase() + " e otimizando a rota") +
      (otimizado.prazo > entrada.prazo ? " com 1 dia a mais de prazo." : " no mesmo prazo.");
    $("detalhe-transit").innerHTML =
      "Natural: <strong>" + fmtDias(atual.transitNatural) + "</strong> · prazo pedido: " +
      fmtDias(entrada.prazo) + (atual.viavel ? "." :
      " · <strong>inviável</strong>, mínimo físico de " + fmtDias(atual.transitMinimo) + ".");
    $("detalhe-custo-t").innerHTML =
      "Para <strong>" + fmtNum.format(pesoT) + " t</strong> de carga: diluir o custo fixo em mais peso derruba este número.";
    $("detalhe-custo-tkm").innerHTML =
      "Eficiência da rota: <strong>" + fmtNum.format(pesoT) + " t × " +
      fmtNum.format(entrada.distancia) + " km</strong>. Distância e ocupação maiores tendem a reduzir o t·km.";

    /* composição do custo */
    var linhas = atual.parcelas.map(function (p) {
      return "<tr><td>" + p[0] + "</td><td>" + fmtBRL.format(p[1]) + "</td></tr>";
    });
    linhas.push("<tr class=\"total\"><td>Total estimado</td><td>" + fmtBRL.format(atual.custo) + "</td></tr>");
    $("tabela-composicao").innerHTML = linhas.join("");

    $("resumo-live").textContent =
      "Custo estimado " + fmtBRL.format(atual.custo) + ", transit time " + fmtDias(atual.transit) +
      ", cenário otimizado " + fmtBRL.format(otimizado.custo) +
      " com economia de " + fmtNum.format(otimizado.economiaPct) + "%.";
  }

  /* ---------- sincronia slider <-> número ---------- */
  function limparPresetAtivo() {
    document.querySelectorAll("[data-preset]").forEach(function (b) {
      b.setAttribute("aria-pressed", "false");
    });
  }
  function sincronizar(origem, destino) {
    destino.value = origem.value;
  }
  elDistancia.addEventListener("input", function () {
    limparPresetAtivo();
    if (elDistancia.value !== "") sincronizar(elDistancia, elDistanciaRange);
    atualizar();
  });
  elDistanciaRange.addEventListener("input", function () {
    limparPresetAtivo();
    sincronizar(elDistanciaRange, elDistancia);
    atualizar();
  });
  elPrazo.addEventListener("input", function () {
    limparPresetAtivo();
    if (elPrazo.value !== "") sincronizar(elPrazo, elPrazoRange);
    atualizar();
  });
  elPrazoRange.addEventListener("input", function () {
    limparPresetAtivo();
    sincronizar(elPrazoRange, elPrazo);
    atualizar();
  });
  elPeso.addEventListener("input", function () { limparPresetAtivo(); atualizar(); });
  elPesoUnidade.addEventListener("change", function () { limparPresetAtivo(); atualizar(); });
  radiosModalidade.forEach(function (r) {
    r.addEventListener("change", function () {
      limparPresetAtivo();
      var card = r.closest(".modalidade");
      if (card && !reduzMovimento) {
        card.classList.remove("pop");
        void card.offsetWidth;
        card.classList.add("pop");
        setTimeout(function () { card.classList.remove("pop"); }, 420);
      }
      atualizar();
    });
  });
  /* bolha do slider acompanha o arrastar (mouse e toque) */
  [elDistanciaRange, elPrazoRange].forEach(function (range) {
    var wrap = range.closest(".slider-wrap");
    if (!wrap) return;
    range.addEventListener("pointerdown", function () { wrap.classList.add("arrastando"); });
    ["pointerup", "pointercancel", "blur"].forEach(function (ev) {
      range.addEventListener(ev, function () { wrap.classList.remove("arrastando"); });
    });
  });
  /* toque/clique no tile de KPI revela o detalhe (hover cuida do mouse) */
  document.querySelectorAll(".kpi").forEach(function (tile) {
    tile.addEventListener("click", function () {
      var abrir = !tile.classList.contains("aberto");
      document.querySelectorAll(".kpi.aberto").forEach(function (t) { t.classList.remove("aberto"); });
      tile.classList.toggle("aberto", abrir);
    });
  });
  $("form-simulador").addEventListener("submit", function (e) { e.preventDefault(); });

  /* ---------- presets fictícios ---------- */
  var PRESETS = {
    "sp-rj":   { distancia: 430,  peso: 2.5, unidade: "t", modalidade: "fracionado",    prazo: 2 },
    "bh-ssa":  { distancia: 1370, peso: 18,  unidade: "t", modalidade: "dedicado",      prazo: 4 },
    "gyn-bel": { distancia: 2000, peso: 24,  unidade: "t", modalidade: "transferencia", prazo: 6 }
  };
  document.querySelectorAll("[data-preset]").forEach(function (botao) {
    botao.addEventListener("click", function () {
      var p = PRESETS[botao.getAttribute("data-preset")];
      if (!p) return;
      elDistancia.value = p.distancia;
      elDistanciaRange.value = Math.min(p.distancia, Number(elDistanciaRange.max));
      elPeso.value = p.peso;
      elPesoUnidade.value = p.unidade;
      elPrazo.value = p.prazo;
      elPrazoRange.value = p.prazo;
      document.querySelector('input[name="modalidade"][value="' + p.modalidade + '"]').checked = true;
      limparPresetAtivo();
      botao.setAttribute("aria-pressed", "true");
      forcarRedesenho = true;
      atualizar();
    });
  });

  prepararRota();
  atualizar();
  iniciarRota();

  /* ---------- entrada coreografada (IntersectionObserver, sem CDN) ----------
     Blocos entram em cascata quando aparecem na tela. Sem IO, tudo entra
     de uma vez; com movimento reduzido, o CSS nem esconde o conteúdo. */
  (function entradaCoreografada() {
    var blocos = document.querySelectorAll(".reveal, .panel, .modelo");
    if (reduzMovimento || !("IntersectionObserver" in window)) {
      blocos.forEach(function (b) { b.classList.add("em-cena"); });
      return;
    }
    var observador = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (entrada) {
        if (entrada.isIntersecting) {
          entrada.target.classList.add("em-cena");
          observador.unobserve(entrada.target);
        }
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -4% 0px" });
    blocos.forEach(function (b) { observador.observe(b); });
    document.addEventListener("animationend", function (e) {
      if (e.target.classList && (e.target.classList.contains("em-cena") ||
          e.target.classList.contains("cascade") ||
          e.target.classList.contains("hero-result-item") ||
          e.target.classList.contains("route-label"))) {
        e.target.classList.add("entrada-ok");
      }
    });
  })();

  /* ---------- aprimoramento GSAP (opcional): parallax de ponteiro ----------
     Sem CDN, nada muda no funcionamento: contagens, rota, cascata e
     microinterações são CSS/JS puro. Com GSAP e ponteiro fino, o mapa e
     a faixa de resultado inclinam de leve seguindo o mouse. */
  if (window.gsap && !reduzMovimento &&
      window.matchMedia("(pointer: fine)").matches) {
    var hero = document.querySelector(".hero");
    var mapa = document.querySelector(".route-panel");
    var faixa = document.querySelector(".hero-result");
    if (hero && mapa) {
      hero.addEventListener("pointermove", function (e) {
        var r = hero.getBoundingClientRect();
        var nx = (e.clientX - r.left) / r.width - 0.5;
        var ny = (e.clientY - r.top) / r.height - 0.5;
        window.gsap.to(mapa, {
          rotationY: nx * 3.2, rotationX: -ny * 2.6, transformPerspective: 1100,
          duration: 0.6, ease: "power2.out", overwrite: "auto"
        });
        if (faixa) {
          window.gsap.to(faixa, {
            x: nx * 7, y: ny * 5, duration: 0.6, ease: "power2.out", overwrite: "auto"
          });
        }
      });
      hero.addEventListener("pointerleave", function () {
        window.gsap.to([mapa, faixa], {
          rotationY: 0, rotationX: 0, x: 0, y: 0, duration: 0.8, ease: "power3.out"
        });
      });
    }
  }
})();
