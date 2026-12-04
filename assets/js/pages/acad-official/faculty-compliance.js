/**
 * faculty-compliance.js - Academic Official Faculty Compliance Monitor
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

function renderCompliance(rows) {
  const tbody = document.getElementById('facultyComplianceBody');
  const badge = document.getElementById('complianceCountBadge');
  if (badge) badge.textContent = `${rows.length} Logs`;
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
    const ts = r.scanned_at
      ? new Date(r.scanned_at).toLocaleString('en-PH', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      : '--';
    const name = `${u.first_name || ''} ${u.last_name || ''}`.trim() || 'Faculty';
    tr.appendChild(tdCell(ts, 'tabular-nums'));
    tr.appendChild(tdCell(name, 'font-medium'));
    tr.appendChild(tdCell(u.employee_number || '--', 'tabular-nums'));
    tr.appendChild(tdCell((r.event_type || 'time_in').replace('_', ' ').toUpperCase()));

    const stTd = document.createElement('td');
    const badgeEl = document.createElement('span');
    const st = (r.status || 'present').toLowerCase();
    badgeEl.className = `badge badge-${st}`;
    badgeEl.textContent = st.charAt(0).toUpperCase() + st.slice(1);
    stTd.appendChild(badgeEl);
    tr.appendChild(stTd);

    tbody.appendChild(tr);
  });
}

function filterRows() {
  const q = (document.getElementById('complianceSearchInput')?.value || '').trim().toLowerCase();
  if (!q) return renderCompliance(cachedRows);
  renderCompliance(
    cachedRows.filter((r) => {
      const u = r.teacher || {};
      return `${u.first_name || ''} ${u.last_name || ''} ${u.employee_number || ''}`.toLowerCase().includes(q);
    })
  );
}

async function loadCompliance(showFeedback = false) {
  const sb = getSupabase();
  if (!sb) return;
  const btn = document.getElementById('btnRefreshCompliance');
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
      .limit(150);

    if (!error && Array.isArray(data)) {
      cachedRows = data;
      filterRows();
      if (showFeedback) showToast(`Loaded ${data.length} faculty compliance log(s).`, 'info');
    } else {
      renderCompliance([]);
      if (showFeedback) showToast('Failed to refresh faculty compliance.', 'danger');
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Refresh';
    }
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['acad_official', 'admin', 'super_admin']);
  document.getElementById('complianceSearchInput')?.addEventListener('input', filterRows);
  document.getElementById('btnRefreshCompliance')?.addEventListener('click', () => loadCompliance(true));
  await loadCompliance(false);
});
