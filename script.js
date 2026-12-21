// Portfólio André Medrado — redesign editorial (Frente A).
// JavaScript puro, sem CDN: efeito Matrix no nome (Canvas 2D), painel de
// torre de controle vivo, filtros, contadores e revelação no scroll.
// Conteúdo visível sem JavaScript. prefers-reduced-motion desliga o
// Matrix (nome direto), o painel animado e as revelações.

(function () {
  "use strict";

  var reduzido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var raiz = document.documentElement;
  if (!reduzido) raiz.classList.add("js-anim");

  if (reduzido) {
    document.querySelectorAll("svg").forEach(function (svg) {
      if (svg.pauseAnimations) svg.pauseAnimations();
    });
  }

  function aoEntrar(elementos, aoVer, margem) {
    if (!("IntersectionObserver" in window)) {
      elementos.forEach(aoVer);
      return;
    }
    var obs = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) {
        if (e.isIntersecting) {
          aoVer(e.target);
          obs.unobserve(e.target);
        }
      });
    }, { rootMargin: margem || "0px 0px -8% 0px", threshold: 0.08 });
    elementos.forEach(function (el) { obs.observe(el); });
  }

  // ---------- Efeito Matrix no nome ----------
  // Chuva de caracteres e termos da área (verde) que converge e forma
  // "ANDRÉ MEDRADO", assentando na tipografia final (branco + âmbar).
  // O h1 guarda o texto real o tempo todo; o canvas é aria-hidden.
  (function matrixNome() {
    var caixa = document.getElementById("nome-matrix");
    var titulo = document.getElementById("nome-titulo");
    var canvas = document.getElementById("matrix-canvas");
    var botao = document.getElementById("repetir-efeito");
    if (!caixa || !titulo || !canvas) return;
    if (reduzido) { caixa.setAttribute("data-matrix", "reduzido"); return; }
    if (botao) botao.hidden = false;

    var ctx = canvas.getContext("2d");
    var DURACAO = 2500;
    var TERMOS = ["DAX", "SQL", "OTIF", "SLA", "ETA", "POWERBI", "PYTHON", "TMS", "KPI", "FILA", "ROTA", "FRETE"];
    var GLIFOS = "DAXSQLOTIFSLAETAPYTHONTMSKPI01<>/{}=+*#";
    var VERDE = [57, 255, 106];
    var BRANCO = [242, 237, 227];
    var AMBAR = [255, 178, 36];

    var rodando = false, raf = null, inicio = 0, pausadoEm = null, visivel = true;
    var particulas = [], colunas = [], W = 0, H = 0, passo = 5;

    function corMisturada(de, para, p, alfa) {
      var r = Math.round(de[0] + (para[0] - de[0]) * p);
      var g = Math.round(de[1] + (para[1] - de[1]) * p);
      var b = Math.round(de[2] + (para[2] - de[2]) * p);
      return "rgba(" + r + "," + g + "," + b + "," + alfa + ")";
    }
    function suavizar(p) { return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }

    // Amostra os pixels do nome na mesma fonte/tamanho do h1 para virar alvo.
    function amostrarNome() {
      var ret = caixa.getBoundingClientRect();
      W = canvas.clientWidth; H = canvas.clientHeight;
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var padX = (W - ret.width) / 2;
      var padY = (H - ret.height) / 2;
      var fs = parseFloat(window.getComputedStyle(titulo).fontSize);
      var lh = fs * 0.95;

      var fora = document.createElement("canvas");
      fora.width = Math.ceil(W); fora.height = Math.ceil(H);
      var fctx = fora.getContext("2d");
      fctx.font = "900 " + fs + "px Archivo, 'Segoe UI', system-ui, sans-serif";
      try { fctx.letterSpacing = (-0.03 * fs).toFixed(1) + "px"; } catch (e) { /* sem letter-spacing no canvas */ }
      fctx.textBaseline = "top";
      fctx.fillStyle = "#fff";
      fctx.fillText("ANDRÉ", padX, padY + fs * 0.04);
      fctx.fillText("MEDRADO", padX, padY + lh + fs * 0.04);
      var dados = fctx.getImageData(0, 0, fora.width, fora.height).data;
      var corteY = padY + lh; // acima: linha 1 (branco); abaixo: linha 2 (âmbar)

      passo = fs > 72 ? 5 : 4;
      particulas = [];
      while (true) {
        particulas = [];
        for (var y = 0; y < fora.height; y += passo) {
          for (var x = 0; x < fora.width; x += passo) {
            if (dados[(y * fora.width + x) * 4 + 3] > 140) {
              particulas.push({
                tx: x, ty: y,
                alvo: y < corteY ? BRANCO : AMBAR,
                colunaX: Math.round((Math.random() * W) / 14) * 14,
                desloca: Math.random() * (H + 160),
                velocidade: 0.32 + Math.random() * 0.3, // px por ms na chuva
                atraso: 620 + Math.random() * 520,       // início da convergência
                glifo: Math.floor(Math.random() * GLIFOS.length)
              });
            }
          }
        }
        if (particulas.length <= 1750 || passo >= 9) break;
        passo += 1;
      }

      // Colunas de chuva com os termos da área caindo.
      colunas = [];
      var espacamento = W < 480 ? 24 : 20;
      for (var cx = espacamento / 2; cx < W; cx += espacamento) {
        var termo = TERMOS[Math.floor(Math.random() * TERMOS.length)];
        colunas.push({
          x: cx,
          y: -Math.random() * H,
          velocidade: 0.16 + Math.random() * 0.22,
          texto: termo + "·" + TERMOS[Math.floor(Math.random() * TERMOS.length)] + "·01"
        });
      }
    }

    function desenhar(t) {
      ctx.clearRect(0, 0, W, H);

      // Chuva de fundo: some enquanto o nome se forma.
      var alfaChuva = t < 850 ? 1 : Math.max(0, 1 - (t - 850) / 550);
      if (alfaChuva > 0) {
        ctx.font = "600 13px 'IBM Plex Mono', ui-monospace, monospace";
        ctx.textBaseline = "top";
        colunas.forEach(function (col) {
          var cabeca = ((col.y + t * col.velocidade) % (H + 220)) - 110;
          for (var i = 0; i < 11; i++) {
            var yy = cabeca - i * 16;
            if (yy < -16 || yy > H) continue;
            var ch = col.texto[(i + Math.floor(t / 110)) % col.texto.length];
            var alfa = alfaChuva * (i === 0 ? 0.95 : Math.max(0.06, 0.55 - i * 0.055));
            ctx.fillStyle = i === 0
              ? "rgba(190,255,205," + alfa + ")"
              : "rgba(57,255,106," + alfa + ")";
            ctx.fillText(ch, col.x, yy);
          }
        });
      }

      // Partículas: caem como glifos e convergem para o desenho do nome.
      ctx.font = "600 12px 'IBM Plex Mono', ui-monospace, monospace";
      var troca = Math.floor(t / 95);
      for (var i = 0; i < particulas.length; i++) {
        var p = particulas[i];
        var conv = Math.max(0, Math.min(1, (t - p.atraso) / 780));
        var e = suavizar(conv);
        var chuvaY = ((p.desloca + t * p.velocidade) % (H + 120)) - 60;
        var x = p.colunaX + (p.tx - p.colunaX) * e;
        var y = chuvaY + (p.ty - chuvaY) * e;
        if (conv < 0.82) {
          ctx.fillStyle = corMisturada(VERDE, p.alvo, e * 0.85, 0.16 + e * 0.84);
          ctx.fillText(GLIFOS[(p.glifo + troca) % GLIFOS.length], x - 4, y - 6);
        } else {
          var tam = Math.max(2.2, passo * 0.66);
          ctx.fillStyle = corMisturada(VERDE, p.alvo, e, 1);
          ctx.fillRect(p.tx - tam / 2, p.ty - tam / 2, tam, tam);
        }
      }
    }

    function encerrar() {
      rodando = false;
      if (raf) cancelAnimationFrame(raf);
      raf = null;
      caixa.classList.remove("matrix-rodando");
      caixa.classList.add("matrix-assentando");
      canvas.style.transition = "opacity 0.45s ease";
      canvas.style.opacity = "0";
      caixa.setAttribute("data-matrix", "assentado");
      setTimeout(function () {
        caixa.classList.remove("matrix-assentando");
        canvas.style.transition = "";
      }, 520);
    }

    function quadro(agora) {
      if (!rodando) return;
      var t = agora - inicio;
      if (t >= DURACAO) { desenhar(DURACAO); encerrar(); return; }
      caixa.setAttribute("data-matrix", t < 620 ? "chuva" : (t < 1950 ? "convergindo" : "formado"));
      desenhar(t);
      if (t >= 1980 && !caixa.classList.contains("matrix-assentando")) {
        // Nome formado: cruza para a tipografia final do h1.
        caixa.classList.remove("matrix-rodando");
        caixa.classList.add("matrix-assentando");
        canvas.style.transition = "opacity 0.5s ease";
        canvas.style.opacity = "0";
      }
      raf = requestAnimationFrame(quadro);
    }

    function rodar() {
      if (rodando) return;
      amostrarNome();
      rodando = true;
      pausadoEm = null;
      caixa.classList.remove("matrix-assentando");
      caixa.classList.add("matrix-rodando");
      canvas.style.transition = "";
      canvas.style.opacity = "1";
      caixa.setAttribute("data-matrix", "chuva");
      inicio = performance.now();
      raf = requestAnimationFrame(quadro);
    }

    function pausar() {
      if (!rodando || pausadoEm !== null) return;
      pausadoEm = performance.now();
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    }
    function retomar() {
      if (!rodando || pausadoEm === null) return;
      inicio += performance.now() - pausadoEm;
      pausadoEm = null;
      raf = requestAnimationFrame(quadro);
    }

    if (botao) botao.addEventListener("click", rodar);

    // Pausa fora da tela ou com a aba escondida; retoma de onde parou.
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entradas) {
        visivel = entradas[0].isIntersecting;
        if (visivel) retomar(); else pausar();
      }).observe(caixa);
    }
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) pausar(); else if (visivel) retomar();
    });
    var esperaResize;
    window.addEventListener("resize", function () {
      clearTimeout(esperaResize);
      esperaResize = setTimeout(function () { if (rodando) encerrar(); }, 200);
    });

    // Espera a fonte do título (com teto) para o desenho casar com o h1.
    var comecou = false;
    function comecar() { if (!comecou) { comecou = true; rodar(); } }
    if (document.fonts && document.fonts.load) {
      document.fonts.load("900 100px Archivo").then(comecar, comecar);
      setTimeout(comecar, 800);
    } else {
      comecar();
    }
  })();

  // ---------- Filtros de projetos ----------
  var botoes = Array.prototype.slice.call(document.querySelectorAll(".filtro"));
  var projetos = Array.prototype.slice.call(document.querySelectorAll(".projeto[data-cat]"));
  var contagem = document.getElementById("contagem-projetos");

  botoes.forEach(function (botao) {
    botao.addEventListener("click", function () {
      var filtro = botao.getAttribute("data-filtro");
      botoes.forEach(function (b) {
        var ativo = b === botao;
        b.classList.toggle("ativo", ativo);
        b.setAttribute("aria-pressed", ativo ? "true" : "false");
      });
      var visiveis = 0;
      projetos.forEach(function (projeto) {
        var categorias = (projeto.getAttribute("data-cat") || "").split(/\s+/);
        var mostrar = filtro === "todos" || categorias.indexOf(filtro) !== -1;
        projeto.hidden = !mostrar;
        if (mostrar) {
          projeto.classList.add("visivel");
          if (!reduzido) {
            projeto.classList.remove("filtrado-entra");
            void projeto.offsetWidth;
            projeto.style.animationDelay = (visiveis * 0.06) + "s";
            projeto.classList.add("filtrado-entra");
          }
          visiveis += 1;
        }
      });
      if (contagem) {
        var nomeFiltro = filtro === "todos" ? "" : " em " + botao.textContent.replace(/\s*\d+\s*$/, "").trim();
        contagem.textContent = visiveis + (visiveis === 1 ? " projeto" : " projetos") + nomeFiltro;
      }
    });
  });

  // ---------- Copiar e-mail ----------
  var botaoCopiar = document.getElementById("copiar-email");
  if (botaoCopiar) {
    var statusCopiar = document.getElementById("copiar-email-status");
    var rotuloOriginal = botaoCopiar.textContent;
    botaoCopiar.addEventListener("click", function () {
      var email = botaoCopiar.getAttribute("data-email") || "";
      function feito(ok) {
        botaoCopiar.textContent = ok ? "E-mail copiado ✓" : email;
        if (statusCopiar) statusCopiar.textContent = ok ? "E-mail copiado: " + email : "Copie o e-mail: " + email;
        setTimeout(function () { botaoCopiar.textContent = rotuloOriginal; }, 2600);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(email).then(function () { feito(true); }, function () { feito(false); });
      } else { feito(false); }
    });
  }

  // ---------- Revelação no scroll ----------
  var revelaveis = Array.prototype.slice.call(document.querySelectorAll("[data-reveal]"));
  revelaveis.forEach(function (el) {
    var irmaos = el.parentElement ? Array.prototype.slice.call(el.parentElement.querySelectorAll(":scope > [data-reveal]")) : [el];
    el.style.setProperty("--atraso", Math.min(irmaos.indexOf(el), 4) * 0.07 + "s");
  });
  aoEntrar(revelaveis, function (el) { el.classList.add("visivel"); });

  // ---------- Contadores ----------
  function contar(el) {
    var alvo = parseInt(el.getAttribute("data-count"), 10);
    if (isNaN(alvo)) return;
    if (reduzido) { el.textContent = alvo.toLocaleString("pt-BR"); return; }
    var inicio = null, duracao = 1300;
    function passo(t) {
      if (!inicio) inicio = t;
      var p = Math.min((t - inicio) / duracao, 1);
      var suave = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(alvo * suave).toLocaleString("pt-BR");
      if (p < 1) requestAnimationFrame(passo);
      else el.textContent = alvo.toLocaleString("pt-BR");
    }
    requestAnimationFrame(passo);
  }
  aoEntrar(Array.prototype.slice.call(document.querySelectorAll("[data-count]")), contar, "0px 0px -4% 0px");

  if (!reduzido) {
    var sparks = Array.prototype.slice.call(document.querySelectorAll(".metricas .spark polyline"));
    aoEntrar(sparks, function (linha) {
      try {
        var comp = linha.getTotalLength();
        linha.style.strokeDasharray = comp;
        linha.style.strokeDashoffset = comp;
        linha.getBoundingClientRect();
        linha.style.transition = "stroke-dashoffset 1.3s cubic-bezier(0.22,1,0.36,1) 0.15s";
        linha.style.strokeDashoffset = "0";
      } catch (e) { /* sem desenho, a linha continua visível */ }
    });
  }

  // ---------- Painel de torre de controle vivo ----------
  (function painelVivo() {
    var painel = document.querySelector(".painel");
    if (!painel) return;
    var naTela = true;
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (e) { naTela = e[0].isIntersecting; }).observe(painel);
    }
    function ativo() { return naTela && !document.hidden; }

    var hora = document.getElementById("painel-hora");
    function ticRelogio() {
      if (hora && ativo()) hora.textContent = new Date().toLocaleTimeString("pt-BR", { hour12: false });
    }
    ticRelogio();
    setInterval(ticRelogio, 1000);
    if (reduzido) return;

    var kpis = [
      { chave: "pontualidade", valor: 94.2, min: 92.8, max: 96.4, passo: 0.35 },
      { chave: "fila", valor: 1.9, min: 1.4, max: 2.6, passo: 0.18 },
      { chave: "otif", valor: 91.7, min: 90.2, max: 93.8, passo: 0.4 }
    ];
    kpis.forEach(function (k) {
      k.el = painel.querySelector('[data-kpi="' + k.chave + '"]');
      if (!k.el) return;
      k.num = k.el.querySelector(".kpi-num");
      k.linha = k.el.querySelector(".spark polyline");
      k.pontos = (k.linha.getAttribute("points") || "").trim().split(/\s+/).map(function (par) {
        return parseFloat(par.split(",")[1]);
      });
    });
    var rodada = 0;
    setInterval(function () {
      if (!ativo()) return;
      kpis.forEach(function (k, idx) {
        if (!k.el || rodada % kpis.length !== idx) return;
        k.valor += (Math.random() - 0.46) * k.passo;
        k.valor = Math.max(k.min, Math.min(k.max, k.valor));
        k.num.textContent = k.valor.toFixed(1).replace(".", ",");
        var faixa = k.max - k.min;
        var y = k.chave === "fila"
          ? 4 + ((k.valor - k.min) / faixa) * 20
          : 24 - ((k.valor - k.min) / faixa) * 20;
        k.pontos.push(Math.max(3, Math.min(25, y)));
        k.pontos.shift();
        var passoX = 100 / (k.pontos.length - 1);
        k.linha.setAttribute("points", k.pontos.map(function (py, i) {
          return (i * passoX).toFixed(1) + "," + py.toFixed(1);
        }).join(" "));
        k.el.classList.add("atualizou");
        setTimeout(function () { k.el.classList.remove("atualizou"); }, 650);
      });
      rodada += 1;
    }, 2400);

    var feed = document.getElementById("painel-feed");
    var eventos = [
      "embarque liberado · rota HUB → NE · ETA dentro do SLA",
      "coleta confirmada · janela de carregamento aberta",
      "descarga concluída · fila do pátio normalizada",
      "rota reprogramada · triangulação reduziu km vazio",
      "veículo em trânsito · posição atualizada no mapa",
      "auditoria de frete · divergência sinalizada para revisão",
      "OTIF do dia recalculado · meta da semana mantida",
      "janela crítica monitorada · prioridade na doca 4"
    ];
    var indiceEvento = 0;
    setInterval(function () {
      if (!feed || !ativo()) return;
      var li = document.createElement("li");
      li.className = "feed-novo";
      var horaTxt = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false });
      li.innerHTML = '<span class="feed-hora"></span>';
      li.firstChild.textContent = horaTxt;
      li.appendChild(document.createTextNode(eventos[indiceEvento % eventos.length]));
      indiceEvento += 1;
      feed.insertBefore(li, feed.firstChild);
      while (feed.children.length > 3) feed.removeChild(feed.lastChild);
    }, 4200);

    var pilulaColetas = document.getElementById("pilula-coletas");
    var pilulaRotas = document.getElementById("pilula-rotas");
    var estados = [
      { coletas: "● 3 coletas em janela crítica", rotas: "● rotas no prazo", ok: true },
      { coletas: "● 2 coletas em janela crítica", rotas: "● rotas no prazo", ok: true },
      { coletas: "● 1 coleta em janela crítica", rotas: "● 1 rota com ETA revisado", ok: false },
      { coletas: "● coletas dentro da janela", rotas: "● rotas no prazo", ok: true }
    ];
    var indiceEstado = 0;
    setInterval(function () {
      if (!ativo() || !pilulaColetas || !pilulaRotas) return;
      indiceEstado = (indiceEstado + 1) % estados.length;
      var estado = estados[indiceEstado];
      pilulaColetas.textContent = estado.coletas;
      pilulaRotas.textContent = estado.rotas;
      pilulaRotas.classList.toggle("estado-ok", estado.ok);
      pilulaRotas.classList.toggle("estado-atencao", !estado.ok);
    }, 5600);
  })();

  // ---------- Scroll: progresso, trilho da experiência, nav ativa ----------
  var barra = document.getElementById("progresso-barra");
  var experiencia = document.querySelector(".experiencia");
  var itensExp = experiencia ? Array.prototype.slice.call(experiencia.querySelectorAll("li")) : [];
  var secoes = ["projetos", "experiencia", "habilidades", "formacao", "contato"].map(function (id) {
    return { id: id, el: document.getElementById(id), link: document.querySelector('[data-nav="' + id + '"]') };
  }).filter(function (s) { return s.el && s.link; });
  var aguardando = false;

  function aoRolar() {
    aguardando = false;
    var doc = document.documentElement;
    var total = doc.scrollHeight - window.innerHeight;
    if (barra) barra.style.transform = "scaleX(" + (total > 0 ? Math.min(window.scrollY / total, 1) : 0) + ")";

    if (experiencia) {
      var ret = experiencia.getBoundingClientRect();
      var ancora = window.innerHeight * 0.62;
      var progresso = Math.max(0, Math.min(1, (ancora - ret.top) / ret.height));
      experiencia.style.setProperty("--trilho", progresso.toFixed(3));
      itensExp.forEach(function (li) {
        li.classList.toggle("ativo", li.getBoundingClientRect().top < ancora);
      });
    }

    var atual = null;
    secoes.forEach(function (s) {
      if (s.el.getBoundingClientRect().top < window.innerHeight * 0.42) atual = s;
    });
    secoes.forEach(function (s) { s.link.classList.toggle("ativo", s === atual); });
  }
  window.addEventListener("scroll", function () {
    if (!aguardando) { aguardando = true; requestAnimationFrame(aoRolar); }
  }, { passive: true });
  aoRolar();
})();
