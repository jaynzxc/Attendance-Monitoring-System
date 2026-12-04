/**
 * attendance-calendar.js - Staff Read-Only Monthly Holidays Calendar
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { settingsApi } from '../../api/settingsApi.js';

let currentYear = new Date().getFullYear();
let currentMonth = new Date().getMonth();
let holidaysByDate = new Map();

function formatIsoDate(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function renderCalendar() {
  const grid = document.getElementById('staffCalendarGrid');
  const titleEl = document.getElementById('calendarTitle');
  if (!grid || !titleEl) return;

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  titleEl.textContent = `${monthNames[currentMonth]} ${currentYear}`;

  // Keep the 7 weekday header cells and replace day cells
  while (grid.children.length > 7) {
    grid.removeChild(grid.lastChild);
  }

  const firstDay = new Date(currentYear, currentMonth, 1).getDay();
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(currentYear, currentMonth, 0).getDate();
  const todayStr = new Date().toISOString().slice(0, 10);

  // Previous month trailing days
  for (let i = firstDay - 1; i >= 0; i--) {
    const cell = document.createElement('div');
    cell.className = 'calendar-day-cell other-month';
    const num = document.createElement('span');
    num.className = 'calendar-day-number tabular-nums';
    num.textContent = String(daysInPrevMonth - i);
    cell.appendChild(num);
    grid.appendChild(cell);
  }

  // Current month days
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = formatIsoDate(currentYear, currentMonth, day);
    const dayOfWeek = new Date(currentYear, currentMonth, day).getDay();
    const cell = document.createElement('div');
    cell.className = 'calendar-day-cell';
    if (dayOfWeek === 0) cell.classList.add('sunday-no-class');
    if (iso === todayStr) cell.classList.add('today');

    const num = document.createElement('span');
    num.className = 'calendar-day-number tabular-nums';
    num.textContent = String(day);
    cell.appendChild(num);

    const holidayList = holidaysByDate.get(iso) || [];
    holidayList.forEach((h) => {
      const pill = document.createElement('div');
      pill.className = 'event-badge badge-holiday';
      pill.textContent = h.title || h.description || h.name || 'Institutional Holiday';
      cell.appendChild(pill);
    });

    grid.appendChild(cell);
  }

  // Next month leading days to fill 7-column grid
  const totalCells = firstDay + daysInMonth;
  const remaining = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
  for (let d = 1; d <= remaining; d++) {
    const cell = document.createElement('div');
    cell.className = 'calendar-day-cell other-month';
    const num = document.createElement('span');
    num.className = 'calendar-day-number tabular-nums';
    num.textContent = String(d);
    cell.appendChild(num);
    grid.appendChild(cell);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['staff', 'admin', 'super_admin']);

  const holidays = await settingsApi.getHolidays();
  holidaysByDate = new Map();
  (holidays || []).forEach((h) => {
    if (!h.holiday_date) return;
    const list = holidaysByDate.get(h.holiday_date) || [];
    list.push(h);
    holidaysByDate.set(h.holiday_date, list);
  });

  document.getElementById('btnPrevMonth')?.addEventListener('click', () => {
    currentMonth -= 1;
    if (currentMonth < 0) { currentMonth = 11; currentYear -= 1; }
    renderCalendar();
  });

  document.getElementById('btnNextMonth')?.addEventListener('click', () => {
    currentMonth += 1;
    if (currentMonth > 11) { currentMonth = 0; currentYear += 1; }
    renderCalendar();
  });

  document.getElementById('btnToday')?.addEventListener('click', () => {
    const now = new Date();
    currentYear = now.getFullYear();
    currentMonth = now.getMonth();
    renderCalendar();
  });

  renderCalendar();
});
