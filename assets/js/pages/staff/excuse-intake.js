/**
 * excuse-intake.js - Staff Physical Excuse Slip Intake Workbench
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

async function loadStudentsDropdown(sb) {
  const select = document.getElementById('intakeStudentSelect');
  if (!select) return;

  const { data } = await sb
    .from('users')
    .select('id, first_name, last_name, student_number')
    .eq('role', 'student')
    .eq('status', 'active')
    .order('last_name', { ascending: true });

  if (Array.isArray(data)) {
    data.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = `${s.last_name}, ${s.first_name} (${s.student_number || 'No ID'})`;
      select.appendChild(opt);
    });
  }
}

async function loadIntakeQueue(sb) {
  const tbody = document.getElementById('intakeQueueBody');
  if (!tbody) return;

  const { data, error } = await sb
    .from('excuse_slips')
    .select('id, date_from, reason, status, users:student_id(first_name, last_name)')
    .order('created_at', { ascending: false })
    .limit(25);

  if (error || !Array.isArray(data)) return;
  tbody.replaceChildren();

  if (!data.length) {
    const tr = document.createElement('tr');
    const td = tdCell('No excuse slips logged yet.', 'text-center');
    td.colSpan = 4;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  data.forEach((s) => {
    const tr = document.createElement('tr');
    const name = s.users ? `${s.users.first_name} ${s.users.last_name}` : 'Student';
    tr.appendChild(tdCell(s.date_from || '--', 'tabular-nums'));
    tr.appendChild(tdCell(name, 'font-medium'));
    tr.appendChild(tdCell(s.reason || '--'));

    const stTd = document.createElement('td');
    const badge = document.createElement('span');
    const st = (s.status || 'pending').toLowerCase();
    badge.className = `badge ${st === 'approved' ? 'badge-present' : st === 'rejected' ? 'badge-absent' : 'badge-late'}`;
    badge.textContent = st.charAt(0).toUpperCase() + st.slice(1);
    stTd.appendChild(badge);
    tr.appendChild(stTd);

    tbody.appendChild(tr);
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['staff', 'admin', 'super_admin']);
  const sb = getSupabase();
  if (!sb) return;

  const dateInput = document.getElementById('intakeDate');
  if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);

  await loadStudentsDropdown(sb);
  await loadIntakeQueue(sb);

  document.getElementById('intakeForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const requestType = document.getElementById('intakeRequestType')?.value || 'excuse';
    const studentId = document.getElementById('intakeStudentSelect')?.value;
    const dateVal = document.getElementById('intakeDate')?.value;
    const reason = (document.getElementById('intakeReason')?.value || '').trim();

    if (!studentId || !dateVal || !reason) {
      showToast('Please complete all fields.', 'warning');
      return;
    }

    const submitBtn = document.getElementById('btnSubmitIntake');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Submitting...';
    }

    try {
      const typeLabel = requestType === 'leave' ? 'Leave' : requestType === 'official_business' ? 'Official Business' : 'Front-Desk Intake';
      const { error } = await sb.from('excuse_slips').insert([{
        student_id: studentId,
        request_type: requestType,
        date_from: dateVal,
        date_to: dateVal,
        reason: `[${typeLabel}] ${reason}`,
        status: 'pending'
      }]);

      if (error) {
        showToast(`Failed to log intake: ${error.message}`, 'danger');
        return;
      }

      showToast('Physical excuse slip logged for review.', 'success');
      document.getElementById('intakeReason').value = '';
      await loadIntakeQueue(sb);
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Submit Intake (Pending)';
      }
    }
  });
});
