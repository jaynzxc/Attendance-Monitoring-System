/**
 * profile.js - Academic Official Profile Controller
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getCurrentUser } from '../../lib/auth.js';

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['acad_official', 'admin', 'super_admin']);
  const user = await getCurrentUser();
  if (!user) return;

  const fullName = `${user.first_name || ''} ${user.last_name || ''}`.trim() || 'Academic Official';
  const nameEl = document.getElementById('aoProfileFullName');
  const emailEl = document.getElementById('aoProfileEmail');
  const empEl = document.getElementById('aoProfileEmpNo');
  const statusEl = document.getElementById('aoProfileStatus');

  if (nameEl) nameEl.textContent = fullName;
  if (emailEl) emailEl.value = user.email || '';
  if (empEl) empEl.value = user.employee_number || 'AO-0001';
  if (statusEl) statusEl.value = (user.status || 'active').toUpperCase();
});
