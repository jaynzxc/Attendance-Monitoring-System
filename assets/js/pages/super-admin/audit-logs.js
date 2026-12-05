/**
 * audit-logs.js - Super Admin Audit Log Inspector
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';
import { showToast } from '../../components/toast.js';
import { renderNumberedPagination } from '../../components/pagination.js';

let allAuditRows = [];
let filteredAuditRows = [];
let currentPage = 0;
const pageSize = 15;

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

function renderAuditTable() {
  const tbody = document.getElementById('auditLogsBody');
  const countBadge = document.getElementById('auditCountBadge');
  if (countBadge) countBadge.textContent = `${filteredAuditRows.length} Events`;
  if (!tbody) return;
  tbody.replaceChildren();

  const totalPages = Math.max(1, Math.ceil(filteredAuditRows.length / pageSize));
  if (currentPage >= totalPages) currentPage = totalPages - 1;
  if (currentPage < 0) currentPage = 0;

  const start = currentPage * pageSize;
  const pageRows = filteredAuditRows.slice(start, start + pageSize);

  if (!pageRows.length) {
    const tr = document.createElement('tr');
    const td = createCell('No audit events match your filter.', 'text-center');
    td.colSpan = 5;
    td.style.padding = '24px';
    tr.appendChild(td);
    tbody.appendChild(tr);
  } else {
    pageRows.forEach((row) => {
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

  renderNumberedPagination({
    containerId: 'pageNumbersContainer',
    prevBtnId: 'prevPageBtn',
    nextBtnId: 'nextPageBtn',
    infoTextId: 'pageInfoText',
    totalRecords: filteredAuditRows.length,
    pageSize,
    currentPage,
    onPageChange: (newPage) => {
      currentPage = newPage;
      renderAuditTable();
    }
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

function applyFilters(resetPage = true) {
  if (resetPage) currentPage = 0;
  const query = (document.getElementById('auditSearchInput')?.value || '').trim().toLowerCase();
  const tableFilter = document.getElementById('auditTableFilter')?.value || '';

  filteredAuditRows = allAuditRows.filter((row) => {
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

  renderAuditTable();
}

async function loadAuditLogs(showFeedback = false) {
  const sb = getSupabase();
  if (!sb) {
    showToast('Database connection unavailable.', 'warning');
    return;
  }

  const refreshBtn = document.getElementById('btnRefreshAudit');
  if (refreshBtn) {
    refreshBtn.disabled = true;
    refreshBtn.textContent = 'Refreshing...';
  }

  try {
    const { data, error } = await sb
      .from('audit_log')
      .select('id, actor_id, action, table_name, details, created_at')
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      showToast(`Failed to load audit logs: ${error.message}`, 'danger');
      console.error('[Super Admin Audit]', error);
      return;
    }

    allAuditRows = data || [];
    populateTableFilter(allAuditRows);
    applyFilters(true);

    if (showFeedback) {
      showToast(`Loaded ${allAuditRows.length} audit event(s).`, 'info');
    }
  } finally {
    if (refreshBtn) {
      refreshBtn.disabled = false;
      refreshBtn.textContent = 'Refresh';
    }
  }
}

function exportCsv() {
  const rowsToExport = filteredAuditRows.length ? filteredAuditRows : allAuditRows;
  if (!rowsToExport.length) {
    showToast('No audit logs available to export.', 'warning');
    return;
  }
  const headers = ['created_at', 'actor_id', 'action', 'table_name', 'details'];
  const lines = [
    headers.join(','),
    ...rowsToExport.map((r) =>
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
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Exported ${rowsToExport.length} audit log(s) to CSV.`, 'success');
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['super_admin']);

  document.getElementById('auditSearchInput')?.addEventListener('input', () => applyFilters(true));
  document.getElementById('auditTableFilter')?.addEventListener('change', () => applyFilters(true));
  document.getElementById('btnRefreshAudit')?.addEventListener('click', () => loadAuditLogs(true));
  document.getElementById('btnExportAuditCsv')?.addEventListener('click', exportCsv);

  await loadAuditLogs(false);
});
