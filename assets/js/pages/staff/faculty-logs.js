/**
 * faculty-logs.js - Staff Read-Only Faculty Duty Lookup
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';
import { showToast } from '../../components/toast.js';

let cachedRows = [];

function tdCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

function fmtDateTime(iso) {
  if (!iso) return '--';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? '--'
    : d.toLocaleString('en-PH', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function renderFacultyLogs(rows) {
  const tbody = document.getElementById('facultyLogsBody');
  if (!tbody) return;
  tbody.replaceChildren();

  if (!rows.length) {
    const tr = document.createElement('tr');
    const td = tdCell('No faculty duty records found.', 'text-center');
    td.colSpan = 5;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  rows.forEach((r) => {
    const tr = document.createElement('tr');
    const u = r.teacher || {};
    const name = `${u.first_name || ''} ${u.last_name || ''}`.trim() || 'Faculty';
    const empId = u.employee_number || '--';
    const eventLabel = (r.event_type || 'time_in').replace('_', ' ').toUpperCase();

    tr.appendChild(tdCell(fmtDateTime(r.scanned_at), 'tabular-nums'));
    tr.appendChild(tdCell(name, 'font-medium'));
    tr.appendChild(tdCell(empId, 'tabular-nums'));
    tr.appendChild(tdCell(eventLabel));

    const stTd = document.createElement('td');
    const badge = document.createElement('span');
    const st = (r.status || 'present').toLowerCase();
    badge.className = `badge badge-${st}`;
    badge.textContent = st.charAt(0).toUpperCase() + st.slice(1);
    stTd.appendChild(badge);
    tr.appendChild(stTd);

    tbody.appendChild(tr);
  });
}

function filterFacultyLogs() {
  const q = (document.getElementById('facultySearchInput')?.value || '').trim().toLowerCase();
  const d = document.getElementById('facultyDateFilter')?.value || '';
  const filtered = cachedRows.filter((r) => {
    if (d && !(r.scanned_at || '').startsWith(d)) return false;
    if (!q) return true;
    const u = r.teacher || {};
    return `${u.first_name || ''} ${u.last_name || ''} ${u.employee_number || ''}`.toLowerCase().includes(q);
  });
  renderFacultyLogs(filtered);
}

async function loadFacultyLogs(showFeedback = false) {
  const sb = getSupabase();
  if (!sb) return;
  const btn = document.getElementById('btnRefreshFaculty');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Refreshing...';
  }
  try {
    const { data, error } = await sb
      .from('attendance_logs')
      .select('id, scanned_at, event_type, status, teacher:teacher_id(id, first_name, last_name, employee_number)')
      .not('teacher_id', 'is', null)
      .order('scanned_at', { ascending: false })
      .limit(100);

    if (!error && Array.isArray(data)) {
      cachedRows = data;
      filterFacultyLogs();
      if (showFeedback) showToast(`Loaded ${data.length} faculty duty record(s).`, 'info');
    } else {
      renderFacultyLogs([]);
      if (showFeedback) showToast('Failed to refresh faculty logs.', 'danger');
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Refresh';
    }
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['staff', 'admin', 'super_admin']);
  document.getElementById('facultySearchInput')?.addEventListener('input', filterFacultyLogs);
  document.getElementById('facultyDateFilter')?.addEventListener('change', filterFacultyLogs);
  document.getElementById('btnRefreshFaculty')?.addEventListener('click', () => loadFacultyLogs(true));
  await loadFacultyLogs(false);
});
