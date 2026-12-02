/**
 * reports.js - Academic Official CHED & Accreditation Compliance Reports
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';
import { toast } from '../../components/toast.js';

let complianceRows = [];

function tdCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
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

  document.getElementById('btnExportComplianceCsv')?.addEventListener('click', () => {
    if (!complianceRows.length) {
      toast.warning('No compliance data to export.');
      return;
    }
    const headers = ['Section', 'Year_Level', 'School_Year', 'Total_Records', 'Compliance_Rate', 'Generated_At'];
    const generatedAt = new Date().toISOString();
    const lines = [
      headers.join(','),
      ...complianceRows.map((r) =>
        [r.section, r.grade_level, r.school_year, r.total, r.rate, generatedAt]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',')
      )
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bcp-ched-compliance-${generatedAt.slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });
});
