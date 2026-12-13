function vChat() {
  const chips = ['Estimate my GPA', 'My marks in each subject', 'What was announced recently?', 'Find ITC lab files', 'Send all ITC lab files', 'Only announcements on WhatsApp'];
  const log = S.chat.map((m) => `<div class="m ${m.role === 'user' ? 'u' : 'a'}">${linkify(m.content)}${m.draft ? `<div class="acts"><button class="btn s" onclick="confirmMail('${m.draft}')">✅ Send email</button><button class="btn g s" onclick="cancelMail('${m.draft}')">Cancel</button></div>` : ''}</div>`).join('') || '<div class="m a">Ask about marks, GPA, attendance, announcements or course files. I can also send files to your WhatsApp, change your alert settings and start a fresh check. I answer from your last saved check.</div>';
  return `<div id="chatlog">${log}</div><div style="height:130px"></div>
  <div class="chips" style="position:fixed;left:0;right:0;bottom:calc(112px + env(safe-area-inset-bottom));z-index:8">${chips.map((c) => `<button onclick="sendChat(${JSON.stringify(c).replace(/"/g, '&quot;')})">${esc(c)}</button>`).join('')}</div>
  <form class="cform" onsubmit="return submitChat(event)"><input id="cq" placeholder="Ask anything…" autocomplete="off"><button class="btn">Send</button></form>`;
}
function vMore() {
  const tabs = [['activity', 'Activity'], ['exams', 'Exams'], ['fees', 'Fees'], ['enroll', 'Enrolled'], ['settings', 'Settings']];
  const tbl = (k) => by(k).map((r) => `<div class="card"><b>${esc(r.label)}</b>${r.value.row ? kv(r.value) : `<div class="body sm">${esc((r.value.lines || []).join('\n'))}</div>`}</div>`).join('') || empty('Nothing saved yet.');
  let body = '';
  if (S.more === 'activity') body = S.nt.map((n) => `<div class="card"><div class="row"><b>${esc(n.title)}</b><span class="mut sm">${when(n.created_at)}</span></div><div class="sm">${esc(n.body)}</div><div class="sm mut">${n.data?.sent ? '✓ sent to WhatsApp' : 'not sent (alert type off)'}</div></div>`).join('') || empty('No activity yet.');
  else if (S.more === 'exams') body = exams().map((r) => `<div class="card"><b>${esc(r.label)}</b>${kv(r.value)}</div>`).join('') || empty('No upcoming exams. You will get a WhatsApp message when a new datesheet appears.');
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
  const iv = [[30, 'Every 30 min (needs a public repo)'], [60, 'Every hour (needs a public repo)'], [120, 'Every 2 hours'], [180, 'Every 3 hours'], [360, 'Every 6 hours'], [720, 'Every 12 hours'], [1440, 'Daily']];
  const names = { deadline: 'Deadline & exam reminders', marks: 'Marks', announcement: 'Announcements', material: 'New course files', timetable: 'Timetable changes', attendance: 'Attendance', assignment: 'Assessments & tasks', fees: 'Fees / invoices', exams: 'Exam datesheet', courses: 'Course outline / enrollment', portal: 'Portal notifications' };
  const chk = (id, on) => `<input type="checkbox" id="${id}" ${on ? 'checked' : ''}>`;
  return `<h2>Horizon session</h2><div class="card"><div class="sm mut">When login expires, paste fresh cookies here. No GitHub needed.</div><div class="f"><textarea id="s_ck" rows="3" placeholder="Paste Cookie-Editor JSON"></textarea></div><button class="btn s" onclick="saveSession()">Save and check now</button></div><h2>Outlook email</h2><div class="card"><div class="sm mut">Lets the assistant send emails you approve.</div><div class="acts"><button class="btn g s" onclick="msLogin()">Connect Outlook</button><button class="btn g s" onclick="msPoll()">I finished signing in</button></div></div><h2>Quick presets (apply instantly)</h2><div class="card"><div class="acts"><button class="btn s" onclick="preset('ann')">Only announcements</button><button class="btn s" onclick="preset('marks')">Only marks</button><button class="btn s" onclick="preset('ma')">Marks + announcements</button><button class="btn g s" onclick="preset('all')">Everything</button></div></div>
  <h2>Monitoring</h2><div class="card"><label class="t"><span>Pause monitoring</span>${chk('s_pause', s.monitoring_paused)}</label>
  <div class="f"><span>Check frequency</span><select id="s_int">${iv.map(([v, l]) => `<option value="${v}" ${s.interval_minutes == v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
  <div class="f"><span>Time zone</span><input id="s_tz" value="${esc(s.timezone || 'Asia/Karachi')}"></div></div>
  <h2>WhatsApp</h2><div class="card"><label class="t"><span>Send alerts to WhatsApp</span>${chk('s_wa', s.whatsapp_enabled)}</label>
  <label class="t"><span>Use quiet hours (no messages)</span>${chk('s_qon', s.quiet_start)}</label>
  <div class="row"><input type="time" id="s_qs" value="${(s.quiet_start || '23:00').slice(0, 5)}"><input type="time" id="s_qe" value="${(s.quiet_end || '07:00').slice(0, 5)}"></div>
  <div class="acts" style="margin-top:12px"><button class="btn g s" onclick="testAlert()">Send test message</button><button class="btn g s" onclick="waStatus()">Check WhatsApp link</button></div></div>
  <h2>Alert me about</h2><div class="card">${Object.entries(names).map(([k, l]) => `<label class="t"><span>${l}</span>${chk('nt_' + k, k === 'portal' ? nt.portal === true : nt[k] !== false)}</label>`).join('')}</div>
  <h2>Update types</h2><div class="card">${[['new', 'New items'], ['changed', 'Changed items'], ['removed', 'Removed items']].map(([k, l]) => `<label class="t"><span>${l}</span>${chk('ct_' + k, ct.includes(k))}</label>`).join('')}</div>
  <h2>Only these subjects</h2><div class="card"><div class="sm mut">None ticked = all subjects.</div>${subs.map((x, i) => `<label class="t"><span>${esc(x)}</span>${chk('as_' + i, sel.includes(x.toLowerCase()))}</label>`).join('') || '<div class="sm mut">Appears after the first check.</div>'}</div>
  <div class="card row"><button class="btn" onclick="saveSettings()">Save</button><button class="btn g" onclick="signOut()">Sign out</button></div>
  <h2>Diagnostics</h2><div class="card"><div class="sm">Last check: <b>${r ? esc(r.status) : '—'}</b> ${r ? ' · ' + when(r.started_at) : ''}</div><div class="f"><textarea rows="8" readonly>${esc(r?.details || '')}</textarea></div><div class="sm mut">Signed in as ${esc(S.user?.email)}</div></div>`;
}
// END js4
