const CREDITS = { SS122: 2, CP101: 1, AL183: 3, GE101: 1, ENG110: 3, CP103: 3, GE102: 2, PAK102: 2 };
const SCALE = [[85, 4.0, 'A'], [80, 3.67, 'A-'], [75, 3.33, 'B+'], [70, 3.0, 'B'], [65, 2.67, 'B-'], [61, 2.33, 'C+'], [58, 2.0, 'C'], [55, 1.67, 'C-'], [52, 1.33, 'D+'], [50, 1.0, 'D'], [0, 0, 'F']];
const sb = supabase.createClient(SB_URL, SB_KEY);
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { tab: 'home', study: 'courses', more: 'activity', cl: [], course: null, day: null, q: '', fs: '', user: null, set: null, R: [], ch: [], nt: [], run: null, T: {}, chat: [], busy: false };
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const num = (s) => { const m = String(s ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
const f2 = (n) => String(Math.round(n * 100) / 100);
const strip = (s) => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
const code = (s) => (String(s || '').match(/\(([A-Z]{2,4}\d{2,3})\)\s*$/) || [])[1];
const by = (k) => S.R.filter((r) => r.kind === k);
const tzone = () => S.set?.timezone || 'Asia/Karachi';
const when = (d) => d ? new Date(d).toLocaleString('en-GB', { timeZone: tzone(), day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const ago = (d) => { const m = Math.round((Date.now() - new Date(d)) / 60000); return m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
const pcol = (p) => p >= 85 ? 'ok' : p >= 75 ? 'warn' : 'bad';
const gradeOf = (p) => SCALE.find(([m]) => p >= m);
const linkify = (t) => esc(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
const kv = (v) => Object.entries(v.row || {}).map(([k, x]) => `<div class="sm"><span class="mut">${esc(k)}:</span> ${esc(x)}</div>`).join('');
const empty = (t) => `<div class="card mut">${esc(t)}</div>`;

async function pageAll(build) {
  let out = [], from = 0;
  for (;;) { const { data, error } = await build().range(from, from + 999); if (error) throw error; out = out.concat(data); if (data.length < 1000) return out; from += 1000; }
}
async function load() {
  const [R, ch, nt, set, run, tot] = await Promise.all([
    pageAll(() => sb.from('records').select('*').eq('removed', false).order('record_key')),
    sb.from('changes').select('*').order('detected_at', { ascending: false }).limit(60),
    sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(80),
    sb.from('settings').select('*').maybeSingle(),
    sb.from('monitor_runs').select('*').eq('source', 'horizon').order('started_at', { ascending: false }).limit(1),
    sb.from('mark_totals').select('*'),
  ]);
  S.R = R; S.ch = ch.data || []; S.nt = nt.data || []; S.set = set.data; S.run = (run.data || [])[0] || null;
  S.T = {}; (tot.data || []).forEach((x) => (S.T[`${x.subject}|${String(x.label).toLowerCase()}`] = Number(x.total)));
}
async function api(path, body) {
  const { data } = await sb.auth.getSession();
  const r = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + data.session.access_token }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
  return j;
}
function courses() {
  const m = new Set();
  S.R.forEach((r) => { if (['marks', 'announcement', 'material', 'assessment', 'submission', 'outline'].includes(r.kind) && r.subject) m.add(r.subject); });
  return [...m].sort();
}
function marksCalc(subj) {
  const rows = by('marks').filter((r) => r.subject === subj).sort((a, b) => (a.seq_on_page ?? 0) - (b.seq_on_page ?? 0));
  const groups = []; let g = null;
  rows.forEach((r) => { if (r.value.weight != null) { g = { head: r, kids: [] }; groups.push(g); } else { if (!g) groups.push((g = { head: null, kids: [] })); g.kids.push(r); } });
  const anyKids = groups.some((x) => x.kids.length);
  let e = 0, w = 0;
  groups.forEach((x) => { if (!x.head) return; const wt = num(x.head.value.weight), p = num(x.head.value.obtained); if (wt == null || p == null) return; if (anyKids ? x.kids.length : p > 0) { e += (wt * p) / 100; w += wt; } });
  return { groups, e, w, pct: w ? (e / w) * 100 : null };
}
function gpa() {
  let pts = 0, cr = 0;
  courses().forEach((s) => { const m = marksCalc(s), c = CREDITS[code(s)]; if (m.pct != null && c) { pts += c * gradeOf(m.pct)[1]; cr += c; } });
  return cr ? { v: pts / cr, cr } : null;
}
const totalOf = (subj, label, parent) => S.T[`${subj}|${String(label).toLowerCase()}`] ?? S.T[`${subj}|${String(parent || '').toLowerCase()}`];
function markInfo(subj, label, v, parent) {
  const p = v.percent ?? num(v.obtained), total = v.total ?? totalOf(subj, label, parent || v.parent);
  let got = v.got;
  if (total != null && got == null && p != null) got = Math.round(p * total) / 100;
  return { p, total, got };
}
const markTxt = (m) => (m.total != null && m.got != null ? `${f2(m.got)}/${f2(m.total)}` : m.p != null ? `${f2(m.p)}%` : '—');
function deadlines() {
  const now = Date.now(), seen = new Set(), out = [];
  [...by('assessment'), ...by('submission')].forEach((r) => {
    const row = r.value.row || {}, d = row['Due Date'] || row['Due date'] || '', t = Date.parse(String(d).replace(' ', 'T'));
    const key = r.subject + '|' + String(r.label).toLowerCase().replace(/assignments?/, 'assignment').replace(/\s+/g, '') + '|' + t;
    if (t && t > now && !seen.has(key)) { seen.add(key); out.push({ r, t }); }
  });
  return out.sort((a, b) => a.t - b.t);
}
const dmy = (t) => { const o = []; String(t).replace(/(\d{4})-(\d{2})-(\d{2})/g, (m, y, mo, d) => o.push(Date.UTC(+y, +mo - 1, +d))); String(t).replace(/\b(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})\b/g, (m, d, mo, y) => o.push(Date.UTC(+y, +mo - 1, +d))); return o; };
function annActive(r) {
  const v = r.value || {};
  if (!v.body && /^Announcements/i.test(v.title || '')) return false;
  const today = Date.parse(new Date().toLocaleDateString('en-CA', { timeZone: tzone() }) + 'T00:00:00Z'), all = dmy(`${v.title} ${v.body}`);
  if (all.length) return all.some((x) => x >= today);
  const p = dmy(v.date || '')[0] ?? Date.parse(r.last_changed);
  return today - p <= 3 * 86400000;
}
const exams = () => by('datesheet').filter((r) => { const d = Date.parse(`${(r.value.row || {}).Date}T23:59:00`); return d && d > Date.now(); }).sort((a, b) => String((a.value.row || {}).Date).localeCompare(String((b.value.row || {}).Date)));
// END js1
