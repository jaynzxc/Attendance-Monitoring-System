/**
 * alert-logs.js - Staff Read-Only Parent Alert History
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';
import { showToast } from '../../components/toast.js';

let cachedAlerts = [];

function tdCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

function renderAlerts(rows) {
  const tbody = document.getElementById('staffAlertsBody');
  if (!tbody) return;
  tbody.replaceChildren();

  if (!rows.length) {
    const tr = document.createElement('tr');
    const td = tdCell('No parent alert logs found.', 'text-center');
    td.colSpan = 5;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  rows.forEach((a) => {
    const tr = document.createElement('tr');
    const rawTs = a.sent_at || a.created_at;
    const ts = rawTs
      ? new Date(rawTs).toLocaleString('en-PH', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      : '--';
    const studentName = a.users ? `${a.users.first_name || ''} ${a.users.last_name || ''}`.trim() : 'Student';
    const msgText = a.message || a.message_body || a.content || a.alert_type || '--';
    tr.appendChild(tdCell(ts, 'tabular-nums'));
    tr.appendChild(tdCell(studentName, 'font-medium'));
    tr.appendChild(tdCell((a.channel || a.alert_type || 'SMS').toUpperCase()));
    tr.appendChild(tdCell(msgText));

    const stTd = document.createElement('td');
    const badge = document.createElement('span');
    const st = (a.status || 'pending').toLowerCase();
    badge.className = `badge ${st === 'sent' ? 'badge-present' : st === 'failed' ? 'badge-absent' : 'badge-late'}`;
    badge.textContent = st.charAt(0).toUpperCase() + st.slice(1);
    stTd.appendChild(badge);
    tr.appendChild(stTd);

    tbody.appendChild(tr);
  });
}

function filterAlerts() {
  const q = (document.getElementById('alertSearchInput')?.value || '').trim().toLowerCase();
  if (!q) return renderAlerts(cachedAlerts);
  renderAlerts(
    cachedAlerts.filter((a) => {
      const name = a.users ? `${a.users.first_name || ''} ${a.users.last_name || ''}` : '';
      return `${name} ${a.message || ''}`.toLowerCase().includes(q);
    })
  );
}

async function loadAlerts(showFeedback = false) {
  const sb = getSupabase();
  if (!sb) return;
  const btn = document.getElementById('btnRefreshAlerts');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Refreshing...';
  }
  try {
    const { data, error } = await sb
      .from('alerts_log')
      .select('*, users:student_id(first_name, last_name)')
      .order('id', { ascending: false })
      .limit(100);

    if (!error && Array.isArray(data)) {
      cachedAlerts = data;
      filterAlerts();
      if (showFeedback) showToast(`Loaded ${data.length} alert log(s).`, 'info');
    } else {
      renderAlerts([]);
      if (showFeedback) showToast('Failed to refresh alert logs.', 'danger');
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
  document.getElementById('alertSearchInput')?.addEventListener('input', filterAlerts);
  document.getElementById('btnRefreshAlerts')?.addEventListener('click', () => loadAlerts(true));
  await loadAlerts(false);
});
