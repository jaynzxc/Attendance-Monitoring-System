/**
 * analytics.js - Academic Official Department & Cohort Analytics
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
  await requireRole(['acad_official', 'admin', 'super_admin']);
  const sb = getSupabase();
  if (!sb) return;

  const [{ data: sections }, { data: logs }] = await Promise.all([
    sb.from('sections').select('id, name, grade_level').order('name', { ascending: true }),
    sb.from('attendance_logs').select('section_id, status').limit(1000)
  ]);

  const secList = Array.isArray(sections) ? sections : [];
  const logList = Array.isArray(logs) ? logs : [];

  const stats = secList.map((s) => {
    const secLogs = logList.filter((l) => l.section_id === s.id);
    const present = secLogs.filter((l) => l.status === 'present' || l.status === 'excused').length;
    const late = secLogs.filter((l) => l.status === 'late').length;
    const total = secLogs.length;
    const rate = total > 0 ? Number(((present / total) * 100).toFixed(1)) : 0;
    return { ...s, total, present, late, rate };
  });

  const tbody = document.getElementById('deptAnalyticsBody');
  tbody.replaceChildren();
  if (!stats.length) {
    const tr = document.createElement('tr');
    const td = tdCell('No sections found.', 'text-center');
    td.colSpan = 6;
    tr.appendChild(td);
    tbody.appendChild(tr);
  } else {
    stats.forEach((row) => {
      const tr = document.createElement('tr');
      tr.appendChild(tdCell(row.name || '--', 'tabular-nums font-medium'));
      tr.appendChild(tdCell(row.grade_level || '--'));
      tr.appendChild(tdCell(String(row.total), 'tabular-nums'));
      tr.appendChild(tdCell(String(row.present), 'tabular-nums'));
      tr.appendChild(tdCell(String(row.late), 'tabular-nums'));
      tr.appendChild(tdCell(`${row.rate}%`, 'tabular-nums font-medium'));
      tbody.appendChild(tr);
    });
  }

  const ctx = document.getElementById('deptComparisonChart');
  if (ctx && typeof Chart !== 'undefined') {
    new Chart(ctx, {
      type: 'bar',
      data: {
        labels: stats.map((s) => s.name),
        datasets: [{
          label: 'Punctuality Rate (%)',
          data: stats.map((s) => s.rate),
          backgroundColor: '#2196F3',
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, max: 100 } }
      }
    });
  }
});
