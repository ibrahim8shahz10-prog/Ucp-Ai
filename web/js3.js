function marksHTML(subj) {
  const m = marksCalc(subj);
  if (!m.groups.length) return empty('No marks yet.');
  const head = `<div class="row"><div><b>${esc(strip(subj))}</b><div class="sm mut">${m.pct != null ? `${f2(m.e)} of ${f2(m.w)} course marks so far` : 'Waiting for marks'}</div></div>${m.pct != null ? `<div class="rg">${ring(m.pct)}<span class="chip ${pcol(m.pct)}">${gradeOf(m.pct)[2]}</span></div>` : ''}</div>`;
  const grp = (x) => {
    const h = x.head, t = h ? totalOf(subj, h.label) : null;
    const top = h ? `<div class="row"><b>${esc(h.label)} <span class="mut sm">· ${esc(h.value.weight)}% of course</span></b><b>${esc(h.value.obtained)}%</b></div><div class="sm mut">Each item out of <input class="tot" type="number" inputmode="decimal" placeholder="?" value="${t ?? ''}" data-s="${esc(subj)}" data-l="${esc(h.label)}" onchange="setTotal(this)"></div>` : '';
    const kids = x.kids.map((k) => { const mi = markInfo(subj, k.label, k.value, h?.label); return `<div class="kid" data-s="${esc(subj)}" data-l="${esc(k.label)}" onclick="askTotal(this)"><span>${esc(k.label)}</span><span><b>${markTxt(mi)}</b>${mi.total != null && mi.p != null ? ` <span class="mut sm">${f2(mi.p)}%</span>` : ''}</span></div>`; }).join('');
    return `<div class="grp">${top}${kids}</div>`;
  };
  return `<div class="card">${head}${m.groups.map(grp).join('')}</div>`;
}
function courseDetail(s) {
  const m = marksCalc(s), a = by('attendance').find((x) => x.subject.toLowerCase() === strip(s).toLowerCase());
  const f = (k) => by(k).filter((r) => r.subject === s);
  const dl = deadlines().filter((d) => d.r.subject === s);
  const outline = f('outline').map((r) => `<div class="card"><b>${esc(r.label)}</b>${r.value.row ? kv(r.value) : `<div class="body sm">${esc((r.value.lines || []).join('\n'))}</div>`}</div>`).join('');
  const files = f('material');
  return `<div class="card"><button class="btn g s" onclick="openCourse(null)">← All courses</button><h3 style="margin:10px 0 2px">${esc(strip(s))}</h3><div class="sm mut">${esc(code(s) || '')} ${CREDITS[code(s)] ? '· ' + CREDITS[code(s)] + ' credit hrs' : ''}</div><div style="margin-top:8px">${a ? `<span class="chip ${pcol(a.value.percent)}">Attendance ${a.value.percent}%</span> ` : ''}${m.pct != null ? `<span class="chip ${pcol(m.pct)}">${f2(m.pct)}% so far</span>` : ''}</div></div>
  <h2>Marks</h2>${marksHTML(s)}
  ${dl.length ? `<h2>Upcoming deadlines</h2>${dl.map(deadlineRow).join('')}` : ''}
  <h2>Announcements</h2>${f('announcement').filter(annActive).map(annRow).join('') || empty('No active announcements.')}
  ${files.length ? `<div class="card"><button class="btn" onclick="sendSubject(${S.course})">📤 Send all to WhatsApp</button></div>` : ''}${files.map(fileRow).join('') || empty('None.')}
  <h2>Course outline</h2>${outline || empty('None.')}`;
}
function courseList() {
  if (!S.cl.length) return empty('Courses appear after the first successful check.');
  return S.cl.map((s, i) => {
    const m = marksCalc(s), a = by('attendance').find((x) => x.subject.toLowerCase() === strip(s).toLowerCase());
    return `<div class="card" onclick="openCourse(${i})"><div class="row"><div><b>${esc(strip(s))}</b><div class="sm mut">${esc(code(s) || '')} · ${by('material').filter((r) => r.subject === s).length} files · ${by('announcement').filter((r) => r.subject === s).length} notices</div><div style="margin-top:6px">${a ? `<span class="chip ${pcol(a.value.percent)}">Att ${a.value.percent}%</span> ` : ''}${m.pct != null ? `<span class="chip ${pcol(m.pct)}">${gradeOf(m.pct)[2]}</span>` : ''}</div></div>${m.pct != null ? ring(m.pct) : '<span class="mut">›</span>'}</div></div>`;
  }).join('');
}
function filesView() {
  const subs = [...new Set(by('material').map((r) => r.subject))].sort(), q = S.q.toLowerCase();
  S._fsubs = subs;
  const list = by('material').filter((r) => (!S.fs || r.subject === S.fs) && (!q || `${r.value.name} ${r.value.description} ${r.subject}`.toLowerCase().includes(q)));
  const on = (c) => (c ? 'style="border-color:var(--ac)"' : '');
  return `<div class="card"><input id="fq" placeholder="Search files…" value="${esc(S.q)}" oninput="S.q=this.value;renderKeep('fq')"><div class="chips" style="padding:8px 0 0"><button onclick="setFs('')" ${on(!S.fs)}>All</button>${subs.map((x, i) => `<button onclick="setFs(${i})" ${on(S.fs === x)}>${esc(strip(x))}</button>`).join('')}</div>${S.fs ? `<div style="margin-top:10px"><button class="btn s" onclick="sendFiltered()">📤 Send these ${list.length} to WhatsApp</button></div>` : ''}</div>${list.slice(0, 80).map(fileRow).join('') || empty('No files match.')}${list.length > 80 ? empty('Showing the first 80. Narrow the search.') : ''}`;
}
function attView() {
  return by('attendance').sort((a, b) => a.value.percent - b.value.percent).map((x) => {
    const lg = by('attendance_log').find((l) => l.subject === x.subject), p = x.value.percent;
    return `<div class="card"><div class="row"><span>${esc(x.subject)}</span><b class="${pcol(p)}">${p}%</b></div><div class="bar"><i style="width:${Math.min(100, p)}%;background:var(--${pcol(p)})"></i></div>${lg && lg.value.lines?.length ? `<details><summary>Recent entries</summary><div class="body sm">${esc(lg.value.lines.slice(-25).join('\n'))}</div></details>` : ''}</div>`;
  }).join('') || empty('No attendance yet.');
}
function vStudy() {
  const tabs = [['courses', 'Courses'], ['marks', 'Marks'], ['att', 'Attendance'], ['notices', 'Notices']];
  let body = '';
  if (S.study === 'courses') { S.cl = courses(); body = S.course != null && S.cl[S.course] ? courseDetail(S.cl[S.course]) : courseList(); }
  else if (S.study === 'marks') {
    const g = gpa();
    body = `<div class="card hero"><div class="mut sm">Estimated GPA (graded items, assumed scale)</div><div class="big">${g ? g.v.toFixed(2) : '—'}</div><div class="sm mut">${g ? g.cr + ' credit hours counted' : ''}</div><div class="sm mut" style="margin-top:6px">Tip: set "Each item out of" once per type to see marks like 18/20.</div></div>` + (courses().map(marksHTML).join('') || empty('No marks saved yet.'));
  } else if (S.study === 'att') body = attView();
  else { const an = by('announcement').sort((a, b) => (b.value.date || '').localeCompare(a.value.date || '')); body = `<div class="card row"><span class="sm mut">${S.old ? 'All announcements' : 'Active announcements only'}</span><button class="btn g s" onclick="S.old=!S.old;render()">${S.old ? 'Hide old' : 'Show old'}</button></div>` + ((S.old ? an : an.filter(annActive)).map(annRow).join('') || empty('No active announcements.')); }
  return seg(tabs, S.study, 'setStudy') + body;
}
// END js3
