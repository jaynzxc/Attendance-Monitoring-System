/**
 * inspection-logs.js - Monitoring Officer Inspection History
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
  await requireRole(['monitoring', 'admin', 'super_admin']);
  const sb = getSupabase();
  const tbody = document.getElementById('inspectionLogsBody');
  if (!sb || !tbody) return;

  const { data, error } = await sb
    .from('room_inspections')
    .select('id, room_label, scanned_count, physical_headcount, faculty_present, notes, inspected_at')
    .order('inspected_at', { ascending: false })
    .limit(100);

  tbody.replaceChildren();
  if (error || !Array.isArray(data) || !data.length) {
    const tr = document.createElement('tr');
    const td = tdCell('No room inspections logged yet.', 'text-center');
    td.colSpan = 6;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  data.forEach((r) => {
    const tr = document.createElement('tr');
    const ts = r.inspected_at
      ? new Date(r.inspected_at).toLocaleString('en-PH', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      : '--';
    tr.appendChild(tdCell(ts, 'tabular-nums'));
    tr.appendChild(tdCell(r.room_label || '--', 'font-medium'));
    tr.appendChild(tdCell(String(r.scanned_count ?? 0), 'tabular-nums'));
    tr.appendChild(tdCell(String(r.physical_headcount ?? 0), 'tabular-nums'));

    const facTd = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = `badge ${r.faculty_present ? 'badge-present' : 'badge-absent'}`;
    badge.textContent = r.faculty_present ? 'Present' : 'Absent';
    facTd.appendChild(badge);
    tr.appendChild(facTd);

    tr.appendChild(tdCell(r.notes || '--'));
    tbody.appendChild(tr);
  });
});
