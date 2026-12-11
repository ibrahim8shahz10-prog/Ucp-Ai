function courseDetail(s) {
  const m = marksCalc(s), a = by('attendance').find((x) => x.subject.toLowerCase() === strip(s).toLowerCase());
  const f = (k) => by(k).filter((r) => r.subject === s);
  const outline = f('outline').map((r) => `<div class="card"><b>${esc(r.label)}</b>${r.value.row ? kv(r.value) : `<div class="body sm">${esc((r.value.lines || []).join('\n'))}</div>`}</div>`).join('');
  return `<div class="card"><button class="btn g s" onclick="openCourse(null)">← All courses</button><h3 style="margin:10px 0 2px">${esc(strip(s))}</h3><div class="sm mut">${esc(code(s) || '')} ${CREDITS[code(s)] ? '· ' + CREDITS[code(s)] + ' credit hrs' : ''}</div><div style="margin-top:8px">${a ? `<span class="chip ${pcol(a.value.percent)}">Attendance ${a.value.percent}%</span> ` : ''}${m.pct != null ? `<span class="chip ${pcol(m.pct)}">${f2(m.pct)}% so far</span>` : ''}</div></div>
  <h2>Announcements</h2>${f('announcement').map(annRow).join('') || empty('None.')}
  <h2>Files</h2>${f('material').map(fileRow).join('') || empty('None.')}
  <h2>Marks</h2>${marksHTML(s)}
  <h2>Assessments & submissions</h2>${[...f('assessment'), ...f('submission')].map(taskRow).join('') || empty('None.')}
  <h2>Course outline</h2>${outline || empty('None.')}`;
}
function courseList() {
  if (!S.cl.length) return empty('Courses appear after the first successful check.');
  return S.cl.map((s, i) => {
    const m = marksCalc(s), a = by('attendance').find((x) => x.subject.toLowerCase() === strip(s).toLowerCase());
    return `<div class="card" onclick="openCourse(${i})"><div class="row"><b>${esc(strip(s))}</b><span class="mut">›</span></div><div class="sm mut">${esc(code(s) || '')} · ${by('material').filter((r) => r.subject === s).length} files · ${by('announcement').filter((r) => r.subject === s).length} notices</div><div style="margin-top:6px">${a ? `<span class="chip ${pcol(a.value.percent)}">Att ${a.value.percent}%</span> ` : ''}${m.pct != null ? `<span class="chip ${pcol(m.pct)}">${f2(m.pct)}% · ${gradeOf(m.pct)[2]}</span>` : ''}</div></div>`;
  }).join('');
}
function filesView() {
  const subs = [...new Set(by('material').map((r) => r.subject))].sort(), q = S.q.toLowerCase();
  S._fsubs = subs;
  const list = by('material').filter((r) => (!S.fs || r.subject === S.fs) && (!q || `${r.value.name} ${r.value.description} ${r.subject}`.toLowerCase().includes(q)));
  const on = (c) => (c ? 'style="border-color:var(--ac)"' : '');
  return `<div class="card"><input id="fq" placeholder="Search files…" value="${esc(S.q)}" oninput="S.q=this.value;renderKeep('fq')"><div class="chips" style="padding:8px 0 0"><button onclick="setFs('')" ${on(!S.fs)}>All</button>${subs.map((x, i) => `<button onclick="setFs(${i})" ${on(S.fs === x)}>${esc(strip(x))}</button>`).join('')}</div></div>${list.map(fileRow).join('') || empty('No files match.')}`;
}
function vStudy() {
  const tabs = [['courses', 'Courses'], ['marks', 'Marks'], ['att', 'Attendance'], ['files', 'Files'], ['notices', 'Notices'], ['tasks', 'Tasks']];
  let body = '';
  if (S.study === 'courses') {
    S.cl = courses();
    body = S.course != null && S.cl[S.course] ? courseDetail(S.cl[S.course]) : courseList();
  } else if (S.study === 'marks') {
    const g = gpa();
    body = `<div class="card"><div class="mut sm">Estimated GPA (graded items, assumed scale)</div><div class="big">${g ? g.v.toFixed(2) : '—'}</div><div class="sm mut">${g ? g.cr + ' credit hours counted' : ''}</div></div>` + (courses().map(marksHTML).join('') || empty('No marks saved yet.'));
  } else if (S.study === 'att') {
    body = by('attendance').sort((a, b) => a.value.percent - b.value.percent).map((x) => `<div class="card"><div class="row"><span>${esc(x.subject)}</span><b class="${pcol(x.value.percent)}">${x.value.percent}%</b></div><div class="bar"><i style="width:${Math.min(100, x.value.percent)}%;background:var(--${pcol(x.value.percent)})"></i></div></div>`).join('') || empty('No attendance yet.');
  } else if (S.study === 'files') body = filesView();
  else if (S.study === 'notices') body = by('announcement').sort((a, b) => (b.value.date || '').localeCompare(a.value.date || '')).map(annRow).join('') || empty('No announcements yet.');
  else body = [...by('assessment'), ...by('submission')].map(taskRow).join('') || empty('No assessments or submissions saved.');
  return seg(tabs, S.study, 'setStudy') + body;
}
// END js3
