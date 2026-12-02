/**
 * student-lookup.js - Staff Read-Only Student Inquiry Directory
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';

let cachedStudents = [];

function tdCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

function renderStudents(rows) {
  const tbody = document.getElementById('studentLookupBody');
  if (!tbody) return;
  tbody.replaceChildren();

  if (!rows.length) {
    const tr = document.createElement('tr');
    const td = tdCell('No matching students found.', 'text-center');
    td.colSpan = 5;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  rows.forEach((s) => {
    const tr = document.createElement('tr');
    const secName = s.student_sections?.[0]?.sections?.name || 'Unassigned';
    tr.appendChild(tdCell(s.student_number || '--', 'tabular-nums font-medium'));
    tr.appendChild(tdCell(`${s.first_name || ''} ${s.last_name || ''}`.trim()));
    tr.appendChild(tdCell(secName, 'tabular-nums'));
    tr.appendChild(tdCell(s.email || '--'));

    const stTd = document.createElement('td');
    const badge = document.createElement('span');
    const isActive = s.status === 'active';
    badge.className = `badge ${isActive ? 'badge-present' : 'badge-absent'}`;
    badge.textContent = isActive ? 'Active' : 'Inactive';
    stTd.appendChild(badge);
    tr.appendChild(stTd);

    tbody.appendChild(tr);
  });
}

function filterStudents() {
  const q = (document.getElementById('studentSearchInput')?.value || '').trim().toLowerCase();
  if (!q) {
    renderStudents(cachedStudents);
    return;
  }
  const filtered = cachedStudents.filter((s) =>
    `${s.first_name || ''} ${s.last_name || ''} ${s.student_number || ''} ${s.email || ''}`
      .toLowerCase()
      .includes(q)
  );
  renderStudents(filtered);
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['staff', 'admin', 'super_admin']);
  document.getElementById('studentSearchInput')?.addEventListener('input', filterStudents);

  const sb = getSupabase();
  if (!sb) return;

  const { data, error } = await sb
    .from('users')
    .select('id, first_name, last_name, student_number, email, status, student_sections(sections(name))')
    .eq('role', 'student')
    .order('last_name', { ascending: true })
    .limit(200);

  if (!error && Array.isArray(data)) {
    cachedStudents = data;
    renderStudents(cachedStudents);
  }
});
