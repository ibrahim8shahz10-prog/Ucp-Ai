const ring = (p, size = 56) => {
  const r = 22, c = 2 * Math.PI * r, o = c * (1 - Math.min(100, p) / 100);
  return `<svg width="${size}" height="${size}" viewBox="0 0 54 54"><circle cx="27" cy="27" r="${r}" stroke="#233152" stroke-width="6" fill="none"/><circle cx="27" cy="27" r="${r}" stroke="var(--${pcol(p)})" stroke-width="6" fill="none" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${o}" transform="rotate(-90 27 27)"/><text x="27" y="31" text-anchor="middle" fill="#eaf0fb" font-size="13" font-weight="700">${Math.round(p)}</text></svg>`;
};
const seg = (opts, cur, fn) => `<div class="seg">${opts.map(([k, l]) => `<button class="${cur === k ? 'on' : ''}" onclick="${fn}('${k}')">${l}</button>`).join('')}</div>`;
const sortedBy = (arr, f) => arr.slice().sort((a, b) => new Date(b[f]) - new Date(a[f]));

function fileRow(r) {
  const v = r.value, long = v.name.length > 70, topic = long && !/\.\w{2,5}$/.test(v.name);
  const title = long ? v.name.slice(0, 64).replace(/\s+\S*$/, '') + '…' : v.name;
  const ic = topic ? '📘' : /\.pptx?$/i.test(v.name) ? '📊' : /\.pdf$/i.test(v.name) ? '📕' : /\.docx?$/i.test(v.name) ? '📝' : '📄';
  return `<div class="card"><div class="file"><div class="fi">${ic}</div><div class="fb"><b>${esc(title)}</b><div class="sm mut">${esc(strip(r.subject))}${v.description ? ` · <span class="chip">${esc(v.description)}</span>` : ''}</div></div></div>${long ? `<details><summary>Full text</summary><div class="body sm">${esc(v.name)}</div></details>` : ''}<div class="acts">${v.href ? `<button class="btn s" data-k="${esc(r.record_key)}" onclick="sendOne(this)">📤 Send to WhatsApp</button><a class="btn g s" href="${esc(v.href)}" target="_blank" rel="noopener">Open</a>` : '<span class="sm mut">No download link on Horizon</span>'}</div></div>`;
}
function annRow(r) {
  const v = r.value;
  return `<div class="card"><div class="row"><b>${esc(v.title)}</b>${v.date ? `<span class="chip">${esc(v.date)}</span>` : ''}</div><div class="sm mut">${esc(strip(r.subject))}${v.sender ? ' · ' + esc(v.sender) : ''}</div><details><summary>Read</summary><div class="body">${linkify(v.body || '')}</div></details></div>`;
}
function classCard(x) {
  const v = x.value, rest = (v.lines || []).filter((l) => l !== x.subject);
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', timeZone: tzone() });
  return `<div class="card ${v.day === today ? 'today' : ''}"><div class="row"><b>${esc(x.subject)}</b><span class="chip">${esc(v.start)}–${esc(v.end)}</span></div><div class="sm mut">${esc(rest.join(' · '))}${v.makeup ? ' <span class="warn">· Makeup</span>' : ''}</div></div>`;
}
function deadlineRow(d) {
  return `<div class="card"><div class="row"><b>${esc(d.r.label)}</b><span class="chip warn">Due ${new Date(d.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span></div><div class="sm mut">${esc(strip(d.r.subject))}</div></div>`;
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
  const dl = deadlines().slice(0, 3);
  return `<div class="card hero"><div class="row"><div>${stat}<div class="sm mut">${r ? 'Last check ' + ago(r.started_at) : ''} ${ints ? '· ' + ints : ''}</div></div><button class="btn s" onclick="checkNow()">Check now</button></div>${S.set?.monitoring_paused ? '<div class="sm warn" style="margin-top:6px">Monitoring is paused.</div>' : ''}${stale ? '<div class="sm warn" style="margin-top:6px">No check for a while. Tap Check now.</div>' : ''}${r && !ok ? '<div class="sm bad" style="margin-top:6px">Monitoring stopped. Refresh the Horizon cookie, then tap Check now. Details: More → Settings → Diagnostics.</div>' : ''}</div>
  <div class="grid"><div class="card"><div class="mut sm">Attendance avg</div><div class="big ${avg != null ? pcol(avg) : ''}">${avg != null ? f2(avg) + '%' : '—'}</div></div><div class="card"><div class="mut sm">GPA estimate</div><div class="big">${g ? g.v.toFixed(2) : '—'}</div></div><div class="card"><div class="mut sm">Upcoming exams</div><div class="big">${exams().length}</div></div><div class="card"><div class="mut sm">Announcements</div><div class="big">${by('announcement').length}</div></div></div>
  <h2>Today · ${today}</h2>${cls.length ? cls.map(classCard).join('') : empty('No classes today.')}
  ${dl.length ? `<h2>Upcoming deadlines</h2>${dl.map(deadlineRow).join('')}` : ''}
  <h2>Needs attention</h2>${low.length ? low.map((x) => `<div class="card"><div class="row"><span>${esc(x.subject)}</span><b class="${pcol(x.value.percent)}">${x.value.percent}%</b></div></div>`).join('') : '<div class="card ok">Attendance is 85% or above in every subject ✓</div>'}
  <h2>Latest announcements</h2>${sortedBy(by('announcement').filter(annActive), 'last_changed').slice(0, 4).map(annRow).join('') || empty('No active announcements.')}
  <h2>Recent activity</h2>${S.nt.slice(0, 3).map((n) => `<div class="card"><div class="row"><b>${esc(n.title)}</b><span class="mut sm">${when(n.created_at)}</span></div><div class="sm">${esc(n.body)}</div></div>`).join('') || empty('No activity yet.')}`;
}
function vTT() {
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', timeZone: tzone() });
  const d = S.day || today, t = by('timetable');
  const rows = t.filter((r) => r.value.day === d).sort((a, b) => a.value.start.localeCompare(b.value.start));
  return `<div class="seg">${DAYS.map((x) => `<button class="${x === d ? 'on' : ''}" onclick="setDay('${x}')">${x.slice(0, 3)}${x === today ? ' •' : ''}</button>`).join('')}</div>
  <h2>${d}${d === today ? ' · today' : ''}</h2>${t.length ? (rows.length ? rows.map(classCard).join('') : empty('No classes this day.')) : empty('No timetable saved yet. See More → Settings → Diagnostics after the next check.')}`;
}
// END js2
