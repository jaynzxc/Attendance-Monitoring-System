/**
 * risk-watchlist.js - Academic Official At-Risk Student & Intervention Watchlist
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';

function tdCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['acad_official', 'admin', 'super_admin']);
  const sb = getSupabase();
  const tbody = document.getElementById('riskWatchlistBody');
  if (!sb || !tbody) return;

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
    td.colSpan = 5;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  const byStudent = new Map();
  logs.forEach((l) => {
    if (!l.student_id) return;
    const entry = byStudent.get(l.student_id) || {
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

    tbody.appendChild(tr);
  });
});
