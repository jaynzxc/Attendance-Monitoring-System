/**
 * audit-logs.js - Super Admin Audit Log Inspector
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';
import { toast } from '../../components/toast.js';

let allAuditRows = [];

function createCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

function formatTimestamp(iso) {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
}

function renderAuditTable(rows) {
  const tbody = document.getElementById('auditLogsBody');
  if (!tbody) return;
  tbody.replaceChildren();

  if (!rows.length) {
    const tr = document.createElement('tr');
    const td = createCell('No audit events match your filter.', 'text-center');
    td.colSpan = 5;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  rows.forEach((row) => {
    const tr = document.createElement('tr');
    tr.appendChild(createCell(formatTimestamp(row.created_at), 'tabular-nums'));
    tr.appendChild(createCell(row.actor_id ? `${row.actor_id.slice(0, 8)}...` : 'System', 'tabular-nums'));
    tr.appendChild(createCell(row.action || '--', 'font-medium'));
    tr.appendChild(createCell(row.table_name || '--'));

    const detailsText = row.details ? JSON.stringify(row.details) : '--';
    const detailsTd = createCell(
      detailsText.length > 90 ? `${detailsText.slice(0, 90)}...` : detailsText,
      'tabular-nums'
    );
    detailsTd.title = detailsText;
    tr.appendChild(detailsTd);
    tbody.appendChild(tr);
  });
}

function populateTableFilter(rows) {
  const select = document.getElementById('auditTableFilter');
  if (!select) return;
  const current = select.value;
  const tables = [...new Set(rows.map((r) => r.table_name).filter(Boolean))].sort();

  select.replaceChildren();
  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = 'All Tables';
  select.appendChild(allOpt);

  tables.forEach((tbl) => {
    const opt = document.createElement('option');
    opt.value = tbl;
    opt.textContent = tbl;
    select.appendChild(opt);
  });
  select.value = current;
}

function applyFilters() {
  const query = (document.getElementById('auditSearchInput')?.value || '').trim().toLowerCase();
  const tableFilter = document.getElementById('auditTableFilter')?.value || '';

  const filtered = allAuditRows.filter((row) => {
    if (tableFilter && row.table_name !== tableFilter) return false;
    if (!query) return true;
    const haystack = [
      row.action,
      row.table_name,
      row.actor_id,
      row.details ? JSON.stringify(row.details) : ''
    ].join(' ').toLowerCase();
    return haystack.includes(query);
  });

  renderAuditTable(filtered);
}

async function loadAuditLogs() {
  const sb = getSupabase();
  if (!sb) return;

  const { data, error } = await sb
    .from('audit_log')
    .select('id, actor_id, action, table_name, details, created_at')
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    toast.error('Failed to load audit logs.');
    console.error('[Super Admin Audit]', error);
    return;
  }

  allAuditRows = data || [];
  populateTableFilter(allAuditRows);
  applyFilters();
}

function exportCsv() {
  if (!allAuditRows.length) {
    toast.warning('No audit logs to export.');
    return;
  }
  const headers = ['created_at', 'actor_id', 'action', 'table_name', 'details'];
  const lines = [
    headers.join(','),
    ...allAuditRows.map((r) =>
      headers.map((h) => {
        const val = h === 'details' ? JSON.stringify(r[h] || {}) : (r[h] ?? '');
        return `"${String(val).replace(/"/g, '""')}"`;
      }).join(',')
    )
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ams-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['super_admin']);

  document.getElementById('auditSearchInput')?.addEventListener('input', applyFilters);
  document.getElementById('auditTableFilter')?.addEventListener('change', applyFilters);
  document.getElementById('btnRefreshAudit')?.addEventListener('click', loadAuditLogs);
  document.getElementById('btnExportAuditCsv')?.addEventListener('click', exportCsv);

  await loadAuditLogs();
});
