function xDmy(t) { const o = []; String(t).replace(/(\d{4})-(\d{2})-(\d{2})/g, (m, y, mo, d) => o.push(Date.UTC(+y, +mo - 1, +d))); String(t).replace(/\b(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})\b/g, (m, d, mo, y) => o.push(Date.UTC(+y, +mo - 1, +d))); return o; }
function xActive(r) {
  const v = r.value || {}, today = Date.parse(new Date().toLocaleDateString('en-CA', { timeZone: tzone() }) + 'T00:00:00Z');
  const posted = xDmy(v.date || '')[0] ?? Date.parse(r.last_changed), fut = xDmy(`${v.title} ${v.body}`).filter((x) => x > posted);
  return fut.length ? Math.max(...fut) >= today : today - posted <= 3 * 86400000;
}
function xExams() { return by('datesheet').filter((r) => { const d = Date.parse(`${(r.value.row || {}).Date}T23:59:00`); return d && d > Date.now(); }).sort((a, b) => String((a.value.row || {}).Date).localeCompare(String((b.value.row || {}).Date))); }
function xDeadlines() {
  const now = Date.now(), seen = new Set(), out = [];
  [...by('assessment'), ...by('submission')].forEach((r) => {
    const row = r.value.row || {}, t = Date.parse(String(row['Due Date'] || row['Due date'] || '').replace(' ', 'T')), key = r.subject + '|' + String(r.label).toLowerCase().replace(/assignments?/, 'assignment').replace(/\s+/g, '') + '|' + t;
    if (t && t > now && !seen.has(key)) { seen.add(key); out.push({ r, t }); }
  });
  return out.sort((a, b) => a.t - b.t);
}
const xDeadRow = (d) => `<div class="card"><div class="row"><b>${esc(String(d.r.label).replace(/assignments/i, 'Assignment'))}</b><span class="chip warn">Due ${new Date(d.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span></div><div class="sm mut">${esc(strip(d.r.subject))}</div></div>`;

function marksHTML(subj) {
  const m = marksCalc(subj);
  if (!m.groups.length) return empty('No marks yet.');
  const head = `<div class="row"><div><b>${esc(strip(subj))}</b><div class="sm mut">${m.pct != null ? `${f2(m.e)} of ${f2(m.w)} course marks so far` : 'Waiting for marks'}</div></div>${m.pct != null ? `<div class="rg">${ring(m.pct)}<span class="chip ${pcol(m.pct)}">${gradeOf(m.pct)[2]}</span></div>` : ''}</div>`;
  const grp = (x) => {
    const h = x.head, top = h ? `<div class="row"><b>${esc(h.label)} <span class="mut sm">· ${esc(h.value.weight)}% of course</span></b><b>${esc(h.value.obtained)}%</b></div>` : '';
    const kids = x.kids.map((k) => { const mi = markInfo(subj, k.label, k.value, h?.label), av = avgW(mi); return `<div class="kid" data-s="${esc(subj)}" data-l="${esc(k.label)}" data-p="${esc(h?.label || '')}" onclick="askTotal(this)"><span>${esc(k.label)}${av ? `<div class="sm mut">Class avg ${av}</div>` : ''}</span><span><b>${markTxt(mi)}</b>${mi.total != null && mi.p != null ? ` <span class="mut sm">${f2(mi.p)}%</span>` : ' <span class="chip">tap: set total</span>'}</span></div>`; }).join('');
    return `<div class="grp">${top}${kids}</div>`;
  };
  return `<div class="card">${head}${m.groups.map(grp).join('')}</div>`;
}
async function askTotal(el) {
  const v = prompt(`${el.dataset.l}: out of how many marks?`); if (v === null) return;
  const t = parseFloat(v), whole = t > 0 && el.dataset.p && confirm(`Use ${t} for every "${el.dataset.p}" item?`);
  const row = { user_id: S.user.id, subject: el.dataset.s, label: (whole ? el.dataset.p : el.dataset.l).toLowerCase() };
  const { error } = t > 0 ? await sb.from('mark_totals').upsert({ ...row, total: t }) : await sb.from('mark_totals').delete().match(row);
  if (error) return alert('Error: ' + error.message);
  await load(); render();
}
function courseDetail(s) {
  const m = marksCalc(s), a = by('attendance').find((x) => x.subject.toLowerCase() === strip(s).toLowerCase()), f = (k) => by(k).filter((r) => r.subject === s);
  const dl = xDeadlines().filter((d) => d.r.subject === s);
  const outline = f('outline').map((r) => `<div class="card"><b>${esc(r.label)}</b>${r.value.row ? kv(r.value) : `<div class="body sm">${esc((r.value.lines || []).join('\n'))}</div>`}</div>`).join('');
  return `<div class="card"><button class="btn g s" onclick="openCourse(null)">← All courses</button><h3 style="margin:10px 0 2px">${esc(strip(s))}</h3><div class="sm mut">${esc(code(s) || '')} ${CREDITS[code(s)] ? '· ' + CREDITS[code(s)] + ' credit hrs' : ''}</div><div style="margin-top:8px">${a ? `<span class="chip ${pcol(a.value.percent)}">Attendance ${a.value.percent}%</span> ` : ''}${m.pct != null ? `<span class="chip ${pcol(m.pct)}">${f2(m.pct)}% so far</span>` : ''}</div></div>
  <h2>Marks</h2>${marksHTML(s)}${dl.length ? `<h2>Upcoming deadlines</h2>${dl.map(xDeadRow).join('')}` : ''}
  <h2>Announcements</h2>${f('announcement').filter(xActive).map(annRow).join('') || empty('No active announcements.')}
  <h2>Course outline</h2>${outline || empty('None.')}`;
}
function vStudy() {
  const tabs = [['courses', 'Courses'], ['marks', 'Marks'], ['att', 'Attendance'], ['notices', 'Notices']];
  let body = '';
  if (S.study === 'courses') { S.cl = courses(); body = S.course != null && S.cl[S.course] ? courseDetail(S.cl[S.course]) : courseList(); }
  else if (S.study === 'marks') { const g = gpa(); body = `<div class="card hero"><div class="mut sm">Estimated GPA (graded items, assumed scale)</div><div class="big">${g ? g.v.toFixed(2) : '—'}</div><div class="sm mut" style="margin-top:6px">Tap any item to set what it is out of, like 18/20.</div></div>` + (courses().map(marksHTML).join('') || empty('No marks saved yet.')); }
  else if (S.study === 'att') body = attView();
  else body = by('announcement').filter(xActive).sort((a, b) => (b.value.date || '').localeCompare(a.value.date || '')).map(annRow).join('') || empty('No active announcements. Expired ones are removed automatically.');
  return seg(tabs, S.study === 'files' ? 'courses' : S.study, 'setStudy') + body;
}
function vHome() {
  const att = by('attendance'), low = att.filter((r) => r.value.percent < 85).sort((a, b) => a.value.percent - b.value.percent);
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', timeZone: tzone() });
  const cls = by('timetable').filter((r) => r.value.day === today).sort((a, b) => a.value.start.localeCompare(b.value.start));
  const r = S.run, ok = r && r.status === 'ok', g = gpa(), im = S.set?.interval_minutes;
  const avg = att.length ? att.reduce((n, x) => n + x.value.percent, 0) / att.length : null;
  const ints = im ? (im >= 60 ? `every ${f2(im / 60)} h` : `every ${im} min`) : '';
  const stale = r && ok && im && Date.now() - new Date(r.started_at) > im * 60000 * 2.5;
  const stat = !r ? '<b class="mut">No checks yet</b>' : ok ? '<b class="ok">● Monitoring OK</b>' : `<b class="bad">● ${esc(r.status)}</b>`;
  const dl = xDeadlines().slice(0, 4), ex = xExams(), an = sortedBy(by('announcement').filter(xActive), 'last_changed'), e0 = ex[0] && (ex[0].value.row || {});
  return `<div class="card hero"><div class="row"><div>${stat}<div class="sm mut">${r ? 'Last check ' + ago(r.started_at) : ''} ${ints ? '· ' + ints : ''}</div></div><button class="btn s" onclick="checkNow()">Check now</button></div>${S.set?.monitoring_paused ? '<div class="sm warn" style="margin-top:6px">Monitoring is paused.</div>' : ''}${stale ? '<div class="sm warn" style="margin-top:6px">No recent check. Tap Check now.</div>' : ''}${r && !ok ? `<div class="sm bad" style="margin-top:6px">${esc(r.status)}: ${esc((r.details || '').split(' | ')[0].slice(0, 160))}</div>` : ''}</div>
  <div class="grid"><div class="card"><div class="mut sm">Attendance avg</div><div class="big ${avg != null ? pcol(avg) : ''}">${avg != null ? f2(avg) + '%' : '—'}</div></div><div class="card"><div class="mut sm">GPA estimate</div><div class="big">${g ? g.v.toFixed(2) : '—'}</div></div><div class="card"><div class="mut sm">Upcoming exams</div><div class="big">${ex.length}</div></div><div class="card"><div class="mut sm">Active announcements</div><div class="big">${an.length}</div></div></div>
  <h2>Today · ${today}</h2>${cls.length ? cls.map(classCard).join('') : empty('No classes today.')}
  ${e0 ? `<h2>Next exam</h2><div class="card"><b>${esc(e0.Class || ex[0].label)}</b><div class="sm mut">${esc(e0.Date)} · ${esc(e0.Time || '')} · ${esc(e0.Venue || '')}</div></div>` : ''}
  ${dl.length ? `<h2>Upcoming deadlines</h2>${dl.map(xDeadRow).join('')}` : ''}
  <h2>Needs attention</h2>${low.length ? low.map((x) => `<div class="card"><div class="row"><span>${esc(x.subject)}</span><b class="${pcol(x.value.percent)}">${x.value.percent}%</b></div></div>`).join('') : '<div class="card ok">Attendance is 85% or above in every subject ✓</div>'}
  <h2>Active announcements</h2>${an.slice(0, 4).map(annRow).join('') || empty('No active announcements.')}
  <h2>Recent activity</h2>${S.nt.slice(0, 3).map((n) => `<div class="card"><div class="row"><b>${esc(n.title)}</b><span class="mut sm">${when(n.created_at)}</span></div><div class="sm">${esc(n.body)}</div></div>`).join('') || empty('No activity yet.')}`;
}
function vMore() {
  const tabs = [['activity', 'Activity'], ['exams', 'Exams'], ['fees', 'Fees'], ['enroll', 'Enrolled'], ['settings', 'Settings']];
  const tbl = (k) => by(k).map((r) => `<div class="card"><b>${esc(r.label)}</b>${r.value.row ? kv(r.value) : `<div class="body sm">${esc((r.value.lines || []).join('\n'))}</div>`}</div>`).join('') || empty('Nothing saved yet.');
  let body = '';
  if (S.more === 'activity') body = S.nt.map((n) => `<div class="card"><div class="row"><b>${esc(n.title)}</b><span class="mut sm">${when(n.created_at)}</span></div><div class="sm">${esc(n.body)}</div><div class="sm mut">${n.data?.sent ? '✓ sent to WhatsApp' : 'not sent (alert type off)'}</div></div>`).join('') || empty('No activity yet.');
  else if (S.more === 'exams') body = xExams().map((r) => `<div class="card"><b>${esc(r.label)}</b>${kv(r.value)}</div>`).join('') || empty('No upcoming exams. You get a WhatsApp message when a new datesheet appears.');
  else if (S.more === 'fees') body = tbl('invoice');
  else if (S.more === 'enroll') body = tbl('enrollment');
  else body = vSettings();
  return seg(tabs, S.more, 'setMore') + body;
}

const kidsLine = 'see below';
const avgW = (m) => (m.avg == null ? '' : m.total != null && !m.avgPct && m.avg <= m.total ? `${f2(m.avg)}/${f2(m.total)}` : `${f2(m.avg)}%`);
function absences() {
  const out = [];
  by('attendance_log').forEach((r) => (r.value.lines || []).forEach((l) => { const m = l.match(/(\d{4}-\d{2}-\d{2})\s+Absent/i); if (m) out.push({ s: r.subject, d: m[1] }); }));
  return out.sort((a, b) => b.d.localeCompare(a.d));
}
function attView() {
  const abs = absences();
  const top = abs.length ? `<div class="card"><b class="bad">🚫 ${abs.length} absence${abs.length > 1 ? 's' : ''} recorded</b>${abs.slice(0, 8).map((a) => `<div class="sm">${esc(strip(a.s))} · ${esc(a.d)}</div>`).join('')}</div>` : '';
  return top + (by('attendance').sort((a, b) => a.value.percent - b.value.percent).map((x) => {
    const lg = by('attendance_log').find((l) => l.subject === x.subject), p = x.value.percent, n = abs.filter((a) => a.s === x.subject).length;
    return `<div class="card"><div class="row"><span>${esc(x.subject)}</span><b class="${pcol(p)}">${p}%</b></div><div class="bar"><i style="width:${Math.min(100, p)}%;background:var(--${pcol(p)})"></i></div>${n ? `<div class="sm bad">🚫 Absent ${n} time${n > 1 ? 's' : ''}</div>` : ''}${lg && lg.value.lines?.length ? `<details><summary>Entries</summary><div class="body sm">${lg.value.lines.slice(-30).map((l) => (/absent/i.test(l) ? `<span class="bad">${esc(l)}</span>` : esc(l))).join('\n')}</div></details>` : ''}</div>`;
  }).join('') || empty('No attendance yet.'));
}
{ const base = vHome; vHome = function () { const a = absences().filter((x) => Date.now() - Date.parse(x.d + 'T23:59:59') < 2 * 86400000); return base().replace('<h2>Today', (a.length ? `<h2>Recent absences</h2><div class="card">${a.slice(0, 4).map((x) => `<div class="sm bad">🚫 ${esc(strip(x.s))} · ${esc(x.d)}</div>`).join('')}</div>` : '') + '<h2>Today'); }; }
function markInfo(subj, label, v, parent) {
  const c = v.cells || [], t5 = c.length >= 5 ? { total: num(c[1]), got: num(c[2]), avg: num(c[3]), p: num(c[4]) } : {};
  const p = t5.p ?? v.percent ?? num(v.obtained), total = t5.total ?? v.total ?? totalOf(subj, label, parent || v.parent);
  let got = t5.got ?? v.got;
  if (total != null && got == null && p != null) got = Math.round(p * total) / 100;
  return { p, total, got, avg: t5.avg ?? v.avg ?? null, avgPct: false };
}
{ const bl = load; load = async function () { await bl(); const { data } = await sb.from('monitor_runs').select('details').eq('source', 'horizon').order('started_at', { ascending: false }).limit(12); S.tt = ((data || []).map((r) => (r.details || '').split(' | ').filter((x) => /^TT-DEBUG|^timetable/.test(x)).join('\n')).find((x) => x)) || ''; }; }
{ const b = vTT; vTT = function () { const h = b(); return !by('timetable').length && S.tt ? h + `<div class="card sm mut body">${esc(S.tt)}</div>` : h; }; }
{ const b2 = vTT; vTT = function () { const t = by('timetable'), c = {}; t.forEach((r) => (c[r.value.day] = (c[r.value.day] || 0) + 1)); return b2() + (t.length ? `<div class="card sm mut">Saved classes per day: ${DAYS.map((d) => d.slice(0, 3) + ' ' + (c[d] || 0)).join(' · ')}</div>` : ''); }; }
{ const bl2 = load; load = async function () { await bl2(); S.R.forEach((r) => { if (r.kind === 'timetable') { const d = String(r.value?.day || r.label || '').match(/(mon|tue|wed|thu|fri|sat|sun)/i); if (d) r.value.day = DAYS.find((x) => x.toLowerCase().startsWith(d[1].toLowerCase())); } }); }; }
{ const b3 = vTT; vTT = function () {
  const t = by('timetable'), r = S.run, ln = (r?.details || '').split(' | ').filter((x) => /^TT-OK|^TT-DEBUG|^timetable/.test(x)).join('\n') || S.tt || '';
  const raw = t.slice(0, 3).map((x) => JSON.stringify({ key: x.record_key.slice(0, 55), day: x.value.day, start: x.value.start })).join('\n');
  return b3() + `<div class="card sm mut body">Last check: ${esc(r?.status || '—')} ${r ? when(r.started_at) : ''}\n${esc(ln.slice(0, 1400))}${raw ? '\nSAVED SAMPLE:\n' + esc(raw) : ''}</div>`;
}; }
classCard = function (x) {
  const v = x.value, rest = (v.lines || []).filter((l) => l !== x.subject && !DAYS.includes(l));
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', timeZone: tzone() });
  return `<div class="card ${v.day === today ? 'today' : ''}"><div class="row"><b>${esc(x.subject)}</b>${v.start ? `<span class="chip">${esc(v.start)}${v.end ? '–' + esc(v.end) : ''}</span>` : ''}</div><div class="sm mut">${esc(rest.join(' · '))}${v.makeup ? ' <span class="warn">· Makeup</span>' : ''}</div></div>`;
};
// END js6
