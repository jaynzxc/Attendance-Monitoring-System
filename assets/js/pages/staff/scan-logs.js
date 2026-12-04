/**
 * scan-logs.js - Staff Daily Scan Log Verification (Read-Only)
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';
import { showToast } from '../../components/toast.js';

let cachedLogs = [];

function tdCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

function renderLogs(rows) {
  const tbody = document.getElementById('scanLogsBody');
  if (!tbody) return;
  tbody.replaceChildren();

  if (!rows.length) {
    const tr = document.createElement('tr');
    const td = tdCell('No scan logs match your criteria.', 'text-center');
    td.colSpan = 5;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  rows.forEach((row) => {
    const tr = document.createElement('tr');
    const ts = row.scanned_at
      ? new Date(row.scanned_at).toLocaleString('en-PH', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      : '--';
    const user = row.users || {};
    const name = `${user.first_name || ''} ${user.last_name || ''}`.trim() || 'Unknown';
    const idNum = user.student_number || user.employee_number || '--';

    tr.appendChild(tdCell(ts, 'tabular-nums'));
    tr.appendChild(tdCell(name, 'font-medium'));
    tr.appendChild(tdCell(idNum, 'tabular-nums'));
    tr.appendChild(tdCell((row.scan_method || 'rfid').toUpperCase()));

    const stTd = document.createElement('td');
    const badge = document.createElement('span');
    const st = (row.status || 'present').toLowerCase();
    badge.className = `badge badge-${st}`;
    badge.textContent = st.charAt(0).toUpperCase() + st.slice(1);
    stTd.appendChild(badge);
    tr.appendChild(stTd);

    tbody.appendChild(tr);
  });
}

function applyFilters() {
  const query = (document.getElementById('scanSearchInput')?.value || '').trim().toLowerCase();
  const statusFilter = document.getElementById('scanStatusFilter')?.value || '';
  const dateFilter = document.getElementById('scanDateFilter')?.value || '';

  const filtered = cachedLogs.filter((row) => {
    if (statusFilter && row.status !== statusFilter) return false;
    if (dateFilter && !(row.scanned_at || '').startsWith(dateFilter)) return false;
    if (!query) return true;
    const u = row.users || {};
    return `${u.first_name || ''} ${u.last_name || ''} ${u.student_number || ''} ${u.employee_number || ''}`
      .toLowerCase()
      .includes(query);
  });

  renderLogs(filtered);
}

async function loadScanLogs(showFeedback = false) {
  const sb = getSupabase();
  if (!sb) return;
  const btn = document.getElementById('btnRefreshScans');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Refreshing...';
  }

  try {
    const { data, error } = await sb
      .from('attendance_logs')
      .select('id, scanned_at, scan_method, status, users:student_id(first_name, last_name, student_number, employee_number)')
      .order('scanned_at', { ascending: false })
      .limit(150);

    if (!error && Array.isArray(data)) {
      cachedLogs = data;
      applyFilters();
      if (showFeedback) showToast(`Loaded ${data.length} scan log(s).`, 'info');
    } else if (showFeedback) {
      showToast('Failed to refresh scan logs.', 'danger');
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Refresh Logs';
    }
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['staff', 'admin', 'super_admin']);

  const params = new URLSearchParams(window.location.search);
  const initialStatus = params.get('status');
  if (initialStatus && document.getElementById('scanStatusFilter')) {
    document.getElementById('scanStatusFilter').value = initialStatus;
  }

  document.getElementById('scanSearchInput')?.addEventListener('input', applyFilters);
  document.getElementById('scanStatusFilter')?.addEventListener('change', applyFilters);
  document.getElementById('scanDateFilter')?.addEventListener('change', applyFilters);
  document.getElementById('btnRefreshScans')?.addEventListener('click', () => loadScanLogs(true));

  await loadScanLogs(false);
});
