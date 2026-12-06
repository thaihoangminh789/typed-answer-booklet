// Mistake Book online review: the student's page (6 Dec 2026). Runs on the phone/laptop; talks to the Worker only to
// load the pack (/mb-load, unsent answers go first) and to save (/mb-save, on Save, at the end, and when the page is
// hidden). No right/wrong while working; the score and short solutions come at the end.
import { check } from './check.js';
import { plan } from './plan.js';

const KEY = location.hash.replace(/^#/, '').trim();
const $ = id => document.getElementById(id);
const view = $('view');
const WINDOW = 3;        // mistakes worked on side by side: a follow-up comes 2 questions later
const KEEP_DAYS = 3;     // answers kept on this device

// ---------- storage on this device (every answer is written at once) ----------
let storeOk = true;
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { storeOk = false; return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { storeOk = false; return false; } };
const rand = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
let device = lsGet('mbr:device');
if (!device) { device = rand(8); lsSet('mbr:device', device); }
let SK = '';            // this link's storage key
let S = { seq: 0, answers: [], pack: null, date: '' };   // answers: {u, i, raw, ok, t, d, mode, sent}
const persist = () => lsSet(SK, S);

// ---------- the Worker ----------
let urls = [];
async function loadUrls() {
  try {
    const r = await fetch('../config.json', { cache: 'no-cache' });
    const c = await r.json();
    urls = [...new Set([c.save_url, ...(c.save_urls || [])].map(u => String(u || '').replace(/\/+$/, '')).filter(Boolean))];
    const last = lsGet('mbr:url');
    if (urls.includes(last)) urls = [last, ...urls.filter(u => u !== last)];
  } catch (e) { /* offline */ }
}
async function call(path, body, keepalive) {
  let lastErr = new Error('offline');
  for (const u of urls) {
    let r;
    try { r = await fetch(u + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: !!keepalive }); }
    catch (e) { lastErr = e; continue; }
    if (u !== urls[0]) { urls = [u, ...urls.filter(x => x !== u)]; lsSet('mbr:url', u); }
    let j = {};
    try { j = await r.json(); } catch (e) { /* not JSON */ }
    return { status: r.status, ...j };
  }
  throw lastErr;
}
const unsent = () => S.answers.filter(a => !a.sent).map(({ sent, ...a }) => a);
function markSent(ids) {
  const set = new Set(ids || []);
  for (const a of S.answers) if (set.has(a.u)) a.sent = true;
  persist();
  showSaved();
}
let saving = null;
async function save(want, keepalive) {
  if (saving && !keepalive) await saving.catch(() => {});
  const ans = unsent();
  const p = call('/mb-save', { key: KEY, device, answers: ans, want: want || [] }, keepalive).then(j => {
    if (j.ok) markSent(j.saved);
    return j;
  });
  saving = p;
  return p;
}
function showSaved() {
  const n = S.answers.filter(a => !a.sent).length;
  $('saved').textContent = n ? `${n} câu chưa gửi` : (S.answers.length ? 'Đã lưu ✓' : '');
  $('saveBtn').classList.toggle('hidden', !n);
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && unsent().length) save([], true).catch(() => {});
});
$('saveBtn').onclick = async () => {
  $('saveBtn').disabled = true;
  try { const j = await save(); if (!j.ok) note(j.message || j.error || 'Chưa lưu được.'); }
  catch (e) { note('Không có mạng: bài làm vẫn được giữ trên máy này và sẽ gửi khi có mạng.'); }
  $('saveBtn').disabled = false;
};
function note(t) { $('note').textContent = t || ''; $('note').classList.toggle('hidden', !t); }

// ---------- maths on screen ----------
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function tex(el) {
  if (window.renderMathInElement) {
    try { window.renderMathInElement(el, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }], throwOnError: false }); }
    catch (e) { /* plain text stays */ }
  }
  return el;
}
const paras = s => String(s || '').split(/\n\s*\n/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

// ---------- the day's set ----------
const P = () => S.pack;
const itemOf = id => P().items[id];
const mInfo = mid => P().mistakes.find(m => m.id === mid);
const all = () => S.answers.concat(pendingOnly);
let pendingOnly = [];   // answers from other devices (from the Worker), not on this device
const dayAns = mid => all().filter(a => a.mode === 'day' && a.d === S.date && +a.i.split('.')[0] === mid)
  .sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
function seqOf(mid) {
  const seen = new Set(), out = [];
  for (const a of dayAns(mid)) {
    if (seen.has(a.i)) continue;
    seen.add(a.i);
    const [, v, s] = a.i.split('.').map(Number);
    out.push({ v, s, ok: a.ok });
  }
  return out;
}
const planOf = mid => { const m = mInfo(mid); return m ? plan(mid, m, seqOf(mid), S.date) : { next: null, verdict: '?' }; };
const doneByMac = () => new Set((P().done || {})[S.date] || []);
function todayList() {
  const pk = P(), mac = doneByMac();
  const started = [...new Set(all().filter(a => a.mode === 'day' && a.d === S.date).sort((a, b) => (a.t < b.t ? -1 : 1)).map(a => +a.i.split('.')[0]))];
  const waiting = new Set(pendingOnly.concat(S.answers).filter(a => a.mode === 'day' && a.d < S.date).map(a => +a.i.split('.')[0]));
  const list = [...mac, ...started.filter(m => !mac.has(m))];
  const due = pk.mistakes.filter(m => m.due <= S.date && !list.includes(m.id) && !waiting.has(m.id))
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.box - b.box || a.id - b.id));
  for (const m of due) if (list.length < pk.per_day) list.push(m.id);
  return list.slice(0, Math.max(pk.per_day, list.length));
}
const finished = mid => doneByMac().has(mid) || !planOf(mid).next;
function nextTask() {
  const open = todayList().filter(m => mInfo(m) && !finished(m)).slice(0, WINDOW);
  if (!open.length) return null;
  const last = mid => { const a = dayAns(mid); return a.length ? a[a.length - 1].t : ''; };
  open.sort((a, b) => (last(a) < last(b) ? -1 : last(a) > last(b) ? 1 : 0));
  const nx = planOf(open[0]).next;
  return { id: `${open[0]}.${nx.v}.${nx.s}`, mode: 'day' };
}
function freeTask() {
  const used = new Set(all().filter(a => a.d === S.date).map(a => a.i));
  const pool = [];
  for (const m of P().mistakes) for (const v of m.fv) if (!used.has(`${m.id}.${v}.0`)) pool.push(`${m.id}.${v}.0`);
  return pool.length ? { id: pool[Math.floor(Math.random() * pool.length)], mode: 'free' } : null;
}

// ---------- screens ----------
let session = [];   // answers given since this page opened (for the end screen)
let mode = 'day';

function home() {
  const list = todayList(), left = list.filter(m => mInfo(m) && !finished(m));
  const name = P().name ? `Chào ${esc(P().name)} 👋` : 'Chào em 👋';
  if (!list.length) {
    view.innerHTML = `<div class="card"><h2>${name}</h2><p>Không có lỗi nào cần ôn lúc này 🎉</p><p class="pill">Mai quay lại nhé.</p>
      ${freeTask() ? '<div class="row"><button class="btn ghost" id="free">Luyện thêm (không tính điểm)</button></div>' : ''}</div>`;
  } else if (!left.length) {
    view.innerHTML = `<div class="card"><h2>Xong phần hôm nay ✓</h2><p>Em đã ôn ${list.length} lỗi. Mai quay lại nhé.</p>
      ${freeTask() ? '<div class="row"><button class="btn ghost" id="free">Luyện thêm (không tính điểm)</button></div>' : ''}</div>`;
  } else {
    const begun = list.length - left.length;
    view.innerHTML = `<div class="card"><h2>${name}</h2><p>Hôm nay em ôn <b>${list.length}</b> lỗi${begun ? ` (đã xong ${begun})` : ''}.</p>
      <p class="pill">Mỗi lần một câu. Làm ra nháp rồi gõ đáp số. Kết quả và lời giải hiện ở cuối.</p>
      <div class="row"><button class="btn" id="go">${begun ? 'Làm tiếp' : 'Bắt đầu'}</button></div></div>`;
    $('go').onclick = () => { mode = 'day'; ask(); };
  }
  if ($('free')) $('free').onclick = () => { mode = 'free'; ask(); };
}

function ask() {
  const t = mode === 'day' ? nextTask() : freeTask();
  if (!t) return finish();
  const it = itemOf(t.id);
  const list = todayList(), doneN = list.filter(m => finished(m)).length;
  const pct = mode === 'day' ? Math.round(100 * doneN / Math.max(1, list.length)) : 0;
  const isStep = it.s > 0;
  let input;
  if (it.k === 'mc') {
    input = `<div class="opts">${it.opts.map((o, i) => `<button class="opt" data-i="${i}">${esc(o)}</button>`).join('')}</div>`;
  } else {
    const keys = ['π', '√', '^', '/', '(', ')', '°', ',', '−'].concat(it.k === 'expr' ? [it.var || 'x'] : []).concat(it.need || []);
    input = `<input class="ans" id="ans" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="text" placeholder="Đáp số">
      <div class="keys">${keys.map(k => `<button data-k="${esc(k)}">${esc(k)}</button>`).join('')}</div>`;
  }
  view.innerHTML = `${mode === 'day' ? `<div class="bar"><i style="width:${pct}%"></i></div>` : ''}
    <div class="card" data-item="${t.id}"><div class="pill">${mode === 'day' ? `Lỗi ${Math.min(doneN + 1, list.length)}/${list.length}` : 'Luyện thêm'}${isStep ? '<span class="tag">một bước</span>' : ''}</div>
    <div class="q" id="q">${paras(it.q)}</div>
    <div class="form">${esc(it.hint ? it.hint + ' · ' : '')}${esc(hintOf(it))}</div>
    ${input}
    <div class="msg" id="msg"></div>
    <div class="row"><button class="btn" id="next">Tiếp</button>
      <button class="btn ghost" id="stop">${mode === 'day' ? 'Nghỉ, lưu lại' : 'Xong'}</button></div></div>`;
  tex($('q'));
  view.querySelectorAll('.opt').forEach(b => tex(b));
  let pick = null;
  view.querySelectorAll('.opt').forEach(b => b.onclick = () => { view.querySelectorAll('.opt').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); pick = b.dataset.i; });
  const box = $('ans');
  view.querySelectorAll('.keys button').forEach(b => b.onclick = () => {
    const k = b.dataset.k === '−' ? '-' : b.dataset.k, s = box.selectionStart ?? box.value.length, e = box.selectionEnd ?? s;
    box.value = box.value.slice(0, s) + k + box.value.slice(e);
    box.focus(); box.setSelectionRange(s + k.length, s + k.length);
  });
  if (box) { box.focus(); box.onkeydown = e => { if (e.key === 'Enter') $('next').click(); }; }
  $('stop').onclick = () => finish();
  $('next').onclick = async () => {
    const raw = it.k === 'mc' ? pick : box.value.trim();
    if (raw === null || raw === '') { $('msg').textContent = it.k === 'mc' ? 'Chọn một đáp án.' : 'Gõ đáp số trước nhé.'; return; }
    const ok = await check(it, raw, P().salt);
    if (typeof ok !== 'boolean') { $('msg').textContent = 'Thầy chưa đọc được đáp số này. Ví dụ: 5pi/6, sqrt(3)/2, 1/2, 2x^2-3'; return; }
    S.seq += 1;
    const a = { u: `${device}-${S.seq}`, i: t.id, raw: String(raw), ok, t: new Date().toISOString(), d: S.date, mode: t.mode };
    S.answers.push(a);
    session.push(a);
    if (!persist()) note('Máy này không lưu được bài: đừng đóng trang trước khi bấm Lưu.');
    showSaved();
    ask();
  };
}
function hintOf(it) {
  if (it.k === 'mc') return 'Chọn một đáp án';
  return String(it.form || '').replace(/^the value\(s\), comma-separated; /, '');
}

async function finish() {
  if (!session.length) return home();
  const wrong = session.filter(a => !a.ok).map(a => a.i);
  view.innerHTML = `<div class="card">Đang lưu…</div>`;
  let sol = {}, offline = false;
  try { const j = await save(wrong); if (j.ok) sol = j.sol || {}; else offline = true; }
  catch (e) { offline = true; }
  const right = session.filter(a => a.ok).length;
  const byM = {};
  for (const a of session.filter(x => x.mode === 'day')) (byM[+a.i.split('.')[0]] ||= []).push(a);
  let html = `<div class="card"><div class="pill">Kết quả lần này</div><div class="big">${right}/${session.length}</div>
    <p>câu đúng${offline ? '' : ' · đã lưu ✓'}</p>${offline ? '<div class="note">Chưa gửi được (không có mạng). Bài làm vẫn ở trên máy này, sẽ tự gửi lần sau. Lời giải hiện khi có mạng.</div>' : ''}</div>`;
  const shown = new Set();
  for (const a of session.filter(x => !x.ok)) {
    if (shown.has(a.i)) continue;
    shown.add(a.i);
    const it = itemOf(a.i) || {}, s = sol[a.i];
    const mid = +a.i.split('.')[0], pl = byM[mid] ? planOf(mid) : null;
    const failStep = pl && pl.step && it.s === pl.step;
    html += `<div class="card"><div class="pill">${it.s ? 'Một bước' : 'Câu hỏi'}${failStep ? '<span class="tag">bước em hay sai</span>' : ''}</div>
      <div class="q">${paras(it.q)}</div><p class="pill">Em trả lời: ${esc(it.k === 'mc' ? (it.opts || [])[+a.raw] || a.raw : a.raw)}</p>
      ${s ? `<div class="sol"><h3>Đáp án: ${esc(s.a)}</h3>${(s.sol || []).map(x => `<p>${esc(x)}</p>`).join('')}</div>` : ''}</div>`;
  }
  html += `<div class="row"><button class="btn" id="back">Xong</button></div>`;
  view.innerHTML = html;
  view.querySelectorAll('.card').forEach(tex);
  session = [];
  $('back').onclick = () => home();
}

// ---------- start ----------
async function start() {
  if (!/^[A-Za-z0-9]{16,64}$/.test(KEY)) {
    view.innerHTML = '<div class="card">Link này chưa đúng. Em hỏi thầy link ôn lỗi của em nhé.</div>';
    return;
  }
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(KEY)));
  SK = 'mbr:' + [...d.slice(0, 6)].map(b => b.toString(16).padStart(2, '0')).join('');
  S = Object.assign(S, lsGet(SK) || {});
  await loadUrls();
  let j = null;
  for (let tries = 0; tries < 2; tries++) {   // a brand-new link can miss the server's key cache for a few seconds
    try {
      j = await call('/mb-load', { key: KEY, device, answers: unsent() });
    } catch (e) { j = null; /* offline */ }
    if (!(j && j.status === 401) || tries) break;
    view.innerHTML = '<div class="card">Đang mở…</div>';
    await new Promise(r => setTimeout(r, 6000));
  }
  if (j && j.ok) {
    markSent(j.saved);
    if (j.pack) S.pack = j.pack;
    S.date = j.date;
    const mine = new Set(S.answers.map(a => a.u));
    pendingOnly = (j.pending || []).filter(a => !mine.has(a.u));
    note('');
  } else if (j && j.status === 401) {
    view.innerHTML = '<div class="card">Link này chưa đúng. Em hỏi thầy link ôn lỗi của em nhé.</div>';
    return;
  } else {
    const now = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);   // Vietnam's date
    S.date = now;
    note(S.pack ? 'Đang không có mạng: em vẫn làm được, bài làm lưu trên máy và sẽ gửi khi có mạng.' : '');
  }
  const cut = new Date(Date.parse(S.date) - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
  S.answers = S.answers.filter(a => !a.sent || a.d >= cut);
  persist();
  showSaved();
  if (!S.pack) {
    view.innerHTML = '<div class="card">Chưa tải được bài. Em kiểm tra mạng rồi mở lại link nhé.</div>';
    return;
  }
  if (P().name) $('title').textContent = 'Ôn lỗi · ' + P().name;
  home();
}
start();
