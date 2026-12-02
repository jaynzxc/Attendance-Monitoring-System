/**
 * attendance-calendar.js - Monitoring Officer Holidays Reference
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { settingsApi } from '../../api/settingsApi.js';

function tdCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['monitoring', 'admin', 'super_admin']);
  const tbody = document.getElementById('monHolidaysBody');
  if (!tbody) return;

  const holidays = await settingsApi.getHolidays();
  tbody.replaceChildren();
  if (!holidays.length) {
    const tr = document.createElement('tr');
    const td = tdCell('No academic holidays scheduled.', 'text-center');
    td.colSpan = 2;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  holidays.forEach((h) => {
    const tr = document.createElement('tr');
    tr.appendChild(tdCell(h.holiday_date || '--', 'tabular-nums font-medium'));
    tr.appendChild(tdCell(h.title || h.description || h.name || 'Institutional Holiday'));
    tbody.appendChild(tr);
  });
});
