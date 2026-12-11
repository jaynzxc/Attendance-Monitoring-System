/**
 * dashboard.js - Super Admin (MIS) Overview Controller
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';
import { attendanceApi } from '../../api/attendanceApi.js';
import { renderTrendChart, renderRadialAttendanceChart } from '../../components/charts.js';

let cachedSaCounts = { present: 0, late: 0, absent: 0, excused: 0 };
let cachedSaTrend = null;

function createCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

function formatDateTime(iso) {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Invalid';
  return d.toLocaleString('en-PH', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

async function loadSuperAdminOverview() {
  const sb = getSupabase();
  if (!sb) return;

  try {
    // 1. Users summary
    const { data: usersData, error: usersErr } = await sb
      .from('users')
      .select('role, status');

    if (!usersErr && Array.isArray(usersData)) {
      const total = usersData.length;
      const active = usersData.filter((u) => u.status === 'active').length;
      const admins = usersData.filter((u) => u.role === 'admin' || u.role === 'super_admin').length;
      const teachers = usersData.filter((u) => u.role === 'teacher' || u.role === 'faculty').length;
      const students = usersData.filter((u) => u.role === 'student').length;

      document.getElementById('kpiTotalUsers').textContent = String(total);
      document.getElementById('kpiUsersSub').textContent = `${active} active · ${admins} admin, ${teachers} faculty, ${students} students`;
    }

    // 2. Scan devices telemetry
    const { data: devices, error: devErr } = await sb
      .from('scan_devices')
      .select('device_code, location, status, last_heartbeat')
      .order('last_heartbeat', { ascending: false, nullsFirst: false })
      .limit(6);

    const devicesBody = document.getElementById('saDevicesBody');
    if (!devErr && Array.isArray(devices)) {
      const online = devices.filter((d) => {
        if (d.status !== 'active' || !d.last_heartbeat) return false;
        return (Date.now() - new Date(d.last_heartbeat).getTime()) / 60000 <= 3;
      }).length;

      document.getElementById('kpiActiveDevices').textContent = `${online}/${devices.length}`;
      document.getElementById('kpiDevicesSub').textContent = `${online} online within 3m heartbeat`;

      devicesBody.replaceChildren();
      if (devices.length === 0) {
        const tr = document.createElement('tr');
        const td = createCell('No scanner devices registered.', 'text-center');
        td.colSpan = 4;
        tr.appendChild(td);
        devicesBody.appendChild(tr);
      } else {
        devices.forEach((dev) => {
          const tr = document.createElement('tr');
          tr.appendChild(createCell(dev.device_code || '--', 'tabular-nums font-medium'));
          tr.appendChild(createCell(dev.location || 'Unassigned'));

          const statusTd = document.createElement('td');
          const badge = document.createElement('span');
          const isActive = dev.status === 'active';
          badge.className = `badge ${isActive ? 'badge-present' : 'badge-absent'}`;
          badge.textContent = isActive ? 'Active' : 'Offline';
          statusTd.appendChild(badge);
          tr.appendChild(statusTd);

          tr.appendChild(createCell(formatDateTime(dev.last_heartbeat), 'tabular-nums'));
          devicesBody.appendChild(tr);
        });
      }
    }

    // 3. Audit log recent entries
    const { data: audits, count: auditCount, error: auditErr } = await sb
      .from('audit_log')
      .select('created_at, action, table_name', { count: 'exact' })
      .order('created_at', { ascending: false })
      .limit(6);

    const auditBody = document.getElementById('saAuditBody');
    if (!auditErr && Array.isArray(audits)) {
      document.getElementById('kpiAuditCount').textContent = String(auditCount ?? audits.length);
      auditBody.replaceChildren();

      if (audits.length === 0) {
        const tr = document.createElement('tr');
        const td = createCell('No audit events recorded yet.', 'text-center');
        td.colSpan = 3;
        tr.appendChild(td);
        auditBody.appendChild(tr);
      } else {
        audits.forEach((row) => {
          const tr = document.createElement('tr');
          tr.appendChild(createCell(formatDateTime(row.created_at), 'tabular-nums'));
          tr.appendChild(createCell(row.action || '--', 'font-medium'));
          tr.appendChild(createCell(row.table_name || '--'));
          auditBody.appendChild(tr);
        });
      }
    }

    // 4. Alerts log count
    const { count: alertsCount, error: alertsErr } = await sb
      .from('alerts_log')
      .select('id', { count: 'exact', head: true });

    if (!alertsErr) {
      document.getElementById('kpiAlertsCount').textContent = String(alertsCount ?? 0);
      document.getElementById('kpiAlertsSub').textContent = 'Total logged SMS & email alerts';
    }

    // 5. Attendance Analytics & Charts (Live Data)
    const kpis = await attendanceApi.getDailyKpis();
    const present = Number(kpis?.present_today) || 0;
    const late = Number(kpis?.late_today) || 0;
    const absent = Number(kpis?.absent_today) || 0;
    const excused = Number(kpis?.excused_today) || 0;
    const totalEnrolled = Number(kpis?.total_enrolled) || 0;
    const totalLogged = present + late + absent + excused;
    const rate = Number(kpis?.attendance_rate) || 0;

    cachedSaCounts = { present, late, absent, excused };

    const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setEl('saTotalEnrolled', totalEnrolled.toLocaleString());
    setEl('sa-donut-present', present.toLocaleString());
    setEl('sa-donut-late', late.toLocaleString());
    setEl('sa-donut-absent', absent.toLocaleString());
    setEl('sa-donut-excused', excused.toLocaleString());
    setEl('saTotalLogged', totalLogged.toLocaleString());
    setEl('saAttendanceRatePct', `${rate.toFixed(1)}%`);

    renderRadialAttendanceChart('saStatusDonutChart', cachedSaCounts);

    const trend = await attendanceApi.get5WeekTrend();
    cachedSaTrend = trend;
    if (trend && Array.isArray(trend.rates) && trend.rates.length > 0) {
      const latestRate = trend.rates[trend.rates.length - 1];
      setEl('saTrendCurrentAvg', `${Number(latestRate || 0).toFixed(1)}%`);
    } else {
      setEl('saTrendCurrentAvg', `${rate.toFixed(1)}%`);
    }
    renderTrendChart('saTrendChart', cachedSaTrend);
  } catch (err) {
    console.error('[Super Admin Overview] Failed to load metrics:', err);
  }
}

window.addEventListener('theme-changed', () => {
  renderRadialAttendanceChart('saStatusDonutChart', cachedSaCounts);
  if (cachedSaTrend) renderTrendChart('saTrendChart', cachedSaTrend);
});

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['super_admin']);
  const dateEl = document.getElementById('pageheadDate');
  if (dateEl) {
    const today = new Date().toLocaleDateString('en-PH', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
    dateEl.textContent = `${today} · Bestlink College of the Philippines`;
  }
  await loadSuperAdminOverview();
});
