// Avaliador DAX (subconjunto) para as medidas originais do editorial
// Outubro Rosa. Implementa a semantica usada pelas 60 medidas do relatorio:
// contexto de filtro com propagacao dimensao->fato, transicao de contexto,
// iteradores, CALCULATE/CALCULATETABLE, ALL/ALLSELECTED/VALUES, FORMAT pt-BR.
// BLANK e representado por null.
(function (global) {
  "use strict";

  // ---------- tokenizer ----------
  function tokenize(src) {
    const toks = [];
    let i = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === " " || c === "\t" || c === "\n" || c === "\r") { i++; continue; }
      if (c === "-" && src[i + 1] === "-") { while (i < src.length && src[i] !== "\n") i++; continue; }
      if (c === '"') {
        let s = ""; i++;
        while (i < src.length) {
          if (src[i] === '"') { if (src[i + 1] === '"') { s += '"'; i += 2; } else { i++; break; } }
          else { s += src[i]; i++; }
        }
        toks.push({ t: "str", v: s }); continue;
      }
      if (c === "'") {
        let s = ""; i++;
        while (i < src.length && src[i] !== "'") { s += src[i]; i++; }
        i++; toks.push({ t: "qident", v: s }); continue;
      }
      if (c === "[") {
        let s = ""; i++;
        while (i < src.length && src[i] !== "]") { s += src[i]; i++; }
        i++; toks.push({ t: "bracket", v: s }); continue;
      }
      if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] || ""))) {
        let s = "";
        while (i < src.length && /[0-9.]/.test(src[i])) { s += src[i]; i++; }
        toks.push({ t: "num", v: parseFloat(s) }); continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        let s = "";
        while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) { s += src[i]; i++; }
        toks.push({ t: "ident", v: s }); continue;
      }
      const two = src.substr(i, 2);
      if (["<>", "<=", ">=", "&&", "||"].includes(two)) { toks.push({ t: "op", v: two }); i += 2; continue; }
      if ("()=<>+-*/&{},".includes(c)) { toks.push({ t: "op", v: c }); i++; continue; }
      throw new Error("DAX: caractere inesperado '" + c + "' em: " + src.slice(Math.max(0, i - 30), i + 30));
    }
    toks.push({ t: "eof", v: "" });
    return toks;
  }

  // ---------- parser ----------
  function parse(src) {
    const toks = tokenize(src);
    let p = 0;
    const peek = () => toks[p];
    const next = () => toks[p++];
    const isOp = (v) => peek().t === "op" && peek().v === v;
    const isKw = (v) => peek().t === "ident" && peek().v.toUpperCase() === v;
    function expectOp(v) { if (!isOp(v)) throw new Error("DAX: esperado '" + v + "', veio '" + peek().v + "'"); p++; }

    function parseExpr() {
      if (isKw("VAR")) {
        const vars = [];
        while (isKw("VAR")) {
          next();
          const name = next().v;
          expectOp("=");
          vars.push([name, parseExpr()]);
        }
        if (!isKw("RETURN")) throw new Error("DAX: esperado RETURN");
        next();
        return { k: "varblock", vars, body: parseExpr() };
      }
      return parseOr();
    }
    function parseOr() {
      let l = parseAnd();
      while (isOp("||")) { next(); l = { k: "bin", op: "||", l, r: parseAnd() }; }
      return l;
    }
    function parseAnd() {
      let l = parseNot();
      while (isOp("&&")) { next(); l = { k: "bin", op: "&&", l, r: parseNot() }; }
      return l;
    }
    function parseNot() {
      if (isKw("NOT")) { next(); return { k: "not", e: parseNot() }; }
      return parseCmp();
    }
    function parseCmp() {
      let l = parseConcat();
      for (;;) {
        if (peek().t === "op" && ["=", "<>", "<", "<=", ">", ">="].includes(peek().v)) {
          const op = next().v;
          l = { k: "bin", op, l, r: parseConcat() };
        } else if (isKw("IN")) {
          next();
          l = { k: "in", l, r: parsePrimary() };
        } else break;
      }
      return l;
    }
    function parseConcat() {
      let l = parseAdd();
      while (isOp("&")) { next(); l = { k: "bin", op: "&", l, r: parseAdd() }; }
      return l;
    }
    function parseAdd() {
      let l = parseMul();
      while (isOp("+") || isOp("-")) { const op = next().v; l = { k: "bin", op, l, r: parseMul() }; }
      return l;
    }
    function parseMul() {
      let l = parseUnary();
      while (isOp("*") || isOp("/")) { const op = next().v; l = { k: "bin", op, l, r: parseUnary() }; }
      return l;
    }
    function parseUnary() {
      if (isOp("-")) { next(); return { k: "neg", e: parseUnary() }; }
      if (isOp("+")) { next(); return parseUnary(); }
      return parsePrimary();
    }
    function parsePrimary() {
      if (isKw("VAR")) return parseExpr();
      const tk = peek();
      if (tk.t === "num") { next(); return { k: "num", v: tk.v }; }
      if (tk.t === "str") { next(); return { k: "str", v: tk.v }; }
      if (tk.t === "bracket") { next(); return { k: "bare", v: tk.v }; }
      if (isOp("(")) { next(); const e = parseExpr(); expectOp(")"); return e; }
      if (isOp("{")) {
        next();
        const items = [];
        if (!isOp("}")) {
          for (;;) {
            if (isOp("(")) {
              next();
              const row = [parseExpr()];
              while (isOp(",")) { next(); row.push(parseExpr()); }
              expectOp(")");
              items.push(row);
            } else items.push([parseExpr()]);
            if (isOp(",")) { next(); continue; }
            break;
          }
        }
        expectOp("}");
        return { k: "ctor", items };
      }
      if (tk.t === "qident" || tk.t === "ident") {
        const name = next().v;
        if (peek().t === "bracket") { const col = next().v; return { k: "col", table: name, col }; }
        if (isOp("(")) {
          next();
          const args = [];
          if (!isOp(")")) {
            for (;;) {
              if (isOp(",") || isOp(")")) args.push(null); // argumento omitido
              else args.push(parseExpr());
              if (isOp(",")) { next(); continue; }
              break;
            }
          }
          expectOp(")");
          return { k: "call", fn: name.toUpperCase(), args };
        }
        if (name.startsWith("_")) return { k: "var", v: name };
        return { k: "table", v: name };
      }
      throw new Error("DAX: token inesperado '" + tk.v + "'");
    }

    const ast = parseExpr();
    if (peek().t !== "eof") throw new Error("DAX: sobrou '" + peek().v + "' apos a expressao");
    return ast;
  }

  // ---------- valores ----------
  const isBlank = (v) => v === null || v === undefined;
  function truthy(v) {
    if (isBlank(v)) return false;
    if (typeof v === "boolean") return v;
    if (typeof v === "number") return v !== 0;
    return true;
  }
  function toNum(v) {
    if (isBlank(v)) return null;
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    const n = parseFloat(String(v).replace(",", "."));
    return isNaN(n) ? null : n;
  }
  function toStr(v) {
    if (isBlank(v)) return "";
    if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (typeof v === "number") {
      if (Number.isInteger(v)) return String(v);
      return String(Math.round(v * 1e10) / 1e10);
    }
    return String(v);
  }
  // igualdade DAX: BLANK = 0 = "" = FALSE; texto sem caixa
  function daxEq(a, b) {
    if (a instanceof Date || b instanceof Date) {
      const ta = a instanceof Date ? a.getTime() : null;
      const tb = b instanceof Date ? b.getTime() : null;
      return ta === tb;
    }
    if (isBlank(a) && isBlank(b)) return true;
    if (isBlank(a)) return b === 0 || b === "" || b === false;
    if (isBlank(b)) return a === 0 || a === "" || a === false;
    if (typeof a === "string" && typeof b === "string") return a.toLowerCase() === b.toLowerCase();
    if (typeof a === "number" && typeof b === "number") return a === b;
    if (typeof a === "boolean" && typeof b === "boolean") return a === b;
    const na = toNum(a), nb = toNum(b);
    if (na !== null && nb !== null) return na === nb;
    return toStr(a).toLowerCase() === toStr(b).toLowerCase();
  }
  function daxCmp(a, b) {
    if (a instanceof Date && b instanceof Date) return a - b;
    if (typeof a === "string" || typeof b === "string") {
      const sa = toStr(a).toLowerCase(), sb = toStr(b).toLowerCase();
      return sa < sb ? -1 : sa > sb ? 1 : 0;
    }
    const na = isBlank(a) ? 0 : toNum(a), nb = isBlank(b) ? 0 : toNum(b);
    return na < nb ? -1 : na > nb ? 1 : 0;
  }

  // FORMAT (subconjunto usado: #,0 / 0 / 0.0 / 0.00 / 0.000 / 0% / 0.0% / +0%;-0% / mmm)
  const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  function roundHalfAway(x, dec) {
    const f = Math.pow(10, dec);
    return Math.sign(x) * Math.round(Math.abs(x) * f + 1e-9) / f;
  }
  function daxFormat(v, fmt, locale) {
    if (isBlank(v)) return "";
    if (fmt === "mmm") return MESES[(v instanceof Date ? v : new Date(v)).getMonth()];
    let n = toNum(v);
    if (n === null) return toStr(v);
    let pattern = fmt;
    if (fmt.includes(";")) {
      const parts = fmt.split(";");
      pattern = n < 0 ? parts[1] : parts[0];
      if (n < 0) n = Math.abs(n);
    }
    const pct = pattern.includes("%");
    if (pct) n = n * 100;
    const dec = (pattern.split(".")[1] || "").replace(/[^0]/g, "").length;
    const grouped = pattern.includes(",");
    const sign = n < 0 ? "-" : (pattern.startsWith("+") ? "+" : "");
    n = roundHalfAway(Math.abs(n), dec);
    let s = n.toFixed(dec);
    let [int, frac] = s.split(".");
    if (grouped) int = int.replace(/\B(?=(\d{3})+(?!\d))/g, locale === "en-US" ? "," : ".");
    const decSep = locale === "en-US" ? "." : ",";
    return sign + int + (frac ? decSep + frac : "") + (pct ? "%" : "");
  }

  // ---------- motor ----------
  function createEngine(dados) {
    const TABLES = dados.tables;
    const RELS = dados.rels;
    const astCache = {};
    const measureCache = new Map();
    const visibleCache = new Map();

    function colKey(table, col) { return table + "\u0001" + col; }
    function tableRows(name) {
      const t = TABLES[name];
      if (!t) throw new Error("tabela desconhecida: " + name);
      return t;
    }
    const sigCache = new WeakMap();
    function fcSig(fc) {
      if (sigCache.has(fc)) return sigCache.get(fc);
      const parts = [];
      for (const [k, set] of fc) {
        parts.push(k + "=" + [...set].map((v) => (v === null ? "\u0000" : typeof v + ":" + v)).join(","));
      }
      const sig = parts.join(";");
      sigCache.set(fc, sig);
      return sig;
    }
    // indices coluna -> valor -> conjunto de indices de linha (por tabela)
    const indexCache = new Map();
    function tableIndex(name) {
      if (indexCache.has(name)) return indexCache.get(name);
      const t = tableRows(name);
      const idx = {};
      t.cols.forEach((c, ci) => {
        const m = new Map();
        t.rows.forEach((r, ri) => {
          const k = r[ci] === null ? "\u0000" : typeof r[ci] + ":" + String(r[ci]).toLowerCase();
          if (!m.has(k)) m.set(k, new Set());
          m.get(k).add(ri);
        });
        idx[c] = m;
      });
      indexCache.set(name, idx);
      return idx;
    }
    function rowsForValues(name, col, values) {
      const m = tableIndex(name)[col];
      const out = new Set();
      for (const v of values) {
        const k = v === null ? "\u0000" : typeof v + ":" + String(v).toLowerCase();
        const s = m.get(k);
        if (s) for (const ri of s) out.add(ri);
      }
      return out;
    }
    // linhas visiveis de uma tabela sob o contexto de filtro (com propagacao)
    function visibleRows(name, fc) {
      const sig = name + "|" + fcSig(fc);
      if (visibleCache.has(sig)) return visibleCache.get(sig);
      const t = tableRows(name);
      const sets = [];
      for (const [k, set] of fc) {
        const [tb, col] = k.split("\u0001");
        if (tb === name && t.cols.includes(col)) sets.push(rowsForValues(name, col, set));
      }
      for (const [dim, dimCol, fact, factCol] of RELS) {
        if (fact !== name) continue;
        let dimFiltered = false;
        for (const k of fc.keys()) if (k.startsWith(dim + "\u0001")) { dimFiltered = true; break; }
        if (!dimFiltered) continue; // toda FK do fato existe na dimensao
        const di = tableRows(dim).cols.indexOf(dimCol);
        const allowed = new Set(visibleRows(dim, fc).map((r) => r[di]));
        sets.push(rowsForValues(name, factCol, allowed));
      }
      let out;
      if (!sets.length) out = t.rows.slice();
      else {
        sets.sort((a, b) => a.size - b.size);
        const [first, ...rest] = sets;
        out = [...first].filter((ri) => rest.every((s) => s.has(ri)))
          .sort((a, b) => a - b).map((ri) => t.rows[ri]);
      }
      if (visibleCache.size > 8000) visibleCache.clear();
      visibleCache.set(sig, out);
      return out;
    }
    function setHas(set, v) {
      if (set.has(v)) return true;
      if (typeof v === "string") { for (const x of set) if (typeof x === "string" && x.toLowerCase() === v.toLowerCase()) return true; }
      return false;
    }
    function distinctColValues(table, col, fc) {
      const t = tableRows(table);
      const i = t.cols.indexOf(col);
      const seen = new Map();
      for (const r of visibleRows(table, fc)) {
        const v = r[i];
        const k = v === null ? "\u0000" : typeof v + ":" + String(v).toLowerCase();
        if (!seen.has(k)) seen.set(k, v);
      }
      return [...seen.values()];
    }
    const allColCache = new Map();
    function allColValues(table, col) {
      const ck = table + "\u0001" + col;
      if (allColCache.has(ck)) return allColCache.get(ck);
      const t = tableRows(table);
      const i = t.cols.indexOf(col);
      const seen = new Map();
      for (const r of t.rows) {
        const v = r[i];
        const k = v === null ? "\u0000" : typeof v + ":" + String(v).toLowerCase();
        if (!seen.has(k)) seen.set(k, v);
      }
      const out = [...seen.values()];
      allColCache.set(ck, out);
      return out;
    }

    // tabela intermediaria: {cols:[chave], rows:[{chave:valor}]}
    const rowsTableCache = new WeakMap();
    function rowsToTable(name, rows) {
      if (rowsTableCache.has(rows)) return rowsTableCache.get(rows);
      const t = tableRows(name);
      const cols = t.cols.map((c) => colKey(name, c));
      const out = { cols, rows: rows.map((r) => { const o = {}; t.cols.forEach((c, i) => (o[colKey(name, c)] = r[i])); return o; }) };
      rowsTableCache.set(rows, out);
      return out;
    }
    function colTable(table, col, values) {
      const k = colKey(table, col);
      return { cols: [k], rows: values.map((v) => ({ [k]: v })) };
    }

    function cloneFc(fc) {
      // copia rasa: conjuntos nunca sao mutados no lugar, apenas substituidos
      return new Map(fc);
    }
    // transicao de contexto: linhas atuais viram filtros
    function transition(env, fc) {
      for (const row of env.rows) {
        for (const k of Object.keys(row)) {
          if (k.includes("\u0001")) fc.set(k, new Set([row[k]]));
        }
      }
    }
    // aplica argumentos de filtro do CALCULATE sobre fc (mutando a copia)
    function applyFilters(env, fc, argAsts) {
      const boolByCol = new Map(); // chave -> {set, keep}
      for (const arg of argAsts) {
        if (!arg) continue;
        if (arg.k === "call" && arg.fn === "REMOVEFILTERS") {
          const a = arg.args[0];
          if (!a) { fc.clear(); continue; }
          if (a.k === "table") { for (const k of [...fc.keys()]) if (k.startsWith(a.v + "\u0001")) fc.delete(k); }
          else if (a.k === "col") fc.delete(colKey(a.table, a.col));
          continue;
        }
        let node = arg, keep = false;
        if (arg.k === "call" && arg.fn === "KEEPFILTERS") { keep = true; node = arg.args[0]; }
        const colRef = findFilterColumn(node);
        if (colRef) {
          const allowed = new Set(
            allColValues(colRef.table, colRef.col).filter((v) => {
              const rowEnv = { ...env, rows: [{ [colKey(colRef.table, colRef.col)]: v }] };
              return truthy(evalNode(node, rowEnv));
            })
          );
          const k = colKey(colRef.table, colRef.col);
          if (boolByCol.has(k)) {
            const prev = boolByCol.get(k);
            prev.set = new Set([...prev.set].filter((v) => setHas(allowed, v)));
            prev.keep = prev.keep || keep;
          } else boolByCol.set(k, { set: allowed, keep });
          continue;
        }
        // argumento tabela (ex.: variavel _anosT de uma coluna)
        const tbl = evalTable(node, env);
        if (tbl && tbl.cols.length >= 1) {
          for (const k of tbl.cols) {
            if (!k.includes("\u0001")) continue;
            const vals = new Set(tbl.rows.map((r) => r[k]));
            if (keep && fc.has(k)) fc.set(k, new Set([...fc.get(k)].filter((v) => setHas(vals, v))));
            else fc.set(k, vals);
          }
          continue;
        }
        throw new Error("DAX: argumento de filtro nao suportado");
      }
      for (const [k, { set, keep }] of boolByCol) {
        if (keep && fc.has(k)) fc.set(k, new Set([...fc.get(k)].filter((v) => setHas(set, v))));
        else fc.set(k, set);
      }
    }
    function findFilterColumn(node) {
      if (!node) return null;
      if (node.k === "bin" && ["=", "<>", "<", "<=", ">", ">=", "&&", "||"].includes(node.op)) {
        return findFilterColumn(node.l) || findFilterColumn(node.r);
      }
      if (node.k === "in") return findFilterColumn(node.l);
      if (node.k === "not") return findFilterColumn(node.e);
      if (node.k === "col") return node;
      return null;
    }
    function calculateEnv(env, argAsts) {
      const fc = cloneFc(env.fc);
      transition(env, fc);
      applyFilters(env, fc, argAsts);
      return { fc, rows: [], vars: env.vars, outer: env.outer };
    }

    function evalMeasure(name, env) {
      const src = dados.measures[name];
      if (src === undefined) throw new Error("medida desconhecida: " + name);
      // referencia a medida dentro de iterador = CALCULATE implicito
      let e = env;
      if (env.rows.length && env.rows.some((r) => Object.keys(r).some((k) => k.includes("\u0001")))) {
        const fc = cloneFc(env.fc);
        transition(env, fc);
        e = { fc, rows: [], vars: new Map(), outer: env.outer };
      } else {
        e = { fc: env.fc, rows: env.rows, vars: new Map(), outer: env.outer };
      }
      const key = name + "|" + fcSig(e.fc) + "|" + fcSig(e.outer || new Map()) +
        "|" + e.rows.map((r) => JSON.stringify(r)).join("/");
      if (measureCache.has(key)) return measureCache.get(key);
      if (!astCache[name]) astCache[name] = parse(src);
      const val = evalNode(astCache[name], e);
      if (measureCache.size > 20000) measureCache.clear();
      measureCache.set(key, val);
      return val;
    }

    function evalTable(node, env) {
      if (!node) return null;
      switch (node.k) {
        case "table": return rowsToTable(node.v, visibleRows(node.v, env.fc));
        case "var": {
          const v = env.vars.get(node.v);
          return v && v.__table ? v : null;
        }
        case "ctor": {
          const width = node.items.length ? node.items[0].length : 1;
          const cols = width === 1 ? ["\u0002Value"] : Array.from({ length: width }, (_, i) => "\u0002Value" + (i + 1));
          return {
            __table: true, cols,
            rows: node.items.map((item) => {
              const o = {};
              item.forEach((cell, i) => (o[cols[i]] = evalNode(cell, env)));
              return o;
            }),
          };
        }
        case "call": {
          const fn = node.fn;
          if (fn === "VALUES") {
            const a = node.args[0];
            if (a.k === "col") return mark(colTable(a.table, a.col, distinctColValues(a.table, a.col, env.fc)));
            return mark(rowsToTable(a.v, visibleRows(a.v, env.fc)));
          }
          if (fn === "ALL") {
            const a = node.args[0];
            if (a.k === "col") return mark(colTable(a.table, a.col, allColValues(a.table, a.col)));
            return mark(rowsToTable(a.v, tableRows(a.v).rows));
          }
          if (fn === "ALLSELECTED") {
            const a = node.args[0];
            return mark(colTable(a.table, a.col, distinctColValues(a.table, a.col, env.outer || env.fc)));
          }
          if (fn === "FILTER") {
            const t = evalTable(node.args[0], env);
            return mark({ cols: t.cols, rows: t.rows.filter((r) => truthy(evalNode(node.args[1], { ...env, rows: [...env.rows, r] }))) });
          }
          if (fn === "GENERATESERIES") {
            const a = toNum(evalNode(node.args[0], env));
            const b = toNum(evalNode(node.args[1], env));
            const step = node.args[2] ? toNum(evalNode(node.args[2], env)) : 1;
            const rows = [];
            if (a !== null && b !== null && step) {
              for (let v = a; step > 0 ? v <= b + 1e-9 : v >= b - 1e-9; v += step) rows.push({ "\u0002Value": v });
            }
            return mark({ cols: ["\u0002Value"], rows });
          }
          if (fn === "ADDCOLUMNS") {
            const t = evalTable(node.args[0], env);
            const added = [];
            for (let i = 1; i < node.args.length; i += 2) {
              added.push([evalNode(node.args[i], env), node.args[i + 1]]);
            }
            const cols = [...t.cols, ...added.map(([n]) => "\u0002" + n)];
            const rows = t.rows.map((r) => {
              const o = { ...r };
              for (const [n, expr] of added) o["\u0002" + n] = evalNode(expr, { ...env, rows: [...env.rows, o] });
              return o;
            });
            return mark({ cols, rows });
          }
          if (fn === "TOPN") {
            const n = toNum(evalNode(node.args[0], env)) || 0;
            const t = evalTable(node.args[1], env);
            const sorted = sortRows(t, node.args.slice(2), env);
            return mark({ cols: t.cols, rows: sorted.slice(0, n) });
          }
          if (fn === "CALCULATETABLE") {
            const e2 = calculateEnv(env, node.args.slice(1));
            return mark(evalTable(node.args[0], e2));
          }
          return null;
        }
        case "varblock": {
          const vars = new Map(env.vars);
          const e2 = { ...env, vars };
          for (const [name, expr] of node.vars) {
            const t = tryTable(expr, e2);
            vars.set(name, t !== undefined ? t : evalNode(expr, e2));
          }
          return evalTable(node.body, e2);
        }
      }
      return null;
    }
    function mark(t) { if (t) t.__table = true; return t; }
    // tenta avaliar como tabela; undefined se for escalar
    function tryTable(node, env) {
      if (!node) return undefined;
      if (node.k === "table" || node.k === "ctor") return mark(evalTable(node, env));
      if (node.k === "var") { const v = env.vars.get(node.v); return v && v.__table ? v : undefined; }
      if (node.k === "call" && ["VALUES", "ALL", "ALLSELECTED", "FILTER", "GENERATESERIES", "ADDCOLUMNS", "TOPN", "CALCULATETABLE"].includes(node.fn)) {
        return mark(evalTable(node, env));
      }
      if (node.k === "varblock") {
        const vars = new Map(env.vars);
        const e2 = { ...env, vars };
        for (const [name, expr] of node.vars) {
          const t = tryTable(expr, e2);
          vars.set(name, t !== undefined ? t : evalNode(expr, e2));
        }
        return tryTable(node.body, e2);
      }
      return undefined;
    }
    function sortRows(t, orderArgs, env) {
      const specs = [];
      for (let i = 0; i < orderArgs.length; i += 2) {
        const dirNode = orderArgs[i + 1];
        const dir = dirNode && dirNode.k === "table" && dirNode.v.toUpperCase() === "DESC" ? -1 : 1;
        specs.push([orderArgs[i], dir]);
      }
      const decorated = t.rows.map((r, idx) => ({
        r, idx,
        keys: specs.map(([expr]) => evalNode(expr, { ...env, rows: [...env.rows, r] })),
      }));
      decorated.sort((a, b) => {
        for (let i = 0; i < specs.length; i++) {
          const c = daxCmp(a.keys[i], b.keys[i]);
          if (c !== 0) return c * specs[i][1];
        }
        return a.idx - b.idx;
      });
      return decorated.map((d) => d.r);
    }

    function scalarOfTable(t) {
      if (t && t.rows.length === 1 && t.cols.length === 1) return t.rows[0][t.cols[0]];
      return null;
    }

    function evalNode(node, env) {
      if (!node) return null;
      switch (node.k) {
        case "num": return node.v;
        case "str": return node.v;
        case "var": {
          const v = env.vars.get(node.v);
          return v && v.__table ? scalarOfTable(v) : (v === undefined ? null : v);
        }
        case "bare": {
          const key = "\u0002" + node.v;
          for (let i = env.rows.length - 1; i >= 0; i--) {
            if (key in env.rows[i]) return env.rows[i][key];
          }
          return evalMeasure(node.v, env);
        }
        case "col": {
          const key = colKey(node.table, node.col);
          for (let i = env.rows.length - 1; i >= 0; i--) {
            if (key in env.rows[i]) return env.rows[i][key];
          }
          const vals = distinctColValues(node.table, node.col, env.fc);
          return vals.length === 1 ? vals[0] : null;
        }
        case "table": return null;
        case "ctor": return scalarOfTable(evalTable(node, env));
        case "varblock": {
          const vars = new Map(env.vars);
          const e2 = { ...env, vars };
          for (const [name, expr] of node.vars) {
            const t = tryTable(expr, e2);
            vars.set(name, t !== undefined ? t : evalNode(expr, e2));
          }
          return evalNode(node.body, e2);
        }
        case "not": return !truthy(evalNode(node.e, env));
        case "neg": { const v = toNum(evalNode(node.e, env)); return v === null ? null : -v; }
        case "in": {
          const l = evalNode(node.l, env);
          const t = evalTable(node.r, env);
          if (!t) return false;
          return t.rows.some((r) => daxEq(l, r[t.cols[0]]));
        }
        case "bin": return evalBin(node, env);
        case "call": return evalCall(node, env);
      }
      return null;
    }

    function evalBin(node, env) {
      const op = node.op;
      if (op === "&&") return truthy(evalNode(node.l, env)) && truthy(evalNode(node.r, env));
      if (op === "||") return truthy(evalNode(node.l, env)) || truthy(evalNode(node.r, env));
      const l = evalNode(node.l, env);
      const r = evalNode(node.r, env);
      switch (op) {
        case "=": return daxEq(l, r);
        case "<>": return !daxEq(l, r);
        case "<": return daxCmp(l, r) < 0;
        case "<=": return daxCmp(l, r) <= 0;
        case ">": return daxCmp(l, r) > 0;
        case ">=": return daxCmp(l, r) >= 0;
        case "&": return toStr(l) + toStr(r);
        case "+": case "-": {
          if (l instanceof Date || r instanceof Date) {
            const base = l instanceof Date ? l : r;
            const days = l instanceof Date ? toNum(r) : toNum(l);
            if (days === null) return null;
            return new Date(base.getTime() + (op === "+" ? days : -days) * 86400000);
          }
          const a = toNum(l), b = toNum(r);
          if (a === null && b === null) return null;
          return op === "+" ? (a || 0) + (b || 0) : (a || 0) - (b || 0);
        }
        case "*": { const a = toNum(l), b = toNum(r); return a === null || b === null ? null : a * b; }
        case "/": { const a = toNum(l), b = toNum(r); return a === null || b === null || b === 0 ? null : a / b; }
      }
      return null;
    }

    const aggCache = new Map();
    function aggColumn(fn, colNode, env) {
      const ck = fn + "|" + colNode.table + "\u0001" + colNode.col + "|" + fcSig(env.fc);
      if (aggCache.has(ck)) return aggCache.get(ck);
      const val = aggColumnRaw(fn, colNode, env);
      if (aggCache.size > 20000) aggCache.clear();
      aggCache.set(ck, val);
      return val;
    }
    function aggColumnRaw(fn, colNode, env) {
      const t = tableRows(colNode.table);
      const i = t.cols.indexOf(colNode.col);
      const vals = [];
      for (const r of visibleRows(colNode.table, env.fc)) {
        if (!isBlank(r[i])) vals.push(r[i]);
      }
      if (!vals.length) return null;
      if (fn === "SUM") return vals.reduce((s, v) => s + toNum(v), 0);
      if (fn === "MAX") return vals.reduce((m, v) => (daxCmp(v, m) > 0 ? v : m));
      if (fn === "MIN") return vals.reduce((m, v) => (daxCmp(v, m) < 0 ? v : m));
      return null;
    }

    function evalCall(node, env) {
      const fn = node.fn;
      const args = node.args;
      const ev = (i) => (args[i] ? evalNode(args[i], env) : null);
      switch (fn) {
        case "TRUE": return true;
        case "FALSE": return false;
        case "BLANK": return null;
        case "PI": return Math.PI;
        case "IF": return truthy(ev(0)) ? ev(1) : (args.length > 2 ? ev(2) : null);
        case "IFERROR": try { return ev(0); } catch (e) { return ev(1); }
        case "SWITCH": {
          const base = ev(0);
          for (let i = 1; i + 1 < args.length; i += 2) {
            if (daxEq(base, ev(i))) return ev(i + 1);
          }
          return args.length % 2 === 0 ? ev(args.length - 1) : null;
        }
        case "COALESCE": {
          for (let i = 0; i < args.length; i++) { const v = ev(i); if (!isBlank(v)) return v; }
          return null;
        }
        case "ISBLANK": return isBlank(ev(0));
        case "ISFILTERED": {
          const a = args[0];
          return a.k === "col" ? env.fc.has(colKey(a.table, a.col))
            : [...env.fc.keys()].some((k) => k.startsWith(a.v + "\u0001"));
        }
        case "HASONEVALUE": {
          const a = args[0];
          return distinctColValues(a.table, a.col, env.fc).length === 1;
        }
        case "SELECTEDVALUE": {
          const a = args[0];
          const vals = distinctColValues(a.table, a.col, env.fc);
          return vals.length === 1 ? vals[0] : (args.length > 1 ? ev(1) : null);
        }
        case "DIVIDE": {
          const a = toNum(ev(0)), b = toNum(ev(1));
          if (a === null || b === null || b === 0) return args.length > 2 ? ev(2) : null;
          return a / b;
        }
        case "ROUND": { const v = toNum(ev(0)); return v === null ? null : roundHalfAway(v, toNum(ev(1)) || 0); }
        case "ABS": { const v = toNum(ev(0)); return v === null ? null : Math.abs(v); }
        case "INT": { const v = toNum(ev(0)); return v === null ? null : Math.floor(v); }
        case "SIN": return Math.sin(toNum(ev(0)) || 0);
        case "COS": return Math.cos(toNum(ev(0)) || 0);
        case "MIN": case "MAX": {
          if (args.length === 1 && args[0].k === "col") return aggColumn(fn, args[0], env);
          const a = ev(0), b = ev(1);
          if (isBlank(a)) return b;
          if (isBlank(b)) return a;
          const c = daxCmp(a, b);
          return fn === "MIN" ? (c <= 0 ? a : b) : (c >= 0 ? a : b);
        }
        case "SUM": return aggColumn("SUM", args[0], env);
        case "COUNTROWS": { const t = evalTable(args[0], env); return t ? t.rows.length : 0; }
        case "SUMX": case "MAXX": case "MINX": case "AVERAGEX": {
          const t = evalTable(args[0], env);
          const vals = [];
          for (const r of t.rows) {
            const v = evalNode(args[1], { ...env, rows: [...env.rows, r] });
            if (!isBlank(v)) vals.push(v);
          }
          if (!vals.length) return null;
          if (fn === "SUMX") return vals.reduce((s, v) => s + (toNum(v) || 0), 0);
          if (fn === "AVERAGEX") return vals.reduce((s, v) => s + (toNum(v) || 0), 0) / vals.length;
          return vals.reduce((m, v) => (fn === "MAXX" ? daxCmp(v, m) > 0 : daxCmp(v, m) < 0) ? v : m);
        }
        case "CONCATENATEX": {
          const t = evalTable(args[0], env);
          const delim = args[2] ? toStr(ev(2)) : "";
          const rows = args.length > 3 ? sortRows(t, args.slice(3), env) : t.rows;
          return rows.map((r) => toStr(evalNode(args[1], { ...env, rows: [...env.rows, r] }))).join(delim);
        }
        case "RANKX": {
          const t = evalTable(args[0], env);
          const value = args[2] ? ev(2) : evalNode(args[1], env);
          if (isBlank(value)) return null;
          const desc = !(args[3] && args[3].k === "table" && args[3].v.toUpperCase() === "ASC");
          const vals = [];
          for (const r of t.rows) {
            const v = evalNode(args[1], { ...env, rows: [...env.rows, r] });
            if (!isBlank(v)) vals.push(v);
          }
          const better = new Set(vals.filter((v) => (desc ? daxCmp(v, value) > 0 : daxCmp(v, value) < 0))
            .map((v) => typeof v + ":" + v));
          return better.size + 1;
        }
        case "CALCULATE": {
          const e2 = calculateEnv(env, args.slice(1));
          const t = tryTable(args[0], e2);
          return t !== undefined ? scalarOfTable(t) : evalNode(args[0], e2);
        }
        case "CALCULATETABLE": {
          const e2 = calculateEnv(env, args.slice(1));
          return scalarOfTable(evalTable(args[0], e2));
        }
        case "VALUES": case "ALL": case "ALLSELECTED": case "FILTER":
        case "GENERATESERIES": case "ADDCOLUMNS": case "TOPN":
          return scalarOfTable(evalTable(node, env));
        case "LOOKUPVALUE": {
          const res = args[0];
          const t = tableRows(res.table);
          const ri = t.cols.indexOf(res.col);
          const pairs = [];
          for (let i = 1; i + 1 < args.length; i += 2) {
            pairs.push([t.cols.indexOf(args[i].col), ev(i + 1)]);
          }
          for (const r of t.rows) {
            if (pairs.every(([ci, v]) => daxEq(r[ci], v))) return r[ri];
          }
          return args.length % 2 === 0 ? ev(args.length - 1) : null;
        }
        case "CONTAINS": {
          const t = evalTable(args[0], env);
          const k = colKey(args[1].table, args[1].col);
          const v = ev(2);
          return t.rows.some((r) => daxEq(r[k], v));
        }
        case "FORMAT": return daxFormat(ev(0), toStr(ev(1)), args[2] ? toStr(ev(2)) : "pt-BR");
        case "SUBSTITUTE": {
          const s = toStr(ev(0)), oldS = toStr(ev(1)), newS = toStr(ev(2));
          if (args[3]) {
            const inst = toNum(ev(3));
            let idx = -1, from = 0;
            for (let i = 0; i < inst; i++) { idx = s.indexOf(oldS, from); if (idx < 0) return s; from = idx + oldS.length; }
            return s.slice(0, idx) + newS + s.slice(idx + oldS.length);
          }
          return s.split(oldS).join(newS);
        }
        case "LEN": return toStr(ev(0)).length;
        case "MID": {
          const s = toStr(ev(0)), start = toNum(ev(1)) || 1, len = toNum(ev(2)) || 0;
          return s.substr(start - 1, len);
        }
        case "SEARCH": {
          const idx = toStr(ev(1)).toLowerCase().indexOf(toStr(ev(0)).toLowerCase());
          if (idx < 0) throw new Error("SEARCH nao encontrou");
          return idx + 1;
        }
        case "LOWER": return toStr(ev(0)).toLowerCase();
        case "VALUE": { const v = toNum(ev(0)); if (v === null) throw new Error("VALUE invalido"); return v; }
        case "DATE": return new Date(toNum(ev(0)), (toNum(ev(1)) || 1) - 1, toNum(ev(2)) || 1);
        case "YEAR": { const v = ev(0); return v instanceof Date ? v.getFullYear() : null; }
        case "DATEDIFF": {
          const a = ev(0), b = ev(1);
          return Math.round((b - a) / 86400000);
        }
      }
      throw new Error("DAX: funcao nao suportada: " + fn);
    }

    return {
      // fc: Map "tabela\u0001coluna" -> Set(valores); outer: fc externo (ALLSELECTED)
      evaluate(measureName, fc, outer) {
        return evalMeasure(measureName, { fc, rows: [], vars: new Map(), outer: outer || fc });
      },
      colKey,
      clearCache() { measureCache.clear(); visibleCache.clear(); },
    };
  }

  global.OR_DAX = { createEngine, parse };
  if (typeof module !== "undefined" && module.exports) module.exports = global.OR_DAX;
})(typeof window !== "undefined" ? window : globalThis);
