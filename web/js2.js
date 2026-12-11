function marksHTML(subj) {
  const m = marksCalc(subj);
  if (!m.groups.length) return empty('No marks yet.');
  const head = m.pct != null ? `<div class="row"><b>${esc(strip(subj))}</b><span class="chip ${pcol(m.pct)}">${f2(m.pct)}% · ${gradeOf(m.pct)[2]}</span></div><div class="sm mut">${f2(m.e)} of ${f2(m.w)} marks graded so far</div>` : `<b>${esc(strip(subj))}</b>`;
  return `<div class="card">${head}${m.groups.map((x) => `<div style="margin-top:10px">${x.head ? `<div class="row"><b>${esc(x.head.label)}</b><span class="sm mut">${esc(x.head.value.weight)}% weight · ${esc(x.head.value.obtained)}%</span></div>` : ''}${x.kids.map((k) => `<div class="kid"><span>${esc(k.label)}</span><b>${scoreTxt(k.value)}</b></div>`).join('')}</div>`).join('')}</div>`;
}
function fileRow(r) {
  const v = r.value, url = v.file_url || v.href;
  return `<div class="card file"><div class="fi">${/\.pptx?$/i.test(v.name) ? '📊' : /\.pdf$/i.test(v.name) ? '📕' : '📄'}</div><div class="fb"><b>${esc(v.name)}</b><div class="sm mut">${esc(strip(r.subject))}${v.description ? ' · ' + esc(v.description) : ''}</div></div>${url ? `<a class="btn s" href="${esc(url)}" target="_blank" rel="noopener">${v.file_url ? 'Open' : 'Horizon'}</a>` : ''}</div>`;
}
function annRow(r) {
  const v = r.value;
  return `<div class="card"><div class="row"><b>${esc(v.title)}</b>${v.date ? `<span class="chip">${esc(v.date)}</span>` : ''}</div><div class="sm mut">${esc(strip(r.subject))}${v.sender ? ' · ' + esc(v.sender) : ''}</div><details><summary>Read</summary><div class="body">${linkify(v.body || '')}</div></details></div>`;
}
const taskRow = (r) => `<div class="card"><div class="row"><b>${esc(r.label)}</b><span class="chip">${r.kind === 'submission' ? 'Submission' : 'Assessment'}</span></div><div class="sm mut">${esc(strip(r.subject))}</div>${kv(r.value)}</div>`;
const seg = (opts, cur, fn) => `<div class="seg">${opts.map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" onclick="${fn}('${k}')">${l}</button>`).join('')}</div>`;
const sortedBy = (arr, f) => arr.slice().sort((a, b) => new Date(b[f]) - new Date(a[f]));

function classCard(x) {
  const v = x.value, rest = (v.lines || []).filter((l) => l !== x.subject);
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', timeZone: tzone() });
  return `<div class="card ${v.day === today ? 'today' : ''}"><div class="row"><b>${esc(x.subject)}</b><span class="chip">${esc(v.start)}–${esc(v.end)}</span></div><div class="sm mut">${esc(rest.join(' · '))}${v.makeup ? ' <span class="warn">· Makeup</span>' : ''}</div></div>`;
}
function vHome() {
  const att = by('attendance'), low = att.filter((r) => r.value.percent < 85).sort((a, b) => a.value.percent - b.value.percent);
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', timeZone: tzone() });
  const cls = by('timetable').filter((r) => r.value.day === today).sort((a, b) => a.value.start.localeCompare(b.value.start));
  const r = S.run, ok = r && r.status === 'ok';
  const avg = att.length ? att.reduce((n, x) => n + x.value.percent, 0) / att.length : null;
  const g = gpa(), im = S.set?.interval_minutes;
  const ints = im ? (im >= 60 ? `every ${f2(im / 60)} h` : `every ${im} min`) : '';
  const stat = !r ? '<span class="mut">No checks yet</span>' : ok ? '<b class="ok">● Monitoring OK</b>' : `<b class="bad">● ${esc(r.status)}</b>`;
  return `<div class="card"><div class="row"><div>${stat}<div class="sm mut">${r ? 'Last check ' + ago(r.started_at) : ''} ${ints ? '· ' + ints : ''}</div></div>${S.set?.monitoring_paused ? '<span class="chip warn">Paused</span>' : ''}</div>${r && !ok ? '<div class="sm bad" style="margin-top:6px">Monitoring stopped. Refresh the Horizon cookie in GitHub and run the workflow again. Details: More → Settings → Diagnostics.</div>' : ''}</div>
  <div class="grid"><div class="card"><div class="mut sm">Attendance avg</div><div class="big ${avg != null ? pcol(avg) : ''}">${avg != null ? f2(avg) + '%' : '—'}</div></div><div class="card"><div class="mut sm">GPA estimate</div><div class="big">${g ? g.v.toFixed(2) : '—'}</div></div><div class="card"><div class="mut sm">Course files</div><div class="big">${by('material').length}</div></div><div class="card"><div class="mut sm">Announcements</div><div class="big">${by('announcement').length}</div></div></div>
  <h2>Today · ${today}</h2>${cls.length ? cls.map(classCard).join('') : empty('No classes today.')}
  <h2>Needs attention</h2>${low.length ? low.map((x) => `<div class="card"><div class="row"><span>${esc(x.subject)}</span><b class="${pcol(x.value.percent)}">${x.value.percent}%</b></div></div>`).join('') : '<div class="card ok">Attendance is 85% or above in every subject ✓</div>'}
  <h2>Latest announcements</h2>${sortedBy(by('announcement'), 'last_changed').slice(0, 3).map(annRow).join('') || empty('Nothing yet.')}
  <h2>Latest files</h2>${sortedBy(by('material'), 'last_changed').slice(0, 3).map(fileRow).join('') || empty('Nothing yet.')}`;
}
function vTT() {
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', timeZone: tzone() });
  const d = S.day || today, t = by('timetable');
  const rows = t.filter((r) => r.value.day === d).sort((a, b) => a.value.start.localeCompare(b.value.start));
  return `<div class="seg">${DAYS.map((x) => `<button class="${x === d ? 'on' : ''}" onclick="setDay('${x}')">${x.slice(0, 3)}${x === today ? ' •' : ''}</button>`).join('')}</div>
  <h2>${d}${d === today ? ' · today' : ''}</h2>${t.length ? (rows.length ? rows.map(classCard).join('') : empty('No classes this day.')) : empty('No timetable saved yet. See More → Settings → Diagnostics after the next check.')}`;
}
// END js2
