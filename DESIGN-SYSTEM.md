# Design system — Portfólio André Medrado

Tokens usados nos projetos de engenharia (`projetos/simulador-filas-docas/`,
`projetos/otimizador-rotas/`, `projetos/oee-qualidade/`) e como referência
para os cards da vitrine. Pensado para replicar no Figma: cada token vira uma
variável (coleções Color, Number e String) com o mesmo nome, sem o prefixo
`--`.

## Cor

| Token | Valor | Uso |
| --- | --- | --- |
| `color/bg` | `#14161a` | fundo da página (grafite) |
| `color/bg-deep` | `#101216` | fundo rebaixado, trilhos |
| `color/surface` | `#191c21` | cartões e painéis |
| `color/surface-raised` | `#1d2027` | superfície elevada, campos |
| `color/surface-hover` | `#22262f` | hover de superfície |
| `color/border` | `#2c313b` | divisórias e contornos |
| `color/border-strong` | `#454c5a` | contorno de ênfase |
| `color/text` | `#f2ede3` | texto principal |
| `color/text-muted` | `#c6bfae` | texto secundário |
| `color/text-faint` | `#a49c8a` | legendas e metadados |
| `color/accent` | `#ffb224` | âmbar de sinal, ação primária |
| `color/accent-hover` | `#ffc95e` | hover da ação primária |
| `color/accent-active` | `#f0a500` | ativo/pressionado |
| `color/on-accent` | `#1a1405` | texto sobre âmbar |
| `color/ok` | `#3ddc97` | estado estável/positivo |
| `color/danger` | `#ff7a66` | violação, alerta, fora de controle |
| `color/danger-bg` | `#2a1712` | fundo de alerta |
| `color/chart-grid` | `#262b34` | grade de gráficos |

Regra de uso: âmbar é sinal, não decoração — ação primária, valor em
destaque, estado ativo e foco. Sem gradientes decorativos nem brilhos.

## Tipografia

- `font/sans`: Archivo (fallback Segoe UI, system-ui) — títulos e interface.
- `font/mono`: IBM Plex Mono — rótulos, números tabulares, metadados.
- `font/serif`: Instrument Serif itálica — notas de bastidor em primeira
  pessoa, uso pontual.
- Escala: 12 / 14 / 16 / 18 / 24 / 32 px e display fluido
  `clamp(2rem, 5vw, 3.25rem)`; pesos 500/600/700/900.
- Rótulos (eyebrow): mono, caixa alta, `letter-spacing: 0.14em`.

No Figma: estilos de texto `Display`, `Title/XL`, `Body/MD`, `Body/SM`,
`Label/Mono` e `Note/Serif` com esses valores.

## Espaçamento — grade de 8px

`space/1` 4px (meio passo, só ajuste fino) · `space/2` 8px · `space/3` 12px ·
`space/4` 16px · `space/5` 24px · `space/6` 32px · `space/7` 48px ·
`space/8` 64px · `space/9` 96px.

Auto-layout: painéis com padding de 24px e gap de 16px; seções separadas por
48–64px; grade de conteúdo com largura máxima de 1240px e gutter fluido.

## Raio, sombra e foco

- `radius/sm` 4px · `radius/md` 8px · `radius/lg` 12px · `radius/pill` 999px.
- `shadow/sm`: `0 1px 2px rgba(0,0,0,.35)` ·
  `shadow/md`: `0 4px 16px rgba(0,0,0,.4)`.
- Foco visível: anel âmbar de 3px com respiro do fundo
  (`0 0 0 3px #14161a, 0 0 0 6px #ffb224`), nunca removido.
- Alvo de toque mínimo: 44px (`control-height`).

## Movimento

- `motion/fast` 120ms · `motion/base` 200ms ·
  `motion/slow` 360ms `cubic-bezier(0.22, 1, 0.36, 1)`.
- Microinterações de protótipo: hover eleva superfície e borda, ativo
  pressiona a cor, transições só em cor, borda e transform.
- `prefers-reduced-motion`: sem animação automática nem transições.

## Componentes

Botão primário/secundário/chip, campo com slider + número sincronizados,
controle segmentado com `aria-pressed`, cartão KPI, painel, tabela de dados,
badge de estado, alerta, tooltip e link de volta — todos com estados
default, hover, foco e ativo definidos a partir dos tokens acima. No Figma,
cada um vira componente com variantes de estado e propriedades de texto.
