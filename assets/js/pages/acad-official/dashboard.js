/**
 * dashboard.js - Academic Official Executive Overview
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

function renderChart(presentCount, lateCount, absentCount) {
  const ctx = document.getElementById('execBreakdownChart');
  if (!ctx || typeof Chart === 'undefined') return;
  new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['Present / Excused', 'Late / Tardy', 'Absent'],
      datasets: [{
        data: [presentCount, lateCount, absentCount],
        backgroundColor: ['#10B981', '#F59E0B', '#EF4444'],
        borderWidth: 0
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom' } }
    }
  });
}

async function loadExecutiveOverview() {
  const sb = getSupabase();
  if (!sb) return;

  try {
    const [{ data: logs }, { data: sections }] = await Promise.all([
      sb.from('attendance_logs').select('id, status, teacher_id, section_id').limit(1000),
      sb.from('sections').select('id, name, grade_level').order('name', { ascending: true })
    ]);

    const allLogs = Array.isArray(logs) ? logs : [];
    const allSections = Array.isArray(sections) ? sections : [];

    const presentOrExcused = allLogs.filter((l) => l.status === 'present' || l.status === 'excused').length;
    const lateCount = allLogs.filter((l) => l.status === 'late').length;
    const absentCount = allLogs.filter((l) => l.status === 'absent').length;
    const total = allLogs.length;
    const rate = total > 0 ? ((presentOrExcused / total) * 100).toFixed(1) : '0.0';

    document.getElementById('kpiExecRate').textContent = `${rate}%`;
    document.getElementById('kpiExecRateSub').textContent = `${presentOrExcused} of ${total} recorded events`;
    document.getElementById('kpiFacultyCount').textContent = String(allLogs.filter((l) => l.teacher_id).length);
    document.getElementById('kpiRiskCount').textContent = String(lateCount + absentCount);
    document.getElementById('kpiSectionsCount').textContent = String(allSections.length);

    renderChart(presentOrExcused, lateCount, absentCount);

    // Compute per-section flags
    const flagMap = new Map();
    allLogs.forEach((l) => {
      if (l.section_id && (l.status === 'late' || l.status === 'absent')) {
        flagMap.set(l.section_id, (flagMap.get(l.section_id) || 0) + 1);
      }
    });

    const ranked = allSections
      .map((s) => ({ ...s, flags: flagMap.get(s.id) || 0 }))
      .sort((a, b) => b.flags - a.flags)
      .slice(0, 5);

    const tbody = document.getElementById('execRiskBody');
    tbody.replaceChildren();
    if (!ranked.length) {
      const tr = document.createElement('tr');
      const td = tdCell('No section data available.', 'text-center');
      td.colSpan = 3;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    ranked.forEach((s) => {
      const tr = document.createElement('tr');
      tr.appendChild(tdCell(s.name || '--', 'tabular-nums font-medium'));
      tr.appendChild(tdCell(s.grade_level || '--'));
      const flagTd = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `badge ${s.flags > 0 ? 'badge-late' : 'badge-present'}`;
      badge.textContent = `${s.flags} flags`;
      flagTd.appendChild(badge);
      tr.appendChild(flagTd);
      tbody.appendChild(tr);
    });
  } catch (err) {
    console.error('[Acad Official Overview]', err);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['acad_official', 'admin', 'super_admin']);
  const dateEl = document.getElementById('pageheadDate');
  if (dateEl) {
    const today = new Date().toLocaleDateString('en-PH', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
    dateEl.textContent = `${today} · Office of Academic Affairs`;
  }
  await loadExecutiveOverview();
});
