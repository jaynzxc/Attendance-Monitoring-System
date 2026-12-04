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

function statusBadge(status) {
  const span = document.createElement('span');
  const s = (status || 'present').toLowerCase();
  const map = {
    present: 'badge-present',
    approved: 'badge-present',
    late: 'badge-late',
    pending: 'badge-late',
    absent: 'badge-absent',
    rejected: 'badge-absent',
    excused: 'badge-excused'
  };
  span.className = `badge ${map[s] || ''}`;
  span.textContent = s.charAt(0).toUpperCase() + s.slice(1);
  return span;
}

function renderSectionBarChart(sections, logs) {
  const ctx = document.getElementById('execBreakdownChart');
  if (!ctx || typeof Chart === 'undefined') return;

  const labels = sections.map((s) => s.name);
  const rates = sections.map((s) => {
    const secLogs = logs.filter((l) => l.section_id === s.id);
    if (!secLogs.length) return 0;
    const ok = secLogs.filter((l) => l.status === 'present' || l.status === 'excused').length;
    return Number(((ok / secLogs.length) * 100).toFixed(1));
  });

  new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Attendance Rate (%)',
        data: rates,
        backgroundColor: '#2196F3',
        borderRadius: 6,
        maxBarThickness: 42
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, max: 100, ticks: { callback: (v) => `${v}%` } },
        x: { grid: { display: false } }
      }
    }
  });
}

async function loadExecutiveOverview() {
  const sb = getSupabase();
  if (!sb) return;

  try {
    const [{ data: logs }, { data: sections }, { data: slips }] = await Promise.all([
      sb.from('attendance_logs')
        .select('id, status, teacher_id, section_id, scanned_at, event_type, teacher:teacher_id(first_name, last_name)')
        .order('scanned_at', { ascending: false })
        .limit(1000),
      sb.from('sections').select('id, name, grade_level').order('name', { ascending: true }),
      sb.from('excuse_slips')
        .select('id, date_from, status, users:student_id(first_name, last_name)')
        .order('created_at', { ascending: false })
        .limit(6)
    ]);

    const allLogs = Array.isArray(logs) ? logs : [];
    const allSections = Array.isArray(sections) ? sections : [];
    const allSlips = Array.isArray(slips) ? slips : [];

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

    renderSectionBarChart(allSections, allLogs);

    // 1. Section Risk Watchlist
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
    } else {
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
    }

    // 2. Recent Faculty Duty Compliance
    const facBody = document.getElementById('execFacultyBody');
    if (facBody) {
      facBody.replaceChildren();
      const facLogs = allLogs.filter((l) => l.teacher_id).slice(0, 5);
      if (!facLogs.length) {
        const tr = document.createElement('tr');
        const td = tdCell('No faculty duty logs recorded.', 'text-center');
        td.colSpan = 4;
        tr.appendChild(td);
        facBody.appendChild(tr);
      } else {
        facLogs.forEach((l) => {
          const tr = document.createElement('tr');
          const ts = l.scanned_at
            ? new Date(l.scanned_at).toLocaleString('en-PH', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
            : '--';
          const name = l.teacher ? `${l.teacher.first_name} ${l.teacher.last_name}` : 'Faculty';
          tr.appendChild(tdCell(ts, 'tabular-nums'));
          tr.appendChild(tdCell(name, 'font-medium'));
          tr.appendChild(tdCell((l.event_type || 'time_in').replace('_', ' ').toUpperCase()));
          const stTd = document.createElement('td');
          stTd.appendChild(statusBadge(l.status));
          tr.appendChild(stTd);
          facBody.appendChild(tr);
        });
      }
    }

    // 3. Recent Excuse Slip Escalations
    const slipsBody = document.getElementById('execSlipsBody');
    if (slipsBody) {
      slipsBody.replaceChildren();
      if (!allSlips.length) {
        const tr = document.createElement('tr');
        const td = tdCell('No excuse slips found.', 'text-center');
        td.colSpan = 3;
        tr.appendChild(td);
        slipsBody.appendChild(tr);
      } else {
        allSlips.forEach((s) => {
          const tr = document.createElement('tr');
          const name = s.users ? `${s.users.first_name} ${s.users.last_name}` : 'Student';
          tr.appendChild(tdCell(s.date_from || '--', 'tabular-nums'));
          tr.appendChild(tdCell(name, 'font-medium'));
          const stTd = document.createElement('td');
          stTd.appendChild(statusBadge(s.status));
          tr.appendChild(stTd);
          slipsBody.appendChild(tr);
        });
      }
    }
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
