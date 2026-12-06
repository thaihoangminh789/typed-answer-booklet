// The step search for ONE mistake on ONE day (TWIN of plan() in mb_online.py; test_online.py compares them).
// From the answers so far it says the next question, or the verdict. Being a pure function of the answers means any
// device can carry on where another stopped.
//   info = {fv: [variants with a full question], steps: {k: [variants with step k]}}
//   ans  = [{v, s, ok}] in time order (s 0 = the full question, k = step k)
//   ->     {next: {v, s} | null, verdict: 'right' | 'wrong' | '?' | null, step: k | null}
// Full question right -> a second version with new numbers (sometimes a step first: hides the search, catches a
// lucky guess); both right = right. Wrong -> binary search over the steps (each step with new numbers).
export function dayNum(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 864e5);
}

export function plan(mid, info, ans, date) {
  const fv = [...info.fv];
  const steps = {};
  for (const [k, v] of Object.entries(info.steps || {})) steps[+k] = [...v];
  const avail = Object.keys(steps).map(Number).filter(k => steps[k].length).sort((a, b) => a - b);
  const fulls = ans.filter(a => a.s === 0), stepAns = ans.filter(a => a.s > 0);
  const used = fulls.map(a => a.v);
  const known = {};
  for (const a of stepAns) if (!(a.s in known)) known[a.s] = a.ok;
  const dn = dayNum(date);
  const pickStep = k => {
    const vs = steps[k], fresh = vs.filter(v => !used.includes(v));
    const pool = fresh.length ? fresh : vs;
    return { v: pool[stepAns.length % pool.length], s: k };
  };
  const search = () => {
    let lo = 0, hi = avail.length;
    avail.forEach((k, i) => {
      if (k in known) { if (known[k]) lo = Math.max(lo, i + 1); else hi = Math.min(hi, i); }
    });
    if (lo >= hi) return { next: null, step: hi < avail.length ? avail[hi] : null };
    return { next: pickStep(avail[Math.floor((lo + hi) / 2)]), step: null };
  };
  if (!fulls.length) return fv.length ? { next: { v: fv[0], s: 0 }, verdict: null, step: null } : { next: null, verdict: '?', step: null };
  if (fulls[0].ok) {
    if (fulls.length === 1) {
      const probe = fv.length > 1 && avail.length && (mid * 31 + dn) % 3 === 0;
      if (probe && !stepAns.length) return { next: pickStep(avail[(mid + dn) % avail.length]), verdict: null, step: null };
      const other = fv.filter(v => !used.includes(v));
      if (!other.length) return { next: null, verdict: '?', step: null };
      return { next: { v: other[0], s: 0 }, verdict: null, step: null };
    }
    if (fulls[1].ok) return { next: null, verdict: stepAns.some(a => a.ok === false) ? '?' : 'right', step: null };
    const r = search();
    return { next: r.next, verdict: r.next ? null : '?', step: r.step };
  }
  const r = search();
  return { next: r.next, verdict: r.next ? null : 'wrong', step: r.step };
}
