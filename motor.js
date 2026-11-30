/* ================= Motor del simulador de PowerShell ================= */
const PSEngine = (() => {
'use strict';
class PSErr extends Error {
  constructor(msg, etype, cmd, cat, thrown) { super(msg); this.etype = etype || 'System.Management.Automation.RuntimeException'; this.cmd = cmd || ''; this.cat = cat || 'NotSpecified'; this.thrown = !!thrown; }
}
class ParseErr extends PSErr { constructor(msg, inc) { super(msg, 'System.Management.Automation.ParseException', '', 'ParserError'); this.incomplete = !!inc; } }
class Brk {} class Cnt {} class Ret { constructor(v) { this.v = v; } }

/* ---------- Lexer ---------- */
const VALUE_T = new Set(['num', 'str', 'var', ')', ']', 'member']);
const WORD_STOP = new Set([' ', '\t', '\r', '\n', '|', ';', '(', ')', '{', '}', ',', '=', '"', "'", '[', ']', '>']);
const UNITS = { kb: 1024, mb: 1048576, gb: 1073741824, tb: 1099511627776 };
function lex(src) {
  const T = []; let i = 0, ws = true, st = 0; const n = src.length;
  const add = (t, v, x) => { const k = { t, v, ws, pos: st }; if (x) Object.assign(k, x); T.push(k); ws = false; return k; };
  while (i < n) {
    const c = src[i], d = src[i + 1] || '';
    if (c === ' ' || c === '\t' || c === '\r' || c === ' ') { i++; ws = true; continue; }
    if (c === '`' && (d === '\n' || d === '\r')) { i += 2; if (src[i] === '\n') i++; ws = true; continue; }
    st = i;
    const prev = T[T.length - 1];
    const valPrev = !!prev && VALUE_T.has(prev.t);
    const attached = valPrev && !ws;
    if (c === '\n') { add('nl'); i++; ws = true; continue; }
    if (c === '<' && d === '#') { const e = src.indexOf('#>', i + 2); i = e < 0 ? n : e + 2; ws = true; continue; }
    if (c === '#') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === "'" || c === '‘' || c === '’') {
      let v = ''; i++;
      for (;;) {
        if (i >= n) throw new ParseErr("The string is missing the terminator: '.", true);
        const ch = src[i];
        if (ch === "'" || ch === '‘' || ch === '’') { if (src[i + 1] === "'") { v += "'"; i += 2; continue; } i++; break; }
        v += ch; i++;
      }
      add('str', v); continue;
    }
    if (c === '"' || c === '“' || c === '”') {
      const parts = []; let lit = ''; i++;
      const flush = () => { if (lit) { parts.push({ lit }); lit = ''; } };
      for (;;) {
        if (i >= n) throw new ParseErr('The string is missing the terminator: ".', true);
        const ch = src[i];
        if (ch === '"' || ch === '“' || ch === '”') { if (src[i + 1] === '"') { lit += '"'; i += 2; continue; } i++; break; }
        if (ch === '`') { const e = src[i + 1]; const m = { n: '\n', t: '\t', r: '\r', 0: '', a: '', b: '', e: '' }; lit += e in m ? m[e] : e; i += 2; continue; }
        if (ch === '$') {
          const e = src[i + 1];
          if (e === '(') {
            let depth = 0, j = i + 1;
            while (j < n) { const q = src[j]; if (q === '(') depth++; else if (q === ')') { depth--; if (depth === 0) break; } else if (q === "'" || q === '"') { const qq = q; j++; while (j < n && src[j] !== qq) j++; } j++; }
            if (j >= n) throw new ParseErr("Missing closing ')' in subexpression.", true);
            flush(); parts.push({ sub: src.slice(i + 2, j) }); i = j + 1; continue;
          }
          if (e === '{') { const j = src.indexOf('}', i); flush(); parts.push({ v: src.slice(i + 2, j) }); i = j + 1; continue; }
          const m = /^\$([A-Za-z_][A-Za-z0-9_]*(?::[A-Za-z_][A-Za-z0-9_]*)?|\?)/.exec(src.slice(i, i + 120));
          if (m) { flush(); parts.push({ v: m[1] }); i += m[0].length; continue; }
        }
        lit += ch; i++;
      }
      flush();
      const simple = parts.every(p => 'lit' in p);
      add('str', simple ? parts.map(p => p.lit).join('') : null, simple ? null : { parts }); continue;
    }
    if (c === '$') {
      if (d === '(') { add('$('); i += 2; continue; }
      if (d === '{') { const j = src.indexOf('}', i); add('var', src.slice(i + 2, j)); i = j + 1; continue; }
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*(?::[A-Za-z_][A-Za-z0-9_]*)?|\?|\$|\^)/.exec(src.slice(i, i + 120));
      if (m) { add('var', m[1]); i += m[0].length; continue; }
    }
    if (c === '@') {
      if (d === '(') { add('@('); i += 2; continue; }
      if (d === '{') { add('@{'); i += 2; continue; }
      const m = /^@([A-Za-z_][A-Za-z0-9_]*)/.exec(src.slice(i, i + 100));
      if (m) { add('splat', m[1]); i += m[0].length; continue; }
    }
    if (c === '2' && d === '>' && ws) { add('redir', src[i + 2] === '&' ? '2>&1' : '2>'); i += src[i + 2] === '&' ? 4 : 2; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(d) && !attached)) {
      const m = /^(0x[0-9a-fA-F]+|\d*\.?\d+(?:[eE][+-]?\d+)?)(kb|mb|gb|tb)?/i.exec(src.slice(i, i + 60));
      if (m && !/[A-Za-z_\\:]/.test(src[i + m[0].length] || '')) {
        let v = /^0x/i.test(m[1]) ? parseInt(m[1], 16) : parseFloat(m[1]);
        if (m[2]) v *= UNITS[m[2].toLowerCase()];
        add('num', v); i += m[0].length; continue;
      }
    }
    if (c === '-' || c === '–' || c === '—') {
      if (d === '-') { add('op', '--'); i += 2; continue; }
      if (d === '=') { add('assign', '-='); i += 2; continue; }
      if (/[A-Za-z]/.test(d)) { const m = /^.([A-Za-z_][A-Za-z0-9_]*)(:?)/.exec(src.slice(i, i + 80)); add('param', m[1], { colon: !!m[2] }); i += m[0].length; continue; }
      if (/[0-9.]/.test(d) && !valPrev) {
        const m = /^-(\d*\.?\d+(?:[eE][+-]?\d+)?)(kb|mb|gb|tb)?/i.exec(src.slice(i, i + 60));
        if (m) { let v = -parseFloat(m[1]); if (m[2]) v *= UNITS[m[2].toLowerCase()]; add('num', v); i += m[0].length; continue; }
      }
      add('op', '-'); i++; continue;
    }
    if (c === '+') { if (d === '+') { add('op', '++'); i += 2; continue; } if (d === '=') { add('assign', '+='); i += 2; continue; } add('op', '+'); i++; continue; }
    if (c === '*' || c === '/') {
      if (d === '=') { add('assign', c + '='); i += 2; continue; }
      if (valPrev || /[\s0-9$(]/.test(d) || d === '') { add('op', c); i++; continue; }
    }
    if (c === '%') {
      if (d === '=') { add('assign', '%='); i += 2; continue; }
      if (!prev || ['|', 'nl', ';', '{', '('].includes(prev.t)) { add('word', '%'); i++; continue; }
      add('op', '%'); i++; continue;
    }
    if (c === '=') {
      if (d === '=') throw new ParseErr("'==' no es un operador de PowerShell. Para comparar usa -eq (por ejemplo: $a -eq 5).");
      add('assign', '='); i++; continue;
    }
    if (c === '!') { if (d === '=') throw new ParseErr("'!=' no es un operador de PowerShell. Para comparar usa -ne."); add('op', '!'); i++; continue; }
    if (c === '>') { if (d === '>') { add('redir', '>>'); i += 2; continue; } add('redir', '>'); i++; continue; }
    if (c === '<') throw new ParseErr("The '<' operator is reserved for future use.");
    if (c === '&') { if (d === '&') { add('andand'); i += 2; continue; } add('&'); i++; continue; }
    if (c === '|') { if (d === '|') { add('oror'); i += 2; continue; } add('|'); i++; continue; }
    if (c === '?') {
      if (d === '?') { if (src[i + 2] === '=') { add('assign', '??='); i += 3; continue; } add('op', '??'); i += 2; continue; }
      if (valPrev && /\s/.test(d)) { add('qmark'); i++; continue; }
      add('word', '?'); i++; continue;
    }
    if (c === ':') {
      if (d === ':') { add('::'); i += 2; const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i)); if (m) { st = i; add('member', m[0]); i += m[0].length; } continue; }
      add('colon'); i++; continue;
    }
    if (c === '.') {
      if (d === '.' && attached) { add('..'); i += 2; continue; }
      if (attached && /[A-Za-z_]/.test(d)) { add('.'); i++; const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i)); st = i; add('member', m[0]); i += m[0].length; continue; }
      if (d === ' ' || d === '\t') { add('word', '.'); i++; continue; }
    }
    if ('(){}[],;'.includes(c)) { add(c); i++; continue; }
    let j = i;
    while (j < n && !WORD_STOP.has(src[j])) j++;
    if (j === i) j = i + 1;
    add('word', src.slice(i, j)); i = j;
  }
  st = n; add('eof');
  return T;
}

/* ---------- Parser ---------- */
const CMP = new Set(['eq','ne','gt','ge','lt','le','like','notlike','match','notmatch','contains','notcontains','in','notin','replace','split','join','is','isnot','as']);
const isCmpOp = w => CMP.has(w) || ((w[0] === 'c' || w[0] === 'i') && CMP.has(w.slice(1)) && !['is', 'isnot', 'as', 'join'].includes(w.slice(1)));
const LOGIC = new Set(['and', 'or', 'xor']);
const END_T = new Set(['nl', ';', '|', ')', '}', 'eof', 'andand', 'oror', 'redir']);
const tokText = k => k.t === 'eof' ? 'fin de la línea' : (k.v != null ? String(k.v) : k.t);

class Parser {
  constructor(src) { this.src = src; this.T = lex(src); this.i = 0; this.noComma = 0; }
  get k() { return this.T[this.i]; }
  peek(o) { return this.T[Math.min(this.i + o, this.T.length - 1)]; }
  next() { return this.T[this.i++]; }
  isw(v) { const k = this.k; return k.t === 'word' && k.v.toLowerCase() === v; }
  isop(v) { return this.k.t === 'op' && this.k.v === v; }
  eat(t) { return this.k.t === t ? this.next() : null; }
  want(t, msg, inc) { if (this.k.t === t) return this.next(); this.err(msg || `Missing '${t}'.`, inc || this.k.t === 'eof'); }
  err(m, inc) { throw new ParseErr(m, inc); }
  nl() { while (this.k.t === 'nl') this.i++; }
  seps() { while (this.k.t === 'nl' || this.k.t === ';') this.i++; }
  program() {
    this.seps(); let params = [];
    const save = this.i;
    while (this.k.t === '[') { this.skipAttr(); this.seps(); }
    if (this.isw('param') && this.peek(1).t === '(') { this.next(); this.next(); params = this.paramList(')'); } else this.i = save;
    return { params, body: this.stmts('eof') };
  }
  stmts(end) {
    const out = [];
    for (;;) {
      this.seps();
      if (this.k.t === end || this.k.t === 'eof') break;
      out.push(this.statement());
      const t = this.k.t;
      if (t !== 'nl' && t !== ';' && t !== end && t !== 'eof') this.err(`Unexpected token '${tokText(this.k)}' in expression or statement.`);
    }
    return out;
  }
  block() { this.nl(); this.want('{', "Missing statement block: se esperaba '{'."); const s = this.stmts('}'); this.want('}', "Missing closing '}' in statement block or type definition.", true); return s; }
  statement() {
    const k = this.k;
    if (k.t === 'word') {
      const w = k.v.toLowerCase();
      switch (w) {
        case 'if': return this.ifS();
        case 'foreach': if (this.peek(1).t === '(') return this.foreachS(); break;
        case 'for': if (this.peek(1).t === '(') return this.forS(); break;
        case 'while': return this.whileS();
        case 'do': return this.doS();
        case 'switch': return this.switchS();
        case 'function': case 'filter': return this.funcS();
        case 'try': return this.tryS();
        case 'return': case 'throw': case 'exit': { this.next(); const e = END_T.has(this.k.t) ? null : this.chain(); return { t: w, e }; }
        case 'break': case 'continue': this.next(); return { t: w };
        case 'param': this.err('param() solo puede ir al principio de un script, una función o un bloque de script.');
      }
    }
    return this.chain();
  }
  cond(kw) { this.nl(); this.want('(', `Missing '(' after '${kw}'.`); this.nl(); const c = this.chain(); this.nl(); this.want(')', `Missing closing ')' after expression in '${kw}' statement.`); return c; }
  ifS() {
    this.next(); const clauses = [{ c: this.cond('if'), b: this.block() }]; let els = null;
    for (;;) {
      const save = this.i; this.nl();
      if (this.isw('elseif')) { this.next(); clauses.push({ c: this.cond('elseif'), b: this.block() }); continue; }
      if (this.isw('else')) { this.next(); els = this.block(); break; }
      this.i = save; break;
    }
    return { t: 'if', clauses, els };
  }
  foreachS() {
    this.next(); this.want('('); this.nl();
    const v = this.want('var', 'Missing variable name after foreach.'); this.nl();
    if (!this.isw('in')) this.err("Missing 'in' after variable in foreach loop.");
    this.next(); this.nl(); const coll = this.chain(); this.nl();
    this.want(')', "Missing closing ')' in foreach loop."); return { t: 'foreach', v: v.v, coll, b: this.block() };
  }
  forS() {
    this.next(); this.want('(');
    const part = end => { this.nl(); if (this.k.t === end) return null; const e = this.chain(); this.nl(); return e; };
    const init = part(';'); this.want(';', "Missing ';' in for loop."); const cond = part(';'); this.want(';', "Missing ';' in for loop.");
    const iter = part(')'); this.want(')', "Missing closing ')' in for loop."); return { t: 'for', init, cond, iter, b: this.block() };
  }
  whileS() { this.next(); return { t: 'while', c: this.cond('while'), b: this.block() }; }
  doS() {
    this.next(); const b = this.block(); this.nl();
    const until = this.isw('until'); if (!until && !this.isw('while')) this.err('Missing while or until in do loop.', this.k.t === 'eof');
    this.next(); return { t: 'do', b, c: this.cond(until ? 'until' : 'while'), until };
  }
  switchS() {
    this.next(); const opts = {};
    while (this.k.t === 'param') opts[this.next().v.toLowerCase()] = true;
    const v = this.cond('switch'); this.nl(); this.want('{', "Missing '{' in switch statement.");
    const cases = []; let def = null;
    for (;;) {
      this.seps();
      if (this.eat('}')) break;
      if (this.k.t === 'eof') this.err("Missing closing '}' in switch statement.", true);
      if (this.isw('default')) { this.next(); def = this.block(); continue; }
      let c;
      if (this.k.t === 'word') c = { t: 'str', v: this.next().v };
      else { this.noComma++; c = this.postfix(); this.noComma--; }
      cases.push({ c, b: this.block() });
    }
    return { t: 'switch', v, cases, def, opts };
  }
  funcS() {
    const filter = this.next().v.toLowerCase() === 'filter';
    const nameT = this.next(); if (nameT.t !== 'word') this.err('Missing function name.');
    let params = []; this.nl();
    if (this.k.t === '(') { this.next(); params = this.paramList(')'); }
    this.nl(); const start = this.k.pos; this.want('{', 'Missing function body in function declaration.');
    const fb = this.fbody(params);
    return { t: 'func', name: nameT.v, filter, ...fb, src: this.src.slice(start, this.T[this.i - 1].pos + 1) };
  }
  fbody(params) {
    this.seps(); let attrs = '';
    while (this.k.t === '[') { attrs += this.skipAttr(); this.seps(); }
    if (this.isw('param')) { this.next(); this.nl(); this.want('('); params = this.paramList(')'); }
    this.seps();
    const cmdlet = /cmdletbinding/i.test(attrs);
    if (['begin', 'process', 'end'].some(w => this.isw(w)) && this.peek(1).t === '{') {
      const named = {};
      for (;;) {
        this.seps();
        if (this.eat('}')) break;
        if (this.k.t === 'eof') this.err("Missing closing '}' in function body.", true);
        const w = this.k.t === 'word' ? this.k.v.toLowerCase() : '';
        if (!['begin', 'process', 'end'].includes(w)) this.err(`Unexpected token '${tokText(this.k)}': se esperaba begin, process o end.`);
        this.next(); named[w] = this.block();
      }
      return { params, named, cmdlet };
    }
    const body = this.stmts('}'); this.want('}', "Missing closing '}' in statement block or type definition.", true);
    return { params, body, cmdlet };
  }
  paramList(end) {
    const ps = [];
    for (;;) {
      this.seps();
      if (this.eat(end)) break;
      if (this.k.t === 'eof') this.err("Missing ')' in function parameter list.", true);
      const p = { name: '', type: null, def: null, mandatory: false, vfp: false, set: null };
      while (this.k.t === '[') {
        const inner = this.skipAttr().slice(1, -1).trim(); this.seps();
        if (/^parameter\s*\(/i.test(inner)) { p.mandatory = /mandatory/i.test(inner) && !/mandatory\s*=\s*\$false/i.test(inner); p.vfp = /valuefrompipeline(?!bypropertyname)/i.test(inner); }
        else if (/^validateset\s*\(/i.test(inner)) p.set = [...inner.matchAll(/["']([^"']*)["']/g)].map(m => m[1]);
        else if (/^[A-Za-z][\w.]*(\[\])?$/.test(inner)) p.type = inner.toLowerCase();
      }
      p.name = this.want('var', 'Se esperaba un nombre de parámetro ($Nombre).').v; this.nl();
      if (this.k.t === 'assign' && this.k.v === '=') { this.next(); this.noComma++; p.def = this.expr(); this.noComma--; }
      ps.push(p); this.nl(); this.eat(',');
    }
    return ps;
  }
  skipAttr() {
    const start = this.k.pos; let depth = 0;
    do { const t = this.next(); if (t.t === '[') depth++; else if (t.t === ']') depth--; else if (t.t === 'eof') this.err("Missing ']'.", true); } while (depth > 0);
    return this.src.slice(start, this.T[this.i - 1].pos + 1);
  }
  tryS() {
    this.next(); const b = this.block(); const catches = []; let fin = null;
    for (;;) {
      const save = this.i; this.nl();
      if (this.isw('catch')) {
        this.next(); this.nl(); const types = [];
        while (this.k.t === '[') { types.push(this.skipAttr().slice(1, -1).trim()); this.nl(); if (this.eat(',')) this.nl(); }
        catches.push({ types, b: this.block() }); continue;
      }
      if (this.isw('finally')) { this.next(); fin = this.block(); break; }
      this.i = save; break;
    }
    if (!catches.length && !fin) this.err('The Try statement is missing its Catch or Finally block.', this.k.t === 'eof' || this.k.t === 'nl');
    return { t: 'try', b, catches, fin };
  }
  chain() {
    let l = this.assignOrPipe();
    while (this.k.t === 'andand' || this.k.t === 'oror') { const op = this.next().t; this.nl(); l = { t: 'chain', op, l, r: this.assignOrPipe() }; }
    return l;
  }
  assignOrPipe() {
    const save = this.i; let type = null;
    if (this.k.t === '[') { try { const tn = this.typeName(); if (this.k.t === 'var') type = tn; else this.i = save; } catch (e) { this.i = save; } }
    if (this.k.t === 'var') {
      const s2 = this.i; let target;
      try { target = this.postfix(true); } catch (e) { target = null; }
      if (target && this.k.t === 'assign') { const op = this.next().v; this.nl(); return { t: 'assign', target, op, value: this.chain(), type }; }
      if (target && this.k.t === 'op' && (this.k.v === '++' || this.k.v === '--')) { const op = this.next().v; if (END_T.has(this.k.t)) return { t: 'incdec', target, op }; }
      this.i = s2;
    }
    if (type) this.i = save;
    return this.pipeline();
  }
  pipeline() {
    const stages = [];
    for (;;) {
      stages.push(this.stage(stages.length === 0));
      if (this.k.t === '|') { this.next(); this.nl(); if (END_T.has(this.k.t)) this.err('An empty pipe element is not allowed.', this.k.t === 'eof'); continue; }
      break;
    }
    let redir = null;
    if (this.k.t === 'redir') { const op = this.next().v; redir = { op, tgt: op === '2>&1' ? null : this.argAtom() }; }
    return { t: 'pipe', stages, redir };
  }
  stage(first) {
    if (this.k.t === '&' || this.k.t === 'word') return this.command();
    if (!first) this.err('Expressions are only allowed as the first element of a pipeline.');
    return { t: 'expr', e: this.expr() };
  }
  command() {
    let name, dot = false;
    if (this.eat('&')) name = this.argAtom();
    else { const w = this.next(); if (w.v === '.' ) { dot = true; name = this.argAtom(); } else name = { t: 'str', v: w.v }; }
    const args = [];
    while (!END_T.has(this.k.t)) {
      const k = this.k;
      if (k.t === 'param') { this.next(); const a = { p: k.v }; if (k.colon) a.v = this.argAtom(); args.push(a); continue; }
      if (k.t === 'splat') { this.next(); args.push({ splat: k.v }); continue; }
      args.push({ v: this.argValue() });
    }
    return { t: 'cmd', name, args, dot };
  }
  argValue() { const items = [this.argAtom()]; while (this.k.t === ',') { this.next(); this.nl(); items.push(this.argAtom()); } return items.length === 1 ? items[0] : { t: 'arr', items }; }
  argAtom() {
    const k = this.k; let node;
    if (k.t === 'word' || k.t === 'op' || k.t === 'assign' || k.t === 'colon' || k.t === 'qmark' || k.t === '..') { this.next(); node = { t: 'str', v: k.t === 'colon' ? ':' : k.t === 'qmark' ? '?' : k.t === '..' ? '..' : k.v, bare: true }; }
    else { this.noComma++; try { node = this.postfix(); } finally { this.noComma--; } }
    while (!this.k.ws && ['word', 'var', 'str', 'num'].includes(this.k.t)) {
      let part;
      if (this.k.t === 'word') part = { t: 'str', v: this.next().v };
      else { this.noComma++; try { part = this.postfix(); } finally { this.noComma--; } }
      node = { t: 'concat', parts: [node, part] };
    }
    return node;
  }
  expr() { return this.ternary(); }
  ternary() {
    const c = this.nullco();
    if (this.k.t === 'qmark') {
      this.next(); this.nl(); const a = this.ternary(); this.nl();
      if (this.k.t !== 'colon') this.err("Missing ':' in ternary expression.", this.k.t === 'eof');
      this.next(); this.nl(); return { t: 'tern', c, a, b: this.ternary() };
    }
    return c;
  }
  nullco() { let l = this.logical(); while (this.isop('??')) { this.next(); this.nl(); l = { t: 'bin', op: '??', l, r: this.logical() }; } return l; }
  logical() { let l = this.comparison(); while (this.k.t === 'param' && LOGIC.has(this.k.v.toLowerCase())) { const op = this.next().v.toLowerCase(); this.nl(); l = { t: 'bin', op, l, r: this.comparison() }; } return l; }
  comparison() { let l = this.additive(); while (this.k.t === 'param' && isCmpOp(this.k.v.toLowerCase())) { const op = this.next().v.toLowerCase(); this.nl(); l = { t: 'bin', op, l, r: this.additive() }; } return l; }
  additive() { let l = this.mult(); while (this.k.t === 'op' && (this.k.v === '+' || this.k.v === '-')) { const op = this.next().v; this.nl(); l = { t: 'bin', op, l, r: this.mult() }; } return l; }
  mult() { let l = this.fmt(); while (this.k.t === 'op' && ['*', '/', '%'].includes(this.k.v)) { const op = this.next().v; this.nl(); l = { t: 'bin', op, l, r: this.fmt() }; } return l; }
  fmt() { let l = this.range(); while (this.k.t === 'param' && this.k.v.toLowerCase() === 'f') { this.next(); this.nl(); l = { t: 'bin', op: 'f', l, r: this.range() }; } return l; }
  range() { const l = this.unary(); if (this.k.t === '..') { this.next(); return { t: 'range', l, r: this.unary() }; } return l; }
  unary() {
    const k = this.k;
    if (k.t === 'op' && (k.v === '!' || k.v === '-' || k.v === '+')) { this.next(); return { t: 'un', op: k.v, e: this.unary() }; }
    if (k.t === 'param') {
      const w = k.v.toLowerCase();
      if (w === 'not') { this.next(); return { t: 'un', op: '!', e: this.unary() }; }
      if (w === 'join' || w === 'split') { this.next(); return { t: 'un', op: w, e: this.unary() }; }
    }
    if (k.t === 'op' && (k.v === '++' || k.v === '--')) { this.next(); return { t: 'incdec', target: this.postfix(true), op: k.v, pre: true }; }
    return this.comma();
  }
  comma() {
    const first = this.postfix();
    if (this.noComma || this.k.t !== ',') return first;
    const items = [first];
    while (this.k.t === ',') { this.next(); this.nl(); items.push(this.postfix()); }
    return { t: 'arr', items };
  }
  postfix(noIncDec) {
    let e = this.primary();
    for (;;) {
      const k = this.k;
      if (k.t === '.') { this.next(); const m = this.want('member').v; if (this.k.t === '(' && !this.k.ws) { this.next(); e = { t: 'call', o: e, m, args: this.callArgs() }; } else e = { t: 'mem', o: e, m }; continue; }
      if (k.t === '::') { this.next(); const m = this.want('member', 'Missing member name after ::.').v; if (this.k.t === '(' && !this.k.ws) { this.next(); e = { t: 'scall', o: e, m, args: this.callArgs() }; } else e = { t: 'smem', o: e, m }; continue; }
      if (k.t === '[' && !k.ws) { this.next(); const sv = this.noComma; this.noComma = 0; this.nl(); const ix = this.expr(); this.noComma = sv; this.nl(); this.want(']', "Missing ']' after array index expression."); e = { t: 'idx', o: e, ix }; continue; }
      break;
    }
    if (!noIncDec && this.k.t === 'op' && (this.k.v === '++' || this.k.v === '--') && !this.k.ws && ['var', 'mem', 'idx'].includes(e.t)) e = { t: 'incdec', target: e, op: this.next().v, pre: false };
    return e;
  }
  callArgs() {
    const args = []; const sv = this.noComma; this.noComma = 1; this.nl();
    if (!this.eat(')')) for (;;) { this.nl(); args.push(this.expr()); this.nl(); if (this.eat(',')) continue; this.want(')', "Missing ')' in method call."); break; }
    this.noComma = sv; return args;
  }
  typeName() {
    this.want('['); let name = '', depth = 0;
    for (;;) {
      const t = this.k;
      if (t.t === 'eof') this.err("Missing ']'.", true);
      if (t.t === ']' && depth === 0) break;
      if (t.t === '[') depth++; else if (t.t === ']') depth--;
      name += (t.t === 'word' || t.t === 'member') ? t.v : t.t; this.next();
    }
    this.next(); return name.trim();
  }
  primary() {
    const k = this.k;
    switch (k.t) {
      case 'num': this.next(); return { t: 'num', v: k.v };
      case 'str': this.next(); return k.parts ? { t: 'xstr', parts: k.parts } : { t: 'str', v: k.v };
      case 'var': this.next(); return { t: 'var', n: k.v };
      case '(': {
        this.next(); const sv = this.noComma; this.noComma = 0; this.nl();
        if (this.k.t === ')') this.err("An expression was expected after '('.");
        const e = this.chain(); this.nl(); this.want(')', "Missing closing ')' in expression.", true); this.noComma = sv; return { t: 'paren', e };
      }
      case '$(': case '@(': {
        this.next(); const sv = this.noComma; this.noComma = 0; const body = this.stmts(')');
        this.want(')', "Missing closing ')' in subexpression.", true); this.noComma = sv; return { t: k.t === '$(' ? 'sub' : 'arrsub', body };
      }
      case '@{': return this.hash();
      case '{': return this.sblock();
      case '[': {
        const name = this.typeName();
        if (this.k.t === '::') return { t: 'type', name };
        if (['num', 'str', 'var', '(', '$(', '@(', '@{', '['].includes(this.k.t)) return { t: 'cast', type: name, e: this.postfix() };
        return { t: 'type', name };
      }
      case 'word': this.next(); return { t: 'str', v: k.v, bare: true };
    }
    this.err(`Unexpected token '${tokText(k)}' in expression or statement.`, k.t === 'eof');
  }
  hash() {
    this.next(); const sv = this.noComma; this.noComma = 0; const entries = [];
    for (;;) {
      this.seps();
      if (this.eat('}')) break;
      if (this.k.t === 'eof') this.err("Missing closing '}' in hash literal.", true);
      const kt = this.next(); let key;
      if (kt.t === 'word' || kt.t === 'num' || kt.t === 'member') key = { t: 'str', v: String(kt.v) };
      else if (kt.t === 'str') key = kt.parts ? { t: 'xstr', parts: kt.parts } : { t: 'str', v: kt.v };
      else this.err("Missing key before '=' in hash literal.");
      this.nl();
      if (!(this.k.t === 'assign' && this.k.v === '=')) this.err("Missing '=' operator after key in hash literal.", this.k.t === 'eof');
      this.next(); this.nl(); entries.push([key, this.statement()]);
    }
    this.noComma = sv; return { t: 'hash', entries };
  }
  sblock() {
    const start = this.k.pos; this.next(); const sv = this.noComma; this.noComma = 0; this.seps();
    let params = [];
    if (this.isw('param') && this.peek(1).t === '(') { this.next(); this.next(); params = this.paramList(')'); }
    const body = this.stmts('}'); this.want('}', "Missing closing '}' in statement block or type definition.", true);
    this.noComma = sv;
    return { t: 'sb', params, body, src: this.src.slice(start + 1, this.T[this.i - 1].pos) };
  }
}
const parseCache = new Map();
function parse(src) {
  if (parseCache.has(src)) return parseCache.get(src);
  const r = new Parser(src).program();
  if (parseCache.size > 400) parseCache.clear();
  parseCache.set(src, r); return r;
}
/* ---------- Valores, tipos y conversiones ---------- */
let S = null; // estado de la sesión
const AUTO = {};
const NOPE = Symbol('nope');
const PBE = 'System.Management.Automation.ParameterBindingException';
class HT {
  constructor() { this.m = new Map(); this.ordered = false; }
  get(k) { const e = this.m.get(String(k).toLowerCase()); return e ? e.v : undefined; }
  set(k, v) { const l = String(k).toLowerCase(); const e = this.m.get(l); if (e) e.v = v; else this.m.set(l, { k: String(k), v }); }
  has(k) { return this.m.has(String(k).toLowerCase()); }
  del(k) { this.m.delete(String(k).toLowerCase()); }
  entries() { return [...this.m.values()].map(e => [e.k, e.v]); }
  get size() { return this.m.size; }
}
class SB { constructor(node, sc) { this.node = node; this.sc = sc; } }
class TypeLit { constructor(name) { this.name = name; } }
class Scope { constructor(parent) { this.parent = parent; this.v = new Map(); } }
function def(o, k, v) { Object.defineProperty(o, k, { value: v, writable: true, configurable: true, enumerable: false }); }
function mk(type, props, view, extra) { const o = Object.assign({}, props); def(o, '__t', type); if (view) def(o, '__v', view); if (extra) for (const k in extra) def(o, k, extra[k]); return o; }
function pso(props, type) { const o = mk(type || 'System.Management.Automation.PSCustomObject', props); def(o, '__pc', true); return o; }
const META = ['__t', '__v', '__s', '__pc', '__dir', '__grp', '__m', '__lv', '__get', '__ts', '__err'];
function withProp(o, k, v) {
  if (o === null || typeof o !== 'object' || Array.isArray(o) || o instanceof HT || o instanceof Date) return o;
  const c = Object.assign({}, o); for (const m of META) if (o[m] !== undefined) def(c, m, o[m]);
  c[k] = v; if (Array.isArray(o.__v)) def(c, '__v', [...o.__v, { h: k, p: k }]); return c;
}

/* números y fechas */
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DOW_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const p2 = n => String(n).padStart(2, '0');
function numInv(n) { if (!isFinite(n)) return isNaN(n) ? 'NaN' : (n > 0 ? 'Infinity' : '-Infinity'); if (Number.isInteger(n)) return Math.abs(n) < 1e21 ? n.toFixed(0) : String(n); return String(parseFloat(n.toPrecision(15))).replace('e', 'E'); }
function numDisp(n) { return numInv(n).replace('.', ','); }
function groupNum(n, d) { const s = Math.abs(n).toFixed(d); const [i, f] = s.split('.'); return (n < 0 && +s !== 0 ? '-' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (f ? ',' + f : ''); }
function fixed(n, d) { return n.toFixed(d).replace('.', ','); }
const STD_DATE = { d: 'dd/MM/yyyy', D: "dddd, d' de 'MMMM' de 'yyyy", t: 'H:mm', T: 'H:mm:ss', g: 'dd/MM/yyyy H:mm', G: 'dd/MM/yyyy H:mm:ss', f: "dddd, d' de 'MMMM' de 'yyyy H:mm", F: "dddd, d' de 'MMMM' de 'yyyy H:mm:ss", s: "yyyy-MM-dd'T'HH:mm:ss", u: "yyyy-MM-dd HH:mm:ss'Z'", o: "yyyy-MM-dd'T'HH:mm:ss.fffffff", M: "d' de 'MMMM", Y: "MMMM' de 'yyyy" };
function dateFmt(d, f) {
  if (f.length === 1 && STD_DATE[f]) f = STD_DATE[f];
  return f.replace(/'([^']*)'|yyyy|yy|MMMM|MMM|MM|M|dddd|ddd|dd|d|HH|H|hh|h|mm|m|ss|s|fffffff|fff|ff|tt|zzz|K/g, (m, lit) => {
    if (lit !== undefined) return lit;
    switch (m) {
      case 'yyyy': return d.getFullYear(); case 'yy': return p2(d.getFullYear() % 100);
      case 'MMMM': return MESES[d.getMonth()]; case 'MMM': return MESES[d.getMonth()].slice(0, 3); case 'MM': return p2(d.getMonth() + 1); case 'M': return d.getMonth() + 1;
      case 'dddd': return DIAS[d.getDay()]; case 'ddd': return DIAS[d.getDay()].slice(0, 3); case 'dd': return p2(d.getDate()); case 'd': return d.getDate();
      case 'HH': return p2(d.getHours()); case 'H': return d.getHours(); case 'hh': return p2(d.getHours() % 12 || 12); case 'h': return d.getHours() % 12 || 12;
      case 'mm': return p2(d.getMinutes()); case 'm': return d.getMinutes(); case 'ss': return p2(d.getSeconds()); case 's': return d.getSeconds();
      case 'fffffff': return String(d.getMilliseconds()).padStart(3, '0') + '0000'; case 'fff': return String(d.getMilliseconds()).padStart(3, '0'); case 'ff': return String(d.getMilliseconds()).padStart(3, '0').slice(0, 2);
      case 'tt': return d.getHours() < 12 ? 'a. m.' : 'p. m.';
      case 'zzz': case 'K': { const o = -d.getTimezoneOffset(); return (o >= 0 ? '+' : '-') + p2(Math.floor(Math.abs(o) / 60)) + ':' + p2(Math.abs(o) % 60); }
    }
  });
}
function timespan(ms) {
  const neg = ms < 0, a = Math.abs(ms), sg = neg ? -1 : 1;
  const D = Math.floor(a / 864e5), H = Math.floor(a / 36e5) % 24, Mi = Math.floor(a / 6e4) % 60, Se = Math.floor(a / 1e3) % 60, Ms = Math.floor(a % 1000);
  return mk('System.TimeSpan', { Days: sg * D, Hours: sg * H, Minutes: sg * Mi, Seconds: sg * Se, Milliseconds: sg * Ms, Ticks: Math.round(ms * 1e4), TotalDays: ms / 864e5, TotalHours: ms / 36e5, TotalMinutes: ms / 6e4, TotalSeconds: ms / 1e3, TotalMilliseconds: ms }, 'list',
    { __ts: ms, __s: () => (neg ? '-' : '') + (D ? D + '.' : '') + p2(H) + ':' + p2(Mi) + ':' + p2(Se) + (Ms ? '.' + String(Ms).padStart(3, '0') + '0000' : '') });
}
function tsMs(b) { if (b && b.__ts !== undefined) return b.__ts; return toNum(b) / 1e4; }

/* tipos */
const TYPE_ALIASES = { int: 'System.Int32', int32: 'System.Int32', long: 'System.Int64', int64: 'System.Int64', byte: 'System.Byte', double: 'System.Double', float: 'System.Single', single: 'System.Single', decimal: 'System.Decimal', string: 'System.String', bool: 'System.Boolean', boolean: 'System.Boolean', char: 'System.Char', datetime: 'System.DateTime', timespan: 'System.TimeSpan', array: 'System.Array', object: 'System.Object', hashtable: 'System.Collections.Hashtable', ordered: 'System.Collections.Specialized.OrderedDictionary', pscustomobject: 'System.Management.Automation.PSCustomObject', psobject: 'System.Management.Automation.PSObject', scriptblock: 'System.Management.Automation.ScriptBlock', switch: 'System.Management.Automation.SwitchParameter', math: 'System.Math', guid: 'System.Guid', regex: 'System.Text.RegularExpressions.Regex', version: 'System.Version', void: 'System.Void', environment: 'System.Environment', convert: 'System.Convert', 'io.path': 'System.IO.Path', 'io.file': 'System.IO.File', 'collections.arraylist': 'System.Collections.ArrayList', arraylist: 'System.Collections.ArrayList', 'diagnostics.process': 'System.Diagnostics.Process', 'serviceprocess.servicecontroller': 'System.ServiceProcess.ServiceController', exception: 'System.Exception' };
function fullType(name) {
  const l = String(name).toLowerCase().replace(/\s+/g, '');
  if (l.endsWith('[]')) return fullType(l.slice(0, -2)) + '[]';
  if (/^(system\.)?collections\.generic\.list\[/.test(l)) return 'System.Collections.Generic.List`1';
  return TYPE_ALIASES[l] || TYPE_ALIASES[l.replace(/^system\./, '')] || (/^(system|microsoft)\./.test(l) ? name : null);
}
function knownType(name) { const f = fullType(name); if (!f) throw new PSErr(`Unable to find type [${name}].`, 'System.Management.Automation.RuntimeException', '', 'InvalidOperation'); return f; }
const shortType = f => String(f).split('.').pop();
function typeName(v) {
  if (v === null || v === undefined) return null;
  switch (typeof v) { case 'string': return 'System.String'; case 'boolean': return 'System.Boolean'; case 'number': return Number.isInteger(v) && Math.abs(v) <= 2147483647 ? 'System.Int32' : Number.isInteger(v) ? 'System.Int64' : 'System.Double'; }
  if (v instanceof Date) return 'System.DateTime';
  if (Array.isArray(v)) return v.__al === 'list' ? 'System.Collections.Generic.List`1' : v.__al ? 'System.Collections.ArrayList' : 'System.Object[]';
  if (v instanceof HT) return v.ordered ? 'System.Collections.Specialized.OrderedDictionary' : 'System.Collections.Hashtable';
  if (v instanceof SB) return 'System.Management.Automation.ScriptBlock';
  if (v instanceof TypeLit) return 'System.RuntimeType';
  return v.__t || 'System.Object';
}
const BASES = { 'System.String': 'System.Object', 'System.Object[]': 'System.Array', 'System.Collections.Hashtable': 'System.Object', 'System.Management.Automation.PSCustomObject': 'System.Object', 'System.Diagnostics.Process': 'System.ComponentModel.Component', 'System.ServiceProcess.ServiceController': 'System.ComponentModel.Component', 'System.IO.FileInfo': 'System.IO.FileSystemInfo', 'System.IO.DirectoryInfo': 'System.IO.FileSystemInfo', 'System.Management.Automation.ScriptBlock': 'System.Object', 'System.Collections.ArrayList': 'System.Object' };
function typeInfo(full) {
  const base = BASES[full] || (/Int|Double|Boolean|DateTime|TimeSpan|Char|Decimal|Single|Byte/.test(full) ? 'System.ValueType' : 'System.Object');
  return mk('System.RuntimeType', { IsPublic: true, IsSerial: true, Name: shortType(full), BaseType: base }, null, { __get: l => l === 'fullname' ? full : l === 'namespace' ? full.split('.').slice(0, -1).join('.') : undefined, __s: () => full });
}
function isType(v, tn) {
  const f = (fullType(tn) || tn).toLowerCase(), t = (typeName(v) || '').toLowerCase();
  if (v === null || v === undefined) return false;
  if (f === 'system.object' || f === 'system.management.automation.psobject') return true;
  if (f === t) return true;
  if (f === 'system.array' || f.endsWith('[]')) return Array.isArray(v);
  if (f === 'system.valuetype') return ['number', 'boolean'].includes(typeof v) || v instanceof Date;
  if (f === 'system.double') return typeof v === 'number' && !Number.isInteger(v);
  if (f === 'system.int64' || f === 'system.decimal') return false;
  if (f === 'system.collections.hashtable' || f === 'system.collections.idictionary') return v instanceof HT;
  return false;
}

/* conversiones */
function toStr(v) {
  if (v === null || v === undefined) return '';
  switch (typeof v) { case 'string': return v; case 'boolean': return v ? 'True' : 'False'; case 'number': return numInv(v); }
  if (v instanceof Date) return dateFmt(v, 'MM/dd/yyyy HH:mm:ss');
  if (Array.isArray(v)) return v.map(toStr).join(' ');
  if (v instanceof HT) return 'System.Collections.Hashtable';
  if (v instanceof SB) return v.node.src;
  if (v instanceof TypeLit) return fullType(v.name) || v.name;
  if (v.__s) return v.__s(v);
  if (v.__pc) return '@{' + Object.keys(v).map(k => k + '=' + toStr(v[k])).join('; ') + '}';
  return v.__t || 'System.Object';
}
const cnvErr = (v, t, why) => new PSErr(`Cannot convert value "${toStr(v)}" to type "${t}". Error: "${why || `The input string '${toStr(v)}' was not in a correct format.`}"`, 'System.Management.Automation.RuntimeException', '', 'InvalidArgument');
function tryNum(s) {
  s = String(s).trim(); if (s === '') return 0;
  let m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(kb|mb|gb|tb)?$/i.exec(s);
  if (m) return parseFloat(m[1]) * (m[2] ? UNITS[m[2].toLowerCase()] : 1);
  m = /^0x([0-9a-f]+)$/i.exec(s); if (m) return parseInt(m[1], 16);
  return null;
}
function toNum(v, t) {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || v === undefined) return 0;
  if (typeof v === 'string') { const n = tryNum(v); if (n === null) throw cnvErr(v, fullType(t || 'int') || 'System.Int32'); return n; }
  if (Array.isArray(v)) { if (v.length === 1) return toNum(v[0], t); throw new PSErr(`Cannot convert the "System.Object[]" value of type "System.Object[]" to type "${fullType(t || 'int')}".`, 'System.Management.Automation.RuntimeException', '', 'InvalidArgument'); }
  if (v instanceof Date) return v.getTime();
  if (v.__ts !== undefined) return v.__ts;
  throw new PSErr(`Cannot convert the "${toStr(v)}" value of type "${typeName(v)}" to type "${fullType(t || 'int')}".`, 'System.Management.Automation.RuntimeException', '', 'InvalidArgument');
}
function toBool(v) {
  if (v === null || v === undefined) return false;
  switch (typeof v) { case 'boolean': return v; case 'number': return v !== 0; case 'string': return v.length > 0; }
  if (Array.isArray(v)) return v.length === 0 ? false : v.length === 1 ? toBool(v[0]) : true;
  return true;
}
function bankRound(n) { const f = Math.floor(n), r = n - f; if (Math.abs(r - 0.5) < 1e-9) return f % 2 === 0 ? f : f + 1; return r > 0.5 ? f + 1 : f; }
function toDate(v, culture) {
  if (v instanceof Date) return v;
  if (typeof v === 'number') return new Date(v);
  const s = toStr(v).trim(); let m;
  const now = new Date();
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s))) return new Date(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s))) { const a = +m[1], b = +m[2]; const [mo, da] = culture ? [b, a] : [a, b]; return new Date(+m[3], mo - 1, da, +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)); }
  if ((m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(s)) && (m[2] || m[3])) { let h = +m[1]; if (m[3] && /pm/i.test(m[3]) && h < 12) h += 12; if (m[3] && /am/i.test(m[3]) && h === 12) h = 0; return new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, +(m[2] || 0)); }
  throw cnvErr(v, 'System.DateTime', `String '${s}' was not recognized as a valid DateTime.`);
}
function cast(v, type) {
  const raw = String(type).toLowerCase().replace(/\s+/g, '');
  const t = raw.replace(/^system\./, '');
  if (/^(collections\.generic\.list\[|collections\.arraylist$|arraylist$)/.test(t)) { const a = v === null ? [] : Array.isArray(v) ? v.slice() : [v]; def(a, '__al', t.includes('generic') ? 'list' : 'al'); return a; }
  if (t.endsWith('[]')) { const base = t.slice(0, -2); const a = v === null ? [] : Array.isArray(v) ? v : [v]; return base === 'object' ? a.slice() : a.map(x => cast(x, base)); }
  switch (t) {
    case 'int': case 'int32': case 'long': case 'int64': case 'byte': case 'int16': case 'uint32': case 'uint64': return bankRound(toNum(v, t));
    case 'double': case 'float': case 'single': case 'decimal': return toNum(v, t);
    case 'string': return v === null ? '' : toStr(v);
    case 'bool': case 'boolean': case 'switch': return toBool(v);
    case 'char': { if (typeof v === 'number') return String.fromCharCode(v); const s = toStr(v); if (s.length !== 1) throw cnvErr(v, 'System.Char', 'String must be exactly one character long.'); return s; }
    case 'datetime': return toDate(v);
    case 'timespan': return v && v.__ts !== undefined ? v : timespan(toNum(v) / 1e4);
    case 'array': case 'object[]': return v === null ? [] : Array.isArray(v) ? v : [v];
    case 'object': case 'psobject': if (!(v instanceof HT) || t === 'object') return v;
    // falls through
    case 'pscustomobject': case 'management.automation.pscustomobject': { if (!(v instanceof HT)) return v; const o = {}; for (const [k, x] of v.entries()) o[k] = x; return pso(o); }
    case 'hashtable': case 'collections.hashtable': if (v instanceof HT) return v; throw cnvErr(v, 'System.Collections.Hashtable', 'Only hashtables can be converted.');
    case 'ordered': if (v instanceof HT) { v.ordered = true; return v; } throw new PSErr('The ordered attribute can be specified only on a hash literal node.', 'System.Management.Automation.ParseException');
    case 'void': return undefined;
    case 'regex': case 'text.regularexpressions.regex': return toStr(v);
    case 'version': return toStr(v);
    case 'guid': return toStr(v);
  }
  knownType(type);
  return v;
}

/* variables */
const RO = new Set(['true', 'false', 'null', 'home', 'pshome', 'psversiontable', 'host', 'pid', 'error', '?', 'iswindows', 'islinux', 'ismacos']);
function splitScope(raw) { const n = raw.toLowerCase(); const ci = n.indexOf(':'); return ci > 0 ? [n.slice(0, ci), n.slice(ci + 1), raw.slice(ci + 1)] : ['', n, raw]; }
function getVar(sc, raw) {
  let [pre, name] = splitScope(raw);
  if (pre === 'env') { if (S.remote && name === 'computername') return S.remote; const e = S.env.get(name); return e ? e.v : null; }
  if (pre === 'using') sc = S.usingScope || sc;
  else if (pre === 'global' || pre === 'script') sc = S.global;
  for (let s = sc; s; s = s.parent) { const e = s.v.get(name); if (e) return e.value; }
  if (name === 'psitem') return getVar(sc, '_');
  const a = AUTO[name]; return a ? a() : null;
}
function hasVar(sc, raw) { const [, name] = splitScope(raw); for (let s = sc; s; s = s.parent) if (s.v.has(name)) return true; return !!AUTO[name]; }
function setVar(sc, raw, value, type) {
  const [pre, name, orig] = splitScope(raw);
  if (pre === 'env') { if (value === null || value === '') S.env.delete(name); else S.env.set(name, { k: orig, v: toStr(value) }); return; }
  if (pre === 'global' || pre === 'script') sc = S.global;
  if (RO.has(name)) throw new PSErr(`Cannot overwrite variable ${orig} because it is read-only or constant.`, 'System.Management.Automation.SessionStateUnauthorizedAccessException', '', 'WriteError');
  const e = sc.v.get(name);
  if (e) { if (type) e.type = type; e.value = e.type ? cast(value, e.type) : value; return; }
  sc.v.set(name, { name: orig, value: type ? cast(value, type) : value, type: type || null });
}
function withDollar(sc, v, fn) {
  const old = sc.v.get('_'); sc.v.set('_', { name: '_', value: v });
  try { return fn(); } finally { if (old) sc.v.set('_', old); else sc.v.delete('_'); }
}

/* miembros */
function dateMember(d, l) {
  switch (l) {
    case 'year': return d.getFullYear(); case 'month': return d.getMonth() + 1; case 'day': return d.getDate(); case 'hour': return d.getHours(); case 'minute': return d.getMinutes(); case 'second': return d.getSeconds(); case 'millisecond': return d.getMilliseconds();
    case 'dayofweek': return DOW_EN[d.getDay()]; case 'dayofyear': return Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
    case 'date': return new Date(d.getFullYear(), d.getMonth(), d.getDate()); case 'timeofday': return timespan(d - new Date(d.getFullYear(), d.getMonth(), d.getDate()));
    case 'ticks': return d.getTime() * 1e4 + 621355968000000000; case 'kind': return 'Local'; case 'count': case 'length': return 1;
  }
  return null;
}
function getMember(v, name) {
  if (v === null || v === undefined) return null;
  const l = name.toLowerCase();
  if (Array.isArray(v)) {
    if (l === 'count' || l === 'length' || l === 'longlength') return v.length;
    const r = []; for (const x of v) { const y = getMember(x, name); if (y === null || y === undefined) continue; if (Array.isArray(y)) r.push(...y); else r.push(y); }
    return r.length ? (r.length === 1 && v.length === 1 ? r[0] : r) : null;
  }
  if (typeof v === 'string') return l === 'length' ? v.length : l === 'count' ? 1 : null;
  if (typeof v === 'number' || typeof v === 'boolean') return l === 'count' || l === 'length' ? 1 : null;
  if (v instanceof Date) return dateMember(v, l);
  if (v instanceof HT) { const g = v.get(name); if (g !== undefined) return g; if (l === 'count') return v.size; if (l === 'keys') return v.entries().map(e => e[0]); if (l === 'values') return v.entries().map(e => e[1]); return null; }
  if (v instanceof TypeLit) { const f = fullType(v.name) || v.name; return l === 'name' ? shortType(f) : l === 'fullname' ? f : null; }
  if (v instanceof SB) return null;
  if (typeof v === 'object') {
    if (v.__get) { const r = v.__get(l, v); if (r !== undefined) return r; }
    for (const k of Object.keys(v)) if (k.toLowerCase() === l) return v[k];
    return l === 'count' || l === 'length' ? 1 : null;
  }
  return null;
}
function setMember(o, name, val) {
  if (o instanceof HT) { o.set(name, val); return; }
  if (o && typeof o === 'object' && !Array.isArray(o) && !(o instanceof Date)) { const l = name.toLowerCase(); for (const k of Object.keys(o)) if (k.toLowerCase() === l) { o[k] = val; return; } }
  throw new PSErr(`The property '${name}' cannot be found on this object. Verify that the property exists and can be set.`, 'System.Management.Automation.RuntimeException', '', 'InvalidOperation');
}
function trimChars(s, chars, mode) { let a = 0, b = s.length; if (mode & 1) while (a < b && chars.includes(s[a])) a++; if (mode & 2) while (b > a && chars.includes(s[b - 1])) b--; return s.slice(a, b); }
function strMethod(s, m, a) {
  const A = i => toStr(a[i]);
  switch (m) {
    case 'toupper': case 'toupperinvariant': return s.toUpperCase();
    case 'tolower': case 'tolowerinvariant': return s.toLowerCase();
    case 'trim': return a.length ? trimChars(s, A(0), 3) : s.trim();
    case 'trimstart': return a.length ? trimChars(s, A(0), 1) : s.replace(/^\s+/, '');
    case 'trimend': return a.length ? trimChars(s, A(0), 2) : s.replace(/\s+$/, '');
    case 'replace': return s.split(A(0)).join(A(1));
    case 'split': return a.length ? (Array.isArray(a[0]) ? s.split(new RegExp(a[0].map(x => esc(toStr(x))).join('|'))) : s.split(A(0))) : s.split(/\s/);
    case 'substring': { const st = toNum(a[0]); if (st > s.length || st < 0) throw new PSErr('Exception calling "Substring" with "' + a.length + '" argument(s): "startIndex cannot be larger than length of string."', 'System.Management.Automation.MethodInvocationException'); return a.length > 1 ? s.substr(st, toNum(a[1])) : s.slice(st); }
    case 'indexof': return s.indexOf(A(0), a.length > 1 ? toNum(a[1]) : 0);
    case 'lastindexof': return s.lastIndexOf(A(0));
    case 'contains': return s.includes(A(0));
    case 'startswith': return s.startsWith(A(0));
    case 'endswith': return s.endsWith(A(0));
    case 'padleft': return s.padStart(toNum(a[0]), a.length > 1 ? A(1) : ' ');
    case 'padright': return s.padEnd(toNum(a[0]), a.length > 1 ? A(1) : ' ');
    case 'insert': return s.slice(0, toNum(a[0])) + A(1) + s.slice(toNum(a[0]));
    case 'remove': return a.length > 1 ? s.slice(0, toNum(a[0])) + s.slice(toNum(a[0]) + toNum(a[1])) : s.slice(0, toNum(a[0]));
    case 'tochararray': return [...s];
    case 'tostring': case 'clone': return s;
    case 'equals': return s === A(0);
    case 'compareto': return s.localeCompare(A(0));
  }
  return NOPE;
}
function dateMethod(d, m, a) {
  const add = ms => new Date(d.getTime() + ms);
  switch (m) {
    case 'adddays': return add(toNum(a[0]) * 864e5); case 'addhours': return add(toNum(a[0]) * 36e5); case 'addminutes': return add(toNum(a[0]) * 6e4); case 'addseconds': return add(toNum(a[0]) * 1e3);
    case 'addmonths': { const r = new Date(d); r.setMonth(r.getMonth() + toNum(a[0])); return r; }
    case 'addyears': { const r = new Date(d); r.setFullYear(r.getFullYear() + toNum(a[0])); return r; }
    case 'tostring': return a.length ? dateFmt(d, toStr(a[0])) : dateFmt(d, 'G');
    case 'toshortdatestring': return dateFmt(d, 'd'); case 'tolongdatestring': return dateFmt(d, 'D');
    case 'toshorttimestring': return dateFmt(d, 't'); case 'tolongtimestring': return dateFmt(d, 'T');
    case 'subtract': return a[0] instanceof Date ? timespan(d - a[0]) : add(-tsMs(a[0]));
    case 'touniversaltime': case 'tolocaltime': return new Date(d);
    case 'equals': return a[0] instanceof Date && a[0].getTime() === d.getTime();
  }
  return NOPE;
}
function arrMethod(a, m, args, sc) {
  switch (m) {
    case 'contains': return a.some(x => x === args[0] || (typeof x === 'string' && x === toStr(args[0])));
    case 'indexof': return a.findIndex(x => eq(x, args[0], true));
    case 'add':
      if (a.__al) { a.push(args[0]); return a.__al === 'al' ? a.length - 1 : undefined; }
      throw new PSErr('Exception calling "Add" with "1" argument(s): "Collection was of a fixed size."', 'System.Management.Automation.MethodInvocationException', '', 'NotSpecified');
    case 'addrange': if (a.__al) { a.push(...(Array.isArray(args[0]) ? args[0] : [args[0]])); return undefined; } break;
    case 'remove': if (a.__al) { const i = a.findIndex(x => eq(x, args[0], true)); if (i >= 0) a.splice(i, 1); return undefined; } break;
    case 'removeat': if (a.__al) { a.splice(toNum(args[0]), 1); return undefined; } break;
    case 'clear': if (a.__al || a === S.errors) { a.length = 0; return undefined; } break;
    case 'foreach': { const f = args[0]; const out = []; for (const x of a) { if (f instanceof SB) withDollar(sc, x, () => runBlock(f.node.body, sc, out)); else out.push(getMember(x, toStr(f))); } return out; }
    case 'where': { const f = args[0]; return a.filter(x => toBool(collect(withDollar(sc, x, () => runBlock(f.node.body, sc, []))))); }
    case 'tostring': return typeName(a);
    case 'getenumerator': return a;
  }
  return NOPE;
}
function htMethod(h, m, a) {
  switch (m) {
    case 'containskey': case 'contains': return h.has(toStr(a[0]));
    case 'containsvalue': return h.entries().some(([, v]) => eq(v, a[0]));
    case 'add': if (h.has(toStr(a[0]))) throw new PSErr(`Exception calling "Add" with "2" argument(s): "Item has already been added. Key in dictionary: '${toStr(a[0])}'  Key being added: '${toStr(a[0])}'"`, 'System.Management.Automation.MethodInvocationException'); h.set(toStr(a[0]), a[1]); return undefined;
    case 'remove': h.del(toStr(a[0])); return undefined;
    case 'clear': h.m.clear(); return undefined;
    case 'getenumerator': return h.entries().map(([k, v]) => mk('System.Collections.DictionaryEntry', { Name: k, Value: v }, null, { __get: l => l === 'key' ? k : undefined }));
    case 'clone': { const c = new HT(); for (const [k, v] of h.entries()) c.set(k, v); return c; }
  }
  return NOPE;
}
function callMethod(o, name, args, sc) {
  const m = name.toLowerCase();
  if (o === null || o === undefined) throw new PSErr('You cannot call a method on a null-valued expression.', 'System.Management.Automation.RuntimeException', '', 'InvalidOperation');
  if (m === 'gettype') return typeInfo(typeName(o));
  let r = NOPE;
  if (o instanceof SB) { if (m === 'invoke' || m === 'invokereturnasis') return collect(invokeCode(sbFunc(o), args.map(valArg), null, sc)); }
  else if (o.__m && o.__m[m]) return o.__m[m](o, args, sc);
  else if (typeof o === 'string') r = strMethod(o, m, args);
  else if (typeof o === 'number') { if (m === 'tostring') return args.length ? fmtSpec(o, toStr(args[0])) : numDisp(o); if (m === 'equals') return eq(o, args[0]); if (m === 'compareto') return Math.sign(o - toNum(args[0])); }
  else if (o instanceof Date) r = dateMethod(o, m, args);
  else if (Array.isArray(o)) r = arrMethod(o, m, args, sc);
  else if (o instanceof HT) r = htMethod(o, m, args);
  if (r !== NOPE) return r;
  if (m === 'tostring') return toStr(o);
  if (m === 'equals') return o === args[0];
  if (m === 'gethashcode') return 46104728;
  throw new PSErr(`Method invocation failed because [${typeName(o)}] does not contain a method named '${name}'.`, 'System.Management.Automation.RuntimeException', '', 'InvalidOperation');
}
const STATIC_P = {
  'system.math::pi': Math.PI, 'system.math::e': Math.E, 'system.int32::maxvalue': 2147483647, 'system.int32::minvalue': -2147483648,
  'system.int64::maxvalue': 9223372036854775807, 'system.string::empty': '', 'system.environment::machinename': () => S.remote || 'PC-ALUMNO',
  'system.environment::username': 'alumno', 'system.environment::processorcount': 8, 'system.environment::newline': '\n', 'system.environment::is64bitoperatingsystem': true,
  'system.environment::osversion': () => mk('System.OperatingSystem', { Platform: 'Win32NT', ServicePack: '', Version: '10.0.22631.0', VersionString: 'Microsoft Windows NT 10.0.22631.0' }),
  'system.environment::currentdirectory': () => S.cwd, 'system.datetime::now': () => new Date(), 'system.datetime::today': () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); },
  'system.datetime::utcnow': () => new Date(), 'system.io.path::directoryseparatorchar': '\\',
};
function staticMember(tn, m) {
  const f = knownType(tn), v = STATIC_P[f.toLowerCase() + '::' + m.toLowerCase()];
  return v === undefined ? null : typeof v === 'function' ? v() : v;
}
function staticCall(tn, m, a, sc) {
  const f = knownType(tn), key = f.toLowerCase() + '::' + m.toLowerCase(), N = i => toNum(a[i]), A = i => toStr(a[i]);
  switch (key) {
    case 'system.math::round': { if (a.length > 1) { const p = 10 ** N(1); return bankRound(N(0) * p) / p; } return bankRound(N(0)); }
    case 'system.math::sqrt': return Math.sqrt(N(0)); case 'system.math::pow': return Math.pow(N(0), N(1)); case 'system.math::abs': return Math.abs(N(0));
    case 'system.math::floor': return Math.floor(N(0)); case 'system.math::ceiling': return Math.ceil(N(0)); case 'system.math::truncate': return Math.trunc(N(0));
    case 'system.math::max': return Math.max(N(0), N(1)); case 'system.math::min': return Math.min(N(0), N(1));
    case 'system.math::log': return a.length > 1 ? Math.log(N(0)) / Math.log(N(1)) : Math.log(N(0)); case 'system.math::log10': return Math.log10(N(0));
    case 'system.string::isnullorempty': return a[0] === null || a[0] === undefined || A(0) === '';
    case 'system.string::isnullorwhitespace': return a[0] === null || a[0] === undefined || A(0).trim() === '';
    case 'system.string::join': return (a.length === 2 && Array.isArray(a[1]) ? a[1] : a.slice(1)).map(toStr).join(A(0));
    case 'system.string::format': return formatOp(A(0), a.length === 2 && Array.isArray(a[1]) ? a[1] : a.slice(1));
    case 'system.string::concat': return a.map(toStr).join('');
    case 'system.datetime::parse': return toDate(a[0], true);
    case 'system.datetime::daysinmonth': return new Date(N(0), N(1), 0).getDate();
    case 'system.datetime::isleapyear': { const y = N(0); return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
    case 'system.int32::parse': case 'system.convert::toint32': return cast(a[0], 'int');
    case 'system.convert::tostring': return A(0); case 'system.convert::todouble': return toNum(a[0]); case 'system.convert::toboolean': return toBool(a[0]);
    case 'system.io.path::getextension': return (/\.[^.\\]*$/.exec(A(0)) || [''])[0];
    case 'system.io.path::getfilename': return A(0).split('\\').pop();
    case 'system.io.path::getfilenamewithoutextension': return A(0).split('\\').pop().replace(/\.[^.]*$/, '');
    case 'system.io.path::getdirectoryname': return A(0).split('\\').slice(0, -1).join('\\');
    case 'system.io.path::combine': return a.map(toStr).join('\\').replace(/\\{2,}/g, '\\');
    case 'system.io.path::gettempfilename': return 'C:\\Users\\alumno\\AppData\\Local\\Temp\\tmp' + Math.floor(Math.random() * 0xffff).toString(16).toUpperCase() + '.tmp';
    case 'system.io.file::exists': { const n = fsNode(A(0)); return !!n && n.kind === 'file'; }
    case 'system.io.file::readalltext': { const n = fsNode(A(0)); if (!n || n.kind !== 'file') throw new PSErr(`Exception calling "ReadAllText" with "1" argument(s): "Could not find file '${fullPath(A(0))}'."`, 'System.Management.Automation.MethodInvocationException'); return n.content || ''; }
    case 'system.guid::newguid': { const g = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }); return mk('System.Guid', { Guid: g }, [{ h: 'Guid', p: 'Guid' }], { __s: () => g }); }
    case 'system.environment::getenvironmentvariable': { const e = S.env.get(A(0).toLowerCase()); return e ? e.v : null; }
  }
  throw new PSErr(`Method invocation failed because [${f}] does not contain a method named '${m}'.`, 'System.Management.Automation.RuntimeException', '', 'InvalidOperation');
}
function index(o, ix) {
  if (o === null || o === undefined) throw new PSErr('Cannot index into a null array.', 'System.Management.Automation.RuntimeException', '', 'InvalidOperation');
  if (Array.isArray(ix)) return ix.map(i => index(o, i));
  if (o instanceof HT) { const g = o.get(toStr(ix)); return g === undefined ? null : g; }
  if (typeof o === 'string') { let i = toNum(ix); if (i < 0) i += o.length; return o[i] === undefined ? null : o[i]; }
  if (Array.isArray(o)) { let i = toNum(ix); if (i < 0) i += o.length; return i >= 0 && i < o.length ? o[i] : null; }
  if (typeof o === 'object' && typeof ix === 'string') return getMember(o, ix);
  const i = toNum(ix); return i === 0 || i === -1 ? o : null;
}
/* ---------- Operadores ---------- */
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function netRe(p) { return p.replace(/\(\?i\)/g, '').replace(/\\A/g, '^').replace(/\\[Zz]/g, '$'); }
function wildcard(p, cs) { let re = ''; for (const ch of p) re += ch === '*' ? '.*' : ch === '?' ? '.' : (ch === '[' || ch === ']') ? ch : esc(ch); return new RegExp('^' + re + '$', cs ? '' : 'i'); }
const hasWild = s => /[*?]/.test(s);
function eq(a, b, cs) {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  if (typeof a === 'string') { const s = toStr(b); return cs ? a === s : a.toLowerCase() === s.toLowerCase(); }
  if (typeof a === 'number') { if (typeof b === 'number') return a === b; if (typeof b === 'boolean') return a === (b ? 1 : 0); if (typeof b === 'string') { const n = tryNum(b); return n !== null && n === a; } return false; }
  if (typeof a === 'boolean') return a === toBool(b);
  if (a instanceof Date) { try { return toDate(b, true).getTime() === a.getTime(); } catch (e) { return false; } }
  return a === b;
}
function order(a, b, cs) {
  if (a === null || a === undefined) return (b === null || b === undefined) ? 0 : -1;
  if (b === null || b === undefined) return 1;
  if (typeof a === 'number' || typeof a === 'boolean') {
    let y; try { y = toNum(b); } catch (e) { throw new PSErr(`Could not compare "${toStr(a)}" to "${toStr(b)}". Error: "Cannot convert value "${toStr(b)}" to type "System.Int32". Error: "The input string '${toStr(b)}' was not in a correct format.""`, 'System.Management.Automation.RuntimeException', '', 'InvalidOperation'); }
    return toNum(a) - y;
  }
  if (a instanceof Date) return a - toDate(b, true);
  if (a.__ts !== undefined) return a.__ts - tsMs(b);
  const x = toStr(a), y = toStr(b);
  return x.localeCompare(y, 'es', { sensitivity: cs ? 'variant' : 'accent', numeric: false });
}
let LASTMATCH = null;
function cmpOne(op, a, b, cs) {
  switch (op) {
    case 'eq': return eq(a, b, cs); case 'ne': return !eq(a, b, cs);
    case 'gt': return order(a, b, cs) > 0; case 'ge': return order(a, b, cs) >= 0;
    case 'lt': return order(a, b, cs) < 0; case 'le': return order(a, b, cs) <= 0;
    case 'like': return wildcard(toStr(b), cs).test(toStr(a)); case 'notlike': return !wildcard(toStr(b), cs).test(toStr(a));
    case 'match': case 'notmatch': { const m = new RegExp(netRe(toStr(b)), cs ? '' : 'i').exec(toStr(a)); if (m && op === 'match') LASTMATCH = m; return op === 'match' ? !!m : !m; }
  }
  throw new PSErr(`Operador no admitido: -${op}`);
}
function setMatches(sc, m) {
  const h = new HT(); h.set('0', m[0]); for (let i = 1; i < m.length; i++) if (m[i] !== undefined) h.set(String(i), m[i]);
  if (m.groups) for (const k in m.groups) if (m.groups[k] !== undefined) h.set(k, m.groups[k]);
  S.global.v.set('matches', { name: 'Matches', value: h });
}
function arith(op, a, b) {
  switch (op) {
    case '+':
      if (a === null || a === undefined) return Array.isArray(b) ? b.slice() : b;
      if (Array.isArray(a)) return a.concat(Array.isArray(b) ? b : [b]);
      if (a instanceof HT) {
        if (!(b instanceof HT)) throw new PSErr('A hash table can only be added to another hash table.', 'System.Management.Automation.RuntimeException', '', 'InvalidOperation');
        const r = new HT(); for (const [k, v] of a.entries()) r.set(k, v);
        for (const [k, v] of b.entries()) { if (r.has(k)) throw new PSErr(`Item has already been added. Key in dictionary: '${k}'  Key being added: '${k}'`, 'System.ArgumentException', '', 'InvalidOperation'); r.set(k, v); }
        return r;
      }
      if (typeof a === 'string') return a + toStr(b);
      if (a instanceof Date) return new Date(a.getTime() + tsMs(b));
      if (a.__ts !== undefined) return timespan(a.__ts + tsMs(b));
      return toNum(a) + toNum(b);
    case '-':
      if (a instanceof Date) return b instanceof Date ? timespan(a - b) : new Date(a.getTime() - tsMs(b));
      if (a && a.__ts !== undefined) return timespan(a.__ts - tsMs(b));
      if (Array.isArray(a) || a instanceof HT) throw new PSErr(`Method invocation failed because [${typeName(a)}] does not contain a method named 'op_Subtraction'.`, 'System.Management.Automation.RuntimeException', '', 'InvalidOperation');
      return toNum(a) - toNum(b);
    case '*':
      if (typeof a === 'string') { const k = toNum(b); return k > 0 ? a.repeat(Math.min(k, 5000)) : ''; }
      if (Array.isArray(a)) { const k = toNum(b); let r = []; for (let i = 0; i < k && r.length < 100000; i++) r = r.concat(a); return r; }
      return toNum(a) * toNum(b);
    case '/': case '%': {
      const d = toNum(b); if (d === 0) throw new PSErr('Attempted to divide by zero.', 'System.Management.Automation.RuntimeException', '', 'NotSpecified');
      return op === '/' ? toNum(a) / d : toNum(a) % d;
    }
  }
}
function fmtSpec(v, spec) {
  if (v instanceof Date) return dateFmt(v, spec);
  if (v && v.__ts !== undefined) return toStr(v);
  if (typeof v === 'string' && tryNum(v) === null) return v;
  const n = toNum(v), m = /^([NnFfCcPpDdXxEeGg])(\d*)$/.exec(spec);
  if (m) {
    const k = m[1].toUpperCase(), d = m[2] === '' ? (k === 'D' || k === 'X' || k === 'G' ? 0 : 2) : +m[2];
    switch (k) {
      case 'N': return groupNum(n, d); case 'F': return fixed(n, d); case 'C': return groupNum(n, d) + ' €'; case 'P': return groupNum(n * 100, d) + ' %';
      case 'D': return (n < 0 ? '-' : '') + String(Math.abs(Math.trunc(n))).padStart(d, '0');
      case 'X': { const h = Math.trunc(n).toString(16); return (m[1] === 'X' ? h.toUpperCase() : h).padStart(d, '0'); }
      case 'E': return n.toExponential(d).replace('.', ',').replace('e', 'E');
      case 'G': return numDisp(n);
    }
  }
  const dot = spec.indexOf('.'), dec = dot >= 0 ? (spec.slice(dot + 1).match(/[0#]/g) || []).length : 0;
  let s = spec.includes(',') ? groupNum(n, dec) : fixed(n, dec);
  if (spec.includes('%')) s = fixed(n * 100, dec) + ' %';
  const lead = (spec.split('.')[0].match(/0/g) || []).length;
  if (!spec.includes(',') && lead > 1) { const [i, f] = s.split(','); s = i.replace('-', '').padStart(lead, '0') + (f !== undefined ? ',' + f : ''); if (n < 0) s = '-' + s; }
  return s;
}
function formatOp(f, args) {
  return f.replace(/\{\{|\}\}|\{(\d+)(?:,(-?\d+))?(?::([^}]*))?\}/g, (m, i, al, spec) => {
    if (m === '{{') return '{'; if (m === '}}') return '}';
    if (+i >= args.length) throw new PSErr('Error formatting a string: Index (zero based) must be greater than or equal to zero and less than the size of the argument list..', 'System.FormatException', '', 'InvalidOperation');
    const v = args[+i]; let s = spec ? fmtSpec(v, spec) : (typeof v === 'number' ? numDisp(v) : v instanceof Date ? dateFmt(v, 'G') : toStr(v));
    if (al) { const w = +al; s = w < 0 ? s.padEnd(-w) : s.padStart(w); }
    return s;
  });
}
function binop(n, sc) {
  const op = n.op;
  if (op === 'and') return toBool(ev(n.l, sc)) && toBool(ev(n.r, sc));
  if (op === 'or') return toBool(ev(n.l, sc)) || toBool(ev(n.r, sc));
  if (op === 'xor') return toBool(ev(n.l, sc)) !== toBool(ev(n.r, sc));
  if (op === '??') { const l = ev(n.l, sc); return l !== null && l !== undefined ? l : ev(n.r, sc); }
  const l = ev(n.l, sc), r = ev(n.r, sc);
  if (op === '+' || op === '-' || op === '*' || op === '/' || op === '%') return arith(op, l, r);
  if (op === 'f') return formatOp(toStr(l), Array.isArray(r) ? r : [r]);
  let base = op, cs = false;
  if ((op[0] === 'c' || op[0] === 'i') && CMP.has(op.slice(1)) && !['is', 'isnot', 'as', 'in'].includes(op)) { base = op.slice(1); cs = op[0] === 'c'; }
  switch (base) {
    case 'join': return (Array.isArray(l) ? l : [l]).map(toStr).join(toStr(r));
    case 'split': { const pat = Array.isArray(r) ? toStr(r[0]) : toStr(r); const f = s => toStr(s).split(new RegExp(netRe(pat), cs ? '' : 'i')); return Array.isArray(l) ? l.flatMap(f) : f(l); }
    case 'replace': {
      const [pat, rep] = Array.isArray(r) ? [toStr(r[0]), toStr(r.length > 1 ? r[1] : '')] : [toStr(r), ''];
      const re = new RegExp(netRe(pat), cs ? 'g' : 'gi'), f = s => toStr(s).replace(re, rep.replace(/\$\{(\w+)\}/g, '$<$1>'));
      return Array.isArray(l) ? l.map(f) : f(l);
    }
    case 'is': case 'isnot': { const t = r instanceof TypeLit ? r.name : toStr(r); const res = isType(l, t); return base === 'is' ? res : !res; }
    case 'as': { try { return cast(l, r instanceof TypeLit ? r.name : toStr(r)); } catch (e) { return null; } }
    case 'contains': case 'notcontains': { const has = (Array.isArray(l) ? l : [l]).some(x => eq(x, r, cs)); return base === 'contains' ? has : !has; }
    case 'in': case 'notin': { const has = (Array.isArray(r) ? r : [r]).some(x => eq(x, l, cs)); return base === 'in' ? has : !has; }
  }
  LASTMATCH = null;
  if (Array.isArray(l)) return l.filter(x => cmpOne(base, x, r, cs));
  const res = cmpOne(base, l, r, cs);
  if (base === 'match' && LASTMATCH) setMatches(sc, LASTMATCH);
  return res;
}
function unop(op, v) {
  switch (op) {
    case '!': return !toBool(v);
    case '-': return -toNum(v);
    case '+': return toNum(v);
    case 'join': return (Array.isArray(v) ? v : [v]).map(toStr).join('');
    case 'split': return toStr(v).trim().split(/\s+/);
  }
}

/* ---------- Evaluador ---------- */
function tick() { if (++S.steps > 250000) throw new PSErr('El simulador detuvo la ejecución: demasiadas iteraciones (¿un bucle infinito?).', 'System.Management.Automation.PipelineStoppedException', '', 'OperationStopped'); }
const collect = a => a.length === 0 ? null : a.length === 1 ? a[0] : a;
const valArg = x => ({ v: { t: 'val', val: x } });
function pushOut(out, v) { if (v === undefined) return; if (Array.isArray(v)) for (const x of v) out.push(x); else out.push(v); }
function ev(n, sc) {
  switch (n.t) {
    case 'num': case 'str': return n.v;
    case 'val': return n.val;
    case 'xstr': return n.parts.map(p => 'lit' in p ? p.lit : 'v' in p ? toStr(getVar(sc, p.v)) : toStr(collect(runBlock(parse(p.sub).body, sc, [])))).join('');
    case 'var': return getVar(sc, n.n);
    case 'paren': return stmtValue(n.e, sc);
    case 'sub': return collect(runBlock(n.body, sc, []));
    case 'arrsub': return runBlock(n.body, sc, []);
    case 'arr': return n.items.map(it => ev(it, sc));
    case 'hash': { const h = new HT(); for (const [k, v] of n.entries) h.set(toStr(ev(k, sc)), stmtValue(v, sc)); return h; }
    case 'sb': return new SB(n, sc);
    case 'type': return new TypeLit(n.name);
    case 'cast': return cast(ev(n.e, sc), n.type);
    case 'mem': return getMember(ev(n.o, sc), n.m);
    case 'call': { const o = ev(n.o, sc); return callMethod(o, n.m, n.args.map(a => ev(a, sc)), sc); }
    case 'smem': return staticMember(n.o.name || toStr(ev(n.o, sc)), n.m);
    case 'scall': return staticCall(n.o.name || toStr(ev(n.o, sc)), n.m, n.args.map(a => ev(a, sc)), sc);
    case 'idx': return index(ev(n.o, sc), ev(n.ix, sc));
    case 'range': {
      const a = Math.trunc(toNum(ev(n.l, sc))), b = Math.trunc(toNum(ev(n.r, sc)));
      if (Math.abs(b - a) > 100000) throw new PSErr('El simulador limita los rangos a 100 000 elementos.', 'System.Management.Automation.RuntimeException');
      const out = []; if (a <= b) for (let i = a; i <= b; i++) out.push(i); else for (let i = a; i >= b; i--) out.push(i); return out;
    }
    case 'un': return unop(n.op, ev(n.e, sc));
    case 'bin': return binop(n, sc);
    case 'tern': return toBool(ev(n.c, sc)) ? ev(n.a, sc) : ev(n.b, sc);
    case 'concat': return n.parts.map(p => toStr(ev(p, sc))).join('');
    case 'incdec': return incdec(n, sc);
    case 'pipe': case 'assign': case 'chain': return stmtValue(n, sc);
  }
  throw new Error('Nodo desconocido: ' + n.t);
}
function stmtValue(n, sc) {
  if (n.t === 'assign') { assign(n, sc); return ev(n.target, sc); }
  if (n.t === 'incdec') return incdec(n, sc);
  if (n.t === 'pipe' && n.stages.length === 1 && n.stages[0].t === 'expr' && !n.redir) return ev(n.stages[0].e, sc);
  return collect(execOut(n, sc));
}
function execOut(n, sc) { const o = []; execStmt(n, sc, o); return o; }
function runBlock(stmts, sc, out) {
  out = out || [];
  for (const s of stmts) {
    try { execStmt(s, sc, out); }
    catch (e) { if (e instanceof PSErr && !e.thrown && !e.stop && !S.tryDepth && e.cat !== 'ParserError') { reportErr(e); continue; } throw e; }
  }
  return out;
}
function loopBody(b, sc, out) { tick(); try { runBlock(b, sc, out); } catch (e) { if (e instanceof Brk) return 'b'; if (e instanceof Cnt) return 'c'; throw e; } return ''; }
function execStmt(n, sc, out) {
  switch (n.t) {
    case 'pipe': { const r = runPipe(n, sc); for (const x of r) out.push(x); return; }
    case 'assign': assign(n, sc); return;
    case 'incdec': incdec(n, sc); return;
    case 'chain': execStmt(n.l, sc, out); if ((n.op === 'andand') === S.lastOk) execStmt(n.r, sc, out); return;
    case 'if': for (const c of n.clauses) if (toBool(stmtValue(c.c, sc))) { runBlock(c.b, sc, out); return; } if (n.els) runBlock(n.els, sc, out); return;
    case 'foreach': {
      const coll = stmtValue(n.coll, sc), items = coll === null ? [] : Array.isArray(coll) ? coll.slice() : [coll];
      for (const it of items) { setVar(sc, n.v, it); if (loopBody(n.b, sc, out) === 'b') break; } return;
    }
    case 'for': if (n.init) execOut(n.init, sc); while (!n.cond || toBool(stmtValue(n.cond, sc))) { if (loopBody(n.b, sc, out) === 'b') break; if (n.iter) execOut(n.iter, sc); } return;
    case 'while': while (toBool(stmtValue(n.c, sc))) { if (loopBody(n.b, sc, out) === 'b') break; } return;
    case 'do': for (;;) { if (loopBody(n.b, sc, out) === 'b') break; const c = toBool(stmtValue(n.c, sc)); if (n.until ? c : !c) break; } return;
    case 'switch': {
      const v = stmtValue(n.v, sc), items = v === null ? [null] : Array.isArray(v) ? v : [v];
      outer: for (const it of items) {
        let matched = false;
        for (const cs of n.cases) {
          let hit;
          if (cs.c.t === 'sb') hit = toBool(collect(withDollar(sc, it, () => runBlock(cs.c.body, sc, []))));
          else { const cv = ev(cs.c, sc); hit = n.opts.wildcard ? wildcard(toStr(cv)).test(toStr(it)) : n.opts.regex ? new RegExp(netRe(toStr(cv)), 'i').test(toStr(it)) : eq(it, cv, !!n.opts.casesensitive); }
          if (!hit) continue;
          matched = true;
          try { withDollar(sc, it, () => runBlock(cs.b, sc, out)); } catch (e) { if (e instanceof Brk) break outer; if (e instanceof Cnt) continue outer; throw e; }
        }
        if (!matched && n.def) withDollar(sc, it, () => runBlock(n.def, sc, out));
      }
      return;
    }
    case 'func': S.funcs.set(n.name.toLowerCase(), n); return;
    case 'return': throw new Ret(n.e ? execOut(n.e, sc) : []);
    case 'throw': { const v = n.e ? stmtValue(n.e, sc) : null; if (v && v.__err) throw v.__err; throw new PSErr(v === null ? 'ScriptHalted' : toStr(v), 'System.Management.Automation.RuntimeException', '', 'OperationStopped', true); }
    case 'break': throw new Brk();
    case 'continue': throw new Cnt();
    case 'exit': if (S.session) { exitSession(); return; } throw new Ret([]);
    case 'try': tryStmt(n, sc, out); return;
  }
  pushOut(out, ev(n, sc));
}
function catchMatch(t, e) {
  const a = t.toLowerCase().replace(/^system\./, ''), b = e.etype.toLowerCase().replace(/^system\./, '');
  const la = a.split('.').pop(), lb = b.split('.').pop();
  if (la === 'exception' || la === lb) return true;
  if (la === 'runtimeexception' && /automation/.test(b)) return true;
  if (la === 'ioexception' && /notfound/.test(lb)) return true;
  return false;
}
function tryStmt(n, sc, out) {
  try { S.tryDepth++; try { runBlock(n.b, sc, out); } finally { S.tryDepth--; } }
  catch (e) {
    if (!(e instanceof PSErr)) throw e;
    const c = n.catches.find(c => !c.types.length || c.types.some(t => catchMatch(t, e)));
    if (!c) throw e;
    const rec = errRec(e); if (S.errors[0] !== rec) S.errors.unshift(rec);
    withDollar(sc, rec, () => runBlock(c.b, sc, out));
  } finally { if (n.fin) runBlock(n.fin, sc, out); }
}
function assignTo(t, val, sc) {
  if (t.t === 'var') return setVar(sc, t.n, val);
  if (t.t === 'mem') return setMember(ev(t.o, sc), t.m, val);
  if (t.t === 'idx') {
    const o = ev(t.o, sc), ix = ev(t.ix, sc);
    if (o instanceof HT) return o.set(toStr(ix), val);
    if (Array.isArray(o)) { let i = toNum(ix); if (i < 0) i += o.length; if (i < 0 || i >= o.length) throw new PSErr('Index was outside the bounds of the array.', 'System.IndexOutOfRangeException', '', 'OperationStopped'); o[i] = val; return; }
  }
  throw new PSErr('The assignment expression is not valid. The input to an assignment operator must be an object that is able to accept assignments, such as a variable or a property.', 'System.Management.Automation.ParseException', '', 'ParserError');
}
function assign(n, sc) {
  let val = stmtValue(n.value, sc);
  if (n.op !== '=') {
    const cur = ev(n.target, sc);
    if (n.op === '??=') { if (cur !== null && cur !== undefined) return; }
    else val = arith(n.op[0], cur, val);
  }
  if (n.type && n.target.t === 'var') return setVar(sc, n.target.n, val, n.type);
  assignTo(n.target, val, sc);
}
function incdec(n, sc) { const cur = ev(n.target, sc), nv = toNum(cur) + (n.op === '++' ? 1 : -1); assignTo(n.target, nv, sc); return n.pre ? nv : (cur === null ? 0 : cur); }

/* ---------- Funciones y bloques de script ---------- */
const sbFunc = sb => ({ name: '', params: sb.node.params || [], body: sb.node.body, sc: sb.sc });
function bindFunc(f, rawArgs, sc) {
  const params = f.params || [], bound = new Map(), pos = [], rest = [], common = {};
  const find = nm => {
    const l = nm.toLowerCase(); let c = params.filter(p => p.name.toLowerCase() === l);
    if (!c.length) c = params.filter(p => p.name.toLowerCase().startsWith(l));
    if (c.length > 1) throw new PSErr(`Parameter cannot be processed because the parameter name '${nm}' is ambiguous. Possible matches include: ${c.map(p => '-' + p.name).join(' ')}.`, PBE, f.name, 'InvalidArgument');
    return c[0];
  };
  for (let i = 0; i < rawArgs.length; i++) {
    const a = rawArgs[i];
    if (a.splat) { const h = getVar(sc, a.splat); if (h instanceof HT) { for (const [k, v] of h.entries()) { const p = find(k); if (p) bound.set(p.name.toLowerCase(), v); } } else if (Array.isArray(h)) pos.push(...h); continue; }
    if (a.p !== undefined) {
      const p = find(a.p);
      if (!p) {
        const lp = a.p.toLowerCase();
        if (f.cmdlet && (lp === 'verbose' || lp === 'vb')) { common.verbose = true; continue; }
        if (f.cmdlet && (lp === 'erroraction' || lp === 'ea')) { common.ea = toStr(a.v ? ev(a.v, sc) : ev(rawArgs[++i].v, sc)); continue; }
        if (f.cmdlet && lp === 'whatif') { common.whatif = true; continue; }
        if (f.cmdlet) throw new PSErr(`A parameter cannot be found that matches parameter name '${a.p}'.`, PBE, f.name, 'InvalidArgument');
        rest.push('-' + a.p); continue;
      }
      const l = p.name.toLowerCase();
      if (a.v !== undefined) { bound.set(l, ev(a.v, sc)); continue; }
      if (p.type === 'switch') { bound.set(l, true); continue; }
      const nx = rawArgs[i + 1];
      if (!nx || nx.p !== undefined || nx.splat) throw new PSErr(`Missing an argument for parameter '${p.name}'. Specify a parameter of type '${p.type ? fullType(p.type) || p.type : 'System.Object'}' and try again.`, PBE, f.name, 'InvalidArgument');
      bound.set(l, ev(nx.v, sc)); i++; continue;
    }
    pos.push(ev(a.v, sc));
  }
  for (const p of params) { const l = p.name.toLowerCase(); if (bound.has(l) || p.type === 'switch') continue; if (!pos.length) break; bound.set(l, pos.shift()); }
  rest.push(...pos);
  if (f.cmdlet && rest.length) throw new PSErr(`A positional parameter cannot be found that accepts argument '${toStr(rest[0])}'.`, PBE, f.name, 'InvalidArgument');
  return { bound, rest, common };
}
function setParam(fs, p, v, fname) {
  if (p.set && v !== null && v !== undefined && !p.set.some(x => x.toLowerCase() === toStr(v).toLowerCase()))
    throw new PSErr(`Cannot validate argument on parameter '${p.name}'. The argument "${toStr(v)}" does not belong to the set "${p.set.join(',')}" specified by the ValidateSet attribute. Supply an argument that is in the set and then try the command again.`, 'System.Management.Automation.ParameterBindingValidationException', fname, 'InvalidData');
  const t = p.type && p.type !== 'switch' ? p.type : null;
  if (t) { try { v = cast(v, t); } catch (e) { throw new PSErr(`Cannot process argument transformation on parameter '${p.name}'. ${e.message}`, 'System.Management.Automation.ParameterBindingArgumentTransformationException', fname, 'InvalidData'); } }
  fs.v.set(p.name.toLowerCase(), { name: p.name, value: p.type === 'switch' ? toBool(v) : v, type: t });
}
function invokeCode(f, rawArgs, input, sc, o) {
  o = o || {};
  if (++S.depth > 100) { S.depth = 0; throw new PSErr('The script failed due to call depth overflow.', 'System.Management.Automation.ScriptCallDepthException', '', 'InvalidOperation'); }
  try {
    const fs = o.dot ? sc : new Scope(o.parent || sc);
    const { bound, rest, common } = bindFunc(f, rawArgs, sc);
    const params = f.params || [];
    const vfp = params.find(p => p.vfp);
    const piped = !!(input && input.length);
    for (const p of params) {
      const l = p.name.toLowerCase();
      if (bound.has(l)) { setParam(fs, p, bound.get(l), f.name); continue; }
      if (p === vfp && piped) continue;
      if (p.mandatory) throw new PSErr(`Cannot process command because of one or more missing mandatory parameters: ${p.name}.`, PBE, f.name, 'InvalidArgument');
      setParam(fs, p, p.def ? ev(p.def, fs) : (p.type === 'switch' ? false : null), f.name);
    }
    fs.v.set('args', { name: 'args', value: rest });
    if (o.vars) for (const k in o.vars) fs.v.set(k.toLowerCase(), { name: k, value: o.vars[k] });
    const pb = new HT(); for (const [k, v] of bound) pb.set(params.find(p => p.name.toLowerCase() === k).name, v);
    fs.v.set('psboundparameters', { name: 'PSBoundParameters', value: pb });
    if (common.verbose) fs.v.set('verbosepreference', { name: 'VerbosePreference', value: 'Continue' });
    if (common.ea) fs.v.set('erroractionpreference', { name: 'ErrorActionPreference', value: common.ea });
    if (common.whatif) fs.v.set('whatifpreference', { name: 'WhatIfPreference', value: true });
    const out = [];
    S.fstack.push(f.name || '');
    try {
      const each = (item, block) => withDollar(fs, item, () => { if (vfp) setParam(fs, vfp, item, f.name); runBlock(block, fs, out); });
      if (f.named) {
        if (f.named.begin) runBlock(f.named.begin, fs, out);
        if (f.named.process) { if (piped) for (const it of input) each(it, f.named.process); else runBlock(f.named.process, fs, out); }
        if (f.named.end) runBlock(f.named.end, fs, out);
      } else if (f.filter) { for (const it of input || []) each(it, f.body); }
      else { fs.v.set('input', { name: 'input', value: input || [] }); if (vfp && piped) setParam(fs, vfp, input.length === 1 ? input[0] : input, f.name); runBlock(f.body, fs, out); }
    } catch (e) { if (e instanceof Ret) out.push(...e.v); else throw e; }
    finally { S.fstack.pop(); }
    return out;
  } finally { S.depth--; }
}
function errRec(e) {
  if (e.__rec) return e.__rec;
  const short = shortType(e.etype);
  const ex = mk(e.etype, { Message: e.message, Source: 'System.Management.Automation', InnerException: null, HResult: -2146233087 }, null, { __s: () => e.message });
  const r = mk('System.Management.Automation.ErrorRecord', {
    Exception: ex, TargetObject: e.target === undefined ? null : e.target,
    CategoryInfo: `${e.cat}: (${e.target != null ? toStr(e.target) + ':' + shortType(typeName(e.target)) : ':'}) [${e.cmd}], ${short}`,
    FullyQualifiedErrorId: e.fqid || (e.thrown ? toStr(e.message) : short + (e.cmd ? ',Microsoft.PowerShell.Commands.' + e.cmd.replace('-', '') + 'Command' : '')),
    ErrorDetails: null, ScriptStackTrace: 'at <ScriptBlock>, <No file>: line 1',
  }, null, { __s: () => e.message, __err: e });
  e.__rec = r; return r;
}
/* ---------- Formato de salida (Out-Default) ---------- */
function cell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return numDisp(v);
  if (typeof v === 'boolean') return v ? 'True' : 'False';
  if (v instanceof Date) return dateFmt(v, 'G');
  if (Array.isArray(v)) return '{' + v.slice(0, 4).map(toStr).join(', ') + (v.length > 4 ? '…' : '') + '}';
  return toStr(v).replace(/\r?\n/g, ' ');
}
function table(cols, rows, L, auto) {
  const max = auto ? 110 : 46;
  const W = cols.map((c, k) => Math.min(max, Math.max(c.h.length, ...rows.map(r => r[k].length))));
  const fmtRow = cells => cells.map((s, k) => {
    const w = W[k], x = s.length > w ? s.slice(0, Math.max(1, w - 1)) + '…' : s;
    if (k === cells.length - 1 && !cols[k].r) return x;
    return cols[k].r ? x.padStart(w) : x.padEnd(w);
  }).join(' ').replace(/\s+$/, '');
  L.push({ t: '' });
  L.push({ t: fmtRow(cols.map(c => c.h)), c: 'hd' });
  L.push({ t: fmtRow(cols.map(c => '-'.repeat(c.h.length))), c: 'hd' });
  for (const r of rows) L.push({ t: fmtRow(r) });
  L.push({ t: '' });
}
function listView(objs, keys, L) {
  for (const o of objs) {
    const ks = keys || Object.keys(o); if (!ks.length) continue;
    const w = Math.max(...ks.map(k => k.length));
    L.push({ t: '' });
    for (const k of ks) {
      const v = getMember(o, k);
      const s = v instanceof HT ? '{' + v.entries().map(([a, b]) => a + '=' + toStr(b)).join(', ') + '}' : cell(v);
      L.push({ t: k.padEnd(w) + ' : ' + s, lab: w });
    }
  }
  L.push({ t: '' });
}
function viewOf(o) {
  if (o.__v === 'list') return { list: true, keys: o.__lv || Object.keys(o) };
  if (Array.isArray(o.__v)) return { cols: o.__v.map(c => ({ h: c.h, r: !!c.r, get: c.f || (x => getMember(x, c.p)) })) };
  const ks = Object.keys(o);
  if (ks.length <= 4) return { cols: ks.map(k => ({ h: k, r: typeof o[k] === 'number', get: x => getMember(x, k) })) };
  return { list: true, keys: ks };
}
function shapeSig(v) { if (v instanceof HT) return 'HT'; return (Array.isArray(v.__v) ? 'V:' + v.__v.map(c => c.h).join(',') : (v.__t || '') + (v.__v || '') + Object.keys(v).join(',')) + '|' + (v.__grp || ''); }
function renderObjs(objs, L) {
  const o0 = objs[0];
  if (o0 instanceof HT) {
    const rows = []; for (const h of objs) for (const [k, v] of h.entries()) rows.push([k, cell(v)]);
    const w = Math.max(30, ...rows.map(r => r[0].length + 1));
    L.push({ t: '' }); L.push({ t: 'Name'.padEnd(w) + ' Value', c: 'hd' }); L.push({ t: '----'.padEnd(w) + ' -----', c: 'hd' });
    for (const [k, v] of rows) L.push({ t: k.padEnd(w) + ' ' + v }); L.push({ t: '' }); return;
  }
  if (o0.__grp) { L.push({ t: '' }); L.push({ t: o0.__grp, c: 'hd' }); }
  const v = viewOf(o0);
  if (v.list) return listView(objs, v.keys, L);
  table(v.cols, objs.map(o => v.cols.map(c => cell(c.get(o)))), L);
}
function scalarLines(v, L) {
  if (v instanceof Date) { L.push({ t: '' }); L.push({ t: dateFmt(v, 'F') }); L.push({ t: '' }); return; }
  const s = typeof v === 'number' ? numDisp(v) : typeof v === 'boolean' ? (v ? 'True' : 'False') : toStr(v);
  for (const line of s.split('\n')) L.push({ t: line.replace(/\r$/, '') });
}
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && !(v instanceof SB) && !(v instanceof TypeLit) && !v.__fmt && !v.__err && !v.__line;
function formatOut(items, L) {
  L = L || []; let i = 0;
  while (i < items.length) {
    let v = items[i];
    if (v === null || v === undefined) { i++; continue; }
    if (Array.isArray(v)) { formatOut(v, L); i++; continue; }
    if (v instanceof TypeLit) { renderObjs([typeInfo(fullType(v.name) || v.name)], L); i++; continue; }
    if (v.__fmt) { renderFmt(v, L); i++; continue; }
    if (v.__err) { errLines(v.__err, L); i++; continue; }
    if (v.__line) { L.push(v.__line(v)); i++; continue; }
    if (!isObj(v)) { scalarLines(v, L); i++; continue; }
    const sig = shapeSig(v); let j = i + 1;
    while (j < items.length && isObj(items[j]) && shapeSig(items[j]) === sig) j++;
    renderObjs(items.slice(i, j), L); i = j;
  }
  return L;
}
function renderFmt(v, L) {
  if (v.__fmt === 'lines') { for (const l of v.lines) L.push(typeof l === 'string' ? { t: l } : l); return; }
  if (v.__fmt === 'list') return listView(v.objs, v.keys, L);
  if (v.__fmt === 'table') {
    if (v.objs.length && v.objs[0].__grp && !v.noGroup) { L.push({ t: '' }); L.push({ t: v.objs[0].__grp, c: 'hd' }); }
    table(v.cols, v.objs.map(o => v.cols.map(c => cell(c.get(o)))), L, v.auto);
  }
  if (v.__fmt === 'wide') { const names = v.objs.map(o => cell(o)); const w = Math.max(...names.map(s => s.length)) + 2; L.push({ t: '' }); for (let i = 0; i < names.length; i += 3) L.push({ t: names.slice(i, i + 3).map(s => s.padEnd(w)).join('').trimEnd() }); L.push({ t: '' }); }
}
function textOf(items) { return formatOut(items).map(l => l.t).join('\n').replace(/^\n+|\n+$/g, ''); }

/* ---------- Salida al host y errores ---------- */
function closeOpen() { const last = S.lines[S.lines.length - 1]; if (last && last.open) last.open = false; }
function hostWrite(text, cls, noNL) {
  const parts = String(text).split('\n');
  parts.forEach((t, k) => {
    const last = S.lines[S.lines.length - 1];
    if (k === 0 && last && last.open) { if (!last.segs) last.segs = [{ t: last.t, c: last.c }]; last.segs.push({ t, c: cls }); last.t += t; }
    else S.lines.push({ t, c: cls });
  });
  S.lines[S.lines.length - 1].open = !!noNL;
}
function errLines(e, L) {
  const pre = e.cmd ? e.cmd : e.thrown ? 'Exception' : (e.cat && e.cat !== 'NotSpecified') ? e.cat : shortType(e.etype);
  for (const t of (pre + ': ' + e.message).split('\n')) L.push({ t, c: 'err' });
  if (e.hint) L.push({ t: e.hint, c: 'hint' });
}
function recordErr(e) { if (!e.line) e.line = S.history[S.history.length - 1] || ''; const r = errRec(e); if (S.errors[0] !== r) { S.errors.unshift(r); if (S.errors.length > 256) S.errors.pop(); } return r; }
function reportErr(e) { S.lastOk = false; recordErr(e); if (S.errRedirect === 'null') return; closeOpen(); errLines(e, S.lines); }
function writeErr(e, p, sc) {
  const pref = p && p.erroraction != null ? toStr(p.erroraction) : toStr(getVar(sc || S.global, 'ErrorActionPreference') || 'Continue');
  const ea = pref.toLowerCase();
  if (ea === 'stop') { e.stop = true; throw e; }
  S.lastOk = false;
  if (ea !== 'ignore') { const r = recordErr(e); if (p && p.errorvariable) setVar(sc, toStr(p.errorvariable).replace(/^\+/, ''), [r]); }
  if ((ea === 'continue' || ea === 'inquire') && S.errRedirect !== 'null') { closeOpen(); errLines(e, S.lines); }
}
function mkErr(cmd, msg, etype, cat, target) { const e = new PSErr(msg, etype || 'System.Management.Automation.RuntimeException', cmd, cat || 'NotSpecified'); if (target !== undefined) e.target = target; return e; }
function warn(msg) { closeOpen(); hostWrite('WARNING: ' + msg, 'warn'); }
function whatIf(op, target) { closeOpen(); hostWrite(`What if: Performing the operation "${op}" on target "${target}".`); }
function isWhatIf(p, sc) { return !!(p && p.whatif) || toBool(getVar(sc || S.global, 'WhatIfPreference')); }

/* ---------- Registro de cmdlets ---------- */
const CMDS = new Map(), ALIASES = {}, APPS = {};
function parseSpec(spec) {
  let pos = 0;
  return (spec ? spec.split(',') : []).map(s => {
    s = s.trim(); const o = { pos: -1, sw: false, rem: false };
    while ('*?+'.includes(s[0])) { if (s[0] === '*') o.pos = pos++; if (s[0] === '?') o.sw = true; if (s[0] === '+') { o.rem = true; o.pos = pos++; } s = s.slice(1); }
    const [nm, ty] = s.split(':'), [name, ...al] = nm.split('|');
    o.name = name; o.l = name.toLowerCase(); o.al = al.map(x => x.toLowerCase()); o.type = ty || (o.sw ? 'switch' : 'Object');
    return o;
  });
}
const COMMON_PS = parseSpec('ErrorAction|ea,WarningAction|wa,ErrorVariable|ev,OutVariable|ov,?Verbose|vb,?Debug|db,?WhatIf|wi,?Confirm|cf,InformationAction|infa');
function cmd(name, aliases, mod, syn, spec, fn, ex, extra) {
  const d = Object.assign({ name, mod, syn, ps: parseSpec(spec), fn, ex: ex || [], aliases: aliases ? aliases.split(',') : [] }, extra || {});
  CMDS.set(name.toLowerCase(), d);
  for (const a of d.aliases) ALIASES[a.toLowerCase()] = name;
  return d;
}
function findParam(d, nm) {
  const l = nm.toLowerCase(), all = d.ps.concat(COMMON_PS);
  let c = all.filter(p => p.l === l || p.al.includes(l)); if (c.length) return c[0];
  c = all.filter(p => p.l.startsWith(l));
  if (c.length > 1) throw new PSErr(`Parameter cannot be processed because the parameter name '${nm}' is ambiguous. Possible matches include: ${c.map(p => '-' + p.name).join(' ')}.`, PBE, d.name, 'InvalidArgument');
  return c[0] || null;
}
const TYPE_DISP = { 'string': 'System.String', 'string[]': 'System.String[]', int: 'System.Int32', 'int[]': 'System.Int32[]', Object: 'System.Object', scriptblock: 'System.Management.Automation.ScriptBlock', switch: 'System.Management.Automation.SwitchParameter', hashtable: 'System.Collections.Hashtable' };
function bindValue(d, spec, v) {
  if (spec.type === 'int' || spec.type === 'int[]') {
    try { return Array.isArray(v) ? v.map(x => cast(x, 'int')) : cast(v, 'int'); }
    catch (e) { throw new PSErr(`Cannot bind parameter '${spec.name}'. ${e.message}`, PBE, d.name, 'InvalidArgument'); }
  }
  return v;
}
function bindCmdlet(d, args, sc) {
  const p = Object.create(null), posVals = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.splat) {
      const h = getVar(sc, a.splat);
      if (h instanceof HT) { for (const [k, v] of h.entries()) { const s = findParam(d, k); if (!s) throw new PSErr(`A parameter cannot be found that matches parameter name '${k}'.`, PBE, d.name, 'InvalidArgument'); p[s.l] = bindValue(d, s, v); } }
      else if (Array.isArray(h)) posVals.push(...h); else if (h !== null) posVals.push(h);
      continue;
    }
    if (a.p !== undefined) {
      const s = findParam(d, a.p);
      if (!s) throw new PSErr(`A parameter cannot be found that matches parameter name '${a.p}'.`, PBE, d.name, 'InvalidArgument');
      if (a.v !== undefined) { p[s.l] = bindValue(d, s, ev(a.v, sc)); continue; }
      if (s.sw) { p[s.l] = true; continue; }
      const nx = args[i + 1];
      if (!nx || nx.p !== undefined || nx.splat) throw new PSErr(`Missing an argument for parameter '${s.name}'. Specify a parameter of type '${TYPE_DISP[s.type] || 'System.Object'}' and try again.`, PBE, d.name, 'InvalidArgument');
      p[s.l] = bindValue(d, s, ev(nx.v, sc)); i++; continue;
    }
    posVals.push(ev(a.v, sc));
  }
  let k = 0;
  for (const s of d.ps.filter(s => s.pos >= 0).sort((a, b) => a.pos - b.pos)) {
    if (k >= posVals.length) break;
    if (p[s.l] !== undefined) continue;
    if (s.rem) { p[s.l] = posVals.length - k === 1 ? posVals[k] : posVals.slice(k); k = posVals.length; break; }
    p[s.l] = bindValue(d, s, posVals[k++]);
  }
  if (k < posVals.length) throw new PSErr(`A positional parameter cannot be found that accepts argument '${toStr(posVals[k])}'.`, PBE, d.name, 'InvalidArgument');
  return p;
}
const arr = v => v === null || v === undefined ? [] : Array.isArray(v) ? v : [v];
const strs = v => arr(v).map(toStr);

/* ---------- Ejecución de canalizaciones ---------- */
const REMOVED = {
  'get-eventlog': 'Pista: Get-EventLog no existe en PowerShell 7. Usa Get-WinEvent (por ejemplo: Get-WinEvent -LogName System -MaxEvents 5).',
  'get-wmiobject': 'Pista: Get-WmiObject no existe en PowerShell 7. Usa Get-CimInstance (por ejemplo: Get-CimInstance Win32_OperatingSystem).',
  'grep': 'Pista: en PowerShell se usa Select-String (alias sls) para buscar texto.',
  'touch': 'Pista: para crear un archivo vacío usa New-Item -ItemType File nombre.txt',
  'ifconfig': 'Pista: en Windows se usa ipconfig o el cmdlet Get-NetIPAddress.',
  'sudo': 'Pista: Windows no usa sudo; abre PowerShell como administrador.',
  'print': 'Pista: para mostrar texto usa Write-Output o Write-Host.',
  'echo.': 'Pista: usa echo "texto" (alias de Write-Output).',
};
function editDist(a, b) { const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
function notFoundHint(name) {
  const l = name.toLowerCase();
  if (REMOVED[l]) return REMOVED[l];
  const local = fsNode(name);
  if (local && local.kind === 'file') return `Suggestion [3,General]: The command "${name}" was not found, but does exist in the current location. PowerShell does not load commands from the current location by default. If you trust this command, instead type: ".\\${name}".`;
  let best = null, bd = 99;
  for (const d of CMDS.values()) { const x = editDist(l, d.name.toLowerCase()); if (x < bd) { bd = x; best = d.name; } }
  for (const f of S.funcs.values()) { const x = editDist(l, f.name.toLowerCase()); if (x < bd) { bd = x; best = f.name; } }
  return bd <= (l.length <= 8 ? 1 : 2) ? `Pista: ¿quisiste decir ${best}?` : "";
}
function resolveCmd(name) {
  const l = name.toLowerCase();
  const ua = S.aliases.get(l); if (ua && ua.toLowerCase() !== l) return resolveCmd(ua);
  const a = ALIASES[l]; if (a) { const d = CMDS.get(a.toLowerCase()); return { kind: 'Cmdlet', def: d, name: d.name }; }
  const f = S.funcs.get(l); if (f) return { kind: 'Function', f, name: f.name };
  const d = CMDS.get(l.includes('\\') ? l.split('\\').pop() : l); if (d) return { kind: 'Cmdlet', def: d, name: d.name };
  if (/[\\/]/.test(name)) { const node = fsNode(name); if (node && node.kind === 'file') { if (/\.ps1$/i.test(node.name)) return { kind: 'Script', node, name }; const app = APPS[node.name.toLowerCase().replace(/\.exe$/, '')]; if (app) return { kind: 'Application', run: app, name: node.name }; } return null; }
  const app = APPS[l.replace(/\.exe$/, '')]; if (app) return { kind: 'Application', run: app, name: l };
  return null;
}
function runPipe(n, sc) {
  let data = null; S.lastOk = true;
  const saveRedir = S.errRedirect;
  if (n.redir && n.redir.op === '2>') S.errRedirect = 'null';
  try {
    for (let i = 0; i < n.stages.length; i++) {
      const st = n.stages[i];
      if (st.t === 'expr') { const v = ev(st.e, sc); data = v === undefined ? [] : Array.isArray(v) ? v.slice() : [v]; }
      else data = runCmd(st, sc, i === 0 ? null : data);
    }
  } finally { S.errRedirect = saveRedir; }
  data = data || [];
  if (n.redir && (n.redir.op === '>' || n.redir.op === '>>')) {
    const target = toStr(ev(n.redir.tgt, sc));
    if (target.toLowerCase() !== '$null') writeFile(target, textOf(data) + '\n', n.redir.op === '>>', 'Out-File');
    return [];
  }
  return data;
}
function runCmd(st, sc, input) {
  tick();
  let nameV = ev(st.name, sc);
  if (nameV instanceof SB) return invokeCode(sbFunc(nameV), st.args, input, sc, { dot: st.dot });
  const name = toStr(nameV);
  const r = resolveCmd(name);
  if (!r) {
    const e = new PSErr(`The term '${name}' is not recognized as a name of a cmdlet, function, script file, or executable program.\nCheck the spelling of the name, or if a path was included, verify that the path is correct and try again.`, 'System.Management.Automation.CommandNotFoundException', name, 'ObjectNotFound');
    e.target = name; e.fqid = 'CommandNotFoundException'; e.hint = notFoundHint(name); S.unknown = name;
    throw e;
  }
  S.cmdsUsed.push(r.name);
  if (r.kind === 'Cmdlet' && r.def.mod) S.loaded.add(r.def.mod);
  if (r.kind === 'Function') return invokeCode(r.f, st.args, input, sc, { dot: st.dot });
  if (r.kind === 'Script') return runScript(r.node, name, st.args, input, sc, st.dot);
  if (r.kind === 'Application') return arr(r.run(st.args.map(a => a.p !== undefined ? '-' + a.p : toStr(ev(a.v, sc))), input, sc));
  const d = r.def;
  let p;
  if (d.raw) { p = []; for (const a of st.args) { if (a.p !== undefined) { p.push({ p: a.p.toLowerCase() }); if (a.v !== undefined) p.push({ v: ev(a.v, sc) }); } else if (a.splat) p.push({ v: getVar(sc, a.splat) }); else p.push({ v: ev(a.v, sc) }); } }
  else p = bindCmdlet(d, st.args, sc);
  const ctx = { sc, name: d.name, p, input, err: (msg, etype, cat, target) => writeErr(mkErr(d.name, msg, etype, cat, target), d.raw ? null : p, sc), stop: (msg, etype, cat, target) => { throw mkErr(d.name, msg, etype, cat, target); } };
  const res = d.fn(p, input, ctx);
  const out = res === undefined ? [] : Array.isArray(res) ? res : [res];
  if (!d.raw && p.outvariable) setVar(sc, toStr(p.outvariable), out.slice());
  return out;
}
function effectivePolicy() { for (const s of ['MachinePolicy', 'UserPolicy', 'Process', 'CurrentUser', 'LocalMachine']) if (S.policy[s] !== 'Undefined') return S.policy[s]; return 'Restricted'; }
function runScript(node, typed, rawArgs, input, sc, dot) {
  const path = nodePath(node), pol = effectivePolicy();
  const deny = msg => { const e = new PSErr(msg, 'System.Management.Automation.PSSecurityException', typed, 'SecurityError'); e.fqid = 'UnauthorizedAccess'; e.hint = 'Pista: revisa la directiva con Get-ExecutionPolicy -List. ' + (node.zone ? 'El archivo viene de Internet: usa Unblock-File si confías en él.' : 'Para tu usuario: Set-ExecutionPolicy RemoteSigned -Scope CurrentUser'); throw e; };
  if (pol === 'Restricted') deny(`File ${path} cannot be loaded because running scripts is disabled on this system. For more information, see about_Execution_Policies at https://go.microsoft.com/fwlink/?LinkID=135170.`);
  if (pol === 'AllSigned' || (pol === 'RemoteSigned' && node.zone)) deny(`File ${path} cannot be loaded. The file ${path} is not digitally signed. You cannot run this script on the current system. For more information about running scripts and setting execution policy, see about_Execution_Policies at https://go.microsoft.com/fwlink/?LinkID=135170.`);
  if (pol === 'Unrestricted' && node.zone) warn(`Run only scripts that you trust. ${path} came from the Internet (ejecutado por el simulador).`);
  let prog; try { prog = parse(node.content || ''); } catch (e) { if (e instanceof ParseErr) { e.cmd = path; } throw e; }
  return invokeCode({ name: node.name, params: prog.params, body: prog.body }, rawArgs, input, sc, { dot, vars: { PSScriptRoot: path.replace(/\\[^\\]*$/, ''), PSCommandPath: path } });
}
/* ---------- Datos simulados: sistema de archivos, registro, procesos, servicios ---------- */
const MB = 1048576;
const ago = (d, h) => { const t = new Date(); t.setDate(t.getDate() - d); t.setHours(h || 9, (d * 7) % 60, 0, 0); return t; };
function mkNode(name, kind, extra) { return Object.assign({ name, kind, ch: kind === 'file' ? null : new Map(), mtime: ago(3), parent: null }, extra || {}); }
function addChild(par, node) { node.parent = par; par.ch.set(node.name.toLowerCase(), node); return node; }
function tree(par, spec) {
  for (const [name, val] of Object.entries(spec)) {
    if (val && typeof val === 'object' && !val.__file) { const d = addChild(par, mkNode(name, par.kind === 'key' || par.isReg ? 'key' : 'dir', val.__props ? { props: val.__props } : {})); delete val.__props; tree(d, val); }
    else { const f = val.__file ? val : { content: val }; addChild(par, mkNode(name, 'file', { content: f.content, size: f.size, zone: f.zone, mtime: f.mtime || ago(f.d || 2, f.h) })); }
  }
}
const F = (content, o) => Object.assign({ __file: true, content }, o || {});
function buildFS() {
  const C = mkNode('C:\\', 'dir'); C.drive = 'C';
  tree(C, {
    Users: { alumno: {
      Desktop: { 'script.ps1': F('# Mi primer script de PowerShell\nparam([string]$Nombre = "mundo")\nWrite-Host "¡Hola, $Nombre!" -ForegroundColor Cyan\n"Hoy es $((Get-Date).DayOfWeek) y PowerShell va por la versión $($PSVersionTable.PSVersion)"\n', { d: 1, h: 18 }) },
      Documents: {
        'notas.txt': F('Aprender PowerShell paso a paso\nLos cmdlets siguen el patrón Verbo-Sustantivo\nTodo en PowerShell es un objeto\nGet-Help, Get-Command y Get-Member son tus mejores amigos\n', { d: 2, h: 20 }),
        'empleados.csv': F('Nombre,Departamento,Edad,Salario\nAna,IT,34,42000\nLuis,Ventas,28,31000\nMarta,IT,41,51000\nJorge,RRHH,37,35000\nSofía,Ventas,45,39000\nPablo,IT,25,29000\n', { d: 5 }),
        'servidores.txt': F('SRV-WEB01\nSRV-SQL01\nSRV-DC01\n', { d: 6 }),
        PowerShell: { 'Microsoft.PowerShell_profile.ps1': F('# Perfil de PowerShell: se ejecuta al abrir cada sesión\nSet-Alias -Name np -Value notepad\nfunction prompt { "PS $($executionContext.SessionState.Path.CurrentLocation)> " }\n', { d: 30 }) },
      },
      Downloads: {
        'setup.log': F('2026-11-20 09:12:01 INFO  Iniciando instalación\n2026-11-20 09:12:05 INFO  Copiando archivos\n2026-11-20 09:12:09 WARN  Espacio en disco bajo en D:\n2026-11-20 09:12:15 ERROR No se pudo registrar el servicio AppSync\n2026-11-20 09:12:16 INFO  Reintentando...\n2026-11-20 09:12:20 ERROR Tiempo de espera agotado al conectar con SRV-SQL01\n2026-11-20 09:12:21 INFO  Instalación finalizada con errores\n', { d: 9 }),
        'descargado.ps1': F('Write-Host "Este script viene de Internet" -ForegroundColor Yellow\n', { d: 1, zone: 3 }),
        'instalador.msi': F(null, { size: 48234496, d: 9 }),
      },
      AppData: { Local: { Temp: {} }, Roaming: {} },
    } },
    Windows: {
      System32: { drivers: { etc: { hosts: F('# Copyright (c) 1993-2009 Microsoft Corp.\n#\n# This is a sample HOSTS file used by Microsoft TCP/IP for Windows.\n#\n# localhost name resolution is handled within DNS itself.\n#\t127.0.0.1       localhost\n#\t::1             localhost\n10.0.0.21       srv-web01\n', { d: 120 }) } }, 'notepad.exe': F(null, { size: 360448, d: 200 }), 'WindowsPowerShell': { v1_0: { 'powershell.exe': F(null, { size: 455680, d: 200 }) } } },
      Temp: {}, Logs: { 'WindowsUpdate.log': F('2026-11-28 03:00:12 Instaladas 3 actualizaciones\n', { d: 1 }) },
    },
    'Program Files': { PowerShell: { 7: { 'pwsh.exe': F(null, { size: 290304, d: 40 }) } } },
    Scripts: { 'backup.ps1': F('# Copia de seguridad de Documentos\n$origen  = "C:\\Users\\alumno\\Documents"\n$destino = "C:\\Backup\\$(Get-Date -Format yyyy-MM-dd)"\nNew-Item -ItemType Directory -Path $destino -Force | Out-Null\nCopy-Item -Path "$origen\\*" -Destination $destino -Recurse\nWrite-Host "Copia creada en $destino" -ForegroundColor Green\n', { d: 4 }) },
  });
  const reg = (label) => { const r = mkNode(label + ':\\', 'key'); r.isReg = true; r.drive = label; return r; };
  const HKCU = reg('HKCU'), HKLM = reg('HKLM');
  tree(HKCU, {
    Software: { DemoApp: { __props: { Version: '1.0.3', Theme: 'Dark', MaxItems: 25 } }, Microsoft: { Windows: { CurrentVersion: { Run: { __props: { OneDrive: '"C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe" /background' } } } } } },
    Environment: { __props: { TEMP: '%USERPROFILE%\\AppData\\Local\\Temp', TMP: '%USERPROFILE%\\AppData\\Local\\Temp' } },
    'Control Panel': { Desktop: { __props: { Wallpaper: 'C:\\Windows\\Web\\Wallpaper\\Windows\\img0.jpg', ScreenSaveActive: '1' } } },
  });
  tree(HKLM, {
    SOFTWARE: { Microsoft: { 'Windows NT': { CurrentVersion: { __props: { ProductName: 'Windows 10 Pro', DisplayVersion: '23H2', CurrentBuild: '22631', EditionID: 'Professional', RegisteredOwner: 'alumno' } } }, PowerShell: { 3: { PowerShellEngine: { __props: { PowerShellVersion: '5.1.22621.1' } } } } } },
    SYSTEM: { CurrentControlSet: { Services: { Spooler: { __props: { Start: 2, DisplayName: 'Print Spooler', ImagePath: 'C:\\Windows\\System32\\spoolsv.exe' } }, WinRM: { __props: { Start: 3, DisplayName: 'Windows Remote Management (WS-Management)' } } } } },
  });
  return { C, HKCU, HKLM };
}
function buildProcs() {
  const L = [['chrome', 4120, 182.34, 312.5, 'Google LLC'], ['chrome', 6644, 45.12, 128.4, 'Google LLC'], ['chrome', 8812, 12.06, 96.7, 'Google LLC'], ['Code', 5520, 96.41, 410.2, 'Microsoft Corporation'],
    ['explorer', 3384, 74.5, 152.9, 'Microsoft Corporation'], ['msedge', 9120, 33.2, 188.1, 'Microsoft Corporation'], ['notepad', 5120, 0.42, 18.3, 'Microsoft Corporation'], ['OneDrive', 7712, 8.91, 64.2, 'Microsoft Corporation'],
    ['pwsh', 7348, 6.25, 98.6, 'Microsoft Corporation'], ['svchost', 1020, 15.3, 24.1], ['svchost', 1188, 3.2, 12.9], ['svchost', 2240, 41.7, 56.4], ['Teams', 10244, 120.8, 520.7, 'Microsoft Corporation'],
    ['WINWORD', 11320, 22.4, 210.3, 'Microsoft Corporation'], ['spoolsv', 2968, 1.1, 14.2], ['lsass', 812, 9.8, 22.5], ['System', 4, 610.2, 0.1], ['Idle', 0, 0, 0.01]];
  return L.map(r => mkProc(r[0], r[1], r[2], r[3], r[4]));
}
const SYSPROC = new Set(['svchost', 'spoolsv', 'lsass', 'system', 'idle']);
const PROC_VIEW = [{ h: 'NPM(K)', f: o => numDisp(o.NPM / 1024 | 0), r: 1 }, { h: 'PM(M)', f: o => fixed(o.PM / MB, 2), r: 1 }, { h: 'WS(M)', f: o => fixed(o.WS / MB, 2), r: 1 }, { h: 'CPU(s)', f: o => o.CPU === null ? '' : fixed(o.CPU, 2), r: 1 }, { h: 'Id', p: 'Id', r: 1 }, { h: 'SI', p: 'SI', r: 1 }, { h: 'ProcessName', p: 'ProcessName' }];
function mkProc(name, id, cpu, wsMB, company) {
  const sys = SYSPROC.has(name.toLowerCase());
  const o = mk('System.Diagnostics.Process', { Name: name, Id: id, ProcessName: name, CPU: cpu, WS: Math.round(wsMB * MB), PM: Math.round(wsMB * 0.82 * MB), NPM: Math.round(8 + wsMB / 9) * 1024, Handles: Math.round(180 + wsMB * 3.1), SI: sys ? 0 : 1, StartTime: ago(sys ? 2 : 0, sys ? 8 : 9), Path: sys ? 'C:\\Windows\\System32\\' + name.toLowerCase() + '.exe' : (name === 'pwsh' ? 'C:\\Program Files\\PowerShell\\7\\pwsh.exe' : 'C:\\Program Files\\' + name + '\\' + name + '.exe'), Company: company || 'Microsoft Corporation' },
    PROC_VIEW, { __s: x => `System.Diagnostics.Process (${x.Name})`, __lv: ['Id', 'Handles', 'CPU', 'SI', 'Name'], __m: { kill: x => { stopProc(x); return undefined; }, refresh: () => undefined, waitforexit: () => true } });
  return o;
}
function stopProc(x) { const i = S.procs.indexOf(x); if (i >= 0) S.procs.splice(i, 1); }
const SVC_VIEW = [{ h: 'Status', p: 'Status' }, { h: 'Name', p: 'Name' }, { h: 'DisplayName', p: 'DisplayName' }];
function mkSvc(st, name, dn, start) {
  return mk('System.ServiceProcess.ServiceController', { Status: st, Name: name, DisplayName: dn, StartType: start || (st === 'Running' ? 'Automatic' : 'Manual'), ServiceName: name, CanStop: st === 'Running', MachineName: '.' }, SVC_VIEW,
    { __s: x => x.Name, __m: { start: x => { x.Status = 'Running'; x.CanStop = true; }, stop: x => { x.Status = 'Stopped'; x.CanStop = false; }, refresh: () => undefined } });
}
function buildSvcs(extra) {
  const L = [['Running', 'BITS', 'Background Intelligent Transfer Service'], ['Running', 'Dhcp', 'DHCP Client'], ['Running', 'Dnscache', 'DNS Client'], ['Running', 'EventLog', 'Windows Event Log'],
    ['Stopped', 'MSSQLSERVER', 'SQL Server (MSSQLSERVER)', 'Automatic'], ['Stopped', 'RemoteRegistry', 'Remote Registry', 'Disabled'], ['Running', 'Spooler', 'Print Spooler'], ['Stopped', 'sshd', 'OpenSSH SSH Server'],
    ['Running', 'Themes', 'Themes'], ['Stopped', 'W32Time', 'Windows Time'], ['Stopped', 'WinRM', 'Windows Remote Management (WS-Management)'], ['Running', 'WSearch', 'Windows Search'], ['Running', 'wuauserv', 'Windows Update']];
  return L.concat(extra || []).sort((a, b) => a[1].localeCompare(b[1])).map(r => mkSvc(r[0], r[1], r[2], r[3]));
}
const REMOTE = {
  'srv-web01': { ip: '10.0.0.21', os: 'Microsoft Windows Server 2022 Standard', extra: [['Running', 'W3SVC', 'World Wide Web Publishing Service'], ['Running', 'WAS', 'Windows Process Activation Service']] },
  'srv-sql01': { ip: '10.0.0.22', os: 'Microsoft Windows Server 2022 Standard', extra: [['Running', 'SQLSERVERAGENT', 'SQL Server Agent (MSSQLSERVER)']] },
  'srv-dc01': { ip: '10.0.0.10', os: 'Microsoft Windows Server 2022 Datacenter', extra: [['Running', 'NTDS', 'Active Directory Domain Services'], ['Running', 'DNS', 'DNS Server']] },
};
function remoteInfo(name) { const l = String(name).toLowerCase(); if (l === 'localhost' || l === '.' || l === 'pc-alumno' || l === '127.0.0.1') return { local: true, name: 'PC-ALUMNO' }; const r = REMOTE[l]; return r ? Object.assign({ name: String(name).toUpperCase() }, r) : null; }
function remoteSvcs(name) {
  const k = name.toLowerCase();
  if (!S.remoteSvcs[k]) { const r = REMOTE[k]; S.remoteSvcs[k] = buildSvcs(r.extra); S.remoteSvcs[k].forEach(s => { if (s.Name === 'WinRM') { s.Status = 'Running'; s.StartType = 'Automatic'; } if (k === 'srv-sql01' && s.Name === 'MSSQLSERVER') s.Status = 'Running'; }); }
  return S.remoteSvcs[k];
}
const curSvcs = () => S.remote ? remoteSvcs(S.remote) : S.svcs;
const EVENTS = [
  [0, 3, 7036, 'Information', 'Service Control Manager', 'The Windows Update service entered the running state.'],
  [0, 5, 7000, 'Error', 'Service Control Manager', 'The SQL Server (MSSQLSERVER) service failed to start due to the following error: The service did not start due to a logon failure.'],
  [0, 8, 1014, 'Warning', 'Microsoft-Windows-DNS-Client', 'Name resolution for the name wpad timed out after none of the configured DNS servers responded.'],
  [1, 2, 6005, 'Information', 'EventLog', 'The Event log service was started.'],
  [1, 2, 41, 'Critical', 'Microsoft-Windows-Kernel-Power', 'The system has rebooted without cleanly shutting down first.'],
  [1, 6, 10016, 'Warning', 'Microsoft-Windows-DistributedCOM', 'The application-specific permission settings do not grant Local Activation permission.'],
  [2, 1, 7040, 'Information', 'Service Control Manager', 'The start type of the Background Intelligent Transfer Service service was changed from demand start to auto start.'],
  [2, 4, 7023, 'Error', 'Service Control Manager', 'The Windows Time service terminated with the following error: The device is not ready.'],
  [3, 9, 1074, 'Information', 'User32', 'The process C:\\Windows\\system32\\winlogon.exe has initiated the restart of computer PC-ALUMNO.'],
];
const LEVELS = { Critical: 1, Error: 2, Warning: 3, Information: 4 };
function mkEvent(e, log) {
  const t = new Date(); t.setDate(t.getDate() - e[0]); t.setHours(t.getHours() - e[1]);
  return mk('System.Diagnostics.Eventing.Reader.EventLogRecord', { TimeCreated: t, ProviderName: e[4], Id: e[2], Level: LEVELS[e[3]], LevelDisplayName: e[3], LogName: log, MachineName: 'PC-ALUMNO', Message: e[5] },
    [{ h: 'TimeCreated', f: o => dateFmt(o.TimeCreated, 'G') }, { h: 'Id', p: 'Id', r: 1 }, { h: 'LevelDisplayName', p: 'LevelDisplayName' }, { h: 'Message', p: 'Message' }], { __grp: '   ProviderName: ' + e[4] });
}
const PSVER = { Major: 7, Minor: 4, Patch: 6 };
function psVersionTable() {
  const h = new HT();
  const ver = mk('System.Management.Automation.SemanticVersion', { Major: 7, Minor: 4, Patch: 6, PreReleaseLabel: null, BuildLabel: null }, ['Major', 'Minor', 'Patch', 'PreReleaseLabel', 'BuildLabel'].map(h => ({ h, p: h })), { __s: () => '7.4.6' });
  h.set('PSVersion', ver); h.set('PSEdition', 'Core'); h.set('GitCommitId', '7.4.6'); h.set('OS', 'Microsoft Windows 10.0.22631'); h.set('Platform', 'Win32NT');
  h.set('PSCompatibleVersions', ['1.0', '2.0', '3.0', '4.0', '5.0', '5.1', '6.0', '7.0']); h.set('PSRemotingProtocolVersion', '2.3'); h.set('SerializationVersion', '1.1.0.1'); h.set('WSManStackVersion', '3.0');
  return h;
}
Object.assign(AUTO, {
  true: () => true, false: () => false, null: () => null, home: () => 'C:\\Users\\alumno', pshome: () => 'C:\\Program Files\\PowerShell\\7',
  psversiontable: () => S.psvt || (S.psvt = psVersionTable()), error: () => S.errors, pid: () => 7348, iswindows: () => true, islinux: () => false, ismacos: () => false,
  '?': () => S.lastOk, pwd: () => pathInfo(S.cwd), profile: () => 'C:\\Users\\alumno\\Documents\\PowerShell\\Microsoft.PowerShell_profile.ps1',
  host: () => mk('System.Management.Automation.Internal.Host.InternalHost', { Name: 'ConsoleHost', Version: '7.4.6', InstanceId: '8f2b6c1e-6a1d-4c4b-9f0e-2a7d3c5e9b10', CurrentCulture: 'es-ES', CurrentUICulture: 'es-ES' }, 'list'),
  executioncontext: () => mk('System.Management.Automation.EngineIntrinsics', { SessionState: mk('SessionState', { Path: mk('PathIntrinsics', { CurrentLocation: S.cwd }) }) }),
  psculture: () => 'es-ES', psuiculture: () => 'es-ES', lastexitcode: () => S.lastExit,
});
function pathInfo(p) { return mk('System.Management.Automation.PathInfo', { Path: p }, null, { __s: () => p, __get: l => l === 'drive' ? p.split(':')[0] : l === 'providerpath' ? p : undefined }); }
/* ---------- Cmdlets: descubrimiento, salida, canalización y datos ---------- */
const MODS = { Core: 'Microsoft.PowerShell.Core', Mgmt: 'Microsoft.PowerShell.Management', Util: 'Microsoft.PowerShell.Utility', Sec: 'Microsoft.PowerShell.Security', Diag: 'Microsoft.PowerShell.Diagnostics', Cim: 'CimCmdlets', Tasks: 'ScheduledTasks', Get: 'PowerShellGet', WSMan: 'Microsoft.WSMan.Management', Net: 'NetTCPIP' };
const MODVER = { Tasks: '1.0.0.0', Get: '2.2.5', Net: '1.0.0.0' };
const fmtLines = lines => ({ __fmt: 'lines', lines });
const cmdInfoView = [{ h: 'CommandType', p: 'CommandType' }, { h: 'Name', p: 'Name' }, { h: 'Version', p: 'Version' }, { h: 'Source', p: 'Source' }];
const cmdInfo = (type, name, ver, src, extra) => mk(type === 'Alias' ? 'System.Management.Automation.AliasInfo' : type === 'Function' ? 'System.Management.Automation.FunctionInfo' : 'System.Management.Automation.CmdletInfo', Object.assign({ CommandType: type, Name: name, Version: ver, Source: src }, extra || {}), cmdInfoView, { __s: () => name });
function allCommands() {
  const L = [];
  for (const [a, t] of Object.entries(ALIASES)) L.push(cmdInfo('Alias', a + ' -> ' + t, '', '', { Definition: t, ResolvedCommandName: t, an: a }));
  for (const [a, t] of S.aliases) L.push(cmdInfo('Alias', a + ' -> ' + t, '', '', { Definition: t, ResolvedCommandName: t, an: a }));
  for (const f of S.funcs.values()) L.push(cmdInfo('Function', f.name, '', '', { Definition: f.src || '' }));
  for (const d of CMDS.values()) L.push(cmdInfo(d.ctype || 'Cmdlet', d.name, MODVER[d.mod] || '7.0.0.0', MODS[d.mod], { Verb: d.name.split('-')[0], Noun: d.name.split('-')[1] || '', ModuleName: MODS[d.mod] }));
  for (const a of Object.keys(APPS)) L.push(cmdInfo('Application', a + '.exe', '10.0.22621.1', 'C:\\Windows\\system32\\' + a + '.exe'));
  return L;
}
const cmdName = o => o.an || String(o.Name).split(' -> ')[0];
cmd('Get-Command', 'gcm', 'Core', 'Obtiene todos los comandos: cmdlets, funciones, alias y aplicaciones.', '*Name:string[],Verb:string[],Noun:string[],Module|ModuleName:string[],CommandType|Type:string[],TotalCount:int,?Syntax,?ListImported', (p, input, ctx) => {
  let L = allCommands().filter(o => o.CommandType !== 'Application' || p.name);
  const names = strs(p.name), out = [];
  if (p.verb) L = L.filter(o => o.CommandType !== 'Alias' && strs(p.verb).some(v => wildcard(v).test(cmdName(o).split('-')[0])) && cmdName(o).includes('-'));
  if (p.noun) L = L.filter(o => o.CommandType !== 'Alias' && strs(p.noun).some(v => wildcard(v).test(cmdName(o).split('-').slice(1).join('-'))));
  if (p.module) L = L.filter(o => strs(p.module).some(m => wildcard(m).test(o.Source)));
  if (p.commandtype) L = L.filter(o => strs(p.commandtype).some(t => wildcard(t).test(o.CommandType)));
  if (names.length) {
    for (const n of names) {
      const hits = L.filter(o => wildcard(n).test(cmdName(o)));
      if (!hits.length && !hasWild(n)) ctx.err(`The term '${n}' is not recognized as a name of a cmdlet, function, script file, or executable program.\nCheck the spelling of the name, or if a path was included, verify that the path is correct and try again.`, 'System.Management.Automation.CommandNotFoundException', 'ObjectNotFound', n);
      out.push(...hits);
    }
  } else out.push(...L);
  const ord = { Alias: 0, Function: 1, Cmdlet: 2, Application: 3 };
  out.sort((a, b) => ord[a.CommandType] - ord[b.CommandType] || cmdName(a).localeCompare(cmdName(b)));
  if (p.syntax) return out.map(o => { const d = CMDS.get((o.Definition || cmdName(o)).toLowerCase()); return d ? syntaxOf(d) : o.Definition || cmdName(o); });
  return p.totalcount ? out.slice(0, p.totalcount) : out;
}, [['Get-Command', 'Lista todos los comandos disponibles'], ['Get-Command -Verb Get -Noun *Service*', 'Comandos que obtienen algo relacionado con servicios'], ['Get-Command *process*', 'Busca comandos por nombre con comodines']]);

function syntaxOf(d) {
  if (d.node) return d.name + ' ' + (d.node.params || []).map(p => p.type === 'switch' ? `[-${p.name}]` : `[[-${p.name}] <${p.type || 'Object'}>]`).join(' ');
  return d.name + ' ' + d.ps.map(s => { const t = '<' + s.type + '>'; if (s.sw) return `[-${s.name}]`; if (s.pos >= 0) return `[[-${s.name}] ${t}]`; return `[-${s.name} ${t}]`; }).join(' ') + ' [<CommonParameters>]';
}
const learnUrl = d => `https://learn.microsoft.com/powershell/module/${MODS[d.mod].toLowerCase()}/${d.name.toLowerCase()}`;
function commentHelp(src) {
  const m = /<#([\s\S]*?)#>/.exec(src || ''); if (!m) return null;
  const sec = {}; let cur = null;
  for (const line of m[1].split('\n')) { const h = /^\s*\.(\w+)\s*(.*)$/.exec(line); if (h) { cur = h[1].toUpperCase(); sec[cur] = (sec[cur] ? sec[cur] + '\n' : '') + h[2]; } else if (cur) sec[cur] += '\n' + line.trim(); }
  return sec;
}
const ABOUT = { about_operators: 'Describe los operadores de PowerShell: aritméticos (+ - * / %), de asignación, de comparación (-eq -ne -gt -lt -like -match), lógicos (-and -or -not) y otros como -f, -split, -join y -replace.', about_comparison_operators: 'Los operadores de comparación no distinguen mayúsculas de minúsculas (-eq). Para distinguirlas usa la variante con c: -ceq, -clike, -cmatch.', about_if: 'La instrucción if ejecuta un bloque cuando la condición es verdadera. Admite elseif y else.', about_foreach: 'La instrucción foreach recorre los elementos de una colección: foreach ($x in $coleccion) { ... }', about_functions: 'Una función es un bloque de código con nombre. Declara parámetros con param() y devuelve todo lo que escribe en la canalización.', about_execution_policies: 'Las directivas de ejecución (Restricted, AllSigned, RemoteSigned, Unrestricted, Bypass) controlan qué scripts se pueden ejecutar. No son una barrera de seguridad, sino una protección contra ejecuciones accidentales.', about_remote: 'PowerShell Remoting usa WS-Management (WinRM) o SSH para ejecutar comandos en equipos remotos con Invoke-Command, Enter-PSSession y New-PSSession.', about_try_catch_finally: 'try contiene el código que puede fallar; catch atrapa los errores terminantes; finally se ejecuta siempre. Los errores no terminantes necesitan -ErrorAction Stop para llegar a catch.', about_pipelines: 'La canalización (|) envía los objetos que produce un comando al siguiente, uno a uno.', about_variables: 'Las variables empiezan por $ y pueden guardar cualquier objeto. No distinguen mayúsculas de minúsculas.', about_hash_tables: 'Una tabla hash (@{}) guarda pares clave-valor. Accede con $h.Clave o $h["Clave"].', about_scopes: 'Los ámbitos (Global, Script, Local) controlan dónde es visible una variable. Una función ve las variables de quien la llama, pero sus asignaciones son locales.', about_splatting: 'El splatting pasa parámetros desde una tabla hash: $p = @{Name="chrome"}; Get-Process @p', about_profiles: 'El perfil ($PROFILE) es un script que se ejecuta al iniciar PowerShell. Sirve para cargar alias, funciones y módulos.' };
cmd('Get-Help', 'help,man', 'Core', 'Muestra información de ayuda sobre comandos y conceptos de PowerShell.', '*Name:string,?Examples,?Detailed,?Full,?Online,Parameter:string,Category:string[]', (p, input, ctx) => {
  const name = p.name ? toStr(p.name) : '';
  if (!name) return fmtLines(['', 'TOPIC', '    Ayuda de PowerShell (simulador)', '', 'SHORT DESCRIPTION', '    Muestra ayuda sobre cmdlets y conceptos de PowerShell.', '', 'LONG DESCRIPTION', '    Ejemplos:', '      Get-Help Get-Process            Ayuda de un cmdlet', '      Get-Help Get-Process -Examples  Solo los ejemplos', '      Get-Help *service*              Busca temas con comodines', '      Get-Help about_Operators        Temas conceptuales (about_*)', '', '    Para descargar la ayuda completa usa Update-Help.', '']);
  if (/^about_/i.test(name)) {
    const keys = Object.keys(ABOUT).filter(k => wildcard(name).test(k));
    if (!keys.length) ctx.stop(`Get-Help could not find ${name} in a help file in this session.`, 'Microsoft.PowerShell.Commands.HelpNotFoundException', 'ResourceUnavailable', name);
    if (keys.length > 1) return keys.map(k => pso({ Name: k, Category: 'HelpFile', Module: '', Synopsis: ABOUT[k].split('.')[0] + '.' }));
    const k = keys[0];
    return fmtLines(['', 'TOPIC', '    ' + k, '', 'SHORT DESCRIPTION', '    ' + ABOUT[k], '', 'SEE ALSO', { t: '    https://learn.microsoft.com/powershell/module/microsoft.powershell.core/about/' + k, c: 'link' }, '']);
  }
  if (hasWild(name)) {
    const L = [...CMDS.values()].filter(d => wildcard(name).test(d.name)).map(d => pso({ Name: d.name, Category: 'Cmdlet', Module: MODS[d.mod], Synopsis: d.syn }));
    for (const k of Object.keys(ABOUT)) if (wildcard(name).test(k)) L.push(pso({ Name: k, Category: 'HelpFile', Module: '', Synopsis: ABOUT[k].split('.')[0] + '.' }));
    for (const f of S.funcs.values()) if (wildcard(name).test(f.name)) L.push(pso({ Name: f.name, Category: 'Function', Module: '', Synopsis: (commentHelp(f.src) || {}).SYNOPSIS || f.name }));
    return L;
  }
  const r = resolveCmd(name);
  if (!r || r.kind === 'Script' || r.kind === 'Application') ctx.stop(`Get-Help could not find ${name} in a help file in this session. To download updated help topics type: "Update-Help".`, 'Microsoft.PowerShell.Commands.HelpNotFoundException', 'ResourceUnavailable', name);
  if (r.kind === 'Function') {
    const f = r.f, h = commentHelp(f.src) || {};
    const L = ['', 'NAME', '    ' + f.name, '', 'SYNOPSIS', '    ' + (h.SYNOPSIS || 'No hay ayuda basada en comentarios para esta función.').trim(), '', 'SYNTAX', '    ' + syntaxOf({ name: f.name, node: f }), ''];
    if (h.DESCRIPTION) L.push('DESCRIPTION', ...h.DESCRIPTION.trim().split('\n').map(x => '    ' + x), '');
    if (h.EXAMPLE) L.push('EXAMPLES', ...h.EXAMPLE.trim().split('\n').map(x => '    ' + x), '');
    return fmtLines(L);
  }
  const d = r.def;
  if (p.online) return fmtLines(['', 'Abriría la ayuda en línea en el navegador:', { t: learnUrl(d), c: 'link' }, '']);
  const head = ['', 'NAME', '    ' + d.name, '', 'SYNOPSIS', '    ' + d.syn, ''];
  if (p.parameter) {
    const s = findParam(d, toStr(p.parameter));
    if (!s) ctx.stop(`No parameter matches criteria ${toStr(p.parameter)}.`, 'Microsoft.PowerShell.Commands.HelpNotFoundException', 'ObjectNotFound');
    return fmtLines(['', `-${s.name}${s.sw ? '' : ' <' + s.type + '>'}`, '', `    Required?                    false`, `    Position?                    ${s.pos >= 0 ? s.pos : 'named'}`, `    Accept pipeline input?       ${s.pos === 0 ? 'true (ByValue)' : 'false'}`, `    Aliases                      ${s.al.length ? s.al.join(', ') : 'None'}`, `    Accept wildcard characters?  ${/name|path|property/i.test(s.name) ? 'true' : 'false'}`, '']);
  }
  if (p.examples) {
    const L = head.slice();
    if (!d.ex.length) L.push('    (Este cmdlet no tiene ejemplos en el simulador.)', '');
    d.ex.forEach(([c, desc], i) => L.push(`    --------- Example ${i + 1}: ${desc} ---------`, '', { t: '    PS C:\\> ' + c, c: 'cmdline' }, ''));
    return fmtLines(L);
  }
  const L = head.concat(['SYNTAX', '    ' + syntaxOf(d), '']);
  if (d.aliases.length) L.push('ALIASES', ...d.aliases.map(a => '    ' + a), '');
  if (p.full || p.detailed) { L.push('PARAMETERS'); for (const s of d.ps) L.push(`    -${s.name}${s.sw ? '' : ' <' + s.type + '>'}`, `        Position? ${s.pos >= 0 ? s.pos : 'named'}`, ''); }
  if (S.helpUpdated) L.push('DESCRIPTION', '    ' + d.syn, '', 'RELATED LINKS', { t: '    Online Version: ' + learnUrl(d), c: 'link' }, '', 'REMARKS', `    To see the examples, type: "Get-Help ${d.name} -Examples".`, `    For more information, type: "Get-Help ${d.name} -Detailed".`, `    For technical information, type: "Get-Help ${d.name} -Full".`, `    For online help, type: "Get-Help ${d.name} -Online"`, '');
  else L.push('REMARKS', '    Get-Help cannot find the Help files for this cmdlet on this computer. It is displaying only partial help.', '        -- To download and install Help files for the module that includes this cmdlet, use Update-Help.', `        -- To view the Help topic for this cmdlet online, type: "Get-Help ${d.name} -Online" or`, '           go to https://go.microsoft.com/fwlink/?LinkID=2096814.', '');
  return fmtLines(L);
}, [['Get-Help Get-Process', 'Ayuda básica de un cmdlet'], ['Get-Help Get-Process -Examples', 'Solo los ejemplos'], ['Get-Help about_Operators', 'Un tema conceptual']]);
cmd('Update-Help', '', 'Core', 'Descarga e instala los archivos de ayuda más recientes.', '*Module:string[],UICulture:string[],?Force,Scope', () => {
  hostWrite('Updating Help for module Microsoft.PowerShell.Management', 'dim'); hostWrite('Updating Help for module Microsoft.PowerShell.Utility', 'dim'); hostWrite('Updating Help for module Microsoft.PowerShell.Core', 'dim');
  hostWrite('Ayuda actualizada (simulado). Prueba ahora: Get-Help Get-Process', 'ok'); S.helpUpdated = true;
});

/* Get-Member */
const COMMON_M = ['Equals:bool Equals(System.Object obj)', 'GetHashCode:int GetHashCode()', 'GetType:type GetType()', 'ToString:string ToString()'];
const TYPE_M = {
  'System.String': 'Clone:System.Object Clone()|CompareTo:int CompareTo(System.Object value)|Contains:bool Contains(string value)|EndsWith:bool EndsWith(string value)|IndexOf:int IndexOf(string value)|Insert:string Insert(int startIndex, string value)|LastIndexOf:int LastIndexOf(string value)|PadLeft:string PadLeft(int totalWidth)|PadRight:string PadRight(int totalWidth)|Remove:string Remove(int startIndex)|Replace:string Replace(string oldValue, string newValue)|Split:string[] Split(string separator)|StartsWith:bool StartsWith(string value)|Substring:string Substring(int startIndex, int length)|ToCharArray:char[] ToCharArray()|ToLower:string ToLower()|ToUpper:string ToUpper()|Trim:string Trim()|TrimEnd:string TrimEnd()|TrimStart:string TrimStart()',
  'System.Int32': 'CompareTo:int CompareTo(int value)|GetTypeCode:System.TypeCode GetTypeCode()', 'System.Double': 'CompareTo:int CompareTo(double value)|GetTypeCode:System.TypeCode GetTypeCode()',
  'System.DateTime': 'AddDays:datetime AddDays(double value)|AddHours:datetime AddHours(double value)|AddMinutes:datetime AddMinutes(double value)|AddMonths:datetime AddMonths(int months)|AddYears:datetime AddYears(int value)|Subtract:timespan Subtract(datetime value)|ToLongDateString:string ToLongDateString()|ToShortDateString:string ToShortDateString()|ToShortTimeString:string ToShortTimeString()',
  'System.Object[]': 'Clone:System.Object Clone()|Contains:bool Contains(System.Object value)|CopyTo:void CopyTo(array array, int index)|ForEach:Object[] ForEach(scriptblock expression)|GetEnumerator:System.Collections.IEnumerator GetEnumerator()|IndexOf:int IndexOf(System.Object value)|Where:Object[] Where(scriptblock expression)',
  'System.Collections.Hashtable': 'Add:void Add(System.Object key, System.Object value)|Clear:void Clear()|Clone:System.Object Clone()|Contains:bool Contains(System.Object key)|ContainsKey:bool ContainsKey(System.Object key)|ContainsValue:bool ContainsValue(System.Object value)|GetEnumerator:System.Collections.IDictionaryEnumerator GetEnumerator()|Remove:void Remove(System.Object key)',
  'System.Diagnostics.Process': 'CloseMainWindow:bool CloseMainWindow()|Kill:void Kill()|Refresh:void Refresh()|WaitForExit:bool WaitForExit(int milliseconds)',
  'System.ServiceProcess.ServiceController': 'Pause:void Pause()|Refresh:void Refresh()|Start:void Start()|Stop:void Stop()|WaitForStatus:void WaitForStatus(System.ServiceProcess.ServiceControllerStatus desiredStatus)',
  'System.IO.FileInfo': 'CopyTo:System.IO.FileInfo CopyTo(string destFileName)|Delete:void Delete()|MoveTo:void MoveTo(string destFileName)|OpenText:System.IO.StreamReader OpenText()',
  'System.IO.DirectoryInfo': 'CreateSubdirectory:System.IO.DirectoryInfo CreateSubdirectory(string path)|Delete:void Delete()|GetDirectories:System.IO.DirectoryInfo[] GetDirectories()|GetFiles:System.IO.FileInfo[] GetFiles()',
};
const TYPE_P = { 'System.String': [['Chars', 'ParameterizedProperty', 'char Chars(int index) {get;}'], ['Length', 'Property', 'int Length {get;}']], 'System.Object[]': [['Count', 'AliasProperty', 'Count = Length'], ['IsFixedSize', 'Property', 'bool IsFixedSize {get;}'], ['Length', 'Property', 'int Length {get;}'], ['Rank', 'Property', 'int Rank {get;}']], 'System.Collections.Hashtable': [['Count', 'Property', 'int Count {get;}'], ['IsReadOnly', 'Property', 'bool IsReadOnly {get;}'], ['Keys', 'Property', 'System.Collections.ICollection Keys {get;}'], ['Values', 'Property', 'System.Collections.ICollection Values {get;}']], 'System.DateTime': 'Date,Day,DayOfWeek,DayOfYear,Hour,Kind,Millisecond,Minute,Month,Second,Ticks,TimeOfDay,Year'.split(',').map(k => [k, 'Property', `${/Date|TimeOfDay/.test(k) && k !== 'DayOfYear' ? (k === 'Date' ? 'datetime' : 'timespan') : k === 'DayOfWeek' ? 'System.DayOfWeek' : k === 'Kind' ? 'System.DateTimeKind' : k === 'Ticks' ? 'long' : 'int'} ${k} {get;}`]) };
const PROC_ALIAS = { Name: 'Name = ProcessName', WS: 'WS = WorkingSet64', PM: 'PM = PagedMemorySize64', NPM: 'NPM = NonpagedSystemMemorySize64', Handles: 'Handles = Handlecount' };
function kw(v) { const t = typeName(v); return t === null ? 'System.Object' : { 'System.String': 'string', 'System.Int32': 'int', 'System.Int64': 'long', 'System.Double': 'double', 'System.Boolean': 'bool', 'System.DateTime': 'datetime', 'System.Object[]': 'Object[]' }[t] || t; }
const GM_VIEW = [{ h: 'Name', p: 'Name' }, { h: 'MemberType', p: 'MemberType' }, { h: 'Definition', p: 'Definition' }];
function membersOf(o, t) {
  const L = [], add = (n, mt, d) => L.push(mk('Microsoft.PowerShell.Commands.MemberDefinition', { TypeName: t, Name: n, MemberType: mt, Definition: d }, GM_VIEW, { __grp: '   TypeName: ' + t }));
  for (const s of COMMON_M.concat((TYPE_M[t] || '').split('|').filter(Boolean))) { const [n, d] = s.split(/:(.+)/); add(n, 'Method', d); }
  if (TYPE_P[t]) for (const [n, mt, d] of TYPE_P[t]) add(n, mt, d);
  else if (o && typeof o === 'object' && !(o instanceof HT) && !Array.isArray(o) && !(o instanceof Date) && !(o instanceof SB)) {
    for (const k of Object.keys(o)) {
      if (t === 'System.Diagnostics.Process' && PROC_ALIAS[k]) add(k, 'AliasProperty', PROC_ALIAS[k]);
      else if (o.__pc || /^PS(Path|ParentPath|ChildName|IsContainer|ComputerName)$/.test(k)) add(k, 'NoteProperty', `${kw(o[k])} ${k}=${cell(o[k])}`);
      else add(k, (t === 'System.Diagnostics.Process' && /^(CPU|Company|Path)$/.test(k)) ? 'ScriptProperty' : 'Property', `${kw(o[k])} ${k} {get;}`);
    }
  }
  const order = { AliasProperty: 0, Event: 1, Method: 2, NoteProperty: 3, ParameterizedProperty: 4, Property: 5, ScriptProperty: 6 };
  return L.sort((a, b) => order[a.MemberType] - order[b.MemberType] || a.Name.localeCompare(b.Name, 'en', { sensitivity: 'base' }));
}
cmd('Get-Member', 'gm', 'Util', 'Obtiene las propiedades y los métodos de los objetos.', '*Name:string[],InputObject,MemberType|Type:string[],?Static,?Force', (p, input, ctx) => {
  const objs = p.inputobject !== undefined ? [p.inputobject] : (input || []);
  if (!objs.filter(x => x !== null && x !== undefined).length) ctx.stop('You must specify an object for the Get-Member cmdlet.', 'System.InvalidOperationException', 'CloseError');
  const seen = new Set(), out = [];
  for (const o of objs) {
    if (o === null || o === undefined) continue;
    const t = typeName(o); if (seen.has(t)) continue; seen.add(t);
    let ms = membersOf(o, t);
    if (p.membertype) { const ts = strs(p.membertype).map(x => x.toLowerCase()); ms = ms.filter(m => ts.some(x => x === m.MemberType.toLowerCase() || (x === 'properties' && /property/i.test(m.MemberType)) || (x === 'methods' && m.MemberType === 'Method'))); }
    if (p.name) ms = ms.filter(m => strs(p.name).some(n => wildcard(n).test(m.Name)));
    out.push(...ms);
  }
  return out;
}, [['Get-Process | Get-Member', 'Propiedades y métodos de un proceso'], ['"hola" | Get-Member -MemberType Method', 'Solo los métodos de una cadena']]);
cmd('Get-Alias', 'gal', 'Util', 'Obtiene los alias de la sesión actual.', '*Name:string[],Definition:string[],Exclude:string[]', (p, input, ctx) => {
  let L = allCommands().filter(o => o.CommandType === 'Alias');
  if (p.name) { const ns = strs(p.name); L = L.filter(o => ns.some(n => wildcard(n).test(o.an))); if (!L.length && !ns.some(hasWild)) ctx.err(`This command cannot find a matching alias because an alias with the name '${ns[0]}' does not exist.`, 'System.Management.Automation.ItemNotFoundException', 'ObjectNotFound', ns[0]); }
  if (p.definition) L = L.filter(o => strs(p.definition).some(n => wildcard(n).test(o.Definition)));
  return L.sort((a, b) => a.an.localeCompare(b.an));
}, [['Get-Alias ls', '¿A qué cmdlet apunta ls?'], ['Get-Alias -Definition Get-ChildItem', 'Todos los alias de Get-ChildItem']]);
cmd('Set-Alias', 'sal,New-Alias,nal', 'Util', 'Crea o cambia un alias para un cmdlet o comando.', '*Name:string,*Value:string,Description:string,Scope,?Force,?PassThru', p => { S.aliases.set(toStr(p.name).toLowerCase(), toStr(p.value)); });
const VERBS = { Common: 'Add a,Clear cl,Close cs,Copy cp,Enter et,Exit ex,Find fd,Format f,Get g,Hide h,Join j,Lock lk,Move m,New n,Open op,Optimize om,Pop pop,Push pu,Redo re,Remove r,Rename rn,Reset rs,Resize rz,Search sr,Select sc,Set s,Show sh,Skip sk,Split sl,Step st,Switch sw,Undo un,Unlock uk,Watch wc', Data: 'Backup ba,Checkpoint ch,Compare cr,Compress cm,Convert cv,ConvertFrom cf,ConvertTo ct,Dismount dm,Edit ed,Expand en,Export ep,Group gp,Import ip,Initialize in,Limit l,Merge mg,Mount mt,Out o,Publish pb,Restore rr,Save sv,Sync sy,Unpublish ub,Update ud', Lifecycle: 'Approve ap,Assert as,Build bd,Complete cmp,Confirm cn,Deny dn,Deploy dp,Disable d,Enable e,Install is,Invoke i,Register rg,Request rq,Restart rt,Resume ru,Start sa,Stop sp,Submit sb,Suspend ss,Uninstall us,Unregister ur,Wait w', Diagnostic: 'Debug db,Measure ms,Ping pi,Repair rp,Resolve rv,Test t,Trace tr', Communications: 'Connect cc,Disconnect dc,Read rd,Receive rc,Send sd,Write wr', Security: 'Block bl,Grant gr,Protect pt,Revoke rk,Unblock ul,Unprotect up', Other: 'Use u' };
cmd('Get-Verb', '', 'Util', 'Obtiene los verbos aprobados para nombres de comandos (Verbo-Sustantivo).', '*Verb:string[],Group:string[]', p => {
  const L = []; for (const [g, list] of Object.entries(VERBS)) for (const x of list.split(',')) { const [v, a] = x.split(' '); L.push(mk('System.Management.Automation.VerbInfo', { Verb: v, AliasPrefix: a, Group: g })); }
  return L.filter(o => (!p.verb || strs(p.verb).some(v => wildcard(v).test(o.Verb))) && (!p.group || strs(p.group).some(g => wildcard(g).test(o.Group)))).sort((a, b) => a.Verb.localeCompare(b.Verb));
}, [['Get-Verb', 'Todos los verbos aprobados'], ['Get-Verb -Group Security', 'Verbos de un grupo']]);

/* Salida */
const FG = { black: 'c0', darkblue: 'c1', darkgreen: 'c2', darkcyan: 'c3', darkred: 'c4', darkmagenta: 'c5', darkyellow: 'c6', gray: 'c7', darkgray: 'c8', blue: 'c9', green: 'c10', cyan: 'c11', red: 'c12', magenta: 'c13', yellow: 'c14', white: 'c15' };
cmd('Write-Output', 'echo,write', 'Util', 'Envía objetos a la canalización (o a la consola si es el último comando).', '+InputObject|Object,?NoEnumerate', (p, input) => input && p.inputobject === undefined ? input : arr(p.inputobject));
cmd('Write-Host', '', 'Util', 'Escribe texto directamente en la consola (no en la canalización).', '+Object,?NoNewline,Separator,ForegroundColor|fg,BackgroundColor|bg', (p, input, ctx) => {
  const color = p.foregroundcolor ? toStr(p.foregroundcolor).toLowerCase() : '';
  if (color && !FG[color]) ctx.stop(`Cannot bind parameter 'ForegroundColor'. Cannot convert value "${toStr(p.foregroundcolor)}" to type "System.ConsoleColor". Error: "Unable to match the identifier name ${toStr(p.foregroundcolor)} to a valid enumerator name. Specify one of the following enumerator names and try again:\nBlack, DarkBlue, DarkGreen, DarkCyan, DarkRed, DarkMagenta, DarkYellow, Gray, DarkGray, Blue, Green, Cyan, Red, Magenta, Yellow, White"`, PBE, 'InvalidArgument');
  const vals = p.object === undefined ? (input || []) : arr(p.object);
  hostWrite(vals.map(v => Array.isArray(v) ? v.map(toStr).join(' ') : toStr(v)).join(p.separator !== undefined ? toStr(p.separator) : ' '), color ? FG[color] : '', !!p.nonewline);
}, [['Write-Host "Hola" -ForegroundColor Green', 'Texto en color'], ['Write-Host "Sin salto " -NoNewline; Write-Host "de línea"', 'Varios textos en la misma línea']]);
cmd('Write-Warning', '', 'Util', 'Escribe un mensaje de advertencia.', '*Message:string', p => warn(toStr(p.message)));
cmd('Write-Verbose', '', 'Util', 'Escribe un mensaje detallado (solo visible con -Verbose).', '*Message:string', (p, i, ctx) => { if (p.verbose || toStr(getVar(ctx.sc, 'VerbosePreference')).toLowerCase() === 'continue') { closeOpen(); hostWrite('VERBOSE: ' + toStr(p.message), 'warn'); } });
cmd('Write-Debug', '', 'Util', 'Escribe un mensaje de depuración (visible con -Debug).', '*Message:string', (p, i, ctx) => { if (p.debug || toStr(getVar(ctx.sc, 'DebugPreference')).toLowerCase() === 'continue') { closeOpen(); hostWrite('DEBUG: ' + toStr(p.message), 'warn'); } });
cmd('Write-Error', '', 'Util', 'Escribe un error no terminante en el flujo de errores.', '*Message:string,Category,ErrorId:string,TargetObject', (p, input, ctx) => {
  const who = S.fstack.filter(Boolean).pop() || 'Write-Error';
  const e = mkErr(who, toStr(p.message), 'Microsoft.PowerShell.Commands.WriteErrorException', p.category ? toStr(p.category) : 'NotSpecified', p.targetobject); if (p.errorid) e.fqid = toStr(p.errorid);
  writeErr(e, p, ctx.sc);
});
cmd('Out-Null', '', 'Core', 'Descarta la salida en lugar de mostrarla.', 'InputObject', () => []);
cmd('Out-Host', 'oh', 'Core', 'Envía la salida a la consola.', 'InputObject,?Paging', (p, input) => { for (const l of formatOut(input || [])) S.lines.push(l); return []; });
cmd('Out-String', '', 'Util', 'Convierte los objetos en una única cadena de texto con formato.', 'InputObject,Width:int,?Stream', (p, input) => { const items = input || arr(p.inputobject); return p.stream ? formatOut(items).map(l => l.t) : textOf(items) + '\n'; });
cmd('Out-GridView', 'ogv', 'Util', 'Muestra la salida en una ventana interactiva (no disponible en el simulador).', 'Title:string,?PassThru', (p, input) => { warn('Out-GridView abre una ventana gráfica; en el simulador se muestra como tabla.'); return input || []; });
cmd('Read-Host', '', 'Util', 'Lee una línea de texto escrita por el usuario.', '*Prompt,?AsSecureString', p => { const ans = S.readHost.length ? S.readHost.shift() : 'alumno'; hostWrite((p.prompt !== undefined ? toStr(p.prompt) + ': ' : '') + ans + '   (respuesta simulada)', 'dim'); return p.assecurestring ? mk('System.Security.SecureString', { Length: ans.length }) : ans; });
cmd('Clear-Host', 'cls,clear', 'Core', 'Limpia la pantalla de la consola.', '', () => { S.clear = true; S.lines.length = 0; });
cmd('Get-History', 'h,history,ghy', 'Core', 'Obtiene la lista de comandos escritos en la sesión.', '*Id:int[],Count:int', p => { const L = S.history.map((c, i) => mk('Microsoft.PowerShell.Commands.HistoryInfo', { Id: i + 1, Duration: '0,042', CommandLine: c })); return p.count ? L.slice(-p.count) : L; });
cmd('Start-Sleep', 'sleep', 'Util', 'Pausa la ejecución durante un tiempo (instantáneo en el simulador).', '*Seconds|s,Milliseconds|ms', () => []);
cmd('Get-Date', 'date', 'Util', 'Obtiene la fecha y hora actuales.', '*Date:DateTime,Format:string,UFormat:string,Year:int,Month:int,Day:int,Hour:int,Minute:int,Second:int,DisplayHint', (p, input) => {
  let d = p.date !== undefined ? toDate(p.date, true) : (input && input.length ? toDate(input[0], true) : new Date());
  d = new Date(d);
  if (p.year !== undefined) d.setFullYear(p.year); if (p.month !== undefined) d.setMonth(p.month - 1); if (p.day !== undefined) d.setDate(p.day);
  if (p.hour !== undefined) d.setHours(p.hour); if (p.minute !== undefined) d.setMinutes(p.minute); if (p.second !== undefined) d.setSeconds(p.second);
  if (p.format !== undefined) return dateFmt(d, toStr(p.format));
  if (p.uformat !== undefined) return toStr(p.uformat).replace(/%([YmdHMSAaBbjZ])/g, (m, c) => ({ Y: d.getFullYear(), m: p2(d.getMonth() + 1), d: p2(d.getDate()), H: p2(d.getHours()), M: p2(d.getMinutes()), S: p2(d.getSeconds()), A: DIAS[d.getDay()], a: DIAS[d.getDay()].slice(0, 3), B: MESES[d.getMonth()], b: MESES[d.getMonth()].slice(0, 3), j: dateMember(d, 'dayofyear'), Z: '+01' }[c]));
  if (p.displayhint && /^date$/i.test(toStr(p.displayhint))) return dateFmt(d, 'D');
  return d;
}, [['Get-Date', 'Fecha y hora actuales'], ['Get-Date -Format "yyyy-MM-dd"', 'Fecha con formato personalizado'], ['(Get-Date).AddDays(30)', 'Fecha dentro de 30 días']]);
cmd('New-TimeSpan', '', 'Util', 'Crea un intervalo de tiempo (TimeSpan).', '*Start:DateTime,*End:DateTime,Days:int,Hours:int,Minutes:int,Seconds:int', p => {
  if (p.start !== undefined || p.end !== undefined) return timespan((p.end !== undefined ? toDate(p.end, true) : new Date()) - (p.start !== undefined ? toDate(p.start, true) : new Date()));
  return timespan(((p.days || 0) * 86400 + (p.hours || 0) * 3600 + (p.minutes || 0) * 60 + (p.seconds || 0)) * 1000);
});
cmd('Measure-Command', '', 'Util', 'Mide cuánto tarda en ejecutarse un bloque de script.', '*Expression', (p, input, ctx) => { const t0 = Date.now(); if (p.expression instanceof SB) invokeCode(sbFunc(p.expression), [], input, ctx.sc); return timespan(Math.max(1, Date.now() - t0) + Math.random() * 3); });
cmd('Get-Random', 'random', 'Util', 'Obtiene un número aleatorio o elige objetos al azar.', '*Maximum|Max,Minimum|Min,Count:int,InputObject,SetSeed:int', (p, input) => {
  const pool = p.inputobject !== undefined ? arr(p.inputobject) : (input && input.length ? input : null);
  if (pool) { const c = Math.min(p.count || 1, pool.length), a = pool.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, c); }
  const min = p.minimum !== undefined ? toNum(p.minimum) : 0, max = p.maximum !== undefined ? toNum(p.maximum) : 2147483647;
  const one = () => Math.floor(min + Math.random() * (max - min));
  return Array.from({ length: p.count || 1 }, one);
}, [['Get-Random -Minimum 1 -Maximum 7', 'Tirar un dado (el máximo no se incluye)'], ['"rojo","verde","azul" | Get-Random', 'Elegir un elemento al azar']]);
cmd('Get-Variable', 'gv', 'Util', 'Obtiene las variables de la sesión.', '*Name:string[],?ValueOnly,Scope,Exclude:string[]', (p, input, ctx) => {
  const seen = new Map();
  for (let s = ctx.sc; s; s = s.parent) for (const [k, e] of s.v) if (!seen.has(k)) seen.set(k, e);
  for (const k of ['true', 'false', 'null', 'home', 'pshome', 'psversiontable', 'pid', 'pwd', 'host', 'error', 'profile']) if (!seen.has(k)) seen.set(k, { name: { true: 'true', false: 'false', null: 'null', home: 'HOME', pshome: 'PSHOME', psversiontable: 'PSVersionTable', pid: 'PID', pwd: 'PWD', host: 'Host', error: 'Error', profile: 'PROFILE' }[k], value: AUTO[k]() });
  let L = [...seen.values()].filter(e => e.name !== '_' && e.name !== 'args' && e.name !== 'input');
  if (p.name) { const ns = strs(p.name); L = L.filter(e => ns.some(n => wildcard(n).test(e.name))); if (!L.length && !ns.some(hasWild)) ctx.err(`Cannot find a variable with the name '${ns[0]}'.`, 'System.Management.Automation.ItemNotFoundException', 'ObjectNotFound', ns[0]); }
  L.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  return p.valueonly ? L.map(e => e.value) : L.map(e => mk('System.Management.Automation.PSVariable', { Name: e.name, Value: e.value }, [{ h: 'Name', p: 'Name' }, { h: 'Value', p: 'Value' }]));
});
cmd('Set-Variable', 'set', 'Util', 'Asigna un valor a una variable.', '*Name:string,*Value,Scope,Option', (p, i, ctx) => setVar(ctx.sc, toStr(p.name), p.value === undefined ? null : p.value));
cmd('Remove-Variable', 'rv', 'Util', 'Elimina una variable y su valor.', '*Name:string[],Scope', (p, i, ctx) => { for (const n of strs(p.name)) { let done = false; for (let s = ctx.sc; s; s = s.parent) if (s.v.delete(n.toLowerCase())) { done = true; break; } if (!done) ctx.err(`Cannot find a variable with the name '${n}'.`, 'System.Management.Automation.ItemNotFoundException', 'ObjectNotFound', n); } });
cmd('Clear-Variable', 'clv', 'Util', 'Borra el valor de una variable.', '*Name:string[]', (p, i, ctx) => { for (const n of strs(p.name)) setVar(ctx.sc, n, null); });
cmd('Invoke-Expression', 'iex', 'Util', 'Ejecuta una cadena como si fuera un comando. Úsalo con cuidado.', '*Command:string', (p, input, ctx) => runBlock(parse(toStr(p.command)).body, ctx.sc, []));

/* Canalización */
const WHERE_OPS = new Set(['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'like', 'notlike', 'match', 'notmatch', 'contains', 'notcontains', 'in', 'notin', 'is', 'isnot', 'ceq', 'cne', 'cgt', 'cge', 'clt', 'cle', 'clike', 'cnotlike', 'cmatch', 'cnotmatch', 'ccontains', 'cnotcontains', 'cin', 'cnotin']);
function applyOp(op, l, r) { return binop({ op, l: { t: 'val', val: l }, r: { t: 'val', val: r } }, S.global); }
function sbTest(sb, it, sc) { return toBool(collect(withDollar(sc, it, () => runBlock(sb.node.body, sc, [])))); }
cmd('Where-Object', 'where,?', 'Core', 'Filtra los objetos de la canalización según una condición.', '*FilterScript:scriptblock,*Property:string,*Value', (raw, input, ctx) => {
  let sb = null, prop = null, op = null, val, hasVal = false, not = false; const vals = [];
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    if (!a.p) { vals.push(a.v); continue; }
    const nx = () => (raw[i + 1] && !raw[i + 1].p) ? raw[++i].v : undefined;
    if (a.p === 'filterscript') sb = nx(); else if (a.p === 'property') prop = toStr(nx()); else if (a.p === 'value') { val = nx(); hasVal = true; }
    else if (a.p === 'not') not = true; else if (a.p === 'inputobject') input = arr(nx()); else if (WHERE_OPS.has(a.p)) op = a.p;
    else ctx.stop(`A parameter cannot be found that matches parameter name '${a.p}'.`, PBE, 'InvalidArgument');
  }
  const items = input || [];
  if (!sb && vals[0] instanceof SB) sb = vals.shift();
  if (sb) return items.filter(it => sbTest(sb, it, ctx.sc));
  if (prop === null && vals.length) prop = toStr(vals.shift());
  if (!hasVal && vals.length) { val = vals.shift(); hasVal = true; }
  if (prop === null) ctx.stop('Where-Object necesita un bloque de script { ... } o una propiedad. Ejemplo: Where-Object Status -eq Running', PBE, 'InvalidArgument');
  return items.filter(it => { const pv = getMember(it, prop); if (!op) return not ? !toBool(pv) : toBool(pv); return toBool(applyOp(op, pv, val)); });
}, [['Get-Service | Where-Object Status -eq Running', 'Sintaxis simplificada'], ['Get-Process | Where-Object { $_.CPU -gt 50 }', 'Con un bloque de script y $_']], { raw: true });
cmd('ForEach-Object', 'foreach,%', 'Core', 'Ejecuta un bloque de script por cada objeto de la canalización.', '*Process:scriptblock[],Begin:scriptblock,End:scriptblock,MemberName:string,Parallel:scriptblock,ThrottleLimit:int', (raw, input, ctx) => {
  let begin = null, process = [], end = null, member = null, parallel = null; const sbs = [], args = [];
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    if (!a.p) { if (a.v instanceof SB) sbs.push(a.v); else if (member === null) member = toStr(a.v); else args.push(a.v); continue; }
    const nx = () => (raw[i + 1] && !raw[i + 1].p) ? raw[++i].v : undefined;
    if (a.p === 'begin') begin = nx(); else if (a.p === 'process') process = arr(nx()); else if (a.p === 'end') end = nx(); else if (a.p === 'parallel') parallel = nx();
    else if (a.p === 'membername') member = toStr(nx()); else if (a.p === 'argumentlist') args.push(...arr(nx())); else if (a.p === 'throttlelimit') nx(); else if (a.p === 'inputobject') input = arr(nx());
    else ctx.stop(`A parameter cannot be found that matches parameter name '${a.p}'.`, PBE, 'InvalidArgument');
  }
  if (sbs.length === 1) process = [sbs[0]]; else if (sbs.length === 2) { begin = sbs[0]; process = [sbs[1]]; } else if (sbs.length >= 3) { begin = sbs[0]; process = [sbs[1]]; end = sbs[2]; }
  const sc = ctx.sc, out = [], items = input || [];
  if (parallel) { for (const it of items) { const ps = new Scope(S.global); const su = S.usingScope; S.usingScope = sc; try { withDollar(ps, it, () => runBlock(parallel.node.body, ps, out)); } finally { S.usingScope = su; } } return out; }
  if (begin) runBlock(begin.node.body, sc, out);
  for (const it of (input === null && !member ? [null] : items)) {
    tick();
    if (member !== null) { const v = getMember(it, member); if (v !== null && !args.length) pushOut(out, v); else pushOut(out, callMethod(it, member, args, sc)); continue; }
    for (const sb of process) withDollar(sc, it, () => runBlock(sb.node.body, sc, out));
  }
  if (end) runBlock(end.node.body, sc, out);
  return out;
}, [['1..5 | ForEach-Object { $_ * 2 }', 'Doblar cada número'], ['Get-Process | ForEach-Object Name', 'Atajo para leer una propiedad']], { raw: true });
function propSpecs(list, item, sc) {
  const specs = [];
  for (const x of arr(list)) {
    if (x instanceof HT) {
      const name = toStr(x.get('Name') ?? x.get('n') ?? x.get('Label') ?? x.get('l') ?? ''), e = x.get('Expression') ?? x.get('e');
      specs.push({ name: name || (e instanceof SB ? e.node.src.trim() : toStr(e)), get: o => e instanceof SB ? collect(withDollar(sc, o, () => runBlock(e.node.body, sc, []))) : getMember(o, toStr(e)), w: x.get('Width'), al: x.get('Alignment') });
    } else if (x instanceof SB) specs.push({ name: x.node.src.trim(), get: o => collect(withDollar(sc, o, () => runBlock(x.node.body, sc, []))) });
    else {
      const n = toStr(x);
      if (hasWild(n) && item && typeof item === 'object' && !(item instanceof HT)) { for (const k of Object.keys(item)) if (wildcard(n).test(k)) specs.push({ name: k, get: o => getMember(o, k) }); }
      else specs.push({ name: n, get: o => getMember(o, n) });
    }
  }
  return specs;
}
cmd('Select-Object', 'select', 'Util', 'Selecciona propiedades de los objetos o un número de objetos.', '*Property:Object[],ExcludeProperty:string[],ExpandProperty:string,First:int,Last:int,Skip:int,?Unique,Index:int[],InputObject', (p, input, ctx) => {
  let items = input || arr(p.inputobject);
  if (p.unique) { const u = []; for (const x of items) if (!u.some(y => isObj(x) ? JSON.stringify(x) === JSON.stringify(y) : eq(y, x, true))) u.push(x); items = u; }
  if (p.skip) items = items.slice(p.skip);
  if (p.index !== undefined) items = arr(p.index).map(i => items[i]).filter(x => x !== undefined);
  if (p.first !== undefined || p.last !== undefined) items = (p.first !== undefined ? items.slice(0, p.first) : []).concat(p.last !== undefined && p.last > 0 ? items.slice(-p.last) : []);
  if (p.expandproperty !== undefined) {
    const n = toStr(p.expandproperty), out = [];
    for (const it of items) { const v = getMember(it, n); if (v === null && !(it && typeof it === 'object' && Object.keys(it).some(k => k.toLowerCase() === n.toLowerCase()))) { ctx.err(`Property "${n}" cannot be found.`, 'System.ArgumentException', 'InvalidArgument', it); continue; } pushOut(out, v); }
    return out;
  }
  if (p.property === undefined && p.excludeproperty === undefined) return items;
  return items.map(it => {
    const specs = propSpecs(p.property === undefined ? '*' : p.property, it, ctx.sc), o = {};
    for (const s of specs) o[s.name] = s.get(it);
    for (const x of strs(p.excludeproperty)) for (const k of Object.keys(o)) if (wildcard(x).test(k)) delete o[k];
    return pso(o, 'Selected.' + (typeName(it) || 'System.Object'));
  });
}, [['Get-Process | Select-Object Name, Id, CPU', 'Solo algunas propiedades'], ['Get-Process | Sort-Object CPU -Descending | Select-Object -First 3', 'Los 3 primeros'], ['Get-Process | Select-Object Name, @{Name="MB"; Expression={ [math]::Round($_.WS / 1MB, 1) }}', 'Propiedad calculada']]);
cmd('Sort-Object', 'sort', 'Util', 'Ordena objetos por el valor de sus propiedades.', '*Property:Object[],?Descending,?Unique,?CaseSensitive,Top:int,Bottom:int,InputObject', (p, input, ctx) => {
  const items = (input || arr(p.inputobject)).slice();
  const keys = p.property === undefined ? [{ get: o => o, desc: !!p.descending }] : arr(p.property).map(x => {
    if (x instanceof HT) { const e = x.get('Expression') ?? x.get('e'); const d = x.has('Descending') ? toBool(x.get('Descending')) : x.has('Ascending') ? !toBool(x.get('Ascending')) : !!p.descending; return { get: o => e instanceof SB ? collect(withDollar(ctx.sc, o, () => runBlock(e.node.body, ctx.sc, []))) : getMember(o, toStr(e)), desc: d }; }
    if (x instanceof SB) return { get: o => collect(withDollar(ctx.sc, o, () => runBlock(x.node.body, ctx.sc, []))), desc: !!p.descending };
    return { get: o => getMember(o, toStr(x)), desc: !!p.descending };
  });
  const dec = items.map((o, i) => ({ o, i, k: keys.map(k => k.get(o)) }));
  dec.sort((a, b) => { for (let j = 0; j < keys.length; j++) { let c; try { c = order(a.k[j], b.k[j], !!p.casesensitive); } catch (e) { c = toStr(a.k[j]).localeCompare(toStr(b.k[j])); } if (c) return keys[j].desc ? -c : c; } return a.i - b.i; });
  let out = dec.map(x => x.o);
  if (p.unique) { const u = []; for (const x of out) if (!u.length || !eq(keys[0].get(u[u.length - 1]), keys[0].get(x), !!p.casesensitive) || (isObj(x) && p.property === undefined)) u.push(x); out = u; }
  if (p.top) out = out.slice(0, p.top); if (p.bottom) out = out.slice(-p.bottom);
  return out;
}, [['Get-Process | Sort-Object CPU -Descending', 'De mayor a menor uso de CPU'], ['Get-Service | Sort-Object Status, Name', 'Varias claves de orden']]);
cmd('Measure-Object', 'measure', 'Util', 'Calcula propiedades numéricas (suma, media…) o cuenta objetos, líneas y palabras.', '*Property:string[],?Sum,?Average,?Maximum,?Minimum,?StandardDeviation,?AllStats,?Line,?Word,?Character,InputObject', (p, input) => {
  const items = (input || arr(p.inputobject)).filter(x => x !== null && x !== undefined);
  if (p.line || p.word || p.character) {
    const txt = items.map(toStr); const o = {};
    if (p.line) o.Lines = txt.reduce((a, s) => a + s.split('\n').length, 0); if (p.word) o.Words = txt.reduce((a, s) => a + (s.trim() ? s.trim().split(/\s+/).length : 0), 0); if (p.character) o.Characters = txt.reduce((a, s) => a + s.length, 0); o.Property = null;
    return mk('Microsoft.PowerShell.Commands.TextMeasureInfo', o);
  }
  const props = p.property === undefined ? [null] : strs(p.property);
  return props.map(pr => {
    const vals = items.map(it => pr === null ? it : getMember(it, pr)).filter(v => v !== null && v !== undefined);
    const all = !!p.allstats, nums = (p.sum || p.average || p.maximum || p.minimum || p.standarddeviation || all) ? vals.map(v => toNum(v)) : [];
    const sum = nums.reduce((a, b) => a + b, 0), avg = nums.length ? sum / nums.length : null;
    const o = { Count: vals.length, Average: (p.average || all) ? avg : null, Sum: (p.sum || all) ? sum : null, Maximum: (p.maximum || all) && nums.length ? Math.max(...nums) : null, Minimum: (p.minimum || all) && nums.length ? Math.min(...nums) : null, StandardDeviation: (p.standarddeviation || all) && nums.length > 1 ? Math.sqrt(nums.reduce((a, b) => a + (b - avg) ** 2, 0) / (nums.length - 1)) : null, Property: pr };
    return mk('Microsoft.PowerShell.Commands.GenericMeasureInfo', o, 'list');
  });
}, [['Get-Process | Measure-Object', 'Contar procesos'], ['Get-Process | Measure-Object WS -Sum -Average', 'Suma y media de memoria'], ['Get-Content notas.txt | Measure-Object -Line -Word', 'Contar líneas y palabras']]);
cmd('Group-Object', 'group', 'Util', 'Agrupa objetos que tienen el mismo valor en una propiedad.', '*Property:Object[],?NoElement,?AsHashTable,?AsString,?CaseSensitive,InputObject', (p, input, ctx) => {
  const items = input || arr(p.inputobject), specs = p.property === undefined ? [{ get: o => o }] : propSpecs(p.property, items[0], ctx.sc), groups = new Map();
  for (const it of items) { const key = specs.map(s => toStr(s.get(it))).join(', '), k = p.casesensitive ? key : key.toLowerCase(); if (!groups.has(k)) groups.set(k, { name: key, items: [] }); groups.get(k).items.push(it); }
  if (p.ashashtable) { const h = new HT(); for (const g of groups.values()) h.set(g.name, g.items.length === 1 ? g.items[0] : g.items); return h; }
  return [...groups.values()].map(g => mk('Microsoft.PowerShell.Commands.GroupInfo', p.noelement ? { Count: g.items.length, Name: g.name } : { Count: g.items.length, Name: g.name, Group: g.items }, [{ h: 'Count', p: 'Count', r: 1 }, { h: 'Name', p: 'Name' }].concat(p.noelement ? [] : [{ h: 'Group', p: 'Group' }]), { __get: l => l === 'values' ? [g.name] : undefined }));
}, [['Get-Service | Group-Object Status', 'Cuántos servicios hay en cada estado'], ['Import-Csv empleados.csv | Group-Object Departamento', 'Agrupar datos de un CSV']]);
function fmtCols(p, o0, sc) {
  if (p.property !== undefined) return propSpecs(p.property, o0, sc).map(s => ({ h: s.name, get: s.get, r: s.al ? /right/i.test(toStr(s.al)) : false }));
  if (o0 && Array.isArray(o0.__v)) return o0.__v.map(c => ({ h: c.h, r: !!c.r, get: c.f || (x => getMember(x, c.p)) }));
  if (o0 instanceof HT) return [{ h: 'Name', get: x => x }, { h: 'Value', get: x => x }];
  return Object.keys(o0 || {}).map(k => ({ h: k, r: typeof o0[k] === 'number', get: x => getMember(x, k) }));
}
cmd('Format-Table', 'ft', 'Util', 'Muestra la salida como una tabla.', '*Property:Object[],?AutoSize,?Wrap,GroupBy,?HideTableHeaders', (p, input, ctx) => {
  let items = (input || []).filter(x => x !== null);
  if (items.length && items.every(x => x instanceof HT)) items = items.flatMap(h => h.entries().map(([k, v]) => pso({ Name: k, Value: v })));
  if (!items.length) return [];
  const scal = !isObj(items[0]);
  return { __fmt: 'table', cols: scal ? [{ h: '', get: x => x }] : fmtCols(p, items[0], ctx.sc), objs: items, auto: !!p.autosize };
}, [['Get-Process | Format-Table Name, Id, CPU -AutoSize', 'Tabla con columnas elegidas']]);
cmd('Format-List', 'fl', 'Util', 'Muestra cada propiedad en su propia línea.', '*Property:Object[]', (p, input, ctx) => {
  const items = (input || []).filter(x => x !== null && isObj(x));
  if (!items.length) return input || [];
  if (p.property === undefined) return { __fmt: 'list', objs: items, keys: items[0].__lv && !items[0].__pc ? items[0].__lv : null };
  const all = strs(p.property).some(x => x === '*');
  if (all) return { __fmt: 'list', objs: items, keys: null };
  const specs = propSpecs(p.property, items[0], ctx.sc);
  return { __fmt: 'list', objs: items.map(it => { const o = {}; for (const s of specs) o[s.name] = s.get(it); return o; }), keys: null };
}, [['Get-Service WinRM | Format-List *', 'Todas las propiedades de un objeto']]);
cmd('Format-Wide', 'fw', 'Util', 'Muestra una sola propiedad en varias columnas.', '*Property:string,Column:int', (p, input) => ({ __fmt: 'wide', objs: (input || []).map(o => p.property ? getMember(o, toStr(p.property)) : (isObj(o) ? (getMember(o, 'Name') ?? toStr(o)) : o)) }));
cmd('Compare-Object', 'compare,diff', 'Util', 'Compara dos conjuntos de objetos.', '*ReferenceObject,*DifferenceObject,Property:string[],?IncludeEqual,?ExcludeDifferent', p => {
  const ref = arr(p.referenceobject), dif = arr(p.differenceobject), props = p.property ? strs(p.property) : null;
  const key = o => props ? props.map(k => toStr(getMember(o, k))).join('|').toLowerCase() : toStr(o).toLowerCase();
  const rk = ref.map(key), dk = dif.map(key), out = [];
  const mkR = (o, s) => { const base = props ? Object.fromEntries(props.map(k => [k, getMember(o, k)])) : { InputObject: o }; return pso(Object.assign(base, { SideIndicator: s })); };
  if (p.includeequal) ref.forEach((o, i) => { if (dk.includes(rk[i])) out.push(mkR(o, '==')); });
  if (!p.excludedifferent) { dif.forEach((o, i) => { if (!rk.includes(dk[i])) out.push(mkR(o, '=>')); }); ref.forEach((o, i) => { if (!dk.includes(rk[i])) out.push(mkR(o, '<=')); }); }
  return out;
});
cmd('New-Object', '', 'Util', 'Crea una instancia de un objeto .NET o de PowerShell.', '*TypeName:string,*ArgumentList:Object[],Property:hashtable', p => {
  const t = toStr(p.typename).toLowerCase().replace(/^system\./, '');
  if (t === 'psobject' || t === 'management.automation.psobject' || t === 'pscustomobject') { const o = {}; if (p.property instanceof HT) for (const [k, v] of p.property.entries()) o[k] = v; return pso(o); }
  if (/collections\.(arraylist|generic\.list)/.test(t)) return [cast([], t)].map(a => { const w = [a]; return w; })[0];
  if (t === 'datetime') { const a = arr(p.argumentlist).map(x => toNum(x)); return new Date(a[0] || 1, (a[1] || 1) - 1, a[2] || 1, a[3] || 0, a[4] || 0, a[5] || 0); }
  if (t === 'collections.hashtable') return new HT();
  throw mkErr('New-Object', `Cannot find type [${toStr(p.typename)}]: verify that the assembly containing this type is loaded.`, 'System.Management.Automation.PSArgumentException', 'InvalidType');
});
cmd('Add-Member', '', 'Util', 'Añade propiedades o métodos personalizados a un objeto.', '*MemberType,*Name:string,*Value,InputObject,NotePropertyName:string,NotePropertyValue,NotePropertyMembers:hashtable,?PassThru,?Force', (p, input, ctx) => {
  const objs = p.inputobject !== undefined ? [p.inputobject] : (input || []);
  let mt = p.membertype !== undefined ? toStr(p.membertype) : 'NoteProperty', name = p.name !== undefined ? toStr(p.name) : p.notepropertyname !== undefined ? toStr(p.notepropertyname) : null, value = p.value !== undefined ? p.value : p.notepropertyvalue;
  if (name === null && p.membertype !== undefined && p.notepropertymembers === undefined) { name = toStr(p.membertype); mt = 'NoteProperty'; value = p.name; }
  for (const o of objs) {
    if (!o || typeof o !== 'object' || o instanceof HT) { ctx.err('Add-Member solo funciona con objetos (por ejemplo [PSCustomObject]).', 'System.InvalidOperationException', 'InvalidOperation'); continue; }
    const set = (k, v) => { if (Object.keys(o).some(x => x.toLowerCase() === k.toLowerCase()) && !p.force) { ctx.err(`Cannot add a member with the name "${k}" because a member with that name already exists. To overwrite the member anyway, add the Force parameter to your command.`, 'System.InvalidOperationException', 'InvalidOperation'); return; } o[k] = v; };
    if (p.notepropertymembers instanceof HT) for (const [k, v] of p.notepropertymembers.entries()) set(k, v);
    else if (/scriptmethod/i.test(mt)) { const sb = value; if (!o.__m) def(o, '__m', {}); o.__m[name.toLowerCase()] = (self, args, sc) => collect(invokeCode(sbFunc(sb), args.map(valArg), null, sc, { vars: { this: self } })); }
    else if (/scriptproperty/i.test(mt)) { const sb = value, prevGet = o.__get; def(o, '__get', (l, self) => l === name.toLowerCase() ? collect(invokeCode(sbFunc(sb), [], null, S.global, { vars: { this: self } })) : prevGet ? prevGet(l, self) : undefined); }
    else set(name, value);
  }
  return p.passthru ? objs : [];
}, [['$o = [PSCustomObject]@{Nombre="Ana"}; $o | Add-Member -NotePropertyName Edad -NotePropertyValue 34 -PassThru', 'Añadir una propiedad']]);

/* Datos: CSV y JSON */
function csvLine(s, delim) { const out = []; let cur = '', q = false; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === delim) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; }
function fromCsv(text, delim, header) {
  const lines = String(text).split(/\r?\n/).filter(l => l.trim() !== '' && !/^#TYPE/.test(l));
  if (!lines.length) return [];
  const head = header ? strs(header) : csvLine(lines.shift(), delim);
  return lines.map(l => { const v = csvLine(l, delim), o = {}; head.forEach((h, i) => { o[h] = v[i] === undefined ? null : v[i]; }); return pso(o); });
}
function toCsv(items, delim) {
  const objs = items.filter(x => x !== null && x !== undefined); if (!objs.length) return [];
  const o0 = objs[0], keys = o0 instanceof HT ? ['IsReadOnly', 'IsFixedSize', 'IsSynchronized', 'Keys', 'Values', 'SyncRoot', 'Count'] : typeof o0 === 'object' ? Object.keys(o0) : ['Length'];
  const q = v => '"' + toStr(v).replace(/"/g, '""') + '"';
  return [keys.map(q).join(delim)].concat(objs.map(o => keys.map(k => q(Array.isArray(getMember(o, k)) ? 'System.Object[]' : getMember(o, k))).join(delim)));
}
cmd('Import-Csv', 'ipcsv', 'Util', 'Lee un archivo CSV y crea un objeto por cada fila.', '*Path|LiteralPath:string[],Delimiter:string,Header:string[],?UseCulture', (p, input, ctx) => {
  const out = [];
  for (const path of strs(p.path !== undefined ? p.path : input)) { const n = readable(path, ctx); if (n) out.push(...fromCsv(n.content || '', p.delimiter !== undefined ? toStr(p.delimiter) : p.useculture ? ';' : ',', p.header)); }
  return out;
}, [['Import-Csv .\\empleados.csv', 'Cada fila se convierte en un objeto'], ['Import-Csv .\\empleados.csv | Where-Object Departamento -eq IT', 'Filtrar filas como objetos']]);
cmd('Export-Csv', 'epcsv', 'Util', 'Guarda los objetos en un archivo CSV.', '*Path|LiteralPath:string,Delimiter:string,?NoTypeInformation,?Append,?Force,Encoding,?UseCulture', (p, input, ctx) => {
  const lines = toCsv(input || [], p.delimiter !== undefined ? toStr(p.delimiter) : p.useculture ? ';' : ',');
  if (p.append) { const n = fsNode(toStr(p.path)); if (n && n.content) lines.shift(); }
  if (isWhatIf(p, ctx.sc)) return whatIf('Export-Csv', fullPath(toStr(p.path)));
  writeFile(toStr(p.path), lines.join('\n') + '\n', !!p.append, 'Export-Csv');
}, [['Get-Process | Select-Object Name, Id | Export-Csv procesos.csv', 'Exportar objetos a CSV']]);
cmd('ConvertTo-Csv', '', 'Util', 'Convierte objetos en líneas de texto CSV.', 'InputObject,Delimiter:string,?NoTypeInformation', (p, input) => toCsv(input || arr(p.inputobject), p.delimiter !== undefined ? toStr(p.delimiter) : ','));
cmd('ConvertFrom-Csv', '', 'Util', 'Convierte texto CSV en objetos.', '*InputObject,Delimiter:string,Header:string[]', (p, input) => fromCsv((input || arr(p.inputobject)).map(toStr).join('\n'), p.delimiter !== undefined ? toStr(p.delimiter) : ',', p.header));
function jsonVal(v, depth, max) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  if (v instanceof Date) return dateFmt(v, "yyyy-MM-dd'T'HH:mm:ss.fffzzz");
  if (depth > max) return toStr(v);
  if (Array.isArray(v)) return v.map(x => jsonVal(x, depth + 1, max));
  if (v instanceof HT) { const o = {}; for (const [k, x] of v.entries()) o[k] = jsonVal(x, depth + 1, max); return o; }
  if (v instanceof SB) return v.node.src;
  if (v.__ts !== undefined) { const o = {}; for (const k of Object.keys(v)) o[k] = v[k]; return o; }
  const o = {}; for (const k of Object.keys(v)) o[k] = jsonVal(v[k], depth + 1, max); return o;
}
cmd('ConvertTo-Json', '', 'Util', 'Convierte objetos en texto JSON.', '*InputObject,Depth:int,?Compress,?AsArray', (p, input) => {
  const items = p.inputobject !== undefined ? [p.inputobject] : (input || []);
  const max = p.depth !== undefined ? p.depth : 2, v = items.length === 1 && !p.asarray ? jsonVal(items[0], 0, max) : items.map(x => jsonVal(x, 1, max));
  return p.compress ? JSON.stringify(v) : JSON.stringify(v, null, 2);
}, [['@{Nombre="Ana"; Edad=34} | ConvertTo-Json', 'Tabla hash a JSON'], ['Get-Service WinRM | Select-Object Name, Status | ConvertTo-Json', 'Objetos a JSON']]);
function fromJson(v, ash) {
  if (Array.isArray(v)) return v.map(x => fromJson(x, ash));
  if (v && typeof v === 'object') { if (ash) { const h = new HT(); for (const k in v) h.set(k, fromJson(v[k], ash)); return h; } const o = {}; for (const k in v) o[k] = fromJson(v[k], ash); return pso(o); }
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return new Date(v);
  return v;
}
cmd('ConvertFrom-Json', '', 'Util', 'Convierte texto JSON en objetos de PowerShell.', '*InputObject:string,?AsHashtable,Depth:int,?NoEnumerate', (p, input, ctx) => {
  const text = (input && input.length ? input : arr(p.inputobject)).map(toStr).join('\n');
  let v; try { v = JSON.parse(text); } catch (e) { ctx.stop(`Conversion from JSON failed with error: ${e.message}`, 'System.ArgumentException', 'NotSpecified'); }
  const r = fromJson(v, !!p.ashashtable);
  return Array.isArray(r) && !p.noenumerate ? r : [r];
}, [['\'{"nombre":"Ana","edad":34}\' | ConvertFrom-Json', 'JSON a objeto']]);
cmd('Select-String', 'sls', 'Util', 'Busca texto (o expresiones regulares) en cadenas y archivos.', '*Pattern:string[],*Path:string[],InputObject,?SimpleMatch,?CaseSensitive,?NotMatch,?List,?AllMatches,Context:int[]', (p, input, ctx) => {
  const pats = strs(p.pattern), res = [], flags = p.casesensitive ? 'g' : 'gi';
  const rx = new RegExp(pats.map(x => p.simplematch ? esc(x) : netRe(x)).join('|'), flags);
  const test = (line, ln, file) => {
    rx.lastIndex = 0; const m = rx.exec(line); if (!!m === !!p.notmatch) return;
    const name = file ? file.name : 'InputStream', path = file ? nodePath(file) : 'InputStream';
    const pre = file ? `${relPath(path)}:${ln}:` : '';
    const segs = [{ t: pre, c: 'dim' }];
    if (m && !p.notmatch) { segs.push({ t: line.slice(0, m.index) }, { t: m[0], c: 'match' }, { t: line.slice(m.index + m[0].length) }); } else segs.push({ t: line });
    res.push(mk('Microsoft.PowerShell.Commands.MatchInfo', { IgnoreCase: !p.casesensitive, LineNumber: ln, Line: line, Filename: name, Path: path, Pattern: pats.join(', '), Matches: m ? [m[0]] : [] }, null, { __s: () => pre + line, __line: () => ({ t: pre + line, segs }) }));
  };
  if (p.path !== undefined) { for (const pth of strs(p.path)) for (const n of resolveItems(pth)) { if (n.kind !== 'file') continue; (n.content || '').replace(/\n$/, '').split('\n').forEach((l, i) => test(l, i + 1, n)); } }
  else for (const it of (input || arr(p.inputobject))) { if (it && it.__node && it.__node.kind === 'file') { const n = it.__node; (n.content || '').replace(/\n$/, '').split('\n').forEach((l, i) => test(l, i + 1, n)); } else test(toStr(it), 1, null); }
  return res;
}, [['Select-String -Path .\\Downloads\\setup.log -Pattern ERROR', 'Buscar líneas con ERROR'], ['Get-Content notas.txt | Select-String "objeto"', 'Buscar en texto canalizado']]);
/* ---------- Proveedores: sistema de archivos, registro y unidades ---------- */
const DRV = { c: 'C', hkcu: 'HKCU', hklm: 'HKLM', env: 'Env', variable: 'Variable', alias: 'Alias', function: 'Function' };
function fullPath(p) {
  let s = toStr(p).trim().replace(/\//g, '\\');
  if (/^registry::/i.test(s)) s = s.slice(10).replace(/^HKEY_CURRENT_USER/i, 'HKCU:').replace(/^HKEY_LOCAL_MACHINE/i, 'HKLM:');
  s = s.replace(/^Microsoft\.PowerShell\.Core\\(FileSystem|Registry)::/i, '');
  if (s === '') return S.cwd;
  if (s === '~' || s.startsWith('~\\')) s = 'C:\\Users\\alumno' + s.slice(1);
  let drive, rest; const m = /^([A-Za-z]+):(.*)$/.exec(s);
  if (m && DRV[m[1].toLowerCase()]) { drive = DRV[m[1].toLowerCase()]; rest = m[2]; }
  else { const ci = S.cwd.indexOf(':'); drive = S.cwd.slice(0, ci); rest = s.startsWith('\\') ? s : S.cwd.slice(ci + 1) + '\\' + s; }
  const segs = []; for (const x of rest.split('\\')) { if (!x || x === '.') continue; if (x === '..') segs.pop(); else segs.push(x); }
  return drive + ':\\' + segs.join('\\');
}
const driveOf = fp => fp.slice(0, fp.indexOf(':'));
const rootOf = d => ({ C: S.fs.C, HKCU: S.fs.HKCU, HKLM: S.fs.HKLM })[d];
function fsNode(p) {
  let fp; try { fp = fullPath(p); } catch (e) { return null; }
  let n = rootOf(driveOf(fp)); if (!n) return null;
  for (const s of fp.slice(fp.indexOf(':') + 2).split('\\').filter(Boolean)) { if (!n.ch) return null; n = n.ch.get(s.toLowerCase()); if (!n) return null; }
  return n;
}
function nodePath(n) { const parts = []; let x = n; while (x.parent) { parts.unshift(x.name); x = x.parent; } return x.name + parts.join('\\'); }
function parentDir(fp) { const i = fp.lastIndexOf('\\'); let dp = fp.slice(0, i); if (dp.endsWith(':')) dp += '\\'; return [dp, fp.slice(i + 1)]; }
function resolveItems(p) {
  const fp = fullPath(p);
  if (!hasWild(fp)) { const n = fsNode(fp); return n ? [n] : []; }
  const [dp, pat] = parentDir(fp), dir = fsNode(dp);
  if (!dir || !dir.ch) return [];
  return [...dir.ch.values()].filter(c => wildcard(pat).test(c.name));
}
const relPath = p => p.toLowerCase().startsWith(S.cwd.toLowerCase().replace(/\\$/, '') + '\\') ? p.slice(S.cwd.replace(/\\$/, '').length + 1) : p;
const utf8len = s => new TextEncoder().encode(s).length;
const hiveName = p => p.replace(/^HKCU:\\?/i, 'HKEY_CURRENT_USER\\').replace(/^HKLM:\\?/i, 'HKEY_LOCAL_MACHINE\\').replace(/\\$/, '');
const notFound = (ctx, path) => ctx.err(`Cannot find path '${path}' because it does not exist.`, 'System.Management.Automation.ItemNotFoundException', 'ObjectNotFound', path);
const ITEM_VIEW = [{ h: 'Mode', p: 'Mode' }, { h: 'LastWriteTime', f: o => dateFmt(o.LastWriteTime, 'dd/MM/yyyy') + ' ' + dateFmt(o.LastWriteTime, 'H:mm').padStart(6), r: 1 }, { h: 'Length', f: o => o.Length === null || o.Length === undefined ? '' : String(o.Length), r: 1 }, { h: 'Name', p: 'Name' }];
function itemObj(n) {
  if (n.kind === 'key') return regKeyObj(n);
  const path = nodePath(n), parent = n.parent ? nodePath(n.parent) : '', isDir = n.kind === 'dir';
  const ext = isDir ? '' : (/\.[^.]+$/.exec(n.name) || [''])[0];
  const props = { Mode: isDir ? 'd----' : (n.ro ? '-ar--' : '-a---'), LastWriteTime: n.mtime, Length: isDir ? null : (n.content != null ? utf8len(n.content) : n.size || 0), Name: n.name, FullName: path, Extension: ext, BaseName: ext ? n.name.slice(0, -ext.length) : n.name, CreationTime: n.mtime, Attributes: isDir ? 'Directory' : (n.ro ? 'ReadOnly, Archive' : 'Archive'), PSIsContainer: isDir, PSPath: 'Microsoft.PowerShell.Core\\FileSystem::' + path, PSParentPath: 'Microsoft.PowerShell.Core\\FileSystem::' + parent };
  if (!isDir) { props.DirectoryName = parent; props.IsReadOnly = !!n.ro; }
  return mk(isDir ? 'System.IO.DirectoryInfo' : 'System.IO.FileInfo', props, ITEM_VIEW, { __grp: '    Directory: ' + parent, __s: () => path, __node: n, __lv: isDir ? ['Name', 'CreationTime', 'LastWriteTime', 'Attributes'] : ['Name', 'Length', 'CreationTime', 'LastWriteTime', 'Attributes'], __m: { delete: () => { removeNode(n); }, gettype: undefined } });
}
function regKeyObj(n) {
  const path = nodePath(n), props = n.props || {};
  return mk('Microsoft.Win32.RegistryKey', { Name: hiveName(path), Property: Object.keys(props), PSChildName: n.name, SubKeyCount: n.ch.size, ValueCount: Object.keys(props).length, PSPath: 'Microsoft.PowerShell.Core\\Registry::' + hiveName(path) },
    [{ h: 'Name', f: o => o.PSChildName }, { h: 'Property', f: o => Object.entries(o.__node.props || {}).map(([k, v]) => k + ' : ' + toStr(v)).join(', ') }], { __grp: '    Hive: ' + (n.parent ? hiveName(nodePath(n.parent)) : ''), __node: n, __s: () => hiveName(path), __m: { getvalue: (o, a) => { const k = Object.keys(props).find(x => x.toLowerCase() === toStr(a[0]).toLowerCase()); return k ? props[k] : null; } } });
}
function removeNode(n) { if (n.parent) n.parent.ch.delete(n.name.toLowerCase()); }
function readable(path, ctx) {
  const n = fsNode(path);
  if (!n) { notFound(ctx, fullPath(path)); return null; }
  if (n.kind !== 'file') { ctx.err(`Unable to get content because it is a directory: '${nodePath(n)}'. Please use 'Get-ChildItem' instead.`, 'System.UnauthorizedAccessException', 'ReadError', nodePath(n)); return null; }
  if (n.content == null) { ctx.err(`El simulador no puede mostrar el contenido binario de '${n.name}'.`, 'System.IO.IOException', 'ReadError'); return null; }
  return n;
}
function writeFile(path, text, append, cmdName) {
  const fp = fullPath(path), [dp, name] = parentDir(fp), dir = fsNode(dp);
  if (!dir || dir.kind !== 'dir') throw mkErr(cmdName, `Could not find a part of the path '${fp}'.`, 'System.IO.DirectoryNotFoundException', 'ObjectNotFound', fp);
  let n = dir.ch.get(name.toLowerCase());
  if (n && n.kind !== 'file') throw mkErr(cmdName, `Access to the path '${fp}' is denied.`, 'System.UnauthorizedAccessException', 'PermissionDenied', fp);
  if (n && n.ro) throw mkErr(cmdName, `Access to the path '${fp}' is denied.`, 'System.UnauthorizedAccessException', 'PermissionDenied', fp);
  if (!n) n = addChild(dir, mkNode(name, 'file', { content: '' }));
  n.content = (append ? (n.content || '') : '') + text; n.mtime = new Date(); if (!append) n.zone = undefined;
  return n;
}
function envItems(pat) { return [...S.env.values()].filter(e => !pat || wildcard(pat).test(e.k)).sort((a, b) => a.k.localeCompare(b.k, 'en', { sensitivity: 'base' })).map(e => mk('System.Collections.DictionaryEntry', { Name: e.k, Value: e.v }, [{ h: 'Name', p: 'Name' }, { h: 'Value', p: 'Value' }])); }
function providerItems(fp, ctx) {
  const d = driveOf(fp).toLowerCase(), pat = fp.slice(fp.indexOf(':') + 2) || '*';
  if (d === 'env') return envItems(pat);
  if (d === 'variable') return CMDS.get('get-variable').fn({ name: pat }, null, ctx);
  if (d === 'alias') return allCommands().filter(o => o.CommandType === 'Alias' && wildcard(pat).test(o.an));
  if (d === 'function') return [...S.funcs.values()].filter(f => wildcard(pat).test(f.name)).map(f => cmdInfo('Function', f.name, '', ''));
  return null;
}
cmd('Get-Location', 'gl,pwd', 'Mgmt', 'Obtiene la ubicación (carpeta) actual.', '', () => pathInfo(S.cwd));
cmd('Set-Location', 'cd,sl,chdir', 'Mgmt', 'Cambia la ubicación actual a otra carpeta, clave del registro o unidad.', '*Path|LiteralPath:string,?PassThru', (p, input, ctx) => {
  let target = p.path === undefined ? (input && input.length ? toStr(getMember(input[0], 'FullName') || input[0]) : 'C:\\Users\\alumno') : toStr(p.path);
  if (target === '-') { if (!S.prevCwd) return; target = S.prevCwd; }
  const fp = fullPath(target), d = driveOf(fp);
  if (!rootOf(d)) { if (['Env', 'Variable', 'Alias', 'Function'].includes(d)) { S.prevCwd = S.cwd; S.cwd = d + ':\\'; return; } }
  const n = hasWild(fp) ? resolveItems(fp).find(x => x.kind !== 'file') : fsNode(fp);
  if (!n) ctx.stop(`Cannot find path '${fp}' because it does not exist.`, 'System.Management.Automation.ItemNotFoundException', 'ObjectNotFound', fp);
  if (n.kind === 'file') ctx.stop(`Cannot find path '${fp}' because it does not exist.`, 'System.Management.Automation.ItemNotFoundException', 'ObjectNotFound', fp);
  S.prevCwd = S.cwd; S.cwd = nodePath(n);
  if (p.passthru) return pathInfo(S.cwd);
}, [['Set-Location C:\\Windows', 'Ir a una carpeta'], ['cd ..', 'Subir un nivel'], ['cd HKCU:\\Software', 'Entrar en el registro como si fuera una unidad']]);
cmd('Push-Location', 'pushd', 'Mgmt', 'Guarda la ubicación actual en una pila y cambia a otra.', '*Path:string', (p, i, ctx) => { S.locStack.push(S.cwd); if (p.path !== undefined) CMDS.get('set-location').fn({ path: p.path }, null, ctx); });
cmd('Pop-Location', 'popd', 'Mgmt', 'Vuelve a la última ubicación guardada con Push-Location.', '', () => { if (S.locStack.length) S.cwd = S.locStack.pop(); });
cmd('Get-ChildItem', 'dir,gci,ls', 'Mgmt', 'Obtiene los elementos (archivos, carpetas, claves) de una ubicación.', '*Path|LiteralPath:string[],*Filter:string,Include:string[],Exclude:string[],?Recurse|s,Depth:int,?File,?Directory|ad,?Force,?Name,?Hidden', (p, input, ctx) => {
  const paths = p.path !== undefined ? strs(p.path) : (input && input.length ? input.map(x => toStr(getMember(x, 'FullName') || x)) : ['.']);
  const out = [], maxD = p.depth !== undefined ? p.depth : (p.recurse ? 99 : 0);
  const ok = n => (!p.filter || wildcard(toStr(p.filter)).test(n.name)) && (!p.include || strs(p.include).some(x => wildcard(x).test(n.name))) && !(p.exclude && strs(p.exclude).some(x => wildcard(x).test(n.name))) && !(p.file && n.kind !== 'file') && !(p.directory && n.kind === 'file');
  const sortCh = n => [...n.ch.values()].sort((a, b) => (a.kind === 'file') - (b.kind === 'file') || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  const walk = (n, depth) => { for (const c of sortCh(n)) { if (ok(c)) out.push(p.name ? relPath(nodePath(c)) : itemObj(c)); } if (depth < maxD) for (const c of sortCh(n)) if (c.ch) walk(c, depth + 1); };
  for (const path of paths) {
    const fp = fullPath(path), prov = providerItems(fp, ctx);
    if (prov) { out.push(...prov); continue; }
    const nodes = resolveItems(fp);
    if (!nodes.length) { if (!hasWild(fp)) notFound(ctx, fp); continue; }
    if (!hasWild(fp) && nodes[0].ch) walk(nodes[0], 0);
    else for (const n of nodes) { if (ok(n)) out.push(p.name ? n.name : itemObj(n)); if (p.recurse && n.ch) walk(n, 1); }
  }
  return out;
}, [['Get-ChildItem', 'Contenido de la carpeta actual'], ['Get-ChildItem C:\\Users\\alumno -Recurse -Filter *.txt', 'Buscar archivos .txt en subcarpetas'], ['Get-ChildItem -Directory', 'Solo carpetas']]);
cmd('Get-Item', 'gi', 'Mgmt', 'Obtiene un elemento concreto (archivo, carpeta o clave).', '*Path|LiteralPath:string[],?Force', (p, input, ctx) => {
  const out = [];
  for (const path of strs(p.path !== undefined ? p.path : input)) {
    const fp = fullPath(path);
    if (driveOf(fp) === 'Env') { const it = envItems(fp.slice(5) || '*'); if (!it.length) notFound(ctx, fp); out.push(...it); continue; }
    const ns = resolveItems(fp); if (!ns.length && !hasWild(fp)) notFound(ctx, fp); out.push(...ns.map(itemObj));
  }
  return out;
});
function ensureDirs(fp) {
  const d = driveOf(fp); let n = rootOf(d);
  for (const s of fp.slice(fp.indexOf(':') + 2).split('\\').filter(Boolean)) { let c = n.ch.get(s.toLowerCase()); if (!c) c = addChild(n, mkNode(s, n.kind === 'key' ? 'key' : 'dir', n.kind === 'key' ? { props: {} } : { mtime: new Date() })); if (c.kind === 'file') return null; n = c; }
  return n;
}
cmd('New-Item', 'ni', 'Mgmt', 'Crea un archivo, una carpeta o una clave del registro.', '*Path:string[],ItemType|Type:string,Name:string,Value,?Force', (p, input, ctx) => {
  const out = [], bases = p.path !== undefined ? strs(p.path) : ['.'];
  for (const base of bases) {
    const fp = fullPath(p.name !== undefined ? base + '\\' + toStr(p.name) : base), isReg = !!rootOf(driveOf(fp)) && rootOf(driveOf(fp)).kind === 'key';
    if (!rootOf(driveOf(fp))) { ctx.err(`New-Item no admite la unidad ${driveOf(fp)}: en el simulador.`, 'System.NotSupportedException', 'NotImplemented'); continue; }
    const type = (p.itemtype !== undefined ? toStr(p.itemtype) : (isReg ? 'Key' : 'File')).toLowerCase();
    const isDir = type === 'directory' || type === 'container' || type === 'key' || isReg;
    if (isWhatIf(p, ctx.sc)) { whatIf(isReg ? 'New Item' : isDir ? 'Create Directory' : 'Create File', 'Destination: ' + fp); continue; }
    const ex = fsNode(fp);
    if (ex && !p.force) { ctx.err(`An item with the specified name ${fp} already exists.`, 'System.IO.IOException', 'ResourceExists', fp); continue; }
    if (isDir) { const n = ex && ex.kind !== 'file' ? ex : ensureDirs(fp); if (n) out.push(itemObj(n)); continue; }
    if (!['file', 'leaf'].includes(type)) { ctx.err(`The type is not a known type for the file system. Only "file","directory","symboliclink","junction","hardlink" are supported.`, 'System.IO.IOException', 'InvalidArgument'); continue; }
    const [dp] = parentDir(fp);
    if (!fsNode(dp)) { if (p.force) ensureDirs(dp); else { ctx.err(`Could not find a part of the path '${fp}'.`, 'System.IO.DirectoryNotFoundException', 'WriteError', fp); continue; } }
    const v = p.value === undefined ? '' : Array.isArray(p.value) ? p.value.map(toStr).join('\n') : toStr(p.value);
    out.push(itemObj(writeFile(fp, v, false, 'New-Item')));
  }
  return out;
}, [['New-Item -ItemType Directory -Path .\\Proyectos', 'Crear una carpeta'], ['New-Item -Path .\\hola.txt -Value "Hola mundo"', 'Crear un archivo con contenido']]);
cmd('mkdir', 'md', 'Core', 'Crea una carpeta (función que llama a New-Item -ItemType Directory).', '+Path:string[],?Force', (p, i, ctx) => CMDS.get('new-item').fn({ path: p.path, itemtype: 'Directory', force: p.force, whatif: p.whatif }, null, ctx), [], { ctype: 'Function' });
cmd('Remove-Item', 'del,erase,rd,ri,rm,rmdir', 'Mgmt', 'Elimina archivos, carpetas o claves.', '*Path|LiteralPath:string[],?Recurse,?Force,Include:string[],Exclude:string[],Filter:string', (p, input, ctx) => {
  const paths = p.path !== undefined ? strs(p.path) : (input || []).map(x => toStr(getMember(x, 'FullName') || getMember(x, 'PSPath') || x));
  for (const path of paths) {
    const fp = fullPath(path), ns = resolveItems(fp).filter(n => !p.filter || wildcard(toStr(p.filter)).test(n.name));
    if (driveOf(fp) === 'Env') { const k = fp.slice(5).toLowerCase(); if (S.env.has(k)) S.env.delete(k); else notFound(ctx, fp); continue; }
    if (!ns.length) { if (!hasWild(fp)) notFound(ctx, fp); continue; }
    for (const n of ns) {
      const np = nodePath(n), isDir = n.kind !== 'file';
      if (isWhatIf(p, ctx.sc)) { whatIf(n.kind === 'key' ? 'Remove Key' : isDir ? 'Remove Directory' : 'Remove File', np); continue; }
      if (!n.parent || /^C:\\(Windows|Program Files|Users)$/i.test(np) || /^C:\\Users\\alumno$/i.test(np)) { ctx.err(`Access to the path '${np}' is denied.`, 'System.UnauthorizedAccessException', 'PermissionDenied', np); continue; }
      if (S.cwd.toLowerCase().startsWith(np.toLowerCase() + '\\') || S.cwd.toLowerCase() === np.toLowerCase()) { ctx.err(`Cannot remove the item at '${np}' because it is in use.`, 'System.IO.IOException', 'WriteError', np); continue; }
      if (isDir && n.ch.size && !p.recurse) { ctx.err(`The item at ${np} has children and the Recurse parameter was not specified. If you continue, all children will be removed with the item. (El simulador no puede pedir confirmación: añade -Recurse.)`, 'System.Management.Automation.PSInvalidOperationException', 'InvalidOperation', np); continue; }
      if (n.ro && !p.force) { ctx.err(`You do not have sufficient access rights to perform this operation or the item is hidden, system, or read only. RemoveFileSystemItemUnAuthorizedAccess,${np}`, 'System.UnauthorizedAccessException', 'PermissionDenied', np); continue; }
      removeNode(n);
    }
  }
}, [['Remove-Item .\\hola.txt', 'Borrar un archivo'], ['Remove-Item .\\Proyectos -Recurse -WhatIf', 'Ver qué se borraría sin borrar nada']]);
function cloneNode(n, name) { const c = mkNode(name || n.name, n.kind, { content: n.content, size: n.size, props: n.props ? Object.assign({}, n.props) : undefined, mtime: new Date() }); if (n.ch) for (const x of n.ch.values()) addChild(c, cloneNode(x)); return c; }
function copyMove(p, input, ctx, move) {
  const srcs = p.path !== undefined ? strs(p.path) : (input || []).map(x => toStr(getMember(x, 'FullName') || x)), out = [];
  const dest = fullPath(p.destination !== undefined ? toStr(p.destination) : '.');
  for (const sp of srcs) {
    const ns = resolveItems(sp); if (!ns.length) { notFound(ctx, fullPath(sp)); continue; }
    for (const n of ns) {
      const dn = fsNode(dest), into = dn && dn.kind !== 'file' ? dn : null, [dpar, dname] = parentDir(dest), parent = into || fsNode(dpar), name = into ? n.name : dname;
      if (isWhatIf(p, ctx.sc)) { whatIf(move ? 'Move File' : (n.kind === 'file' ? 'Copy File' : 'Copy Directory'), `Item: ${nodePath(n)} Destination: ${into ? nodePath(into) + '\\' + n.name : dest}`); continue; }
      if (!parent || parent.kind === 'file') { ctx.err(`Could not find a part of the path '${dest}'.`, 'System.IO.DirectoryNotFoundException', 'WriteError', dest); continue; }
      const ex = parent.ch.get(name.toLowerCase());
      if (ex && ex.kind === 'file' && n.kind === 'file' && !p.force && move) { ctx.err(`Cannot create a file when that file already exists.`, 'System.IO.IOException', 'WriteError', dest); continue; }
      if (ex && ex.kind !== 'file' && n.kind !== 'file' && !move) { for (const c of n.ch.values()) if (p.recurse) addChild(ex, cloneNode(c)); continue; }
      let c;
      if (move) { removeNode(n); n.name = name; c = addChild(parent, n); }
      else { c = cloneNode(n, name); if (n.ch && !p.recurse) c.ch = new Map(); addChild(parent, c); }
      if (p.passthru) out.push(itemObj(c));
    }
  }
  return out;
}
cmd('Copy-Item', 'copy,cp,cpi', 'Mgmt', 'Copia elementos de una ubicación a otra.', '*Path|LiteralPath:string[],*Destination:string,?Recurse,?Force,?PassThru,Filter:string', (p, i, ctx) => copyMove(p, i, ctx, false), [['Copy-Item .\\notas.txt .\\notas-copia.txt', 'Copiar un archivo'], ['Copy-Item .\\Documents C:\\Backup -Recurse', 'Copiar una carpeta con su contenido']]);
cmd('Move-Item', 'move,mi,mv', 'Mgmt', 'Mueve elementos de una ubicación a otra.', '*Path|LiteralPath:string[],*Destination:string,?Force,?PassThru', (p, i, ctx) => copyMove(p, i, ctx, true));
cmd('Rename-Item', 'ren,rni', 'Mgmt', 'Cambia el nombre de un elemento.', '*Path|LiteralPath:string,*NewName:string,?Force,?PassThru', (p, input, ctx) => {
  const path = p.path !== undefined ? toStr(p.path) : toStr(getMember(input[0], 'FullName')); const n = fsNode(path);
  if (!n) return notFound(ctx, fullPath(path));
  const nn = toStr(p.newname); if (isWhatIf(p, ctx.sc)) return whatIf('Rename Item', `Item: ${nodePath(n)} Destination: ${nodePath(n.parent)}\\${nn}`);
  if (n.parent.ch.has(nn.toLowerCase())) return ctx.err(`Cannot create a file when that file already exists.`, 'System.IO.IOException', 'WriteError', nn);
  removeNode(n); n.name = nn; addChild(n.parent, n); if (p.passthru) return itemObj(n);
});
cmd('Get-Content', 'cat,gc,type', 'Mgmt', 'Lee el contenido de un archivo, línea a línea.', '*Path|LiteralPath:string[],TotalCount|Head|First:int,Tail|Last:int,?Raw,Encoding,Delimiter:string', (p, input, ctx) => {
  const out = [], paths = p.path !== undefined ? strs(p.path) : (input || []).map(x => toStr(getMember(x, 'FullName') || x));
  for (const path of paths) {
    const fp = fullPath(path);
    if (driveOf(fp) === 'Env') { const e = S.env.get(fp.slice(5).toLowerCase()); if (e) out.push(e.v); else notFound(ctx, fp); continue; }
    const ns = hasWild(fp) ? resolveItems(fp).filter(n => n.kind === 'file') : [fp];
    for (const x of ns) {
      const n = typeof x === 'string' ? readable(x, ctx) : x; if (!n) continue;
      if (p.raw) { out.push(n.content); continue; }
      let lines = n.content.replace(/\n$/, '').split('\n'); if (n.content === '') lines = [];
      if (p.totalcount !== undefined) lines = lines.slice(0, p.totalcount); if (p.tail !== undefined) lines = p.tail > 0 ? lines.slice(-p.tail) : [];
      out.push(...lines);
    }
  }
  return out;
}, [['Get-Content .\\Documents\\notas.txt', 'Leer un archivo'], ['Get-Content .\\Downloads\\setup.log -Tail 3', 'Las últimas 3 líneas']]);
const contentText = (p, input) => { const v = p.value !== undefined ? arr(p.value) : (input || []); return v.map(toStr).join('\n') + (p.nonewline ? '' : '\n'); };
cmd('Set-Content', '', 'Mgmt', 'Escribe contenido en un archivo (reemplaza el existente).', '*Path|LiteralPath:string[],*Value:Object[],?PassThru,?NoNewline,?Force,Encoding', (p, input, ctx) => { for (const path of strs(p.path)) { if (isWhatIf(p, ctx.sc)) { whatIf('Set Content', 'Path: ' + fullPath(path)); continue; } writeFile(path, contentText(p, input), false, 'Set-Content'); } }, [['Set-Content -Path .\\saludo.txt -Value "Hola"', 'Crear o reemplazar un archivo']]);
cmd('Add-Content', 'ac', 'Mgmt', 'Añade contenido al final de un archivo.', '*Path|LiteralPath:string[],*Value:Object[],?PassThru,?NoNewline,?Force,Encoding', (p, input, ctx) => { for (const path of strs(p.path)) { if (isWhatIf(p, ctx.sc)) { whatIf('Add Content', 'Path: ' + fullPath(path)); continue; } writeFile(path, contentText(p, input), true, 'Add-Content'); } }, [['Add-Content -Path .\\log.txt -Value "Nueva línea"', 'Añadir una línea']]);
cmd('Clear-Content', 'clc', 'Mgmt', 'Vacía el contenido de un archivo sin borrarlo.', '*Path|LiteralPath:string[]', (p, i, ctx) => { for (const path of strs(p.path)) { if (readable(path, ctx)) writeFile(path, '', false, 'Clear-Content'); } });
cmd('Out-File', '', 'Util', 'Envía la salida con formato a un archivo de texto.', '*FilePath|Path:string,Encoding,?Append,?NoClobber,?Force,InputObject,Width:int', (p, input, ctx) => {
  const fp = fullPath(toStr(p.filepath)); if (p.noclobber && fsNode(fp)) return ctx.err(`The file '${fp}' already exists.`, 'System.IO.IOException', 'ResourceExists', fp);
  if (isWhatIf(p, ctx.sc)) return whatIf('Output to File', fp);
  writeFile(fp, textOf(input || arr(p.inputobject)) + '\n', !!p.append, 'Out-File');
}, [['Get-Process | Out-File .\\procesos.txt', 'Guardar la salida en un archivo']]);
cmd('Test-Path', '', 'Mgmt', 'Comprueba si existe una ruta. Devuelve True o False.', '*Path|LiteralPath:string[],PathType|Type:string,?IsValid', p => strs(p.path).map(path => {
  if (p.isvalid) return true;
  const fp = fullPath(path); if (driveOf(fp) === 'Env') return S.env.has(fp.slice(5).toLowerCase()) || fp === 'Env:\\';
  const ns = resolveItems(fp); if (!ns.length) return false;
  const t = p.pathtype ? toStr(p.pathtype).toLowerCase() : 'any'; return t === 'leaf' ? ns.some(n => n.kind === 'file') : t === 'container' ? ns.some(n => n.kind !== 'file') : true;
}), [['Test-Path C:\\Windows', '¿Existe la carpeta?'], ['Test-Path .\\notas.txt -PathType Leaf', '¿Es un archivo?']]);
cmd('Join-Path', '', 'Mgmt', 'Combina una ruta y una ruta secundaria.', '*Path:string[],*ChildPath:string,+AdditionalChildPath:string[]', p => strs(p.path).map(a => [a, toStr(p.childpath), ...strs(p.additionalchildpath)].join('\\').replace(/\\{2,}/g, '\\')));
cmd('Split-Path', '', 'Mgmt', 'Devuelve una parte de una ruta (carpeta padre, hoja, extensión…).', '*Path:string[],?Leaf,?Parent,?Qualifier,?NoQualifier,?Extension,?LeafBase', p => strs(p.path).map(a => {
  const leaf = a.split(/[\\/]/).pop();
  if (p.leaf) return leaf; if (p.leafbase) return leaf.replace(/\.[^.]*$/, ''); if (p.extension) return (/\.[^.\\]*$/.exec(leaf) || [''])[0];
  if (p.qualifier) return (/^[A-Za-z]+:/.exec(a) || [''])[0]; if (p.noqualifier) return a.replace(/^[A-Za-z]+:/, '');
  return a.replace(/[\\/][^\\/]*$/, '') || a;
}));
cmd('Resolve-Path', 'rvpa', 'Mgmt', 'Convierte rutas relativas o con comodines en rutas completas.', '*Path|LiteralPath:string[],?Relative', (p, i, ctx) => { const out = []; for (const path of strs(p.path)) { const ns = resolveItems(path); if (!ns.length) notFound(ctx, fullPath(path)); for (const n of ns) out.push(p.relative ? '.\\' + relPath(nodePath(n)) : pathInfo(nodePath(n))); } return out; });
const DRIVE_VIEW = [{ h: 'Name', p: 'Name' }, { h: 'Used (GB)', f: o => o.Used === null ? '' : fixed(o.Used / 1073741824, 2), r: 1 }, { h: 'Free (GB)', f: o => o.Free === null ? '' : fixed(o.Free / 1073741824, 2), r: 1 }, { h: 'Provider', p: 'Provider' }, { h: 'Root', p: 'Root' }, { h: 'CurrentLocation', p: 'CurrentLocation', r: 1 }];
cmd('Get-PSDrive', 'gdr', 'Mgmt', 'Obtiene las unidades de PowerShell: discos, registro, variables de entorno…', '*Name:string[],PSProvider:string[]', p => {
  const cl = d => S.cwd.startsWith(d + ':') ? S.cwd.slice(S.cwd.indexOf(':') + 2) : '';
  const L = [['Alias', null, null, 'Alias', ''], ['C', 349626613760, 200133984256, 'FileSystem', 'C:\\'], ['Cert', null, null, 'Certificate', '\\'], ['Env', null, null, 'Environment', ''], ['Function', null, null, 'Function', ''], ['HKCU', null, null, 'Registry', 'HKEY_CURRENT_USER'], ['HKLM', null, null, 'Registry', 'HKEY_LOCAL_MACHINE'], ['Temp', 349626613760, 200133984256, 'FileSystem', 'C:\\Users\\alumno\\AppData\\Local\\Temp\\'], ['Variable', null, null, 'Variable', ''], ['WSMan', null, null, 'WSMan', '']]
    .map(r => mk('System.Management.Automation.PSDriveInfo', { Name: r[0], Used: r[1], Free: r[2], Provider: r[3], Root: r[4], CurrentLocation: cl(r[0]) }, DRIVE_VIEW, { __s: o => o.Name }));
  return L.filter(o => (!p.name || strs(p.name).some(n => wildcard(n).test(o.Name))) && (!p.psprovider || strs(p.psprovider).some(n => wildcard(n).test(o.Provider))));
}, [['Get-PSDrive', 'Todas las unidades'], ['Get-PSDrive -PSProvider Registry', 'Solo las del registro']]);
cmd('Get-PSProvider', '', 'Mgmt', 'Obtiene los proveedores de PowerShell (FileSystem, Registry…).', '*PSProvider:string[]', () => [['Registry', 'ShouldProcess', '{HKLM, HKCU}'], ['Alias', 'ShouldProcess', '{Alias}'], ['Environment', 'ShouldProcess', '{Env}'], ['FileSystem', 'Filter, ShouldProcess, Credentials', '{C, Temp}'], ['Function', 'ShouldProcess', '{Function}'], ['Variable', 'ShouldProcess', '{Variable}'], ['Certificate', 'ShouldProcess', '{Cert}'], ['WSMan', 'Credentials', '{WSMan}']].map(r => mk('System.Management.Automation.ProviderInfo', { Name: r[0], Capabilities: r[1], Drives: r[2] })));
function regTarget(path, ctx) { const n = fsNode(path); if (!n) { notFound(ctx, fullPath(path)); return null; } if (!n.props) n.props = {}; return n; }
const findKey = (props, name) => Object.keys(props).find(k => k.toLowerCase() === String(name).toLowerCase());
cmd('Get-ItemProperty', 'gp', 'Mgmt', 'Obtiene las propiedades (valores) de un elemento, como una clave del registro.', '*Path|LiteralPath:string[],*Name:string[]', (p, input, ctx) => {
  const out = [];
  for (const path of strs(p.path !== undefined ? p.path : input)) {
    for (const n of resolveItems(path).length ? resolveItems(path) : [regTarget(path, ctx)].filter(Boolean)) {
      if (n.kind !== 'key') { out.push(itemObj(n)); continue; }
      const props = n.props || {}, o = {};
      const names = p.name ? strs(p.name) : Object.keys(props);
      for (const nm of names) { const k = findKey(props, nm); if (k) o[k] = props[k]; else if (p.name) ctx.err(`Property ${nm} does not exist at path ${hiveName(nodePath(n))}.`, 'System.Management.Automation.PSArgumentException', 'InvalidArgument', nm); }
      const hp = hiveName(nodePath(n)); Object.assign(o, { PSPath: 'Microsoft.PowerShell.Core\\Registry::' + hp, PSParentPath: 'Microsoft.PowerShell.Core\\Registry::' + hp.replace(/\\[^\\]*$/, ''), PSChildName: n.name, PSDrive: driveOf(nodePath(n)), PSProvider: 'Microsoft.PowerShell.Core\\Registry' });
      out.push(pso(o));
    }
  }
  return out;
}, [['Get-ItemProperty HKCU:\\Software\\DemoApp', 'Valores de una clave'], ['Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion" -Name ProductName, CurrentBuild', 'Versión de Windows']]);
cmd('Get-ItemPropertyValue', 'gpv', 'Mgmt', 'Obtiene directamente el valor de una o más propiedades.', '*Path|LiteralPath:string[],*Name:string[]', (p, i, ctx) => { const out = []; for (const path of strs(p.path)) { const n = regTarget(path, ctx); if (!n) continue; for (const nm of strs(p.name)) { const k = findKey(n.props, nm); if (k) out.push(n.props[k]); else ctx.err(`Property ${nm} does not exist at path ${hiveName(nodePath(n))}.`, 'System.Management.Automation.PSArgumentException', 'InvalidArgument', nm); } } return out; });
cmd('Set-ItemProperty', 'sp', 'Mgmt', 'Crea o cambia el valor de una propiedad de un elemento.', '*Path|LiteralPath:string[],*Name:string,*Value,Type|PropertyType:string,?PassThru,?Force', (p, i, ctx) => {
  for (const path of strs(p.path)) {
    const n = regTarget(path, ctx); if (!n) continue; const name = toStr(p.name);
    if (isWhatIf(p, ctx.sc)) { whatIf('Set Property', `Item: ${hiveName(nodePath(n))} Property: ${name}`); continue; }
    if (n.kind === 'file') { if (/^isreadonly$/i.test(name)) n.ro = toBool(p.value); continue; }
    n.props[findKey(n.props, name) || name] = p.value === undefined ? null : p.value;
  }
}, [['Set-ItemProperty HKCU:\\Software\\DemoApp -Name Theme -Value Light', 'Cambiar un valor del registro']]);
cmd('New-ItemProperty', '', 'Mgmt', 'Crea una propiedad nueva (por ejemplo, un valor del registro).', '*Path|LiteralPath:string[],*Name:string,Value,PropertyType|Type:string,?Force', (p, i, ctx) => {
  const out = [];
  for (const path of strs(p.path)) {
    const n = regTarget(path, ctx); if (!n) continue; const name = toStr(p.name), k = findKey(n.props, name);
    if (k && !p.force) { ctx.err('The property already exists.', 'System.IO.IOException', 'ResourceExists', name); continue; }
    if (isWhatIf(p, ctx.sc)) { whatIf('New Property', `Item: ${hiveName(nodePath(n))} Property: ${name}`); continue; }
    let v = p.value === undefined ? null : p.value; if (p.propertytype && /dword|qword/i.test(toStr(p.propertytype))) v = toNum(v);
    n.props[k || name] = v; const hp = hiveName(nodePath(n)); out.push(pso({ [name]: v, PSPath: 'Microsoft.PowerShell.Core\\Registry::' + hp, PSParentPath: 'Microsoft.PowerShell.Core\\Registry::' + hp.replace(/\\[^\\]*$/, ''), PSChildName: n.name, PSDrive: driveOf(nodePath(n)), PSProvider: 'Microsoft.PowerShell.Core\\Registry' }));
  }
  return out;
});
cmd('Remove-ItemProperty', 'rp', 'Mgmt', 'Elimina una propiedad de un elemento (un valor del registro).', '*Path|LiteralPath:string[],*Name:string[],?Force', (p, i, ctx) => { for (const path of strs(p.path)) { const n = regTarget(path, ctx); if (!n) continue; for (const nm of strs(p.name)) { const k = findKey(n.props, nm); if (!k) { ctx.err(`Property ${nm} does not exist at path ${hiveName(nodePath(n))}.`, 'System.Management.Automation.PSArgumentException', 'InvalidArgument', nm); continue; } if (isWhatIf(p, ctx.sc)) { whatIf('Remove Property', `Item: ${hiveName(nodePath(n))} Property: ${k}`); continue; } delete n.props[k]; } } });
cmd('Unblock-File', '', 'Util', 'Desbloquea archivos descargados de Internet.', '*Path|LiteralPath:string[]', (p, input, ctx) => { for (const path of strs(p.path !== undefined ? p.path : (input || []).map(x => getMember(x, 'FullName') || x))) { const n = fsNode(path); if (!n) notFound(ctx, fullPath(path)); else n.zone = undefined; } });

/* ---------- Procesos, servicios y sistema ---------- */
const curProcs = () => S.remote ? (S.remoteProcs[S.remote.toLowerCase()] || (S.remoteProcs[S.remote.toLowerCase()] = buildProcs().filter(x => SYSPROC.has(x.Name.toLowerCase())).concat({ 'srv-web01': [mkProc('w3wp', 3120, 88.1, 245.6)], 'srv-sql01': [mkProc('sqlservr', 2204, 412.9, 2048.3)], 'srv-dc01': [mkProc('dns', 1840, 12.5, 96.2)] }[S.remote.toLowerCase()] || []))) : S.procs;
function pickProcs(p, ctx, input) {
  if (p.inputobject !== undefined || (input && input.length && input[0] && input[0].__t === 'System.Diagnostics.Process')) return arr(p.inputobject !== undefined ? p.inputobject : input);
  const all = curProcs().slice().sort((a, b) => a.Name.localeCompare(b.Name, 'en', { sensitivity: 'base' }) || a.Id - b.Id);
  if (p.id !== undefined) return arr(p.id).flatMap(id => { const r = all.filter(x => x.Id === id); if (!r.length) ctx.err(`Cannot find a process with the process identifier ${id}.`, 'Microsoft.PowerShell.Commands.ProcessCommandException', 'ObjectNotFound', id); return r; });
  const names = p.name !== undefined ? strs(p.name) : (input && input.length ? strs(input) : null);
  if (!names) return all;
  return names.flatMap(n => { const r = all.filter(x => wildcard(n).test(x.Name)); if (!r.length && !hasWild(n)) ctx.err(`Cannot find a process with the name "${n}". Verify the process name and call the cmdlet again.`, 'Microsoft.PowerShell.Commands.ProcessCommandException', 'ObjectNotFound', n); return r; });
}
cmd('Get-Process', 'gps,ps', 'Mgmt', 'Obtiene los procesos que se están ejecutando en el equipo.', '*Name|ProcessName:string[],Id:int[],InputObject,?IncludeUserName,?Module,?FileVersionInfo', (p, input, ctx) => pickProcs(p, ctx, input), [['Get-Process', 'Todos los procesos'], ['Get-Process -Name chrome', 'Procesos por nombre'], ['Get-Process | Sort-Object WS -Descending | Select-Object -First 5', 'Los 5 que más memoria usan']]);
cmd('Stop-Process', 'kill,spps', 'Mgmt', 'Detiene uno o más procesos en ejecución.', '*Id:int[],Name|ProcessName:string[],InputObject,?Force,?PassThru', (p, input, ctx) => {
  const out = [];
  for (const x of pickProcs(p, ctx, input)) {
    const tgt = `${x.Name} (${x.Id})`;
    if (isWhatIf(p, ctx.sc)) { whatIf('Stop-Process', tgt); continue; }
    if (SYSPROC.has(x.Name.toLowerCase())) { ctx.err(`Cannot stop process "${tgt}" because of the following error: Access is denied.`, 'Microsoft.PowerShell.Commands.ProcessCommandException', 'CloseError', x); continue; }
    stopProc(x); if (p.passthru) out.push(x);
  }
  return out;
}, [['Stop-Process -Name notepad', 'Cerrar el Bloc de notas'], ['Get-Process notepad | Stop-Process -WhatIf', 'Simular antes de actuar']]);
cmd('Start-Process', 'saps,start', 'Mgmt', 'Inicia uno o más procesos (programas).', '*FilePath:string,ArgumentList|Args:string[],?Wait,?PassThru,?NoNewWindow,Verb:string,WorkingDirectory:string', p => {
  const f = toStr(p.filepath);
  if (/^https?:\/\//i.test(f)) { hostWrite('Se abriría el navegador predeterminado en ' + f + ' (simulado).', 'dim'); return; }
  const name = f.split('\\').pop().replace(/\.exe$/i, '');
  if (p.verb && /runas/i.test(toStr(p.verb)) && /^(pwsh|powershell)$/i.test(name)) { S.admin = true; hostWrite('Se abrió PowerShell como administrador. El simulador continúa en esta consola con privilegios elevados.', 'ok'); return; }
  const pr = mkProc(name, S.nextPid, 0.05, 12.4 + Math.random() * 20); S.nextPid += 4; S.procs.push(pr);
  if (p.passthru) return pr;
}, [['Start-Process notepad', 'Abrir el Bloc de notas'], ['Start-Process pwsh -Verb RunAs', 'Abrir PowerShell como administrador']]);
function pickSvcs(p, ctx, input) {
  if (p.inputobject !== undefined || (input && input.length && input[0] && input[0].__t === 'System.ServiceProcess.ServiceController')) return arr(p.inputobject !== undefined ? p.inputobject : input);
  const all = curSvcs();
  if (p.displayname !== undefined) return strs(p.displayname).flatMap(n => { const r = all.filter(s => wildcard(n).test(s.DisplayName)); if (!r.length && !hasWild(n)) ctx.err(`Cannot find any service with display name '${n}'.`, 'Microsoft.PowerShell.Commands.ServiceCommandException', 'ObjectNotFound', n); return r; });
  const names = p.name !== undefined ? strs(p.name) : (input && input.length ? strs(input) : null);
  if (!names) return all.slice();
  return names.flatMap(n => { const r = all.filter(s => wildcard(n).test(s.Name)); if (!r.length && !hasWild(n)) ctx.err(`Cannot find any service with service name '${n}'.`, 'Microsoft.PowerShell.Commands.ServiceCommandException', 'ObjectNotFound', n); return r; });
}
cmd('Get-Service', 'gsv', 'Mgmt', 'Obtiene los servicios del equipo.', '*Name|ServiceName:string[],DisplayName:string[],InputObject,Include:string[],Exclude:string[],?DependentServices,?RequiredServices', (p, input, ctx) => pickSvcs(p, ctx, input), [['Get-Service', 'Todos los servicios'], ['Get-Service -Name Spooler', 'Un servicio concreto'], ['Get-Service | Where-Object Status -eq Stopped', 'Servicios detenidos']]);
function svcChange(op, p, input, ctx, fn) {
  const out = [];
  for (const s of pickSvcs(p, ctx, input)) {
    const tgt = `${s.DisplayName} (${s.Name})`;
    if (isWhatIf(p, ctx.sc)) { whatIf(op, tgt); continue; }
    const r = fn(s, tgt); if (r === false) continue; if (p.passthru) out.push(s);
  }
  return out;
}
const svcStart = (s, tgt, ctx) => {
  if (s.StartType === 'Disabled') { ctx.err(`Service '${tgt}' cannot be started due to the following error: Cannot start service ${s.Name} on computer '.'.`, 'Microsoft.PowerShell.Commands.ServiceCommandException', 'OpenError', s); return false; }
  if (s.Name === 'MSSQLSERVER' && !S.remote) { ctx.err(`Failed to start service '${tgt}'.`, 'Microsoft.PowerShell.Commands.ServiceCommandException', 'OpenError', s); return false; }
  if (s.Status === 'Running') return true;
  warn(`Waiting for service '${tgt}' to start...`); s.Status = 'Running'; s.CanStop = true; return true;
};
cmd('Start-Service', 'sasv', 'Mgmt', 'Inicia uno o más servicios detenidos.', '*Name|ServiceName:string[],DisplayName:string[],InputObject,?PassThru', (p, i, ctx) => svcChange('Start-Service', p, i, ctx, (s, t) => svcStart(s, t, ctx)), [['Start-Service -Name WinRM', 'Iniciar un servicio']]);
cmd('Stop-Service', 'spsv', 'Mgmt', 'Detiene uno o más servicios en ejecución.', '*Name|ServiceName:string[],DisplayName:string[],InputObject,?PassThru,?Force,?NoWait', (p, i, ctx) => svcChange('Stop-Service', p, i, ctx, s => { if (/^(EventLog|Dnscache)$/.test(s.Name)) { ctx.err(`Service '${s.DisplayName} (${s.Name})' cannot be stopped due to the following error: Cannot stop ${s.Name} service on computer '.'.`, 'Microsoft.PowerShell.Commands.ServiceCommandException', 'CloseError', s); return false; } s.Status = 'Stopped'; s.CanStop = false; }), [['Stop-Service -Name Spooler -WhatIf', 'Ver qué haría sin hacerlo']]);
cmd('Restart-Service', '', 'Mgmt', 'Detiene e inicia de nuevo un servicio.', '*Name|ServiceName:string[],DisplayName:string[],InputObject,?PassThru,?Force', (p, i, ctx) => svcChange('Restart-Service', p, i, ctx, (s, t) => { s.Status = 'Stopped'; return svcStart(s, t, ctx); }));
cmd('Set-Service', '', 'Mgmt', 'Cambia las propiedades de un servicio, como el tipo de inicio.', '*Name|ServiceName:string,InputObject,StartupType|StartMode|StartType:string,Status:string,DisplayName:string,Description:string,?PassThru', (p, i, ctx) => svcChange('Set-Service', p, i, ctx, (s, t) => {
  if (p.startuptype !== undefined) { const v = toStr(p.startuptype); const ok = ['Automatic', 'Manual', 'Disabled', 'AutomaticDelayedStart'].find(x => x.toLowerCase() === v.toLowerCase()); if (!ok) { ctx.err(`Cannot bind parameter 'StartupType'. Cannot convert value "${v}" to type "Microsoft.PowerShell.Commands.ServiceStartupType".`, PBE, 'InvalidArgument'); return false; } s.StartType = ok; }
  if (p.displayname !== undefined) s.DisplayName = toStr(p.displayname);
  if (p.status !== undefined) { if (/running/i.test(toStr(p.status))) return svcStart(s, t, ctx); if (/stopped/i.test(toStr(p.status))) s.Status = 'Stopped'; }
}));
const CIM = {
  win32_operatingsystem: r => mk('Microsoft.Management.Infrastructure.CimInstance#root/cimv2/Win32_OperatingSystem', { SystemDirectory: 'C:\\Windows\\system32', Organization: '', BuildNumber: r ? '20348' : '22631', RegisteredUser: r ? 'Administrador' : 'alumno', SerialNumber: '00330-80000-00000-AA123', Version: r ? '10.0.20348' : '10.0.22631', Caption: r ? r.os : 'Microsoft Windows 11 Pro', OSArchitecture: '64 bits', CSName: r ? r.name : 'PC-ALUMNO', LastBootUpTime: ago(2, 8), FreePhysicalMemory: 6291456, TotalVisibleMemorySize: 16695148, NumberOfProcesses: 187 }, [{ h: 'SystemDirectory', p: 'SystemDirectory' }, { h: 'Organization', p: 'Organization' }, { h: 'BuildNumber', p: 'BuildNumber' }, { h: 'RegisteredUser', p: 'RegisteredUser' }, { h: 'SerialNumber', p: 'SerialNumber' }, { h: 'Version', p: 'Version' }]),
  win32_computersystem: r => mk('Microsoft.Management.Infrastructure.CimInstance#root/cimv2/Win32_ComputerSystem', { Name: r ? r.name : 'PC-ALUMNO', PrimaryOwnerName: r ? 'Administrador' : 'alumno', Domain: 'CONTOSO.local', TotalPhysicalMemory: 17095831552, Model: r ? 'Virtual Machine' : 'OptiPlex 7010', Manufacturer: r ? 'Microsoft Corporation' : 'Dell Inc.', NumberOfLogicalProcessors: 8 }, [{ h: 'Name', p: 'Name' }, { h: 'PrimaryOwnerName', p: 'PrimaryOwnerName' }, { h: 'Domain', p: 'Domain' }, { h: 'TotalPhysicalMemory', p: 'TotalPhysicalMemory', r: 1 }, { h: 'Model', p: 'Model' }, { h: 'Manufacturer', p: 'Manufacturer' }]),
  win32_logicaldisk: () => [['C:', 3, 'Windows', 549760573440, 200133984256], ['D:', 3, 'Datos', 1000202039296, 412316860416]].map(d => mk('Microsoft.Management.Infrastructure.CimInstance#root/cimv2/Win32_LogicalDisk', { DeviceID: d[0], DriveType: d[1], ProviderName: '', VolumeName: d[2], Size: d[3], FreeSpace: d[4], FileSystem: 'NTFS' }, [{ h: 'DeviceID', p: 'DeviceID' }, { h: 'DriveType', p: 'DriveType', r: 1 }, { h: 'ProviderName', p: 'ProviderName' }, { h: 'VolumeName', p: 'VolumeName' }, { h: 'Size', p: 'Size', r: 1 }, { h: 'FreeSpace', p: 'FreeSpace', r: 1 }])),
  win32_bios: () => mk('Microsoft.Management.Infrastructure.CimInstance#root/cimv2/Win32_BIOS', { SMBIOSBIOSVersion: '1.24.0', Manufacturer: 'Dell Inc.', Name: '1.24.0', SerialNumber: '7XK2LM3', Version: 'DELL   - 1072009' }, 'list'),
  win32_processor: () => mk('Microsoft.Management.Infrastructure.CimInstance#root/cimv2/Win32_Processor', { DeviceID: 'CPU0', Name: '13th Gen Intel(R) Core(TM) i7-13700', Caption: 'Intel64 Family 6 Model 183 Stepping 1', MaxClockSpeed: 2100, SocketDesignation: 'LGA1700', Manufacturer: 'GenuineIntel', NumberOfCores: 16, LoadPercentage: 7 }, [{ h: 'DeviceID', p: 'DeviceID' }, { h: 'Name', p: 'Name' }, { h: 'Caption', p: 'Caption' }, { h: 'MaxClockSpeed', p: 'MaxClockSpeed', r: 1 }, { h: 'SocketDesignation', p: 'SocketDesignation' }, { h: 'Manufacturer', p: 'Manufacturer' }]),
  win32_service: () => curSvcs().map(s => mk('Microsoft.Management.Infrastructure.CimInstance#root/cimv2/Win32_Service', { ProcessId: s.Status === 'Running' ? 1000 + s.Name.length * 37 : 0, Name: s.Name, StartMode: s.StartType === 'Automatic' ? 'Auto' : s.StartType, State: s.Status, Status: 'OK', StartName: 'LocalSystem', DisplayName: s.DisplayName }, [{ h: 'ProcessId', p: 'ProcessId', r: 1 }, { h: 'Name', p: 'Name' }, { h: 'StartMode', p: 'StartMode' }, { h: 'State', p: 'State' }, { h: 'Status', p: 'Status' }])),
};
cmd('Get-CimInstance', 'gcim', 'Cim', 'Obtiene instancias CIM/WMI (información del sistema y del hardware).', '*ClassName|Class:string,ComputerName|Cn:string[],Filter:string,Query:string,Property:string[],CimSession', (p, input, ctx) => {
  let cls = p.classname !== undefined ? toStr(p.classname) : ''; if (p.query !== undefined) cls = (/from\s+(\w+)/i.exec(toStr(p.query)) || [, ''])[1];
  const f = CIM[cls.toLowerCase()];
  if (!f) ctx.stop(`Invalid class "${cls}"`, 'Microsoft.Management.Infrastructure.CimException', 'MetadataError', cls);
  const out = [];
  for (const c of p.computername !== undefined ? strs(p.computername) : [null]) {
    const r = c ? remoteInfo(c) : null;
    if (c && !r) { ctx.err(`WinRM cannot complete the operation. Verify that the specified computer name is valid, that the computer is accessible over the network, and that a firewall exception for the WinRM service is enabled and allows access from this computer.`, 'Microsoft.Management.Infrastructure.CimException', 'ConnectionError', c); continue; }
    const save = S.remote; if (r && !r.local) S.remote = r.name;
    try { for (const o of arr(f(r && !r.local ? r : null))) out.push(c ? withProp(o, 'PSComputerName', r.name) : o); } finally { S.remote = save; }
  }
  return out;
}, [['Get-CimInstance Win32_OperatingSystem', 'Datos del sistema operativo'], ['Get-CimInstance Win32_LogicalDisk | Select-Object DeviceID, @{n="LibreGB"; e={[math]::Round($_.FreeSpace/1GB,1)}}', 'Espacio libre en disco']]);
cmd('Get-WinEvent', '', 'Diag', 'Obtiene eventos de los registros de eventos de Windows.', '*LogName:string[],MaxEvents:int,FilterHashtable:hashtable,?ListLog,?Oldest', (p, input, ctx) => {
  if (p.listlog) return ['Application', 'Security', 'Setup', 'System', 'Windows PowerShell'].map((n, i) => mk('System.Diagnostics.Eventing.Reader.EventLogConfiguration', { LogMode: 'Circular', MaximumSizeInBytes: 20971520, RecordCount: [4210, 30542, 96, 18733, 812][i], LogName: n }));
  let log = 'System', lvl = null, ids = null, start = null;
  if (p.filterhashtable instanceof HT) { const h = p.filterhashtable; if (h.has('LogName')) log = toStr(h.get('LogName')); if (h.has('Level')) lvl = arr(h.get('Level')).map(toNum); if (h.has('Id')) ids = arr(h.get('Id')).map(toNum); if (h.has('StartTime')) start = toDate(h.get('StartTime'), true); }
  else if (p.logname !== undefined) log = toStr(arr(p.logname)[0]);
  if (!/^(system|application)$/i.test(log)) ctx.stop(`There is not an event log on the localhost computer that matches "${log}".`, 'System.Exception', 'ObjectNotFound', log);
  let L = EVENTS.map(e => mkEvent(e, /^app/i.test(log) ? 'Application' : 'System')).filter(e => (!lvl || lvl.includes(e.Level)) && (!ids || ids.includes(e.Id)) && (!start || e.TimeCreated >= start));
  L.sort((a, b) => b.TimeCreated - a.TimeCreated); if (p.oldest) L.reverse();
  if (!L.length) ctx.err('No events were found that match the specified selection criteria.', 'System.Exception', 'ObjectNotFound');
  return p.maxevents ? L.slice(0, p.maxevents) : L;
}, [['Get-WinEvent -LogName System -MaxEvents 5', 'Los 5 eventos más recientes'], ['Get-WinEvent -FilterHashtable @{LogName="System"; Level=2}', 'Solo errores (Level 2)']]);
cmd('Test-Connection', '', 'Mgmt', 'Envía pings (ICMP) a uno o más equipos.', '*TargetName|ComputerName|Cn:string[],Count:int,?Quiet,?Ping,BufferSize:int', (p, input, ctx) => {
  const out = [], n = p.count || 4;
  for (const t of strs(p.targetname)) {
    const r = remoteInfo(t) || (/^(\d+\.){3}\d+$/.test(t) || /\.(com|org|net|es)$/i.test(t) ? { name: t, ip: /^\d/.test(t) ? t : '142.250.184.' + (t.length * 7 % 250) } : null);
    if (p.quiet) { out.push(!!r); continue; }
    if (!r) { ctx.err(`Testing connection to computer '${t}' failed: No such host is known.`, 'System.Net.NetworkInformation.PingException', 'ResourceUnavailable', t); continue; }
    for (let i = 1; i <= n; i++) out.push(mk('Microsoft.PowerShell.Commands.TestConnectionCommand+PingStatus', { Ping: i, Source: 'PC-ALUMNO', Destination: t, Address: r.local ? '::1' : r.ip, Latency: r.local ? 0 : 1 + ((i * 7 + t.length) % 4), BufferSize: 32, Status: 'Success' }, [{ h: 'Ping', p: 'Ping', r: 1 }, { h: 'Source', p: 'Source' }, { h: 'Address', p: 'Address' }, { h: 'Latency(ms)', p: 'Latency', r: 1 }, { h: 'BufferSize(B)', p: 'BufferSize', r: 1 }, { h: 'Status', p: 'Status' }], { __grp: '   Destination: ' + t }));
  }
  return out;
}, [['Test-Connection SRV-WEB01 -Count 2', 'Hacer ping a un servidor'], ['Test-Connection SRV-SQL01 -Quiet', 'Solo True o False']]);
cmd('Restart-Computer', '', 'Mgmt', 'Reinicia el equipo local o equipos remotos.', '*ComputerName|Cn:string[],?Force,?Wait', (p, i, ctx) => { for (const c of p.computername !== undefined ? strs(p.computername) : ['localhost']) { if (isWhatIf(p, ctx.sc)) { whatIf('Enable the Remote shutdown access rights and restart the computer.', c === 'localhost' ? 'PC-ALUMNO (localhost)' : c); continue; } warn(`El simulador no reinicia equipos. En la vida real ${c} se reiniciaría ahora mismo: usa -WhatIf para practicar.`); } });
cmd('Stop-Computer', '', 'Mgmt', 'Apaga el equipo local o equipos remotos.', '*ComputerName|Cn:string[],?Force', (p, i, ctx) => { for (const c of p.computername !== undefined ? strs(p.computername) : ['localhost']) { if (isWhatIf(p, ctx.sc)) whatIf('Stop-Computer', c); else warn('El simulador no apaga equipos. Practica con -WhatIf.'); } });
cmd('Get-Uptime', '', 'Util', 'Indica cuánto tiempo lleva encendido el equipo (PowerShell 6.1+).', '?Since', p => p.since ? ago(2, 8) : timespan(Date.now() - ago(2, 8)));
const POLICIES = ['Restricted', 'AllSigned', 'RemoteSigned', 'Unrestricted', 'Bypass', 'Undefined', 'Default'];
cmd('Get-ExecutionPolicy', '', 'Sec', 'Obtiene la directiva de ejecución de scripts.', '*Scope:string,?List', p => {
  if (p.list) return ['MachinePolicy', 'UserPolicy', 'Process', 'CurrentUser', 'LocalMachine'].map(s => mk('System.Management.Automation.PSObject', { Scope: s, ExecutionPolicy: S.policy[s] }, [{ h: 'Scope', p: 'Scope', r: 1 }, { h: 'ExecutionPolicy', p: 'ExecutionPolicy', r: 1 }]));
  if (p.scope !== undefined) { const s = Object.keys(S.policy).find(k => k.toLowerCase() === toStr(p.scope).toLowerCase()); return s ? S.policy[s] : null; }
  return effectivePolicy();
}, [['Get-ExecutionPolicy -List', 'La directiva en cada ámbito']]);
cmd('Set-ExecutionPolicy', '', 'Sec', 'Cambia la directiva de ejecución de scripts.', '*ExecutionPolicy:string,*Scope:string,?Force', (p, i, ctx) => {
  let pol = POLICIES.find(x => x.toLowerCase() === toStr(p.executionpolicy).toLowerCase());
  if (!pol) ctx.stop(`Cannot bind parameter 'ExecutionPolicy'. Cannot convert value "${toStr(p.executionpolicy)}" to type "Microsoft.PowerShell.ExecutionPolicy". Error: "Unable to match the identifier name ${toStr(p.executionpolicy)} to a valid enumerator name. Specify one of the following enumerator names and try again:\nUnrestricted, RemoteSigned, AllSigned, Restricted, Default, Bypass, Undefined"`, PBE, 'InvalidArgument');
  if (pol === 'Default') pol = 'RemoteSigned';
  const scope = p.scope !== undefined ? Object.keys(S.policy).find(k => k.toLowerCase() === toStr(p.scope).toLowerCase()) : 'LocalMachine';
  if (!scope || scope === 'MachinePolicy' || scope === 'UserPolicy') ctx.stop(`Cannot set execution policy for scope ${toStr(p.scope)}: esos ámbitos se controlan con directivas de grupo (GPO).`, 'System.ArgumentException', 'InvalidArgument');
  if (isWhatIf(p, ctx.sc)) return whatIf('Set-ExecutionPolicy', pol);
  if (scope === 'LocalMachine' && !S.admin) { const e = mkErr('Set-ExecutionPolicy', `Access to the registry key 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\PowerShell\\1\\ShellIds\\Microsoft.PowerShell' is denied. To change the execution policy for the default (LocalMachine) scope, start PowerShell with the "Run as administrator" option. To change the execution policy for the current user, run "Set-ExecutionPolicy -Scope CurrentUser".`, 'System.UnauthorizedAccessException', 'PermissionDenied'); e.hint = 'Pista: usa -Scope CurrentUser, o abre PowerShell como administrador (Start-Process pwsh -Verb RunAs).'; throw e; }
  S.policy[scope] = pol;
}, [['Set-ExecutionPolicy RemoteSigned -Scope CurrentUser', 'Permitir tus scripts locales']]);
/* ---------- Remoting ---------- */
const remoteErr = (ctx, c) => { const e = new PSErr(`[${c}] Connecting to remote server ${c} failed with the following error message : WinRM cannot process the request. The following error occurred while using Kerberos authentication: Cannot find the computer ${c}. Verify that the computer exists on the network and that the name provided is spelled correctly. For more information, see the about_Remote_Troubleshooting Help topic.`, 'System.Management.Automation.Remoting.PSRemotingTransportException', '', 'OpenError'); e.target = c; e.hint = 'Pista: en el simulador existen SRV-WEB01, SRV-SQL01 y SRV-DC01 (y localhost).'; return e; };
const localNotReady = c => { const e = new PSErr(`Connecting to remote server ${c} failed with the following error message : The client cannot connect to the destination specified in the request. Verify that the service on the destination is running and is accepting requests. For more information, see the about_Remote_Troubleshooting Help topic.`, 'System.Management.Automation.Remoting.PSRemotingTransportException', '', 'OpenError'); e.hint = 'Pista: para conectarte a tu propio equipo, primero habilita el remoting como administrador: Enable-PSRemoting -Force'; return e; };
function target(c, ctx) { const r = remoteInfo(c); if (!r) { writeErr(remoteErr(ctx, toStr(c)), ctx.p, ctx.sc); return null; } if (r.local && !S.remotingEnabled) { writeErr(localNotReady(toStr(c)), ctx.p, ctx.sc); return null; } return r; }
const SESS_VIEW = ['Id', 'Name', 'Transport', 'ComputerName', 'ComputerType', 'State', 'ConfigurationName', 'Availability'].map(h => ({ h, p: h, r: h === 'Id' }));
function runRemote(r, sb, args, ctx, scope) {
  const save = S.remote, su = S.usingScope; S.remote = r.local ? null : r.name; S.usingScope = ctx.sc;
  try { const out = invokeCode(sbFunc(sb), arr(args).map(valArg), null, scope || S.global, { parent: scope || S.global, dot: !!scope }); return out.map(o => isObj(o) ? withProp(o, 'PSComputerName', r.name) : o); }
  finally { S.remote = save; S.usingScope = su; }
}
cmd('Enable-PSRemoting', '', 'Core', 'Configura el equipo para recibir comandos remotos (WinRM).', '?Force,?SkipNetworkProfileCheck', (p, i, ctx) => {
  if (!S.admin) { const e = mkErr('Enable-PSRemoting', 'Access is denied. You need to run this cmdlet from an elevated process.', 'System.InvalidOperationException', 'InvalidOperation'); e.hint = 'Pista: abre PowerShell como administrador con Start-Process pwsh -Verb RunAs y vuelve a intentarlo.'; throw e; }
  if (isWhatIf(p, ctx.sc)) return whatIf('Enable-PSRemoting', 'PC-ALUMNO');
  ['WinRM has been updated to receive requests.', 'WinRM service type changed successfully.', 'WinRM service started.', '', 'WinRM has been updated for remote management.', 'WinRM firewall exception enabled.'].forEach(l => hostWrite(l));
  const w = S.svcs.find(s => s.Name === 'WinRM'); w.Status = 'Running'; w.StartType = 'Automatic'; S.remotingEnabled = true;
}, [['Enable-PSRemoting -Force', 'Habilitar remoting (como administrador)']]);
cmd('Test-WSMan', '', 'WSMan', 'Comprueba si WinRM responde en un equipo.', '*ComputerName|Cn:string', (p, i, ctx) => {
  const c = p.computername !== undefined ? toStr(p.computername) : 'localhost', r = remoteInfo(c);
  if (!r || (r.local && !S.remotingEnabled)) ctx.stop(`<f:WSManFault xmlns:f="http://schemas.microsoft.com/wbem/wsman/1/wsmanfault" Code="2150859046" Machine="PC-ALUMNO"><f:Message>WinRM cannot complete the operation. Verify that the specified computer name is valid, that the computer is accessible over the network, and that a firewall exception for the WinRM service is enabled and allows access from this computer.</f:Message></f:WSManFault>`, 'System.InvalidOperationException', 'InvalidOperation', c);
  return mk('System.Xml.XmlElement', { wsmid: 'http://schemas.dmtf.org/wbem/wsman/identity/1/wsmanidentity.xsd', ProtocolVersion: 'http://schemas.dmtf.org/wbem/wsman/1/wsman.xsd', ProductVendor: 'Microsoft Corporation', ProductVersion: 'OS: 0.0.0 SP: 0.0 Stack: 3.0' }, 'list');
}, [['Test-WSMan SRV-WEB01', '¿Responde WinRM en el servidor?']]);
function exitSession() { if (!S.session) return; S.cwd = S.session.saveCwd; S.remote = null; S.session = null; }
cmd('Enter-PSSession', 'etsn', 'Core', 'Abre una sesión interactiva con un equipo remoto.', '*ComputerName|Cn:string,Session,Id:int,Name:string,HostName:string,UserName:string,Credential,?UseSSL', (p, i, ctx) => {
  if (S.session) ctx.stop('Ya estás en una sesión remota. Usa Exit-PSSession para salir.', 'System.InvalidOperationException', 'InvalidOperation');
  let sess = p.session !== undefined ? p.session : p.id !== undefined ? S.sessions.find(s => s.Id === p.id) : p.name !== undefined ? S.sessions.find(s => s.Name.toLowerCase() === toStr(p.name).toLowerCase()) : null;
  if ((p.id !== undefined || p.name !== undefined) && !sess) ctx.stop('No se encontró esa sesión. Usa Get-PSSession para ver las sesiones abiertas.', 'System.ArgumentException', 'InvalidArgument');
  const c = sess ? sess.ComputerName : toStr(p.computername !== undefined ? p.computername : p.hostname);
  const r = remoteInfo(c); if (!r) throw remoteErr(ctx, c); if (r.local && !S.remotingEnabled) throw localNotReady(c);
  S.session = { computer: r.name, scope: sess ? sess.__scope : new Scope(S.global), saveCwd: S.cwd, sess };
  S.remote = r.local ? null : r.name; S.cwd = 'C:\\Users\\alumno\\Documents';
}, [['Enter-PSSession -ComputerName SRV-WEB01', 'Trabajar de forma interactiva en un servidor']]);
cmd('Exit-PSSession', 'exsn', 'Core', 'Termina la sesión remota interactiva.', '', () => exitSession());
cmd('New-PSSession', 'nsn', 'Core', 'Crea una sesión persistente con uno o más equipos.', '*ComputerName|Cn:string[],Name:string[],HostName:string[],UserName:string,Credential', (p, i, ctx) => {
  const out = [], ssh = p.hostname !== undefined;
  for (const c of strs(ssh ? p.hostname : p.computername !== undefined ? p.computername : 'localhost')) {
    const r = target(c, ctx); if (!r) continue;
    const id = ++S.sessId, s = mk('System.Management.Automation.Runspaces.PSSession', { Id: id, Name: p.name ? strs(p.name)[out.length] || 'Runspace' + id : 'Runspace' + id, Transport: ssh ? 'SSH' : 'WSMan', ComputerName: r.name, ComputerType: 'RemoteMachine', State: 'Opened', ConfigurationName: ssh ? 'DefaultShell' : 'Microsoft.PowerShell', Availability: 'Available' }, SESS_VIEW, { __s: o => `[PSSession]${o.Name}`, __scope: new Scope(S.global) });
    S.sessions.push(s); out.push(s);
  }
  return out;
}, [['$s = New-PSSession -ComputerName SRV-WEB01, SRV-SQL01', 'Sesiones persistentes reutilizables']]);
cmd('Get-PSSession', 'gsn', 'Core', 'Obtiene las sesiones de PowerShell abiertas.', '*ComputerName|Cn:string[],Id:int[],Name:string[]', p => S.sessions.filter(s => (!p.id || arr(p.id).includes(s.Id)) && (!p.computername || strs(p.computername).some(c => wildcard(c).test(s.ComputerName))) && (!p.name || strs(p.name).some(n => wildcard(n).test(s.Name)))));
cmd('Remove-PSSession', 'rsn', 'Core', 'Cierra sesiones de PowerShell.', '*Id:int[],Session,ComputerName|Cn:string[],Name:string[]', (p, input) => {
  const del = p.session !== undefined ? arr(p.session) : input && input.length ? input : S.sessions.filter(s => (p.id && arr(p.id).includes(s.Id)) || (p.computername && strs(p.computername).some(c => wildcard(c).test(s.ComputerName))) || (p.name && strs(p.name).some(n => wildcard(n).test(s.Name))));
  for (const s of del) { s.State = 'Closed'; s.Availability = 'None'; const k = S.sessions.indexOf(s); if (k >= 0) S.sessions.splice(k, 1); }
});
cmd('Invoke-Command', 'icm', 'Core', 'Ejecuta comandos en equipos locales o remotos.', '*ScriptBlock|Command:scriptblock,ComputerName|Cn:string[],Session,ArgumentList|Args:Object[],FilePath:string,HostName:string[],?AsJob,?HideComputerName,ThrottleLimit:int,Credential,JobName:string', (p, input, ctx) => {
  let sb = p.scriptblock;
  if (p.filepath !== undefined) { const n = readable(toStr(p.filepath), ctx); if (!n) return; sb = new SB({ params: parse(n.content).params, body: parse(n.content).body, src: n.content }, ctx.sc); }
  if (!(sb instanceof SB)) ctx.stop('Invoke-Command necesita un bloque de script: -ScriptBlock { ... }', PBE, 'InvalidArgument');
  const work = () => {
    const out = [];
    if (p.session !== undefined) { for (const s of arr(p.session)) { if (!s || !s.__scope) continue; out.push(...runRemote(remoteInfo(s.ComputerName), sb, p.argumentlist, ctx, s.__scope)); } return out; }
    const comps = p.computername !== undefined ? strs(p.computername) : p.hostname !== undefined ? strs(p.hostname) : null;
    if (!comps) return invokeCode(sbFunc(sb), arr(p.argumentlist).map(valArg), input, ctx.sc);
    for (const c of comps) { const r = target(c, ctx); if (r) out.push(...runRemote(r, sb, p.argumentlist, ctx)); }
    return p.hidecomputername ? out.map(o => { if (isObj(o)) delete o.PSComputerName; return o; }) : out;
  };
  if (p.asjob) return newJob(p.jobname ? toStr(p.jobname) : null, sb.node.src, work, 'RemoteJob', p.computername !== undefined ? strs(p.computername).join(',') : 'localhost');
  return work();
}, [['Invoke-Command -ComputerName SRV-WEB01 -ScriptBlock { Get-Service W3SVC }', 'Un comando en un servidor'], ['Invoke-Command -ComputerName (Get-Content servidores.txt) { $env:COMPUTERNAME }', 'El mismo comando en varios equipos']]);

/* ---------- Trabajos en segundo plano ---------- */
const JOB_VIEW = ['Id', 'Name', 'PSJobTypeName', 'State', 'HasMoreData', 'Location', 'Command'].map(h => ({ h, p: h, r: h === 'Id' }));
function newJob(name, src, work, type, loc) {
  const id = ++S.jobId, saveLines = S.lines, buf = []; S.lines = buf;
  let results = [], state = 'Running';
  const su = S.usingScope;
  try { results = work(); state = 'Completed'; } catch (e) { if (e instanceof PSErr) { errLines(e, buf); state = 'Failed'; } else throw e; } finally { S.lines = saveLines; S.usingScope = su; }
  const j = mk('System.Management.Automation.PSRemotingJob', { Id: id, Name: name || 'Job' + id, PSJobTypeName: type || 'BackgroundJob', State: 'Running', HasMoreData: true, Location: loc || 'localhost', Command: src.trim() }, JOB_VIEW, { __s: o => o.Name, __res: results, __lines: buf, __final: state, __born: S.runId });
  S.jobs.push(j); return j;
}
function finishJob(j) { if (j.State === 'Running') j.State = j.__final; }
function pickJobs(p, input) { if (p.job !== undefined && !isObj(arr(p.job)[0])) { p.id = arr(p.job).map(x => toNum(x)); delete p.job; } const L = p.job !== undefined ? arr(p.job) : input && input.length ? input : S.jobs.filter(j => (!p.id || arr(p.id).includes(j.Id)) && (!p.name || strs(p.name).some(n => wildcard(n).test(j.Name))) && (!p.state || wildcard(toStr(p.state)).test(j.State))); return L.filter(j => j && j.__t === 'System.Management.Automation.PSRemotingJob'); }
cmd('Start-Job', 'sajb', 'Core', 'Ejecuta un bloque de script en segundo plano (un trabajo).', '*ScriptBlock:scriptblock,Name:string,ArgumentList|Args:Object[],FilePath:string,InitializationScript', (p, input, ctx) => {
  let sb = p.scriptblock;
  if (p.filepath !== undefined) { const n = readable(toStr(p.filepath), ctx); if (!n) return; const pr = parse(n.content); sb = new SB({ params: pr.params, body: pr.body, src: n.content }, S.global); }
  return newJob(p.name ? toStr(p.name) : null, sb.node.src, () => { S.usingScope = ctx.sc; return invokeCode(sbFunc(sb), arr(p.argumentlist).map(valArg), null, new Scope(null), { parent: S.jobRoot }); });
}, [['Start-Job -ScriptBlock { Get-ChildItem C:\\ -Recurse }', 'Tarea larga en segundo plano'], ['Start-Job { 1..3 } | Wait-Job | Receive-Job', 'Esperar y recoger el resultado']]);
cmd('Get-Job', 'gjb', 'Core', 'Obtiene los trabajos en segundo plano de la sesión.', '*Id:int[],Name:string[],State:string', (p, input) => pickJobs(p, input));
cmd('Wait-Job', 'wjb', 'Core', 'Espera a que terminen los trabajos.', '*Job|InputObject,Id:int[],Name:string[],Timeout:int', (p, input) => { const L = pickJobs(p, input); L.forEach(finishJob); return L; });
cmd('Stop-Job', 'spjb', 'Core', 'Detiene trabajos en segundo plano.', '*Job|InputObject,Id:int[],Name:string[]', (p, input) => { for (const j of pickJobs(p, input)) if (j.State === 'Running') { j.State = 'Stopped'; j.__res = []; } });
cmd('Receive-Job', 'rcjb', 'Core', 'Obtiene los resultados de los trabajos.', '*Job|InputObject,Id:int[],Name:string[],?Keep,?Wait,?AutoRemoveJob', (p, input) => {
  const out = [];
  for (const j of pickJobs(p, input)) {
    if (p.wait) finishJob(j);
    if (j.State === 'Running') continue;
    for (const l of j.__lines) S.lines.push(l);
    out.push(...j.__res);
    if (!p.keep) { j.__res = []; j.__lines = []; j.HasMoreData = false; }
    if (p.autoremovejob) S.jobs.splice(S.jobs.indexOf(j), 1);
  }
  return out;
}, [['Receive-Job -Id 1 -Keep', 'Ver resultados sin borrarlos del trabajo']]);
cmd('Remove-Job', 'rjb', 'Core', 'Elimina trabajos de la sesión.', '*Job|InputObject,Id:int[],Name:string[],?Force,State:string', (p, input, ctx) => { for (const j of pickJobs(p, input)) { if (j.State === 'Running' && !p.force) { ctx.err(`The command cannot remove the job with the job ID ${j.Id} because the job is not finished. To remove the job, first stop the job, or use the Force parameter.`, 'System.ArgumentException', 'InvalidOperation', j); continue; } S.jobs.splice(S.jobs.indexOf(j), 1); } });

/* ---------- Tareas programadas ---------- */
const TASK_VIEW = [{ h: 'TaskPath', p: 'TaskPath' }, { h: 'TaskName', p: 'TaskName' }, { h: 'State', p: 'State' }];
const mkTask = (path, name, state, extra) => mk('Microsoft.Management.Infrastructure.CimInstance#Root/Microsoft/Windows/TaskScheduler/MSFT_ScheduledTask', Object.assign({ TaskPath: path, TaskName: name, State: state, Description: '', Author: 'Microsoft Corporation' }, extra || {}), TASK_VIEW, { __s: o => `MSFT_ScheduledTask (TaskName = "${o.TaskName}", TaskPath = "${o.TaskPath}")`, __info: { last: null } });
function buildTasks() { return [['\\', 'GoogleUpdateTaskMachineCore', 'Ready'], ['\\', 'OneDrive Standalone Update Task-S-1-5-21-1004', 'Ready'], ['\\Microsoft\\Windows\\Defrag\\', 'ScheduledDefrag', 'Ready'], ['\\Microsoft\\Windows\\Diagnosis\\', 'Scheduled', 'Ready'], ['\\Microsoft\\Windows\\WindowsUpdate\\', 'Scheduled Start', 'Ready'], ['\\Microsoft\\Windows\\Windows Defender\\', 'Windows Defender Scheduled Scan', 'Disabled']].map(r => mkTask(r[0], r[1], r[2])); }
function findTasks(p, ctx) { const names = strs(p.taskname); return names.flatMap(n => { const r = S.tasks.filter(t => wildcard(n).test(t.TaskName) && (!p.taskpath || wildcard(toStr(p.taskpath)).test(t.TaskPath))); if (!r.length && !hasWild(n)) ctx.err(`No MSFT_ScheduledTask objects found with property 'TaskName' equal to '${n}'.  Verify the value of the property and retry.`, 'Microsoft.Management.Infrastructure.CimException', 'ObjectNotFound', n); return r; }); }
cmd('Get-ScheduledTask', '', 'Tasks', 'Obtiene las tareas programadas del equipo.', '*TaskName:string[],TaskPath:string[]', (p, i, ctx) => p.taskname !== undefined ? findTasks(p, ctx) : S.tasks.filter(t => !p.taskpath || strs(p.taskpath).some(x => wildcard(x).test(t.TaskPath))), [['Get-ScheduledTask', 'Todas las tareas'], ['Get-ScheduledTask -TaskPath \\', 'Solo las de la raíz']]);
cmd('New-ScheduledTaskAction', '', 'Tasks', 'Define qué ejecutará una tarea programada.', '*Execute:string,*Argument:string,WorkingDirectory:string,Id:string', p => mk('Microsoft.Management.Infrastructure.CimInstance#Root/Microsoft/Windows/TaskScheduler/MSFT_TaskExecAction', { Id: p.id !== undefined ? toStr(p.id) : null, Arguments: p.argument !== undefined ? toStr(p.argument) : null, Execute: toStr(p.execute), WorkingDirectory: p.workingdirectory !== undefined ? toStr(p.workingdirectory) : null, PSComputerName: null }, 'list'), [['New-ScheduledTaskAction -Execute pwsh.exe -Argument "-File C:\\Scripts\\backup.ps1"', 'Ejecutar un script']]);
cmd('New-ScheduledTaskTrigger', '', 'Tasks', 'Define cuándo se ejecutará una tarea programada.', '?Once,?Daily,?Weekly,?AtLogOn,?AtStartup,At:DateTime,DaysOfWeek:string[],DaysInterval:int,WeeksInterval:int,RepetitionInterval', (p, i, ctx) => {
  const kind = p.once ? 'Once' : p.daily ? 'Daily' : p.weekly ? 'Weekly' : p.atlogon ? 'AtLogOn' : p.atstartup ? 'AtStartup' : null;
  if (!kind) ctx.stop('Parameter set cannot be resolved using the specified named parameters. Indica -Once, -Daily, -Weekly, -AtLogOn o -AtStartup.', PBE, 'InvalidArgument');
  if (/Once|Daily|Weekly/.test(kind) && p.at === undefined) ctx.stop("Falta el parámetro -At (por ejemplo: -At 3am).", PBE, 'InvalidArgument');
  const at = p.at !== undefined ? toDate(p.at, true) : null;
  return mk('Microsoft.Management.Infrastructure.CimInstance#Root/Microsoft/Windows/TaskScheduler/MSFT_TaskTrigger', Object.assign({ Enabled: true, StartBoundary: at ? dateFmt(at, "yyyy-MM-dd'T'HH:mm:ss") : null, Kind: kind }, kind === 'Daily' ? { DaysInterval: p.daysinterval || 1 } : {}, kind === 'Weekly' ? { DaysOfWeek: strs(p.daysofweek).join(', '), WeeksInterval: p.weeksinterval || 1 } : {}), 'list', { __at: at });
}, [['New-ScheduledTaskTrigger -Daily -At 3am', 'Cada día a las 3:00']]);
cmd('Register-ScheduledTask', '', 'Tasks', 'Registra (crea) una tarea programada.', '*TaskName:string,*TaskPath:string,Action|Actions,Trigger|Triggers,Description:string,User:string,Settings,RunLevel:string,?Force', (p, i, ctx) => {
  const name = toStr(p.taskname), path = p.taskpath !== undefined ? toStr(p.taskpath) : '\\', ex = S.tasks.find(t => t.TaskName.toLowerCase() === name.toLowerCase() && t.TaskPath === path);
  if (p.action === undefined) ctx.stop('Falta -Action: crea una acción con New-ScheduledTaskAction.', PBE, 'InvalidArgument');
  if (ex && !p.force) ctx.stop('Cannot create a file when that file already exists.', 'Microsoft.Management.Infrastructure.CimException', 'ResourceExists', name);
  if (ex) S.tasks.splice(S.tasks.indexOf(ex), 1);
  if (isWhatIf(p, ctx.sc)) return whatIf('Register-ScheduledTask', name);
  const t = mkTask(path, name, 'Ready', { Description: p.description !== undefined ? toStr(p.description) : '', Author: 'PC-ALUMNO\\alumno' }); def(t, '__actions', arr(p.action)); def(t, '__triggers', arr(p.trigger));
  S.tasks.push(t); return t;
}, [['Register-ScheduledTask -TaskName "Backup diario" -Action $accion -Trigger $disparador', 'Registrar una tarea']]);
cmd('Start-ScheduledTask', '', 'Tasks', 'Ejecuta ahora una tarea programada.', '*TaskName:string,TaskPath:string', (p, i, ctx) => {
  for (const t of findTasks(p, ctx)) {
    t.__info.last = new Date(); const prev = t.State; t.State = 'Running';
    for (const a of t.__actions || []) { const m = /-File\s+"?([^"]+?\.ps1)"?(\s|$)/i.exec(toStr(a.Arguments)); if (m && /pwsh|powershell/i.test(toStr(a.Execute))) { const n = fsNode(m[1]); if (n) { hostWrite(`[Tarea "${t.TaskName}" ejecutando ${m[1]}]`, 'dim'); runBlock(parse(n.content || '').body, new Scope(S.global), []).forEach(x => hostWrite(toStr(x))); } } }
    t.State = prev;
  }
});
cmd('Get-ScheduledTaskInfo', '', 'Tasks', 'Obtiene la última y la próxima ejecución de una tarea.', '*TaskName:string,TaskPath:string', (p, i, ctx) => findTasks(p, ctx).map(t => { const trg = (t.__triggers || [])[0], nx = trg && trg.__at ? new Date(trg.__at) : null; if (nx) while (nx < new Date()) nx.setDate(nx.getDate() + 1); return mk('Microsoft.Management.Infrastructure.CimInstance#MSFT_TaskDynamicInfo', { LastRunTime: t.__info.last, LastTaskResult: t.__info.last ? 0 : 267011, NextRunTime: nx, NumberOfMissedRuns: 0, TaskName: t.TaskName, TaskPath: t.TaskPath }, 'list'); }));
cmd('Disable-ScheduledTask', '', 'Tasks', 'Deshabilita una tarea programada.', '*TaskName:string,TaskPath:string', (p, i, ctx) => findTasks(p, ctx).map(t => { t.State = 'Disabled'; return t; }));
cmd('Enable-ScheduledTask', '', 'Tasks', 'Habilita una tarea programada.', '*TaskName:string,TaskPath:string', (p, i, ctx) => findTasks(p, ctx).map(t => { t.State = 'Ready'; return t; }));
cmd('Unregister-ScheduledTask', '', 'Tasks', 'Elimina una tarea programada.', '*TaskName:string[],TaskPath:string', (p, i, ctx) => { for (const t of findTasks(p, ctx)) { if (isWhatIf(p, ctx.sc)) { whatIf('Unregister-ScheduledTask', t.TaskName); continue; } S.tasks.splice(S.tasks.indexOf(t), 1); } });

/* ---------- Módulos ---------- */
const MODINFO = { Mgmt: ['Manifest', '7.0.0.0'], Util: ['Manifest', '7.0.0.0'], Core: ['Manifest', '7.4.6'], Sec: ['Manifest', '7.0.0.0'], Diag: ['Manifest', '7.0.0.0'], Cim: ['Binary', '7.0.0.0'], Tasks: ['Manifest', '1.0.0.0'], Get: ['Script', '2.2.5'], WSMan: ['Manifest', '7.0.0.0'], Net: ['Manifest', '1.0.0.0'], PSReadLine: ['Script', '2.3.5'], ThreadJob: ['Binary', '2.0.3'], PackageManagement: ['Script', '1.4.8.1'], Pester: ['Script', '3.4.0'] };
const GALLERY = [['ImportExcel', '7.8.10', 'Exporta e importa hojas de Excel sin necesidad de tener Excel instalado.'], ['Pester', '5.6.1', 'Marco de pruebas para PowerShell.'], ['PSScriptAnalyzer', '1.23.0', 'Analizador de código: detecta malas prácticas en tus scripts.'], ['dbatools', '2.1.28', 'Administración de SQL Server desde PowerShell.'], ['Az', '13.0.0', 'Módulos para administrar Microsoft Azure.'], ['PSWindowsUpdate', '2.2.1.5', 'Gestiona Windows Update desde la línea de comandos.'], ['Microsoft.Graph', '2.25.0', 'SDK de Microsoft Graph (Microsoft 365, Entra ID).']];
const modName = k => MODS[k] || k;
const modObj = k => { const [t, v] = MODINFO[k] || ['Script', (S.installed.find(x => x[0] === k) || [])[1] || '1.0.0']; const cmds = [...CMDS.values()].filter(d => d.mod === k).map(d => d.name); return mk('System.Management.Automation.PSModuleInfo', { ModuleType: t, Version: v, PreRelease: '', Name: modName(k), ExportedCommands: cmds.length ? cmds : ['…'] }, [{ h: 'ModuleType', p: 'ModuleType' }, { h: 'Version', p: 'Version' }, { h: 'PreRelease', p: 'PreRelease' }, { h: 'Name', p: 'Name' }, { h: 'ExportedCommands', p: 'ExportedCommands' }], { __s: o => o.Name }); };
const allMods = () => Object.keys(MODINFO).concat(S.installed.map(x => x[0]));
const modKey = n => allMods().find(k => modName(k).toLowerCase() === String(n).toLowerCase());
cmd('Get-Module', 'gmo', 'Core', 'Obtiene los módulos cargados o disponibles.', '*Name:string[],?ListAvailable,?All', p => {
  const keys = p.listavailable ? allMods() : [...S.loaded];
  return keys.map(modObj).filter(m => !p.name || strs(p.name).some(n => wildcard(n).test(m.Name))).sort((a, b) => a.Name.localeCompare(b.Name));
}, [['Get-Module', 'Módulos cargados ahora'], ['Get-Module -ListAvailable', 'Módulos instalados']]);
cmd('Import-Module', 'ipmo', 'Core', 'Carga un módulo en la sesión actual.', '*Name:string[],?Force,?PassThru,MinimumVersion', (p, i, ctx) => { const out = []; for (const n of strs(p.name)) { const k = modKey(n); if (!k) { ctx.err(`The specified module '${n}' was not loaded because no valid module file was found in any module directory.`, 'System.IO.FileNotFoundException', 'ResourceUnavailable', n); continue; } S.loaded.add(k); if (p.passthru) out.push(modObj(k)); } return out; });
cmd('Remove-Module', 'rmo', 'Core', 'Quita un módulo de la sesión actual.', '*Name:string[],?Force', p => { for (const n of strs(p.name)) { const k = modKey(n); if (k) S.loaded.delete(k); } });
cmd('Find-Module', 'fimo', 'Get', 'Busca módulos en la Galería de PowerShell (PSGallery).', '*Name:string[],Repository:string,Tag:string[]', (p, i, ctx) => { const names = p.name !== undefined ? strs(p.name) : ['*']; const L = GALLERY.filter(g => names.some(n => wildcard(n).test(g[0]))); if (!L.length) ctx.err(`No match was found for the specified search criteria and module name '${names[0]}'. Try Get-PSRepository to see all available registered module repositories.`, 'System.Exception', 'ObjectNotFound', names[0]); return L.map(g => mk('Microsoft.PowerShell.Commands.PSRepositoryItemInfo', { Version: g[1], Name: g[0], Repository: 'PSGallery', Description: g[2] })); }, [['Find-Module ImportExcel', 'Buscar un módulo en la galería']]);
cmd('Install-Module', 'inmo', 'Get', 'Descarga e instala módulos desde la Galería de PowerShell.', '*Name:string[],Scope:string,RequiredVersion:string,?Force,?AllowClobber,Repository:string', (p, i, ctx) => {
  for (const n of strs(p.name)) {
    const g = GALLERY.find(x => x[0].toLowerCase() === n.toLowerCase());
    if (!g) { ctx.err(`No match was found for the specified search criteria and module name '${n}'. Try Get-PSRepository to see all available registered module repositories.`, 'System.Exception', 'ObjectNotFound', n); continue; }
    if (p.scope !== undefined && /allusers/i.test(toStr(p.scope)) && !S.admin) { ctx.err(`Administrator rights are required to install modules in 'C:\\Program Files\\PowerShell\\Modules'. Log on to the computer with an account that has Administrator rights, and then try again, or install 'C:\\Users\\alumno\\Documents\\PowerShell\\Modules' by adding "-Scope CurrentUser" to your command.`, 'System.ArgumentException', 'InvalidArgument', n); continue; }
    if (isWhatIf(p, ctx.sc)) { whatIf('Install-Module', `Version '${g[1]}' of module '${g[0]}'`); continue; }
    if (!p.force) { hostWrite('Untrusted repository', 'warn'); hostWrite("You are installing the modules from an untrusted repository. If you trust this repository, change its InstallationPolicy value by running the Set-PSRepository cmdlet. Are you sure you want to install the modules from 'PSGallery'?", 'dim'); hostWrite('[Y] Yes  [A] Yes to All  [N] No  [L] No to All  [S] Suspend  [?] Help (default is "N"): Y   (respuesta simulada)', 'dim'); }
    if (!S.installed.some(x => x[0] === g[0])) S.installed.push([g[0], g[1]]);
  }
}, [['Install-Module ImportExcel -Scope CurrentUser', 'Instalar solo para tu usuario']]);
cmd('Get-InstalledModule', '', 'Get', 'Obtiene los módulos instalados desde la galería.', '*Name:string[]', () => S.installed.map(x => mk('Microsoft.PowerShell.Commands.PSRepositoryItemInfo', { Version: x[1], Name: x[0], Repository: 'PSGallery', Description: (GALLERY.find(g => g[0] === x[0]) || [])[2] })));

/* ---------- Extras de PowerShell 7 ---------- */
cmd('Get-Error', 'gerr', 'Util', 'Muestra información detallada del error más reciente (PowerShell 7).', '*Newest:int', p => {
  const L = S.errors.slice(0, p.newest || 1); if (!L.length) return;
  return L.map(r => { const e = r.__err; return fmtLines(['', { t: 'Exception             :', lab: 21 }, `    Type    : ${e.etype}`, `    Message : ${e.message.split('\n')[0]}`, `    HResult : -2146233087`, { t: `CategoryInfo          : ${r.CategoryInfo}`, lab: 21 }, { t: `FullyQualifiedErrorId : ${r.FullyQualifiedErrorId}`, lab: 21 }, { t: `InvocationInfo        :`, lab: 21 }, `    MyCommand        : ${e.cmd || ''}`, `    ScriptLineNumber : 1`, `    Line             : ${e.line || ''}`, '']); });
});
cmd('Test-Json', '', 'Util', 'Comprueba si una cadena es JSON válido.', '*Json:string,Schema:string', (p, input) => { try { JSON.parse(toStr(p.json !== undefined ? p.json : (input || []).join('\n'))); return true; } catch (e) { warn(`Cannot parse the JSON. ${e.message}`); return false; } });

/* ---------- Programas nativos ---------- */
APPS.ipconfig = () => ['', 'Windows IP Configuration', '', '', 'Ethernet adapter Ethernet:', '', '   Connection-specific DNS Suffix  . : contoso.local', '   IPv4 Address. . . . . . . . . . . : 10.0.0.50', '   Subnet Mask . . . . . . . . . . . : 255.255.255.0', '   Default Gateway . . . . . . . . . : 10.0.0.1'];
APPS.hostname = () => S.remote || 'PC-ALUMNO';
APPS.whoami = () => S.remote ? 'contoso\\administrador' : 'pc-alumno\\alumno';
APPS.ping = a => { const t = a.find(x => !x.startsWith('-')) || 'localhost', r = remoteInfo(t); if (!r) return [`Ping request could not find host ${t}. Please check the name and try again.`]; const ip = r.local ? '::1' : r.ip; return ['', `Pinging ${t} [${ip}] with 32 bytes of data:`, ...[1, 2, 3, 4].map(i => `Reply from ${ip}: bytes=32 time=${r.local ? '<1' : i % 3 + 1}ms TTL=128`), '', `Ping statistics for ${ip}:`, '    Packets: Sent = 4, Received = 4, Lost = 0 (0% loss),']; };
APPS.notepad = () => { S.procs.push(mkProc('notepad', S.nextPid, 0.02, 14.1)); S.nextPid += 4; return []; };
APPS.tasklist = () => ['', 'Image Name                     PID Session Name        Session#    Mem Usage', '========================= ======== ================ =========== ============', ...S.procs.map(x => `${(x.Name + '.exe').padEnd(25)} ${String(x.Id).padStart(8)} ${(x.SI ? 'Console' : 'Services').padEnd(16)} ${String(x.SI).padStart(11)} ${(Math.round(x.WS / 1024).toLocaleString('es-ES') + ' KB').padStart(12)}`)];
APPS.winget = a => {
  const cmd0 = (a[0] || '').toLowerCase();
  if (cmd0 === '--version' || cmd0 === '-v') return 'v1.9.25200';
  if (cmd0 === 'search') return ['Name               Id                           Version Source', '-----------------------------------------------------------------', 'PowerShell         Microsoft.PowerShell         7.4.6.0 winget', 'PowerShell Preview Microsoft.PowerShell.Preview 7.5.0.0 winget'];
  if (cmd0 === 'install' || cmd0 === 'upgrade') return ['Found PowerShell [Microsoft.PowerShell] Version 7.4.6.0', 'This application is licensed to you by its owner.', 'Microsoft is not responsible for, nor does it grant any licenses to, third-party packages.', 'Downloading https://github.com/PowerShell/PowerShell/releases/download/v7.4.6/PowerShell-7.4.6-win-x64.msi', '  ██████████████████████████████  104 MB / 104 MB', 'Successfully verified installer hash', 'Starting package install...', 'Successfully installed   (simulado)'];
  return ['Windows Package Manager v1.9.25200', 'usage: winget  [<command>] [<options>]', '  install  Installs the given package', '  search   Find and show basic info of packages', '  upgrade  Shows and performs available upgrades'];
};
APPS.pwsh = a => a.some(x => /^-(v|version)$/i.test(x) || x === '--version') ? 'PowerShell 7.4.6' : ['PowerShell 7.4.6', '(El simulador ya ejecuta PowerShell 7: sigues en la misma sesión.)'];
APPS.powershell = () => ['Windows PowerShell', 'Copyright (C) Microsoft Corporation. All rights reserved.', '', '(Esto abriría Windows PowerShell 5.1, la versión integrada en Windows. El simulador continúa en PowerShell 7.)'];
APPS.cmd = a => /ver/i.test(a.join(' ')) ? ['', 'Microsoft Windows [Version 10.0.22631.4460]'] : ['Microsoft Windows [Version 10.0.22631.4460]', '(El simulador no abre cmd.exe; sigues en PowerShell.)'];

/* ---------- Estado y API del simulador ---------- */
function buildEnv() {
  const m = new Map(); const set = (k, v) => m.set(k.toLowerCase(), { k, v });
  set('ALLUSERSPROFILE', 'C:\\ProgramData'); set('APPDATA', 'C:\\Users\\alumno\\AppData\\Roaming'); set('COMPUTERNAME', 'PC-ALUMNO'); set('HOMEDRIVE', 'C:'); set('HOMEPATH', '\\Users\\alumno');
  set('LOCALAPPDATA', 'C:\\Users\\alumno\\AppData\\Local'); set('NUMBER_OF_PROCESSORS', '8'); set('OS', 'Windows_NT'); set('Path', 'C:\\Program Files\\PowerShell\\7;C:\\Windows\\system32;C:\\Windows;C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\;C:\\Users\\alumno\\AppData\\Local\\Microsoft\\WindowsApps');
  set('PROCESSOR_ARCHITECTURE', 'AMD64'); set('ProgramFiles', 'C:\\Program Files'); set('PSModulePath', 'C:\\Users\\alumno\\Documents\\PowerShell\\Modules;C:\\Program Files\\PowerShell\\Modules;c:\\program files\\powershell\\7\\Modules');
  set('SystemRoot', 'C:\\Windows'); set('TEMP', 'C:\\Users\\alumno\\AppData\\Local\\Temp'); set('TMP', 'C:\\Users\\alumno\\AppData\\Local\\Temp'); set('USERDOMAIN', 'PC-ALUMNO'); set('USERNAME', 'alumno'); set('USERPROFILE', 'C:\\Users\\alumno'); set('windir', 'C:\\Windows');
  return m;
}
function newState() {
  S = { global: new Scope(null), jobRoot: new Scope(null), fs: buildFS(), procs: buildProcs(), svcs: buildSvcs(), remoteSvcs: {}, remoteProcs: {}, env: buildEnv(), cwd: 'C:\\Users\\alumno', prevCwd: null, locStack: [],
    history: [], errors: [], funcs: new Map(), aliases: new Map(), lines: [], steps: 0, depth: 0, fstack: [], tryDepth: 0, lastOk: true, lastExit: 0, nextPid: 9204, runId: 1,
    policy: { MachinePolicy: 'Undefined', UserPolicy: 'Undefined', Process: 'Undefined', CurrentUser: 'Undefined', LocalMachine: 'RemoteSigned' },
    session: null, sessions: [], sessId: 0, remote: null, jobs: [], jobId: 0, tasks: buildTasks(), loaded: new Set(['Mgmt', 'Util', 'PSReadLine']), installed: [],
    helpUpdated: false, admin: false, readHost: [], usingScope: null, errRedirect: null, clear: false, unknown: null, cmdsUsed: [], remotingEnabled: false };
  for (const [k, v] of Object.entries({ ErrorActionPreference: 'Continue', VerbosePreference: 'SilentlyContinue', DebugPreference: 'SilentlyContinue', WarningPreference: 'Continue', WhatIfPreference: false, ConfirmPreference: 'High', OFS: ' ', MaximumHistoryCount: 4096 }))
    for (const sc of [S.global, S.jobRoot]) sc.v.set(k.toLowerCase(), { name: k, value: v });
}
function tidy(L) { const out = []; for (const l of L) { if (l.t === '' && !l.segs && (!out.length || out[out.length - 1].t === '')) continue; out.push(l); } while (out.length && out[out.length - 1].t === '' && !out[out.length - 1].segs) out.pop(); return out; }
function run(src) {
  S.lines = []; S.steps = 0; S.depth = 0; S.tryDepth = 0; S.clear = false; S.unknown = null; S.cmdsUsed = []; S.fstack = []; S.errRedirect = null; S.usingScope = null;
  S.runId++;
  for (const j of S.jobs) if (j.State === 'Running' && j.__born < S.runId) finishJob(j);
  const clean = src.replace(/\s+$/, '');
  if (clean.trim()) S.history.push(clean);
  let prog;
  try { prog = parse(src); } catch (e) { if (e instanceof ParseErr && e.incomplete && clean.trim()) S.history.pop(); if (e instanceof ParseErr) return { lines: [{ t: 'ParserError: ' + e.message, c: 'err' }], out: [], incomplete: e.incomplete, error: true, cmds: [] }; throw e; }
  const outs = []; let error = false;
  for (const st of prog.body) {
    const out = [], sc = S.session ? S.session.scope : S.global;
    try { execStmt(st, sc, out); closeOpen(); formatOut(out, S.lines); outs.push(...out); }
    catch (e) {
      closeOpen(); formatOut(out, S.lines); outs.push(...out);
      if (e instanceof PSErr) { reportErr(e); error = true; if (e.thrown || e.stop) break; continue; }
      if (e instanceof Ret || e instanceof Brk || e instanceof Cnt) break;
      S.lines.push({ t: 'Error interno del simulador: ' + (e && e.message), c: 'err' }); if (typeof console !== 'undefined') console.error(e); error = true; break;
    }
  }
  if (!S.lastOk) error = true;
  return { lines: tidy(S.lines), out: outs, error, clear: S.clear, unknown: S.unknown, cmds: S.cmdsUsed.slice() };
}
function prompt() { return (S.session ? `[${S.session.computer}]: ` : '') + 'PS ' + S.cwd + '> '; }
function complete(line) {
  const m = /(["']?)([^\s"']*)$/.exec(line), word = m[2], base = line.slice(0, line.length - m[0].length);
  const lw = word.toLowerCase(), seg = base.split(/[|;{(]/).pop(), cmdPos = !seg.trim() || /^\s*&\s*$/.test(seg) || /=\s*$/.test(seg);
  let opts = [];
  if (word.startsWith('-') && !cmdPos) {
    const cn = (seg.trim().split(/\s+/)[0] || ''), r = cn && resolveCmd(cn);
    if (r && r.kind === 'Cmdlet') opts = r.def.ps.concat(COMMON_PS).map(s => '-' + s.name);
    else if (r && r.kind === 'Function') opts = (r.f.params || []).map(p => '-' + p.name);
    opts = opts.filter(o => o.toLowerCase().startsWith(lw));
  } else if (word.startsWith('$')) {
    const names = new Set(); for (let s = S.session ? S.session.scope : S.global; s; s = s.parent) for (const e of s.v.values()) names.add(e.name);
    ['true', 'false', 'null', 'HOME', 'PSVersionTable', 'PWD', 'Error', 'PROFILE', 'Host', 'env:'].forEach(n => names.add(n));
    if (/^\$env:/i.test(word)) opts = [...S.env.values()].map(e => '$env:' + e.k); else opts = [...names].map(n => '$' + n);
    opts = opts.filter(o => o.toLowerCase().startsWith(lw)).sort();
  } else if (cmdPos && !/[\\/:]/.test(word) && !word.startsWith('.')) {
    const names = new Set([...CMDS.values()].map(d => d.name)); for (const f of S.funcs.values()) names.add(f.name); for (const a of Object.keys(ALIASES)) names.add(a);
    opts = [...names].filter(n => n.toLowerCase().startsWith(lw)).sort((a, b) => (a.includes('-') ? 1 : 0) - (b.includes('-') ? 1 : 0) || a.localeCompare(b));
  } else {
    const i = word.search(/[\\/][^\\/]*$/), dirPart = i >= 0 ? word.slice(0, i + 1) : '', leaf = i >= 0 ? word.slice(i + 1) : word;
    const dn = fsNode(dirPart || '.');
    if (dn && dn.ch) opts = [...dn.ch.values()].filter(c => c.name.toLowerCase().startsWith(leaf.toLowerCase())).sort((a, b) => (a.kind === 'file') - (b.kind === 'file') || a.name.localeCompare(b.name)).map(c => { let p = (dirPart || (cmdPos ? '.\\' : '.\\')) + c.name + (c.kind !== 'file' ? '\\' : ''); return /\s/.test(p) ? `'${p}'` : p; });
  }
  return { base, opts: opts.slice(0, 60) };
}
const q = {
  node: p => fsNode(p), file: p => { const n = fsNode(p); return n && n.kind === 'file' ? n : null; }, dir: p => { const n = fsNode(p); return n && n.kind !== 'file' ? n : null; },
  cwd: () => S.cwd, v: n => getVar(S.session ? S.session.scope : S.global, n), has: n => hasVar(S.global, n), func: n => S.funcs.get(String(n).toLowerCase()) || null,
  svc: n => S.svcs.find(s => s.Name.toLowerCase() === String(n).toLowerCase()), procs: n => S.procs.filter(x => x.Name.toLowerCase() === String(n).toLowerCase()),
  reg: (p, k) => { const n = fsNode(p); if (!n || !n.props) return undefined; const key = findKey(n.props, k); return key ? n.props[key] : undefined; },
  session: () => S.session, sessions: () => S.sessions, jobs: () => S.jobs, tasks: () => S.tasks, policy: s => S.policy[s], helpUpdated: () => S.helpUpdated, alias: a => S.aliases.get(String(a).toLowerCase()),
  errors: () => S.errors, loaded: k => S.loaded.has(k), installed: n => S.installed.some(x => x[0].toLowerCase() === String(n).toLowerCase()), admin: () => S.admin, remoting: () => S.remotingEnabled, history: () => S.history,
  typeName, toStr, getMember, isObj, isHT: x => x instanceof HT, isSB: x => x instanceof SB, isDate: x => x instanceof Date,
};
newState();
return { run, prompt, complete, reset: newState, q, cmdNames: () => [...CMDS.values()].map(d => d.name), aliases: ALIASES, keywords: ['if', 'elseif', 'else', 'foreach', 'for', 'while', 'do', 'until', 'switch', 'function', 'filter', 'return', 'break', 'continue', 'throw', 'try', 'catch', 'finally', 'param', 'begin', 'process', 'end', 'in', 'exit', 'default'] };
})();
if (typeof module !== 'undefined') module.exports = PSEngine;
