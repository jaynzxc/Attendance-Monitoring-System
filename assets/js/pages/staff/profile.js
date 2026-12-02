/**
 * profile.js - Staff Account Profile Controller
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getCurrentUser } from '../../lib/auth.js';

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['staff', 'admin', 'super_admin']);
  const user = await getCurrentUser();
  if (!user) return;

  const fullName = `${user.first_name || ''} ${user.last_name || ''}`.trim() || 'Office Staff';
  const nameEl = document.getElementById('staffProfileFullName');
  const emailEl = document.getElementById('staffProfileEmail');
  const empEl = document.getElementById('staffProfileEmpNo');
  const statusEl = document.getElementById('staffProfileStatus');

  if (nameEl) nameEl.textContent = fullName;
  if (emailEl) emailEl.value = user.email || '';
  if (empEl) empEl.value = user.employee_number || 'STF-0001';
  if (statusEl) statusEl.value = (user.status || 'active').toUpperCase();
});
