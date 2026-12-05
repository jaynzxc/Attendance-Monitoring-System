/**
 * scan-feed.js - Monitoring Officer Live Scan Feed
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';
import { showToast } from '../../components/toast.js';

function tdCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

async function loadScanFeed(showFeedback = false) {
  const sb = getSupabase();
  const tbody = document.getElementById('monScanFeedBody');
  if (!sb || !tbody) return;

  const btn = document.getElementById('btnRefreshFeed');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Refreshing...';
  }

  try {
    const { data, error } = await sb
      .from('attendance_logs')
      .select('id, scanned_at, scan_method, status, student:student_id(first_name, last_name), teacher:teacher_id(first_name, last_name)')
      .order('scanned_at', { ascending: false })
      .limit(50);

    if (error) throw error;

    tbody.replaceChildren();
    if (!Array.isArray(data) || !data.length) {
      const tr = document.createElement('tr');
      const td = tdCell('No recent scans found.', 'text-center');
      td.colSpan = 4;
      tr.appendChild(td);
      tbody.appendChild(tr);
      if (showFeedback) {
        showToast('Refreshed scan feed (0 recent scans).', 'info');
      }
      return;
    }

    data.forEach((r) => {
      const tr = document.createElement('tr');
      const ts = r.scanned_at
        ? new Date(r.scanned_at).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' })
        : '--';
      const person = r.student || r.teacher;
      const name = person ? `${person.first_name} ${person.last_name}` : 'Unknown';

      tr.appendChild(tdCell(ts, 'tabular-nums'));
      tr.appendChild(tdCell(name, 'font-medium'));
      tr.appendChild(tdCell((r.scan_method || 'rfid').toUpperCase()));

      const stTd = document.createElement('td');
      const badge = document.createElement('span');
      const st = (r.status || 'present').toLowerCase();
      badge.className = `badge badge-${st}`;
      badge.textContent = st.charAt(0).toUpperCase() + st.slice(1);
      stTd.appendChild(badge);
      tr.appendChild(stTd);

      tbody.appendChild(tr);
    });

    if (showFeedback) {
      showToast(`Refreshed ${data.length} recent scan${data.length === 1 ? '' : 's'}.`, 'success');
    }
  } catch (err) {
    console.error('[scan-feed] Failed to load scan feed:', err);
    if (showFeedback) {
      showToast('Failed to refresh live scan feed.', 'error');
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Refresh';
    }
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['monitoring', 'admin', 'super_admin']);
  document.getElementById('btnRefreshFeed')?.addEventListener('click', () => loadScanFeed(true));
  await loadScanFeed(false);
});
