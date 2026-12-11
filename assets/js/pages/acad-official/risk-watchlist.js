/**
 * risk-watchlist.js - Academic Official At-Risk Student & Guidance/Prefect Escalation
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';
import { getCurrentUser } from '../../lib/auth.js';
import { showToast } from '../../components/toast.js';

function tdCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

async function loadGuidanceReferrals(sb) {
  const tbody = document.getElementById('guidanceReferralsBody');
  const countBadge = document.getElementById('referralsCountBadge');
  if (!sb || !tbody) return;

  const { data, error } = await sb
    .from('guidance_referrals')
    .select('id, referral_target, late_count, absent_count, reason, status, created_at, student:student_id(first_name, last_name, student_number)')
    .order('created_at', { ascending: false })
    .limit(50);

  tbody.replaceChildren();
  const list = !error && Array.isArray(data) ? data : [];
  if (countBadge) countBadge.textContent = `${list.length} Referral${list.length === 1 ? '' : 's'}`;

  if (!list.length) {
    const tr = document.createElement('tr');
    const td = tdCell('No Guidance or Prefect referrals recorded yet.', 'text-center');
    td.colSpan = 5;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  list.forEach((r) => {
    const tr = document.createElement('tr');
    const dt = r.created_at ? new Date(r.created_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '--';
    const studentName = r.student ? `${r.student.first_name} ${r.student.last_name} (${r.student.student_number || '--'})` : 'Student';
    tr.appendChild(tdCell(dt, 'tabular-nums'));
    tr.appendChild(tdCell(studentName, 'font-medium'));
    tr.appendChild(tdCell((r.referral_target || 'guidance').toUpperCase()));
    tr.appendChild(tdCell(r.reason || '--'));

    const stTd = document.createElement('td');
    const st = (r.status || 'open').toLowerCase();
    const badge = document.createElement('span');
    badge.className = `badge ${st === 'resolved' ? 'badge-present' : st === 'acknowledged' ? 'badge-late' : 'badge-absent'}`;
    badge.textContent = st.charAt(0).toUpperCase() + st.slice(1);
    stTd.appendChild(badge);
    tr.appendChild(stTd);

    tbody.appendChild(tr);
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['acad_official', 'admin', 'super_admin']);
  const sb = getSupabase();
  const tbody = document.getElementById('riskWatchlistBody');
  if (!sb || !tbody) return;

  const actor = await getCurrentUser();
  const { data: logs, error } = await sb
    .from('attendance_logs')
    .select('student_id, status, student:student_id(first_name, last_name, student_number)')
    .not('student_id', 'is', null)
    .in('status', ['late', 'absent'])
    .limit(500);

  tbody.replaceChildren();
  if (error || !Array.isArray(logs) || !logs.length) {
    const tr = document.createElement('tr');
    const td = tdCell('No tardy or absence risk flags recorded.', 'text-center');
    td.colSpan = 6;
    tr.appendChild(td);
    tbody.appendChild(tr);
    await loadGuidanceReferrals(sb);
    return;
  }

  const byStudent = new Map();
  logs.forEach((l) => {
    if (!l.student_id) return;
    const entry = byStudent.get(l.student_id) || {
      student_id: l.student_id,
      student_number: l.student?.student_number || '--',
      name: l.student ? `${l.student.first_name} ${l.student.last_name}` : 'Student',
      late: 0,
      absent: 0
    };
    if (l.status === 'late') entry.late += 1;
    if (l.status === 'absent') entry.absent += 1;
    byStudent.set(l.student_id, entry);
  });

  const ranked = [...byStudent.values()].sort((a, b) => (b.absent * 2 + b.late) - (a.absent * 2 + a.late));
  const riskBadge = document.getElementById('riskCountBadge');
  if (riskBadge) riskBadge.textContent = `${ranked.length} Flagged`;

  ranked.forEach((s) => {
    const tr = document.createElement('tr');
    tr.appendChild(tdCell(s.student_number, 'tabular-nums font-medium'));
    tr.appendChild(tdCell(s.name));
    tr.appendChild(tdCell(String(s.late), 'tabular-nums'));
    tr.appendChild(tdCell(String(s.absent), 'tabular-nums'));

    const riskTd = document.createElement('td');
    const badge = document.createElement('span');
    const highRisk = s.absent >= 3 || s.late >= 5;
    badge.className = `badge ${highRisk ? 'badge-absent' : 'badge-late'}`;
    badge.textContent = highRisk ? 'High Risk' : 'Monitor';
    riskTd.appendChild(badge);
    tr.appendChild(riskTd);

    const actTd = document.createElement('td');
    actTd.style.textAlign = 'right';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-secondary';
    btn.style.padding = '5px 10px';
    btn.style.fontSize = '11.5px';
    btn.textContent = highRisk ? 'Refer to Prefect' : 'Refer to Guidance';
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'Referring...';
      const target = highRisk ? 'prefect' : 'guidance';
      const { error: refErr } = await sb.from('guidance_referrals').insert([{
        student_id: s.student_id,
        referred_by: actor?.id || null,
        referral_target: target,
        late_count: s.late,
        absent_count: s.absent,
        reason: `Flagged for ${s.absent} absence(s) and ${s.late} tardy record(s).`,
        status: 'open'
      }]);
      if (refErr) {
        showToast(`Referral failed: ${refErr.message}`, 'error');
        btn.disabled = false;
        btn.textContent = highRisk ? 'Refer to Prefect' : 'Refer to Guidance';
        return;
      }
      showToast(`${s.name} referred to ${target === 'prefect' ? 'Prefect of Discipline' : 'Guidance Office'}.`, 'success');
      btn.textContent = 'Referred';
      await loadGuidanceReferrals(sb);
    });
    actTd.appendChild(btn);
    tr.appendChild(actTd);

    tbody.appendChild(tr);
  });

  await loadGuidanceReferrals(sb);
});
