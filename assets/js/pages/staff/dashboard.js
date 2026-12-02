/**
 * dashboard.js - Staff Front-Desk Overview Controller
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
  const s = (status || 'pending').toLowerCase();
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

async function loadStaffOverview() {
  const sb = getSupabase();
  if (!sb) return;

  const todayStr = new Date().toISOString().slice(0, 10);

  try {
    // 1. Today's scans & late count
    const { data: logs } = await sb
      .from('attendance_logs')
      .select('id, scanned_at, scan_method, status, users:student_id(first_name, last_name)')
      .gte('scanned_at', `${todayStr}T00:00:00`)
      .order('scanned_at', { ascending: false })
      .limit(100);

    if (Array.isArray(logs)) {
      document.getElementById('kpiTodayScans').textContent = String(logs.length);
      document.getElementById('kpiTodayLate').textContent = String(
        logs.filter((l) => l.status === 'late').length
      );

      const tbody = document.getElementById('staffRecentScansBody');
      tbody.replaceChildren();
      const recent = logs.slice(0, 6);
      if (!recent.length) {
        const tr = document.createElement('tr');
        const td = tdCell('No scans recorded today.', 'text-center');
        td.colSpan = 4;
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        recent.forEach((row) => {
          const tr = document.createElement('tr');
          const timeStr = row.scanned_at
            ? new Date(row.scanned_at).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' })
            : '--';
          const userName = row.users ? `${row.users.first_name} ${row.users.last_name}` : 'Unknown';
          tr.appendChild(tdCell(timeStr, 'tabular-nums'));
          tr.appendChild(tdCell(userName, 'font-medium'));
          tr.appendChild(tdCell((row.scan_method || 'rfid').toUpperCase()));
          const statusTd = document.createElement('td');
          statusTd.appendChild(statusBadge(row.status));
          tr.appendChild(statusTd);
          tbody.appendChild(tr);
        });
      }
    }

    // 2. Pending & recent excuse slips
    const { data: slips } = await sb
      .from('excuse_slips')
      .select('id, date_from, status, users:student_id(first_name, last_name)')
      .order('created_at', { ascending: false })
      .limit(20);

    if (Array.isArray(slips)) {
      document.getElementById('kpiPendingSlips').textContent = String(
        slips.filter((s) => s.status === 'pending').length
      );

      const slipsBody = document.getElementById('staffRecentSlipsBody');
      slipsBody.replaceChildren();
      const recentSlips = slips.slice(0, 6);
      if (!recentSlips.length) {
        const tr = document.createElement('tr');
        const td = tdCell('No excuse slips logged.', 'text-center');
        td.colSpan = 3;
        tr.appendChild(td);
        slipsBody.appendChild(tr);
      } else {
        recentSlips.forEach((s) => {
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

    // 3. Active students count
    const { count: studentCount } = await sb
      .from('users')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'student')
      .eq('status', 'active');

    document.getElementById('kpiActiveStudents').textContent = String(studentCount ?? 0);
  } catch (err) {
    console.error('[Staff Overview]', err);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['staff', 'admin', 'super_admin']);
  const dateEl = document.getElementById('pageheadDate');
  if (dateEl) {
    const today = new Date().toLocaleDateString('en-PH', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
    dateEl.textContent = `${today} · Bestlink College of the Philippines`;
  }
  await loadStaffOverview();
});
