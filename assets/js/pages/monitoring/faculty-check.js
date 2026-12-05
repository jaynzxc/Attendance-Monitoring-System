/**
 * faculty-check.js - Monitoring Officer Faculty Presence Verification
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

async function loadFacultyCheck(showFeedback = false) {
  const sb = getSupabase();
  const tbody = document.getElementById('facultyCheckBody');
  if (!sb || !tbody) return;

  const btn = document.getElementById('btnRefreshFacCheck');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Refreshing...';
  }

  try {
    const todayStr = new Date().toISOString().slice(0, 10);
    const [{ data: assignments, error: assignErr }, { data: facLogs, error: logErr }] = await Promise.all([
      sb.from('teacher_sections').select('section_id, subject, sections:section_id(name), users:teacher_id(id, first_name, last_name)'),
      sb.from('attendance_logs').select('teacher_id, scanned_at, status').not('teacher_id', 'is', null).gte('scanned_at', `${todayStr}T00:00:00`)
    ]);

    if (assignErr) throw assignErr;
    if (logErr) throw logErr;

    tbody.replaceChildren();
    const list = Array.isArray(assignments) ? assignments : [];
    if (!list.length) {
      const tr = document.createElement('tr');
      const td = tdCell('No faculty section assignments found.', 'text-center');
      td.colSpan = 5;
      tr.appendChild(td);
      tbody.appendChild(tr);
      if (showFeedback) {
        showToast('Refreshed faculty presence check (0 assignments).', 'info');
      }
      return;
    }

    const logByTeacher = new Map();
    (facLogs || []).forEach((l) => {
      if (!logByTeacher.has(l.teacher_id)) logByTeacher.set(l.teacher_id, l);
    });

    list.forEach((a) => {
      const tr = document.createElement('tr');
      const secName = a.sections?.name || '--';
      const facName = a.users ? `${a.users.first_name} ${a.users.last_name}` : 'Unassigned';
      const log = a.users?.id ? logByTeacher.get(a.users.id) : null;
      const timeIn = log?.scanned_at
        ? new Date(log.scanned_at).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' })
        : 'No Time-In';

      tr.appendChild(tdCell(secName, 'tabular-nums font-medium'));
      tr.appendChild(tdCell(a.subject || 'Assigned Class'));
      tr.appendChild(tdCell(facName));
      tr.appendChild(tdCell(timeIn, 'tabular-nums'));

      const stTd = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `badge ${log ? 'badge-present' : 'badge-absent'}`;
      badge.textContent = log ? 'Checked In' : 'Missing Time-In';
      stTd.appendChild(badge);
      tr.appendChild(stTd);

      tbody.appendChild(tr);
    });

    if (showFeedback) {
      showToast(`Refreshed ${list.length} faculty assignment${list.length === 1 ? '' : 's'}.`, 'success');
    }
  } catch (err) {
    console.error('[faculty-check] Failed to load faculty check:', err);
    if (showFeedback) {
      showToast('Failed to refresh faculty presence check.', 'error');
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
  document.getElementById('btnRefreshFacCheck')?.addEventListener('click', () => loadFacultyCheck(true));
  await loadFacultyCheck(false);
});
