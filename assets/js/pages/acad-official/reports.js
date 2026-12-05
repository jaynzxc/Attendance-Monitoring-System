/**
 * reports.js - Academic Official CHED & Accreditation Compliance Reports
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';
import { showToast } from '../../components/toast.js';

let complianceRows = [];

function tdCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function exportCsv(generatedAt) {
  const headers = ['Section', 'Year_Level', 'School_Year', 'Total_Records', 'Compliance_Rate', 'Generated_At'];
  const lines = [
    headers.join(','),
    ...complianceRows.map((r) =>
      [r.section, r.grade_level, r.school_year, r.total, r.rate, generatedAt]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    )
  ];
  downloadBlob(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }), `bcp-ched-compliance-${generatedAt.slice(0, 10)}.csv`);
  showToast(`Exported ${complianceRows.length} compliance row(s) as CSV.`, 'success');
}

function exportExcel(generatedAt) {
  const rowsHtml = complianceRows.map((r) =>
    `<tr><td>${r.section}</td><td>${r.grade_level}</td><td>${r.school_year}</td><td>${r.total}</td><td>${r.rate}</td></tr>`
  ).join('');
  const html = `<html><head><meta charset="utf-8"></head><body>
    <h3>Bestlink College of the Philippines — CHED Compliance Report</h3>
    <p>Generated: ${generatedAt}</p>
    <table border="1">
      <tr><th>Section</th><th>Year Level</th><th>School Year</th><th>Total Records</th><th>Compliance Rate</th></tr>
      ${rowsHtml}
    </table>
  </body></html>`;
  downloadBlob(new Blob([html], { type: 'application/vnd.ms-excel' }), `bcp-ched-compliance-${generatedAt.slice(0, 10)}.xls`);
  showToast(`Exported ${complianceRows.length} compliance row(s) as Excel.`, 'success');
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['acad_official', 'admin', 'super_admin']);
  const sb = getSupabase();
  const tbody = document.getElementById('complianceReportsBody');
  if (!sb || !tbody) return;

  const [{ data: sections }, { data: logs }] = await Promise.all([
    sb.from('sections').select('id, name, grade_level, school_year').order('name', { ascending: true }),
    sb.from('attendance_logs').select('section_id, status').limit(1000)
  ]);

  const secList = Array.isArray(sections) ? sections : [];
  const logList = Array.isArray(logs) ? logs : [];

  complianceRows = secList.map((s) => {
    const secLogs = logList.filter((l) => l.section_id === s.id);
    const compliant = secLogs.filter((l) => l.status === 'present' || l.status === 'excused').length;
    const total = secLogs.length;
    const rate = total > 0 ? `${((compliant / total) * 100).toFixed(1)}%` : '0.0%';
    return {
      section: s.name || '--',
      grade_level: s.grade_level || '--',
      school_year: s.school_year || '--',
      total,
      rate
    };
  });

  tbody.replaceChildren();
  if (!complianceRows.length) {
    const tr = document.createElement('tr');
    const td = tdCell('No section compliance records available.', 'text-center');
    td.colSpan = 5;
    tr.appendChild(td);
    tbody.appendChild(tr);
  } else {
    complianceRows.forEach((r) => {
      const tr = document.createElement('tr');
      tr.appendChild(tdCell(r.section, 'tabular-nums font-medium'));
      tr.appendChild(tdCell(r.grade_level));
      tr.appendChild(tdCell(r.school_year, 'tabular-nums'));
      tr.appendChild(tdCell(String(r.total), 'tabular-nums'));
      tr.appendChild(tdCell(r.rate, 'tabular-nums font-medium'));
      tbody.appendChild(tr);
    });
  }

  document.getElementById('btnExportCompliance')?.addEventListener('click', () => {
    if (!complianceRows.length) {
      showToast('No compliance data to export.', 'warning');
      return;
    }
    const fmt = document.getElementById('complianceExportFormat')?.value || 'csv';
    const generatedAt = new Date().toISOString();
    if (fmt === 'excel') {
      exportExcel(generatedAt);
    } else if (fmt === 'pdf') {
      window.print();
    } else {
      exportCsv(generatedAt);
    }
  });
});
