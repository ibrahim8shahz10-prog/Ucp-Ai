function vChat() {
  const chips = ['Find ITC lab files', 'What was announced recently?', 'My % in each subject', 'Estimate my GPA', 'Which file covers loops?', 'Check every 3 hours'];
  const log = S.chat.map((m) => `<div class="m ${m.role === 'user' ? 'u' : 'a'}">${linkify(m.content)}</div>`).join('') || '<div class="m a">Ask me anything: marks, GPA, attendance, announcements, or find a file or topic in your course materials. I answer from your last saved check and cannot run a live check myself.</div>';
  return `<div id="chatlog">${log}</div><div style="height:130px"></div>
  <div class="chips" style="position:fixed;left:0;right:0;bottom:calc(112px + env(safe-area-inset-bottom));z-index:8">${chips.map((c) => `<button onclick="sendChat(${JSON.stringify(c).replace(/"/g, '&quot;')})">${esc(c)}</button>`).join('')}</div>
  <form class="cform" onsubmit="return submitChat(event)"><input id="cq" placeholder="Ask anything…" autocomplete="off"><button class="btn">Send</button></form>`;
}
function vMore() {
  const tabs = [['activity', 'Activity'], ['exams', 'Exams'], ['fees', 'Fees'], ['enroll', 'Enrolled'], ['settings', 'Settings']];
  const tbl = (k) => by(k).map((r) => `<div class="card"><b>${esc(r.label)}</b>${r.value.row ? kv(r.value) : `<div class="body sm">${esc((r.value.lines || []).join('\n'))}</div>`}</div>`).join('') || empty('Nothing saved yet.');
  let body = '';
  if (S.more === 'activity') body = S.nt.map((n) => `<div class="card"><div class="row"><b>${esc(n.title)}</b><span class="mut sm">${when(n.created_at)}</span></div><div class="sm">${esc(n.body)}</div>${n.data?.link ? `<a class="btn s" style="margin-top:8px" href="${esc(n.data.link)}" target="_blank" rel="noopener">Open</a>` : ''}</div>`).join('') || empty('No activity yet.');
  else if (S.more === 'exams') body = tbl('datesheet');
  else if (S.more === 'fees') body = tbl('invoice');
  else if (S.more === 'enroll') body = tbl('enrollment');
  else body = vSettings();
  return seg(tabs, S.more, 'setMore') + body;
}
function vSettings() {
  const s = S.set || {}, nt = s.notify_types || {}, r = S.run;
  const ct = s.alert_change_types?.length ? s.alert_change_types : ['new', 'changed', 'removed'];
  const sel = (s.alert_subjects || []).map((x) => x.toLowerCase());
  const subs = [...new Set(by('attendance').map((x) => x.subject))].sort();
  const iv = [[30, 'Every 30 min (public repo only)'], [60, 'Every hour'], [120, 'Every 2 hours'], [180, 'Every 3 hours'], [360, 'Every 6 hours'], [720, 'Every 12 hours'], [1440, 'Daily']];
  const names = { marks: 'Marks', announcement: 'Announcements', material: 'Course files & slides', timetable: 'Timetable changes', attendance: 'Attendance', assignment: 'Assessments & tasks', fees: 'Fees / invoices', exams: 'Exam datesheet', courses: 'Course outline / enrollment', portal: 'Portal notifications (off by default)' };
  const chk = (id, on) => `<input type="checkbox" id="${id}" ${on ? 'checked' : ''}>`;
  return `<h2>Monitoring</h2><div class="card"><label class="t"><span>Pause monitoring</span>${chk('s_pause', s.monitoring_paused)}</label>
  <div class="f"><span>Check frequency</span><select id="s_int">${iv.map(([v, l]) => `<option value="${v}" ${s.interval_minutes == v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
  <div class="f"><span>Time zone</span><input id="s_tz" value="${esc(s.timezone || 'Asia/Karachi')}"></div></div>
  <h2>WhatsApp alerts</h2><div class="card"><label class="t"><span>Send alerts to WhatsApp</span>${chk('s_wa', s.whatsapp_enabled)}</label>
  <label class="t"><span>Use quiet hours (no messages)</span>${chk('s_qon', s.quiet_start)}</label>
  <div class="row"><input type="time" id="s_qs" value="${(s.quiet_start || '23:00').slice(0, 5)}"><input type="time" id="s_qe" value="${(s.quiet_end || '07:00').slice(0, 5)}"></div>
  <div style="margin-top:12px"><button class="btn g" onclick="testAlert()">Send test WhatsApp message</button></div></div>
  <h2>Alert me about</h2><div class="card">${Object.entries(names).map(([k, l]) => `<label class="t"><span>${l}</span>${chk('nt_' + k, k === 'portal' ? nt.portal === true : nt[k] !== false)}</label>`).join('')}</div>
  <h2>Update types</h2><div class="card">${[['new', 'New items (new marks, new files…)'], ['changed', 'Changed items'], ['removed', 'Removed items']].map(([k, l]) => `<label class="t"><span>${l}</span>${chk('ct_' + k, ct.includes(k))}</label>`).join('')}</div>
  <h2>Only these subjects</h2><div class="card"><div class="sm mut">None ticked = all subjects.</div>${subs.map((x, i) => `<label class="t"><span>${esc(x)}</span>${chk('as_' + i, sel.includes(x.toLowerCase()))}</label>`).join('') || '<div class="sm mut">Appears after the first check.</div>'}</div>
  <div class="card row"><button class="btn" onclick="saveSettings()">Save</button><button class="btn g" onclick="signOut()">Sign out</button></div>
  <h2>Diagnostics</h2><div class="card"><div class="sm">Last check: <b>${r ? esc(r.status) : '—'}</b> ${r ? ' · ' + when(r.started_at) : ''}</div><div class="f"><textarea rows="8" readonly>${esc(r?.details || '')}</textarea></div><div class="sm mut">Signed in as ${esc(S.user?.email)}</div></div>`;
}
// END js4
