/**
 * dashboard.js - Monitoring Officer Rounds Overview
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';

function createRoomCard(sec, enrolledCount, scannedCount, facultyName) {
  const card = document.createElement('div');
  card.className = 'room-card';

  const top = document.createElement('div');
  top.style.cssText = 'display:flex; justify-content:space-between; align-items:center;';
  const title = document.createElement('strong');
  title.className = 'tabular-nums';
  title.style.fontSize = '15px';
  title.textContent = `Section ${sec.name}`;
  const badge = document.createElement('span');
  badge.className = 'badge badge-present';
  badge.textContent = sec.grade_level || 'Active';
  top.append(title, badge);

  const meta = document.createElement('div');
  meta.style.cssText = 'font-size:12.5px; color:var(--text-2);';
  meta.textContent = `Faculty: ${facultyName} · Scanned: ${scannedCount} / ${enrolledCount}`;

  const link = document.createElement('a');
  link.href = `headcount.html?section_id=${encodeURIComponent(sec.id)}`;
  link.className = 'btn-secondary';
  link.style.cssText = 'text-decoration:none; text-align:center; font-size:12px; padding:8px 12px;';
  link.textContent = 'Inspect Room';

  card.append(top, meta, link);
  return card;
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['monitoring', 'admin', 'super_admin']);
  const dateEl = document.getElementById('pageheadDate');
  if (dateEl) {
    const today = new Date().toLocaleDateString('en-PH', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
    dateEl.textContent = `${today} · Mobile & Tablet Room Inspection`;
  }

  const sb = getSupabase();
  if (!sb) return;
  const todayStr = new Date().toISOString().slice(0, 10);

  const [
    { data: sections },
    { data: todayLogs },
    { data: studentSecs },
    { data: teacherSecs },
    { count: inspCount }
  ] = await Promise.all([
    sb.from('sections').select('id, name, grade_level').order('name', { ascending: true }),
    sb.from('attendance_logs').select('id, section_id, student_id, teacher_id').gte('scanned_at', `${todayStr}T00:00:00`),
    sb.from('student_sections').select('section_id'),
    sb.from('teacher_sections').select('section_id, users:teacher_id(first_name, last_name)'),
    sb.from('room_inspections').select('id', { count: 'exact', head: true })
  ]);

  const secList = Array.isArray(sections) ? sections : [];
  const logsList = Array.isArray(todayLogs) ? todayLogs : [];
  const ssList = Array.isArray(studentSecs) ? studentSecs : [];
  const tsList = Array.isArray(teacherSecs) ? teacherSecs : [];

  document.getElementById('kpiMonSections').textContent = String(secList.length);
  document.getElementById('kpiMonScans').textContent = String(logsList.filter((l) => l.student_id).length);
  document.getElementById('kpiMonFaculty').textContent = String(new Set(logsList.filter((l) => l.teacher_id).map((l) => l.teacher_id)).size);
  document.getElementById('kpiMonInspections').textContent = String(inspCount ?? 0);

  const grid = document.getElementById('monRoomCards');
  grid.replaceChildren();
  if (!secList.length) {
    const empty = document.createElement('div');
    empty.style.cssText = 'padding:16px; color:var(--text-3);';
    empty.textContent = 'No sections scheduled.';
    grid.appendChild(empty);
    return;
  }

  secList.forEach((sec) => {
    const enrolled = ssList.filter((s) => s.section_id === sec.id).length;
    const scanned = logsList.filter((l) => l.section_id === sec.id && l.student_id).length;
    const ts = tsList.find((t) => t.section_id === sec.id);
    const facName = ts?.users ? `${ts.users.first_name} ${ts.users.last_name}` : 'Unassigned';
    grid.appendChild(createRoomCard(sec, enrolled, scanned, facName));
  });
});
