/**
 * sections.js - Staff Read-Only Sections & Rooms Reference
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';

let cachedSections = [];

function tdCell(text, className = '') {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  return td;
}

function renderSections(rows) {
  const tbody = document.getElementById('staffSectionsBody');
  if (!tbody) return;
  tbody.replaceChildren();

  if (!rows.length) {
    const tr = document.createElement('tr');
    const td = tdCell('No sections found.', 'text-center');
    td.colSpan = 3;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  rows.forEach((s) => {
    const tr = document.createElement('tr');
    tr.appendChild(tdCell(s.name || '--', 'tabular-nums font-medium'));
    tr.appendChild(tdCell(s.grade_level || '--'));
    tr.appendChild(tdCell(s.school_year || '--', 'tabular-nums'));
    tbody.appendChild(tr);
  });
}

function filterSections() {
  const q = (document.getElementById('sectionSearchInput')?.value || '').trim().toLowerCase();
  if (!q) return renderSections(cachedSections);
  renderSections(
    cachedSections.filter((s) =>
      `${s.name || ''} ${s.grade_level || ''} ${s.school_year || ''}`.toLowerCase().includes(q)
    )
  );
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['staff', 'admin', 'super_admin']);
  document.getElementById('sectionSearchInput')?.addEventListener('input', filterSections);

  const sb = getSupabase();
  if (!sb) return;
  const { data, error } = await sb
    .from('sections')
    .select('id, name, grade_level, school_year')
    .order('name', { ascending: true });

  if (!error && Array.isArray(data)) {
    cachedSections = data;
    renderSections(cachedSections);
  } else {
    renderSections([]);
  }
});
