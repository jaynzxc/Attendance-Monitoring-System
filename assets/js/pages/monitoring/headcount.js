/**
 * headcount.js - Monitoring Officer Physical Headcount Verification
 * Bestlink College of the Philippines - Attendance Monitoring System (AMS)
 */

import { requireRole } from '../../lib/rbac-guard.js';
import { getSupabase } from '../../lib/supabaseClient.js';
import { getCurrentUser } from '../../lib/auth.js';
import { showToast } from '../../components/toast.js';

let sectionScanCounts = new Map();
let sectionEnrolledCounts = new Map();

document.addEventListener('DOMContentLoaded', async () => {
  await requireRole(['monitoring', 'admin', 'super_admin']);
  const sb = getSupabase();
  if (!sb) return;

  const todayStr = new Date().toISOString().slice(0, 10);
  const [{ data: sections }, { data: logs }, { data: ss }] = await Promise.all([
    sb.from('sections').select('id, name, grade_level').order('name', { ascending: true }),
    sb.from('attendance_logs').select('section_id, student_id').gte('scanned_at', `${todayStr}T00:00:00`),
    sb.from('student_sections').select('section_id')
  ]);

  const select = document.getElementById('hcSectionSelect');
  (logs || []).forEach((l) => {
    if (l.section_id && l.student_id) {
      sectionScanCounts.set(l.section_id, (sectionScanCounts.get(l.section_id) || 0) + 1);
    }
  });
  (ss || []).forEach((s) => {
    if (s.section_id) {
      sectionEnrolledCounts.set(s.section_id, (sectionEnrolledCounts.get(s.section_id) || 0) + 1);
    }
  });

  (sections || []).forEach((sec) => {
    const opt = document.createElement('option');
    opt.value = sec.id;
    opt.textContent = `${sec.name} (${sec.grade_level || 'Cohort'})`;
    select?.appendChild(opt);
  });

  const updateScannedField = () => {
    const sid = select?.value;
    const scannedInput = document.getElementById('hcScannedCount');
    if (scannedInput) scannedInput.value = String(sectionScanCounts.get(sid) || 0);
  };

  const preselect = new URLSearchParams(window.location.search).get('section_id');
  if (preselect && select) {
    select.value = preselect;
    updateScannedField();
  }

  select?.addEventListener('change', updateScannedField);

  document.getElementById('headcountForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = await getCurrentUser();
    const sectionId = select?.value;
    const roomLabel = (document.getElementById('hcRoomLabel')?.value || '').trim();
    const scannedCount = Number(document.getElementById('hcScannedCount')?.value || 0);
    const physicalHeadcount = Number(document.getElementById('hcPhysicalCount')?.value || 0);
    const facultyPresent = document.getElementById('hcFacultyPresent')?.value === 'true';
    const notes = (document.getElementById('hcNotes')?.value || '').trim();

    if (!sectionId || !roomLabel || !user?.id) {
      showToast('Please select a section and enter a room.', 'warning');
      return;
    }

    const submitBtn = document.getElementById('btnSubmitHeadcount');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Submitting...';
    }

    try {
      const { error } = await sb.from('room_inspections').insert([{
        inspector_id: user.id,
        section_id: sectionId,
        room_label: roomLabel,
        enrolled_count: sectionEnrolledCounts.get(sectionId) || 0,
        scanned_count: scannedCount,
        physical_headcount: physicalHeadcount,
        faculty_present: facultyPresent,
        notes
      }]);

      if (error) {
        showToast(`Failed to submit inspection: ${error.message}`, 'error');
        return;
      }

      showToast('Room inspection logged.', 'success');
      e.target.reset();
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Submit Inspection';
      }
    }
    document.getElementById('hcNotes').value = '';
    document.getElementById('hcPhysicalCount').value = '';
  });
});
