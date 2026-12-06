// Mistake Book online review: answer checking on the student's device (6 Dec 2026).
// The SAME rules live in mb_online.py (parse / canon); test_online.py runs both on the same answers and compares.
// An answer is turned into a canonical string, then sha256(salt|canonical) is compared with the pack's hash,
// so the pack carries no answers in plain text.
//
// Kinds:  num  - numbers (n of them; ord = order matters, e.g. coordinates); dp = exactly that many decimals;
//                sf = significant figures compared (3 by default, 9 for whole-number answers); unit rad|deg;
//                need = text that must be written (e.g. "£")
//         expr - an expression in var, compared by its value at 4 fixed points (6 s.f.)
//         mc   - multiple choice: the option id
export const POINTS = [0.37, 1.23, 2.71, -0.83];
const FUNCS = ['sqrt', 'sin', 'cos', 'tan', 'ln', 'log', 'exp', 'abs'];

function tokens(s, v) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ' ') { i++; continue; }
    const num = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (num) { out.push({ t: 'n', v: parseFloat(num[1]), raw: num[1] }); i += num[1].length; continue; }
    const w = /^[a-zθ]+/.exec(s.slice(i));
    if (w) {   // split a run of letters into known names: "2pix" = 2 pi x, "sinx" = sin x
      let word = w[0];
      i += word.length;
      while (word) {
        const f = FUNCS.find(n => word.startsWith(n));
        if (f) { out.push({ t: 'f', v: f }); word = word.slice(f.length); continue; }
        if (word.startsWith('pi')) { out.push({ t: 'n', v: Math.PI, raw: 'pi' }); word = word.slice(2); continue; }
        if (v && word.startsWith(v)) { out.push({ t: 'x' }); word = word.slice(v.length); continue; }
        if (word[0] === 'e') { out.push({ t: 'n', v: Math.E, raw: 'e' }); word = word.slice(1); continue; }
        throw new Error('word');
      }
      continue;
    }
    if ('+-*/^()°'.includes(c)) { out.push({ t: c }); i++; continue; }
    throw new Error('char');
  }
  return out;
}

// a small parser: + - * / ^, brackets, implicit times (2pi, 3x, 2(x+1)), functions, ° after a number
function evaluate(toks, x, unit) {
  let p = 0;
  const peek = () => toks[p], take = () => toks[p++];
  const startsPrimary = t => t && (t.t === 'n' || t.t === 'x' || t.t === 'f' || t.t === '(');
  function expr() {
    let a = term();
    while (peek() && (peek().t === '+' || peek().t === '-')) a = take().t === '+' ? a + term() : a - term();
    return a;
  }
  function term() {
    let a = unary();
    for (;;) {
      const t = peek();
      if (t && (t.t === '*' || t.t === '/')) { take(); const b = unary(); a = t.t === '*' ? a * b : a / b; }
      else if (startsPrimary(t)) a = a * power();
      else return a;
    }
  }
  function unary() {
    if (peek() && peek().t === '-') { take(); return -unary(); }
    if (peek() && peek().t === '+') { take(); return unary(); }
    return power();
  }
  function power() {
    const b = primary();
    if (peek() && peek().t === '^') { take(); return Math.pow(b, unary()); }
    return b;
  }
  function primary() {
    const t = take();
    if (!t) throw new Error('end');
    let v;
    if (t.t === 'n') v = t.v;
    else if (t.t === 'x') { if (x === null) throw new Error('var'); v = x; }
    else if (t.t === '(') { v = expr(); if (!peek() || take().t !== ')') throw new Error('bracket'); }
    else if (t.t === 'f') {
      const a = power();
      v = { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, log: Math.log10, exp: Math.exp, abs: Math.abs }[t.v](a);
    } else throw new Error('token');
    if (peek() && peek().t === '°') { take(); if (unit === 'rad') v = v * Math.PI / 180; }
    return v;
  }
  const v = expr();
  if (p !== toks.length) throw new Error('left');
  return v;
}

// what students type -> plain ASCII the parser reads
export function tidy(raw) {
  return String(raw || '').toLowerCase()
    .replace(/π/g, 'pi').replace(/√/g, 'sqrt').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/[−–—]/g, '-')
    .replace(/²/g, '^2').replace(/³/g, '^3').replace(/\*\*/g, '^').replace(/θ/g, 'θ')
    .replace(/[\[{]/g, '(').replace(/[\]}]/g, ')').replace(/º|˚|deg(rees?)?\b/g, '°').replace(/\s+/g, ' ').trim();
}

const half = x => x < 0 ? -Math.floor(-x + 0.5) : Math.floor(x + 0.5);
const scale = (x, k) => k >= 0 ? x * Math.pow(10, k) : x / Math.pow(10, -k);   // x * 10^k, exact powers only

// a number -> "m e" at sf significant figures (the same in Python: canon_num)
export function canonNum(v, sf) {
  if (!Number.isFinite(v)) return 'nan';
  if (Math.abs(v) < 1e-12) return '0';
  let e = Math.floor(Math.log10(Math.abs(v)));
  let m = half(scale(v, sf - 1 - e));
  if (Math.abs(m) >= Math.pow(10, sf)) { e += 1; m = half(scale(v, sf - 1 - e)); }
  else if (Math.abs(m) < Math.pow(10, sf - 1)) { e -= 1; m = half(scale(v, sf - 1 - e)); }
  return m + 'e' + e;
}

// "(12" / "-1)" from a split coordinate: drop only a bracket that has no partner
function unwrap(t) {
  t = t.trim();
  const n = c => t.split(c).length - 1;
  if (t.startsWith('(') && n('(') > n(')')) t = t.slice(1).trim();
  if (t.endsWith(')') && n(')') > n('(')) t = t.slice(0, -1).trim();
  return t;
}

// one answer -> its canonical string, or {error} (the page asks again; never marked)
export function canon(spec, raw) {
  try {
    if (spec.k === 'mc') return String(raw);
    let s = tidy(raw);
    for (const n of spec.need || []) {
      const t = tidy(n);
      if (!s.includes(t)) return 'need:' + n;   // a wrong answer (e.g. no £), not an unreadable one
      s = s.split(t).join(' ');
    }
    s = s.replace(/[£$€%]/g, ' ').trim();
    if (spec.k === 'expr') {
      const v = tidy(spec.var || 'x');
      s = s.replace(/^.*=/, '').trim();   // "f'(x) = ..." / "y = ..."
      if (!s) return { error: 'empty' };
      const toks = tokens(s, v);
      return POINTS.map(x => canonNum(evaluate(toks, x, spec.unit), 6)).join(';');
    }
    const flat = s.split(/,|;| or | and /).map(t => unwrap(t.replace(/^[a-zθ' ]*\(?[a-zθ]?\)?\s*=/, ''))).filter(Boolean);
    if (!flat.length) return { error: 'empty' };
    if (spec.n && flat.length !== spec.n) return 'count:' + flat.length;
    let vals;
    if (Number.isInteger(spec.dp)) {
      vals = flat.map(q => {
        const m = /^(-?)(\d+)(?:\.(\d+))?\s*°?$/.exec(q.replace(/\s+/g, ''));
        if (!m) throw new Error('dp');
        if ((m[3] || '').length !== spec.dp) return 'dp' + (m[3] || '').length;
        return 'd' + half(scale(parseFloat(m[1] + m[2] + '.' + (m[3] || '0')), spec.dp));
      });
    } else {
      vals = flat.map(q => canonNum(evaluate(tokens(q, null), null, spec.unit), spec.sf || 3));
    }
    if (!spec.ord) vals.sort();
    return vals.join(';');
  } catch (e) {
    return { error: 'read' };
  }
}

export async function hash(salt, c) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + c));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
}

// right (true), wrong (false), or {error} when the answer can't be read
export async function check(spec, raw, salt) {
  const c = canon(spec, raw);
  if (typeof c !== 'string') return c;
  return (await hash(salt, c)) === spec.h;
}
