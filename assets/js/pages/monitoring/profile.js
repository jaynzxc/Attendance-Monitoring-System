/**
 * profile.js - Monitoring Officer Profile Controller
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getCurrentUser } from '../../lib/auth.js';

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['monitoring', 'admin', 'super_admin']);
  const user = await getCurrentUser();
  if (!user) return;

  const fullName = `${user.first_name || ''} ${user.last_name || ''}`.trim() || 'Monitoring Officer';
  const nameEl = document.getElementById('moProfileFullName');
  const emailEl = document.getElementById('moProfileEmail');
  const empEl = document.getElementById('moProfileEmpNo');
  const statusEl = document.getElementById('moProfileStatus');

  if (nameEl) nameEl.textContent = fullName;
  if (emailEl) emailEl.value = user.email || '';
  if (empEl) empEl.value = user.employee_number || 'MO-0001';
  if (statusEl) statusEl.value = (user.status || 'active').toUpperCase();
});
