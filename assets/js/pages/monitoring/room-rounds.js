/**
 * room-rounds.js - Monitoring Officer Room & Section Comparison
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';
import { showToast } from '../../components/toast.js';

let cachedRooms = [];

function tdCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

function renderRooms(rows) {
  const tbody = document.getElementById('roomRoundsBody');
  if (!tbody) return;
  tbody.replaceChildren();

  if (!rows.length) {
    const tr = document.createElement('tr');
    const td = tdCell('No matching rooms found.', 'text-center');
    td.colSpan = 6;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  rows.forEach((r) => {
    const tr = document.createElement('tr');
    tr.appendChild(tdCell(r.name, 'tabular-nums font-medium'));
    tr.appendChild(tdCell(r.grade_level || '--'));
    tr.appendChild(tdCell(r.faculty));
    tr.appendChild(tdCell(String(r.enrolled), 'tabular-nums'));
    tr.appendChild(tdCell(String(r.scanned), 'tabular-nums font-medium'));

    const actTd = document.createElement('td');
    const a = document.createElement('a');
    a.href = `headcount.html?section_id=${encodeURIComponent(r.id)}`;
    a.className = 'btn-secondary';
    a.style.cssText = 'text-decoration:none; font-size:12px; padding:4px 10px;';
    a.textContent = 'Verify';
    actTd.appendChild(a);
    tr.appendChild(actTd);

    tbody.appendChild(tr);
  });
}

function filterRooms() {
  const q = (document.getElementById('roomSearchInput')?.value || '').trim().toLowerCase();
  if (!q) return renderRooms(cachedRooms);
  renderRooms(cachedRooms.filter((r) => `${r.name} ${r.grade_level} ${r.faculty}`.toLowerCase().includes(q)));
}

async function loadRooms(showFeedback = false) {
  const sb = getSupabase();
  if (!sb) return;
  const btn = document.getElementById('btnRefreshRooms');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Refreshing...';
  }
  try {
    const todayStr = new Date().toISOString().slice(0, 10);

    const [{ data: sections, error: secErr }, { data: ss }, { data: ts }, { data: logs }] = await Promise.all([
      sb.from('sections').select('id, name, grade_level').order('name', { ascending: true }),
      sb.from('student_sections').select('section_id'),
      sb.from('teacher_sections').select('section_id, users:teacher_id(first_name, last_name)'),
      sb.from('attendance_logs').select('section_id, student_id').gte('scanned_at', `${todayStr}T00:00:00`)
    ]);

    if (secErr) throw secErr;

    const secList = Array.isArray(sections) ? sections : [];
    const ssList = Array.isArray(ss) ? ss : [];
    const tsList = Array.isArray(ts) ? ts : [];
    const logList = Array.isArray(logs) ? logs : [];

    cachedRooms = secList.map((s) => {
      const t = tsList.find((x) => x.section_id === s.id);
      return {
        id: s.id,
        name: s.name || '--',
        grade_level: s.grade_level || '--',
        faculty: t?.users ? `${t.users.first_name} ${t.users.last_name}` : 'Unassigned',
        enrolled: ssList.filter((x) => x.section_id === s.id).length,
        scanned: logList.filter((x) => x.section_id === s.id && x.student_id).length
      };
    });
    filterRooms();
    if (showFeedback) {
      showToast(`Refreshed ${cachedRooms.length} room section${cachedRooms.length === 1 ? '' : 's'}.`, 'success');
    }
  } catch (err) {
    console.error('[room-rounds] Failed to load rooms:', err);
    if (showFeedback) {
      showToast('Failed to refresh room sections.', 'error');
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
  document.getElementById('roomSearchInput')?.addEventListener('input', filterRooms);
  document.getElementById('btnRefreshRooms')?.addEventListener('click', () => loadRooms(true));
  await loadRooms(false);
});
